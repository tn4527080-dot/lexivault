/**
 * Offline-first IndexedDB storage with in-memory cache, curated starter decks,
 * deterministic CRDT-style cross-device merge, Leech deck generator, and JSON backup.
 */

import {
  createInitialFsrs,
  FSRS7_DEFAULT_WEIGHTS,
  LEARNING_STEPS_MIN,
  nextLocalMidnight,
  normalizeSrsFormats,
  normalizeSteps,
  normalizeWeights,
  RELEARNING_STEPS_MIN,
  SRS_REVIEW_FORMATS,
} from "./fsrs.js";
import { DEFAULT_KEYBINDINGS, normalizeKeybindings } from "./keybindings.js";

const DB_NAME = "lexivault_db";
const DB_VERSION = 1;
const STORE_DECKS = "decks";
const STORE_CARDS = "cards";
const STORE_LOGS = "reviewLogs";
const STORE_META = "meta";

const ENRICH_FIELDS = [
  "audioUk",
  "audioUs",
  "ipa",
  "imageUrl",
  "audioSource",
  "pos",
  "example",
  "definitionEn",
  "synonyms",
  "examples",
];

function hasEnrichValue(v) {
  if (Array.isArray(v)) return v.length > 0;
  return Boolean(v);
}

const VALID_PIXEL_THEMES = new Set([
  "tid",
  "sky8bit",
  "cream",
  "sakura8bit",
  "cosmos",
  "arcade",
]);

export function normalizeThemeId(themeId) {
  if (VALID_PIXEL_THEMES.has(themeId)) return themeId;
  if (themeId === "midnight" || themeId === "obsidian") return "cosmos";
  if (themeId === "sakura") return "sakura8bit";
  if (themeId === "oxford") return "cream";
  return "tid";
}

const VALID_HERO_CAT_MODES = new Set([
  "random",
  "yarn",
  "butterfly",
  "nap",
  "scholar",
  "fishbox",
]);

export function normalizeHeroCatMode(mode) {
  return VALID_HERO_CAT_MODES.has(mode) ? mode : "random";
}

const VALID_BGM_TRACKS = new Set([
  "fall_rain",
  "rain_night",
  "lofi_study",
  "sunny_breeze",
  "vn_xe_dap",
  "vn_giac_mo_trua",
  "vn_thang_tu",
  "vn_nang_tho",
  "vn_co_hen_thanh_xuan",
  "custom_youtube",
  "custom_file",
]);

export function normalizeBgmTrackId(track) {
  return VALID_BGM_TRACKS.has(track) ? track : "fall_rain";
}

export function defaultSettings() {
  return {
    theme: "tid",
    heroCatMode: "random",
    enablePixelCursor: true,
    enablePixelBursts: true,
    audioAccent: "us",
    audioVolume: 0.9,
    autoPlayAudio: true,
    enableUiSfx: true,
    bgmEnabled: false,
    bgmTrack: "fall_rain",
    bgmVolume: 0.32,
    bgmRainOverlay: true,
    bgmYoutubeUrl: "",
    desiredRetention: 0.9,
    dailyNewLimit: 30,
    fsrsVersion: 7,
    fsrsWeights: [...FSRS7_DEFAULT_WEIGHTS],
    fsrsOptimizedAt: 0,
    fsrsMetrics: null,
    enableFuzz: true,
    learningSteps: [...LEARNING_STEPS_MIN],
    relearningSteps: [...RELEARNING_STEPS_MIN],
    maxInterval: 36500,
    keybindings: { ...DEFAULT_KEYBINDINGS },
    srsReviewFormats: [...SRS_REVIEW_FORMATS],
    highScores: { rain: 0, catcher: 0, match: 0, scramble: 0 },
    updatedAt: 0,
  };
}

export function uid(prefix = "id") {
  if (crypto?.randomUUID) return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function safeNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function mergeSnapshots(a, b) {
  const snapA = a && typeof a === "object" ? a : {};
  const snapB = b && typeof b === "object" ? b : {};

  // 1. Decks: LWW by updatedAt, preserving tombstones
  const decksMap = new Map();
  for (const src of [snapA.decks || [], snapB.decks || []]) {
    for (const deck of src) {
      if (!deck || !deck.id) continue;
      const existing = decksMap.get(deck.id);
      if (!existing || safeNum(deck.updatedAt) >= safeNum(existing.updatedAt)) {
        decksMap.set(deck.id, { ...deck });
      }
    }
  }

  // 2. Cards: LWW by updatedAt, keep enrichment fields (array-safe) and max(flashcardSeenCount)
  const cardsMap = new Map();
  for (const src of [snapA.cards || [], snapB.cards || []]) {
    for (const card of src) {
      if (!card || !card.id) continue;
      const existing = cardsMap.get(card.id);
      if (!existing) {
        cardsMap.set(card.id, { ...card });
        continue;
      }
      const isNewer = safeNum(card.updatedAt) >= safeNum(existing.updatedAt);
      const winner = { ...(isNewer ? card : existing) };
      const loser = isNewer ? existing : card;
      for (const field of ENRICH_FIELDS) {
        if (!hasEnrichValue(winner[field]) && hasEnrichValue(loser[field])) {
          winner[field] = Array.isArray(loser[field]) ? [...loser[field]] : loser[field];
        }
      }
      if (winner.deletedAt == null) {
        winner.flashcardSeenCount = Math.max(
          safeNum(winner.flashcardSeenCount),
          safeNum(loser.flashcardSeenCount)
        );
      }
      cardsMap.set(card.id, winner);
    }
  }

  // 3. Review logs: set union by id, sorted by reviewedAt, capped at 20,000
  const logsMap = new Map();
  for (const src of [snapA.reviewLogs || [], snapB.reviewLogs || []]) {
    for (const log of src) {
      if (!log || !log.id) continue;
      logsMap.set(log.id, log);
    }
  }
  let reviewLogs = [...logsMap.values()].sort(
    (x, y) => safeNum(x.reviewedAt) - safeNum(y.reviewedAt)
  );
  if (reviewLogs.length > 20_000) reviewLogs = reviewLogs.slice(-20_000);

  // 4. Settings: LWW by updatedAt, merge highScores by max
  const setA = snapA.settings && typeof snapA.settings === "object" ? snapA.settings : {};
  const setB = snapB.settings && typeof snapB.settings === "object" ? snapB.settings : {};
  const winnerSet = safeNum(setB.updatedAt) >= safeNum(setA.updatedAt) ? setB : setA;
  const loserSet = winnerSet === setB ? setA : setB;
  const hsA = setA.highScores || {};
  const hsB = setB.highScores || {};
  const highScores = {
    rain: Math.max(safeNum(hsA.rain), safeNum(hsB.rain)),
    catcher: Math.max(safeNum(hsA.catcher), safeNum(hsB.catcher)),
    match: Math.max(safeNum(hsA.match), safeNum(hsB.match)),
    scramble: Math.max(safeNum(hsA.scramble), safeNum(hsB.scramble)),
  };
  const rawVol = winnerSet.audioVolume ?? loserSet.audioVolume ?? 0.9;
  const audioVolume = Math.max(0, Math.min(1, safeNum(rawVol, 0.9)));
  const rawBgmVol = winnerSet.bgmVolume ?? loserSet.bgmVolume ?? 0.32;
  const bgmVolume = Math.max(0, Math.min(1, safeNum(rawBgmVol, 0.32)));
  const settings = {
    ...defaultSettings(),
    ...loserSet,
    ...winnerSet,
    theme: normalizeThemeId(winnerSet.theme ?? loserSet.theme),
    heroCatMode: normalizeHeroCatMode(winnerSet.heroCatMode ?? loserSet.heroCatMode),
    enablePixelCursor: (winnerSet.enablePixelCursor ?? loserSet.enablePixelCursor) !== false,
    enablePixelBursts: (winnerSet.enablePixelBursts ?? loserSet.enablePixelBursts) !== false,
    audioVolume,
    autoPlayAudio: (winnerSet.autoPlayAudio ?? loserSet.autoPlayAudio) !== false,
    enableUiSfx: (winnerSet.enableUiSfx ?? loserSet.enableUiSfx) !== false,
    bgmEnabled: Boolean(winnerSet.bgmEnabled ?? loserSet.bgmEnabled ?? false),
    bgmTrack: normalizeBgmTrackId(winnerSet.bgmTrack ?? loserSet.bgmTrack),
    bgmVolume,
    bgmRainOverlay: (winnerSet.bgmRainOverlay ?? loserSet.bgmRainOverlay) !== false,
    bgmYoutubeUrl: String(winnerSet.bgmYoutubeUrl ?? loserSet.bgmYoutubeUrl ?? "").trim().slice(0, 320),
    fsrsVersion: 7,
    fsrsWeights: normalizeWeights(winnerSet.fsrsWeights || loserSet.fsrsWeights),
    learningSteps: normalizeSteps(winnerSet.learningSteps || loserSet.learningSteps, LEARNING_STEPS_MIN),
    relearningSteps: normalizeSteps(winnerSet.relearningSteps || loserSet.relearningSteps, RELEARNING_STEPS_MIN),
    keybindings: normalizeKeybindings(winnerSet.keybindings || loserSet.keybindings),
    srsReviewFormats: normalizeSrsFormats(winnerSet.srsReviewFormats ?? loserSet.srsReviewFormats),
    highScores,
  };
  delete settings.shaderGradient;
  delete settings.liquidLogo;
  delete settings.glassParams;
  delete settings.enableShader3d;

  return {
    schemaVersion: 1,
    decks: [...decksMap.values()].sort((x, y) => safeNum(x.createdAt) - safeNum(y.createdAt)),
    cards: [...cardsMap.values()].sort((x, y) => safeNum(x.createdAt) - safeNum(y.createdAt)),
    reviewLogs,
    settings,
  };
}

const STARTER_ENRICH_META = {
  card_resilient: {
    definitionEn: "(adjective) Able to withstand or recover quickly from difficult conditions.",
    synonyms: ["tough", "adaptable", "hardy", "buoyant"],
    examples: [
      "Small businesses proved remarkably resilient during the downturn.",
      "Coastal ecosystems are naturally resilient when wetlands remain intact.",
    ],
  },
  card_ephemeral: {
    definitionEn: "(adjective) Lasting for a very short time; transitory.",
    synonyms: ["fleeting", "transient", "brief", "short-lived"],
    examples: [
      "Morning fog in the valley is often ephemeral.",
      "Fame on social media can feel surprisingly ephemeral.",
    ],
  },
  card_ubiquitous: {
    definitionEn: "(adjective) Present, appearing, or found everywhere.",
    synonyms: ["omnipresent", "pervasive", "universal", "everywhere"],
    examples: [
      "Smartphones have become ubiquitous in daily life.",
      "Coffee shops are ubiquitous across downtown streets.",
    ],
  },
  card_serendipity: {
    definitionEn: "(noun) The occurrence of finding valuable or agreeable things by chance.",
    synonyms: ["fortuity", "chance", "good fortune", "fluke"],
    examples: [
      "Finding that rare book in a small shop was pure serendipity.",
      "Many scientific breakthroughs owe something to serendipity.",
    ],
  },
  card_ambitious: {
    definitionEn: "(adjective) Having or showing a strong desire and determination to succeed.",
    synonyms: ["driven", "aspiring", "determined", "enterprising"],
    examples: [
      "The team set an ambitious schedule for the launch.",
      "She has an ambitious plan to learn three languages.",
    ],
  },
  card_persevere: {
    definitionEn: "(verb) Continue in a course of action even in the face of difficulty.",
    synonyms: ["persist", "endure", "carry on", "keep going"],
    examples: [
      "If you persevere with daily practice, fluency will follow.",
      "Despite early setbacks, the researchers chose to persevere.",
    ],
  },
  card_pragmatic: {
    definitionEn: "(adjective) Dealing with things sensibly and realistically in a practical way.",
    synonyms: ["practical", "realistic", "sensible", "matter-of-fact"],
    examples: [
      "We took a pragmatic approach to solve the storage issue.",
      "A pragmatic study routine fits easily into busy weekdays.",
    ],
  },
  card_eloquent: {
    definitionEn: "(adjective) Fluent or persuasive in speaking or writing.",
    synonyms: ["articulate", "expressive", "fluent", "persuasive"],
    examples: [
      "She delivered an eloquent speech about education.",
      "His letters remain an eloquent record of the era.",
    ],
  },
  card_apple: {
    definitionEn: "(noun) The round fruit of a tree of the rose family with crisp flesh.",
    synonyms: ["pome", "orchard fruit"],
    examples: [
      "She packed a fresh apple for lunch.",
      "An apple tart was cooling on the kitchen counter.",
    ],
  },
  card_achieve: {
    definitionEn: "(verb) Successfully bring about or reach a desired objective by effort.",
    synonyms: ["accomplish", "attain", "reach", "realize"],
    examples: [
      "Consistent review helps you achieve lasting memory.",
      "They worked together to achieve every milestone on time.",
    ],
  },
  card_journey: {
    definitionEn: "(noun) An act of travelling from one place to another, or a long process of change.",
    synonyms: ["voyage", "trip", "expedition", "trek"],
    examples: [
      "Learning a language is a rewarding journey.",
      "The train journey across the mountains took four hours.",
    ],
  },
};

function buildStarterSnapshot(now = Date.now()) {
  const deckIelts = {
    id: "deck_ielts_essentials",
    name: "IELTS & Academic Essentials",
    description: "8 từ học thuật cốt lõi",
    createdAt: now - 2000,
    updatedAt: now - 2000,
    deletedAt: null,
  };
  const deckDemo = {
    id: "deck_quick_demo",
    name: "Quick Demo (3 từ)",
    description: "3 từ mẫu luyện nhanh",
    createdAt: now - 1000,
    updatedAt: now - 1000,
    deletedAt: null,
  };

  const makeCard = (id, deckId, word, meaning, pos, ipa, example, audioUk, audioUs, imageUrl, offset) => {
    const rich = STARTER_ENRICH_META[id] || { definitionEn: "", synonyms: [], examples: example ? [example] : [] };
    return {
      id,
      deckId,
      word,
      meaning,
      pos,
      ipa,
      example: example || rich.examples[0] || "",
      definitionEn: rich.definitionEn,
      synonyms: [...rich.synonyms],
      examples: [...rich.examples],
      audioUk,
      audioUs,
      audioSource: "Oxford",
      imageUrl,
      flashcardSeenCount: 0,
      fsrs: createInitialFsrs(now - offset),
      createdAt: now - offset,
      updatedAt: now - offset,
      deletedAt: null,
    };
  };

  const cards = [
    makeCard(
      "card_resilient",
      deckIelts.id,
      "resilient",
      "kiên cường, mau phục hồi",
      "adjective",
      "/rɪˈzɪliənt/",
      "Small businesses proved remarkably resilient during the downturn.",
      "https://www.oxfordlearnersdictionaries.com/media/english/uk_pron/r/res/resil/resilient__gb_1.mp3",
      "https://www.oxfordlearnersdictionaries.com/media/english/us_pron/r/res/resil/resilient__us_1.mp3",
      "https://live.staticflickr.com/6173/6185321537_839b9da3b2_b.jpg",
      900
    ),
    makeCard(
      "card_ephemeral",
      deckIelts.id,
      "ephemeral",
      "phù du, ngắn ngủi, chóng tàn",
      "adjective",
      "/ɪˈfemərəl/",
      "Morning fog in the valley is often ephemeral.",
      "https://www.oxfordlearnersdictionaries.com/media/english/uk_pron/e/eph/ephem/ephemeral__gb_1.mp3",
      "https://www.oxfordlearnersdictionaries.com/media/english/us_pron/e/eph/ephem/ephemeral__us_1.mp3",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/14/MawsonPlateau-04.jpg/330px-MawsonPlateau-04.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail",
      890
    ),
    makeCard(
      "card_ubiquitous",
      deckIelts.id,
      "ubiquitous",
      "có mặt ở khắp mọi nơi",
      "adjective",
      "/juːˈbɪkwɪtəs/",
      "Smartphones have become ubiquitous in daily life.",
      "https://www.oxfordlearnersdictionaries.com/media/english/uk_pron/u/ubi/ubiqu/ubiquitous__gb_1.mp3",
      "https://www.oxfordlearnersdictionaries.com/media/english/us_pron/u/ubi/ubiqu/ubiquitous__us_1.mp3",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f3/Stained_glass%2C_Holy_Family_Church%2C_Teconnaught%2C_September_2010_crop.jpg/330px-Stained_glass%2C_Holy_Family_Church%2C_Teconnaught%2C_September_2010_crop.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail",
      880
    ),
    makeCard(
      "card_serendipity",
      deckIelts.id,
      "serendipity",
      "sự tình cờ may mắn",
      "noun",
      "/ˌserənˈdɪpəti/",
      "Finding that rare book in a small shop was pure serendipity.",
      "https://www.oxfordlearnersdictionaries.com/media/english/uk_pron/s/ser/seren/serendipity__gb_1.mp3",
      "https://www.oxfordlearnersdictionaries.com/media/english/us_pron/s/ser/seren/serendipity__us_2.mp3",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a0/Horace_Walpole.jpg/330px-Horace_Walpole.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail",
      870
    ),
    makeCard(
      "card_ambitious",
      deckIelts.id,
      "ambitious",
      "đầy tham vọng, hoài bão",
      "adjective",
      "/æmˈbɪʃəs/",
      "The team set an ambitious schedule for the launch.",
      "https://www.oxfordlearnersdictionaries.com/media/english/uk_pron/a/amb/ambit/ambitious__gb_1.mp3",
      "https://www.oxfordlearnersdictionaries.com/media/english/us_pron/a/amb/ambit/ambitious__us_2.mp3",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/be/Ambition_%281916%29_-_1.jpg/330px-Ambition_%281916%29_-_1.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail",
      860
    ),
    makeCard(
      "card_persevere",
      deckIelts.id,
      "persevere",
      "kiên trì, bền chí theo đuổi",
      "verb",
      "/ˌpɜːsəˈvɪə(r)/",
      "If you persevere with daily practice, fluency will follow.",
      "https://www.oxfordlearnersdictionaries.com/media/english/uk_pron/p/per/perse/persevere__gb_2.mp3",
      "https://www.oxfordlearnersdictionaries.com/media/english/us_pron/p/per/perse/persevere__us_1.mp3",
      "",
      850
    ),
    makeCard(
      "card_pragmatic",
      deckIelts.id,
      "pragmatic",
      "thực tế, thực dụng",
      "adjective",
      "/præɡˈmætɪk/",
      "We took a pragmatic approach to solve the storage issue.",
      "https://www.oxfordlearnersdictionaries.com/media/english/uk_pron/p/pra/pragm/pragmatic__gb_1.mp3",
      "https://www.oxfordlearnersdictionaries.com/media/english/us_pron/p/pra/pragm/pragmatic__us_1.mp3",
      "https://live.staticflickr.com/4086/5046693346_c631e4a720_b.jpg",
      840
    ),
    makeCard(
      "card_eloquent",
      deckIelts.id,
      "eloquent",
      "hùng biện, diễn đạt lưu loát",
      "adjective",
      "/ˈeləkwənt/",
      "She delivered an eloquent speech about education.",
      "https://www.oxfordlearnersdictionaries.com/media/english/uk_pron/e/elo/eloqu/eloquent__gb_1.mp3",
      "https://www.oxfordlearnersdictionaries.com/media/english/us_pron/e/elo/eloqu/eloquent__us_1.mp3",
      "https://live.staticflickr.com/65535/52562358205_6d652346b7.jpg",
      830
    ),
    makeCard(
      "card_apple",
      deckDemo.id,
      "apple",
      "quả táo",
      "noun",
      "/ˈæpl/",
      "She packed a fresh apple for lunch.",
      "https://www.oxfordlearnersdictionaries.com/media/english/uk_pron/a/app/apple/apple__gb_5.mp3",
      "https://www.oxfordlearnersdictionaries.com/media/english/us_pron/a/app/apple/apple__us_1.mp3",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a6/Pink_lady_and_cross_section.jpg/330px-Pink_lady_and_cross_section.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail",
      500
    ),
    makeCard(
      "card_achieve",
      deckDemo.id,
      "achieve",
      "đạt được, hoàn thành",
      "verb",
      "/əˈtʃiːv/",
      "Consistent review helps you achieve lasting memory.",
      "https://www.oxfordlearnersdictionaries.com/media/english/uk_pron/a/ach/achie/achieve__gb_2.mp3",
      "https://www.oxfordlearnersdictionaries.com/media/english/us_pron/a/ach/achie/achieve__us_2.mp3",
      "https://live.staticflickr.com/7248/7602481416_3ef888c519_b.jpg",
      490
    ),
    makeCard(
      "card_journey",
      deckDemo.id,
      "journey",
      "hành trình, chuyến đi",
      "noun",
      "/ˈdʒɜːni/",
      "Learning a language is a rewarding journey.",
      "https://www.oxfordlearnersdictionaries.com/media/english/uk_pron/j/jou/journ/journey__gb_2.mp3",
      "https://www.oxfordlearnersdictionaries.com/media/english/us_pron/j/jou/journ/journey__us_1.mp3",
      "https://live.staticflickr.com/7221/7365351290_3935d9d84e_b.jpg",
      480
    ),
  ];

  return {
    schemaVersion: 1,
    decks: [deckIelts, deckDemo],
    cards,
    reviewLogs: [],
    settings: defaultSettings(),
  };
}

let dbHandle = null;
let state = {
  schemaVersion: 1,
  decks: [],
  cards: [],
  reviewLogs: [],
  settings: defaultSettings(),
};
let changeHook = null;

export function setOnMutation(fn) {
  changeHook = fn;
}

function notifyMutation() {
  if (typeof changeHook === "function") changeHook();
}

function openDb() {
  if (dbHandle) return Promise.resolve(dbHandle);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DECKS)) db.createObjectStore(STORE_DECKS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(STORE_CARDS)) db.createObjectStore(STORE_CARDS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(STORE_LOGS)) db.createObjectStore(STORE_LOGS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META, { keyPath: "key" });
    };
    req.onsuccess = () => {
      dbHandle = req.result;
      resolve(dbHandle);
    };
    req.onerror = () => reject(req.error);
  });
}

function getAllFromStore(db, storeName) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function writeSnapshotToDb(db, snap) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_DECKS, STORE_CARDS, STORE_LOGS, STORE_META], "readwrite");
    const dStore = tx.objectStore(STORE_DECKS);
    const cStore = tx.objectStore(STORE_CARDS);
    const lStore = tx.objectStore(STORE_LOGS);
    const mStore = tx.objectStore(STORE_META);
    dStore.clear();
    cStore.clear();
    lStore.clear();
    for (const d of snap.decks) dStore.put(d);
    for (const c of snap.cards) cStore.put(c);
    for (const l of snap.reviewLogs) lStore.put(l);
    mStore.put({ key: "settings", value: snap.settings });
    mStore.put({ key: "seeded", value: true });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function putRecord(storeName, record) {
  if (!dbHandle) return;
  try {
    const tx = dbHandle.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(record);
  } catch {
    // Ignore transient IDB errors; state cache remains intact.
  }
}

export async function initStorage() {
  const db = await openDb();
  const [decks, cards, reviewLogs, metas] = await Promise.all([
    getAllFromStore(db, STORE_DECKS),
    getAllFromStore(db, STORE_CARDS),
    getAllFromStore(db, STORE_LOGS),
    getAllFromStore(db, STORE_META),
  ]);
  const metaMap = new Map(metas.map((m) => [m.key, m.value]));

  if (!metaMap.get("seeded") && decks.length === 0 && cards.length === 0) {
    state = buildStarterSnapshot();
    await writeSnapshotToDb(db, state);
  } else {
    // Non-destructive backfill for v1 starter cards so they gain v2 definitionEn, synonyms & examples
    const normalizedCards = cards.map((card) => {
      const rich = STARTER_ENRICH_META[card.id];
      if (!rich) return card;
      let changed = false;
      const next = { ...card };
      if (!next.definitionEn && rich.definitionEn) {
        next.definitionEn = rich.definitionEn;
        changed = true;
      }
      if (!Array.isArray(next.synonyms) || next.synonyms.length === 0) {
        next.synonyms = [...rich.synonyms];
        changed = true;
      }
      if (!Array.isArray(next.examples) || next.examples.length === 0) {
        next.examples = [...rich.examples];
        changed = true;
      }
      if (changed) putRecord(STORE_CARDS, next);
      return next;
    });

    state = {
      schemaVersion: 1,
      decks,
      cards: normalizedCards,
      reviewLogs: reviewLogs.sort((a, b) => safeNum(a.reviewedAt) - safeNum(b.reviewedAt)),
      settings: {
        ...defaultSettings(),
        ...(metaMap.get("settings") || {}),
        keybindings: normalizeKeybindings(metaMap.get("settings")?.keybindings),
      },
    };
  }
  return getSnapshot();
}

export function getSnapshot() {
  return structuredClone(state);
}

export function getDecks() {
  return state.decks.filter((d) => !d.deletedAt);
}

export function getDeckById(deckId) {
  return state.decks.find((d) => d.id === deckId && !d.deletedAt) || null;
}

export function getCards(deckId = null) {
  return state.cards.filter((c) => !c.deletedAt && (deckId ? c.deckId === deckId : true));
}

export function getReviewLogs() {
  return state.reviewLogs;
}

export function getSettings() {
  return state.settings;
}

export function createDeck(name, description = "", extra = {}) {
  const now = Date.now();
  const deck = {
    id: uid("deck"),
    name: String(name || "").trim() || "Bộ từ mới",
    description: String(description || "").trim(),
    ...extra,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  state.decks.push(deck);
  putRecord(STORE_DECKS, deck);
  notifyMutation();
  return deck;
}

export function updateDeck(deckId, patch) {
  const deck = state.decks.find((d) => d.id === deckId);
  if (!deck) return null;
  Object.assign(deck, patch, { updatedAt: Date.now() });
  putRecord(STORE_DECKS, deck);
  notifyMutation();
  return deck;
}

export function deleteDeck(deckId) {
  const now = Date.now();
  const deck = state.decks.find((d) => d.id === deckId);
  if (!deck) return;
  deck.deletedAt = now;
  deck.updatedAt = now;
  putRecord(STORE_DECKS, deck);
  for (const card of state.cards) {
    if (card.deckId === deckId && !card.deletedAt) {
      card.deletedAt = now;
      card.updatedAt = now;
      putRecord(STORE_CARDS, card);
    }
  }
  notifyMutation();
}

export function addCardsBatch(deckId, items) {
  const now = Date.now();
  const added = [];
  items.forEach((item, idx) => {
    const word = String(item.word || "").trim();
    const meaning = String(item.meaning || "").trim();
    if (!word || !meaning) return;
    const rawExamples = Array.isArray(item.examples)
      ? item.examples.map((x) => String(x || "").trim()).filter(Boolean)
      : [];
    const primaryEx = String(item.example || "").trim() || rawExamples[0] || "";
    const mergedExamples = primaryEx && !rawExamples.includes(primaryEx)
      ? [primaryEx, ...rawExamples].slice(0, 4)
      : rawExamples.slice(0, 4);
    const synonyms = Array.isArray(item.synonyms)
      ? item.synonyms.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 6)
      : [];

    const card = {
      id: uid("card"),
      deckId,
      word,
      meaning,
      pos: String(item.pos || "").trim(),
      ipa: String(item.ipa || "").trim(),
      example: primaryEx,
      definitionEn: String(item.definitionEn || "").trim(),
      synonyms,
      examples: mergedExamples,
      audioUk: String(item.audioUk || "").trim(),
      audioUs: String(item.audioUs || "").trim(),
      audioSource: String(item.audioSource || "").trim(),
      imageUrl: String(item.imageUrl || "").trim(),
      flashcardSeenCount: 0,
      suspended: false,
      buriedUntil: null,
      fsrs: createInitialFsrs(now + idx),
      createdAt: now + idx,
      updatedAt: now + idx,
      deletedAt: null,
    };
    state.cards.push(card);
    putRecord(STORE_CARDS, card);
    added.push(card);
  });
  if (added.length) notifyMutation();
  return added;
}

export function createOrUpdateLeechDeck(difficultItems) {
  const LEECH_NAME = "Từ hay quên (Cần ôn kỹ)";
  let deck = state.decks.find(
    (d) => !d.deletedAt && (d.isLeechDeck || d.name === LEECH_NAME)
  );
  if (!deck) {
    deck = createDeck(
      LEECH_NAME,
      "Tự động gom các từ có số lần quên cao hoặc độ khó lớn để bạn ôn chuyên sâu.",
      { isLeechDeck: true }
    );
  }
  const existingWords = new Set(
    getCards(deck.id).map((c) => c.word.trim().toLowerCase())
  );
  const toAdd = [];
  for (const item of difficultItems || []) {
    const src = item.card || item;
    if (!src || !src.word || !src.meaning) continue;
    const key = src.word.trim().toLowerCase();
    if (existingWords.has(key)) continue;
    existingWords.add(key);
    toAdd.push({
      word: src.word,
      meaning: src.meaning,
      pos: src.pos || "",
      ipa: src.ipa || "",
      example: src.example || "",
      definitionEn: src.definitionEn || "",
      synonyms: Array.isArray(src.synonyms) ? [...src.synonyms] : [],
      examples: Array.isArray(src.examples) ? [...src.examples] : [],
      audioUk: src.audioUk || "",
      audioUs: src.audioUs || "",
      audioSource: src.audioSource || "",
      imageUrl: src.imageUrl || "",
    });
  }
  const added = addCardsBatch(deck.id, toAdd);
  return { deck, addedCount: added.length, totalCount: getCards(deck.id).length };
}

export function saveCard(card, recordLog = null) {
  const idx = state.cards.findIndex((c) => c.id === card.id);
  const next = { ...card, updatedAt: card.updatedAt || Date.now() };
  if (idx >= 0) state.cards[idx] = next;
  else state.cards.push(next);
  putRecord(STORE_CARDS, next);
  if (recordLog) {
    state.reviewLogs.push(recordLog);
    putRecord(STORE_LOGS, recordLog);
  }
  notifyMutation();
  return next;
}

export function restoreCardAndRemoveLog(prevCard, logId) {
  const idx = state.cards.findIndex((c) => c.id === prevCard.id);
  const restored = { ...prevCard, updatedAt: Date.now() };
  if (idx >= 0) state.cards[idx] = restored;
  putRecord(STORE_CARDS, restored);
  if (logId) {
    state.reviewLogs = state.reviewLogs.filter((l) => l.id !== logId);
    if (dbHandle) {
      try {
        const tx = dbHandle.transaction(STORE_LOGS, "readwrite");
        tx.objectStore(STORE_LOGS).delete(logId);
      } catch {
        // Ignore.
      }
    }
  }
  notifyMutation();
}

export function deleteCard(cardId) {
  const card = state.cards.find((c) => c.id === cardId);
  if (!card) return;
  card.deletedAt = Date.now();
  card.updatedAt = Date.now();
  putRecord(STORE_CARDS, card);
  notifyMutation();
}

export function toggleSuspendCard(cardId) {
  const card = state.cards.find((c) => c.id === cardId && !c.deletedAt);
  if (!card) return null;
  card.suspended = !card.suspended;
  if (card.suspended) card.buriedUntil = null;
  card.updatedAt = Date.now();
  putRecord(STORE_CARDS, card);
  notifyMutation();
  return card;
}

export function buryCardUntilTomorrow(cardId, now = Date.now()) {
  const card = state.cards.find((c) => c.id === cardId && !c.deletedAt);
  if (!card) return null;
  card.buriedUntil = nextLocalMidnight(now);
  card.updatedAt = now;
  putRecord(STORE_CARDS, card);
  notifyMutation();
  return card;
}

export function unburyDeckCards(deckId) {
  const now = Date.now();
  let count = 0;
  for (const card of state.cards) {
    if (card.deckId === deckId && !card.deletedAt && card.buriedUntil) {
      card.buriedUntil = null;
      card.updatedAt = now;
      putRecord(STORE_CARDS, card);
      count += 1;
    }
  }
  if (count > 0) notifyMutation();
  return count;
}

export function updateSettings(partial) {
  state.settings = {
    ...state.settings,
    ...partial,
    fsrsWeights: normalizeWeights(partial.fsrsWeights || state.settings.fsrsWeights),
    learningSteps: normalizeSteps(partial.learningSteps || state.settings.learningSteps, LEARNING_STEPS_MIN),
    relearningSteps: normalizeSteps(partial.relearningSteps || state.settings.relearningSteps, RELEARNING_STEPS_MIN),
    keybindings: normalizeKeybindings(partial.keybindings || state.settings.keybindings),
    highScores: {
      ...(state.settings.highScores || { rain: 0, catcher: 0, match: 0, scramble: 0 }),
      ...(partial.highScores || {}),
    },
    updatedAt: Date.now(),
  };
  putRecord(STORE_META, { key: "settings", value: state.settings });
  notifyMutation();
  return state.settings;
}

export async function applyRemoteSnapshot(remoteSnap) {
  const merged = mergeSnapshots(state, remoteSnap);
  state = merged;
  const db = await openDb();
  await writeSnapshotToDb(db, merged);
  return getSnapshot();
}

export async function replaceWithSnapshot(incomingSnap) {
  if (!incomingSnap || !Array.isArray(incomingSnap.decks) || !Array.isArray(incomingSnap.cards)) {
    throw new Error("File sao lưu không đúng định dạng Torisfl.");
  }
  const normalized = mergeSnapshots(incomingSnap, { schemaVersion: 1, decks: [], cards: [], reviewLogs: [], settings: {} });
  state = normalized;
  const db = await openDb();
  await writeSnapshotToDb(db, normalized);
  notifyMutation();
  return getSnapshot();
}

export function exportBackupBlob() {
  return new Blob([JSON.stringify(getSnapshot(), null, 2)], { type: "application/json" });
}
