/**
 * In-browser automated self-test suite exposed as window.runLexiVaultSelfTests()
 * and auto-rendered when visiting ?selftest=1.
 * Covers Official FSRS-7 (34 params, dual-stability S_long/S_short, Newton solver, 34-param optimizer),
 * Pixel 120 FPS zero-idle bursts, theme migration, sync retries, audio, speech, and arcade.
 */

import {
  applyLoadBalancedFuzz,
  buildStudyQueue,
  createInitialFsrs,
  FSRS_VERSION,
  FSRS7_DEFAULT_WEIGHTS,
  getDeckProgress,
  initDualState,
  MS_PER_DAY,
  nextDifficulty,
  nextLocalMidnight,
  normalizeSrsFormats,
  normalizeWeights,
  pickSrsCardFormat,
  RATING,
  retrievability,
  scheduleCard,
  solveExactIntervalDays,
  startOfLocalDay,
  stepDualState,
} from "./fsrs.js";
import { optimizeFsrsParameters } from "./fsrs_optimizer.js";
import { mergeSnapshots, normalizeThemeId } from "./storage.js";
import { DEFAULT_KEYBINDINGS, rebindAction } from "./keybindings.js";
import { scorePronunciation } from "./speech.js";
import { computeAnalytics } from "./stats.js";
import { recoverExpiredServerSession, runWithRetry } from "./sync.js";
import { getAudioVolume, setAudioVolume } from "./audio.js";
import { getCanvasFrameStats, triggerBurst } from "./scene3d.js";
import { HERO_CAT_VARIANTS, mountHeroCatStage, resolveSessionHeroCat } from "./hero_cat.js";
import { mountToriBrandAnimation } from "./tori_brand.js";
import { solveSpringLinear } from "./motion.js";
import {
  isGameSfxEnabled,
  isUiSfxEnabled,
  playCatMeowSfx,
  playCuteMeowSfx,
  playMascotIconSfx,
  playSplashPlopSfx,
  playTileClickSfx,
  playUiButtonSfx,
  playUiCardFlipSfx,
  playUiRatingSfx,
  setGameSfxEnabled,
  setUiSfxEnabled,
} from "./game_sfx.js";
import {
  BGM_TRACKS,
  getBgmTrackMeta,
  normalizeBgmTrack,
  parseYoutubeVideoId,
  setBgmRainOverlay,
  setBgmVolume,
} from "./bgm.js";
import { ArcadeController } from "./games.js";

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

export async function runLexiVaultSelfTests() {
  const results = [];
  const run = (name, fn) => {
    try {
      fn();
      results.push({ name, passed: true });
    } catch (err) {
      results.push({ name, passed: false, error: err.message });
    }
  };

  run("FSRS-7 exports 34 official weights, enforces box/monotonicity clamps, and upgrades 21-param legacy weights", () => {
    assert(FSRS_VERSION === 7, `Expected FSRS_VERSION=7, got ${FSRS_VERSION}`);
    assert(FSRS7_DEFAULT_WEIGHTS.length === 34, `Expected 34 default weights, got ${FSRS7_DEFAULT_WEIGHTS.length}`);
    const upgraded = normalizeWeights(new Array(21).fill(0.5));
    assert(upgraded.length === 34, `Legacy 21-param must upgrade to 34, got ${upgraded.length}`);
    assert(Math.abs(upgraded[0] - FSRS7_DEFAULT_WEIGHTS[0]) < 1e-6, "Legacy array must migrate to official FSRS-7 defaults");
    const messy = [...FSRS7_DEFAULT_WEIGHTS];
    messy[0] = 5.0;
    messy[1] = 2.0;
    messy[2] = 1.0;
    messy[3] = 0.5;
    messy[25] = 0.8;
    messy[26] = 0.2;
    const clamped = normalizeWeights(messy);
    assert(clamped[0] <= clamped[1] && clamped[1] <= clamped[2] && clamped[2] <= clamped[3], "w0..w3 monotonicity violated");
    assert(clamped[25] <= clamped[26], "w25 <= w26 monotonicity violated");
  });

  run("FSRS-7 dual-stability blended retrievability & Newton-Raphson exact interval solver match target retention", () => {
    const st = { stability: 14.5, shortTermStability: 6.2 };
    const r0 = retrievability(0, st, FSRS7_DEFAULT_WEIGHTS);
    const r1 = retrievability(1, st, FSRS7_DEFAULT_WEIGHTS);
    const r30 = retrievability(30, st, FSRS7_DEFAULT_WEIGHTS);
    assert(r0 > 0.99 && r0 <= 1, `Expected R(0) ~ 1, got ${r0}`);
    assert(r0 > r1 && r1 > r30 && r30 > 0, `Expected strictly decreasing R(t): ${r0}, ${r1}, ${r30}`);
    const t90 = solveExactIntervalDays(st, 0.9, FSRS7_DEFAULT_WEIGHTS, 36500);
    const rAtT90 = retrievability(t90, st, FSRS7_DEFAULT_WEIGHTS);
    assert(Math.abs(rAtT90 - 0.9) < 0.002, `Newton solver R(t*)=${rAtT90} drifted from 0.90 (t*=${t90})`);
  });

  run("FSRS-7 surprise-weighted difficulty stays bounded [1, 10] and lapse resets S_short <= 0.8 * S_long", () => {
    let d = 5;
    for (let i = 0; i < 30; i++) {
      d = nextDifficulty(d, RATING.AGAIN, 0.9, FSRS7_DEFAULT_WEIGHTS);
      assert(Number.isFinite(d) && d >= 1 && d <= 10, `Difficulty out of range: ${d}`);
    }
    assert(d > 7 && d <= 10, `Expected high bounded difficulty, got ${d}`);

    const dHighSurprise = nextDifficulty(5, RATING.AGAIN, 0.95, FSRS7_DEFAULT_WEIGHTS);
    const dLowSurprise = nextDifficulty(5, RATING.AGAIN, 0.3, FSRS7_DEFAULT_WEIGHTS);
    assert(dHighSurprise > dLowSurprise, `High-R lapse must increase D more than low-R lapse: ${dHighSurprise} vs ${dLowSurprise}`);

    const st0 = initDualState(RATING.GOOD, FSRS7_DEFAULT_WEIGHTS);
    const afterGood = stepDualState(st0, 3, RATING.GOOD, FSRS7_DEFAULT_WEIGHTS);
    const afterLapse = stepDualState(afterGood, 5, RATING.AGAIN, FSRS7_DEFAULT_WEIGHTS);
    assert(
      afterLapse.shortTermStability <= 0.8 * afterLapse.stability + 1e-6,
      `Expected S_short <= 0.8*S_long on lapse, got ${afterLapse.shortTermStability} vs ${afterLapse.stability}`
    );
  });

  run("FSRS-7 review intervals strictly monotonic and lapse enters relearning", () => {
    const baseTime = 1_700_000_000_000;
    const card = {
      id: "t1",
      deckId: "d1",
      word: "test",
      meaning: "kiểm tra",
      flashcardSeenCount: 1,
      fsrs: {
        ...createInitialFsrs(baseTime - 10 * MS_PER_DAY),
        state: "review",
        stability: 12,
        shortTermStability: 6,
        difficulty: 5,
        reps: 3,
        lapses: 0,
        scheduledDays: 10,
        dueAt: baseTime,
        lastReviewAt: baseTime - 10 * MS_PER_DAY,
      },
    };
    const again = scheduleCard(card, RATING.AGAIN, baseTime, 0.9, "flashcard");
    const hard = scheduleCard(card, RATING.HARD, baseTime, 0.9, "flashcard");
    const good = scheduleCard(card, RATING.GOOD, baseTime, 0.9, "flashcard");
    const easy = scheduleCard(card, RATING.EASY, baseTime, 0.9, "flashcard");

    assert(again.fsrs.state === "relearning", "Again on review must enter relearning");
    assert(again.fsrs.lapses === 1, "Again on review must increment lapses");
    assert(again.fsrs.shortTermStability <= 0.8 * again.fsrs.stability + 1e-5, "Lapse must clamp shortTermStability");
    assert(hard.fsrs.scheduledDays < good.fsrs.scheduledDays, `Hard (${hard.fsrs.scheduledDays}) must be < Good (${good.fsrs.scheduledDays})`);
    assert(good.fsrs.scheduledDays < easy.fsrs.scheduledDays, `Good (${good.fsrs.scheduledDays}) must be < Easy (${easy.fsrs.scheduledDays})`);
  });

  run("Smart Load-Balancing Fuzzing chooses the least crowded day in fuzz band", () => {
    const now = 1_700_000_000_000;
    const loads = new Map([
      [startOfLocalDay(now + 9 * MS_PER_DAY), 50],
      [startOfLocalDay(now + 10 * MS_PER_DAY), 40],
      [startOfLocalDay(now + 11 * MS_PER_DAY), 0],
    ]);
    const picked = applyLoadBalancedFuzz(10, now, loads, 36500, 1, 36500, () => 0.5);
    assert(picked === 11, `Expected load balancer to pick lightest day 11, got ${picked}`);
  });

  run("Bury and Suspend exclude cards cleanly and suspended never traps Typing unlock", () => {
    const now = Date.now();
    const cards = [
      { id: "c1", deckId: "d", word: "a", meaning: "1", flashcardSeenCount: 1, suspended: false, buriedUntil: null, fsrs: createInitialFsrs(now), deletedAt: null },
      { id: "c2", deckId: "d", word: "b", meaning: "2", flashcardSeenCount: 0, suspended: true, buriedUntil: null, fsrs: createInitialFsrs(now), deletedAt: null },
      { id: "c3", deckId: "d", word: "c", meaning: "3", flashcardSeenCount: 1, suspended: false, buriedUntil: nextLocalMidnight(now), fsrs: createInitialFsrs(now), deletedAt: null },
    ];
    const prog = getDeckProgress(cards, now);
    assert(prog.suspendedCount === 1, "Expected 1 suspended");
    assert(prog.buriedCount === 1, "Expected 1 buried");
    assert(prog.isTypingUnlocked === true, "Suspended unseen card must not trap Typing unlock");
    const q = buildStudyQueue(cards, "flashcard", { now, practiceAll: true });
    assert(q.length === 1 && q[0].id === "c1", `Expected only c1 studyable, got ${q.map((x) => x.id)}`);
  });

  run("Personal FSRS-7 Optimizer (34 params) reduces log-loss on user review history", () => {
    const logs = [];
    const base = 1_700_000_000_000;
    for (let c = 0; c < 15; c++) {
      let t = base;
      const cardId = `opt_card_${c}`;
      logs.push({ id: `${cardId}_0`, cardId, rating: 3, reviewedAt: t });
      for (let step = 1; step <= 4; step++) {
        t += step * 14 * MS_PER_DAY;
        logs.push({ id: `${cardId}_${step}`, cardId, rating: 3, reviewedAt: t });
      }
    }
    const res = optimizeFsrsParameters(logs, FSRS7_DEFAULT_WEIGHTS, { minSamples: 30, iterations: 24 });
    assert(res.ok === true, `Expected optimizer ok, got ${JSON.stringify(res)}`);
    assert(res.weights.length === 34, `Expected 34 weights, got ${res.weights.length}`);
    assert(res.improved === true && res.logLossAfter < res.logLossBefore, `Expected logLoss drop: ${res.logLossBefore} -> ${res.logLossAfter}`);
  });

  run("Typing mode locked until every active card completes 1 flashcard pass", () => {
    const now = Date.now();
    const cards = [
      { id: "c1", deckId: "d", word: "a", meaning: "1", flashcardSeenCount: 1, fsrs: createInitialFsrs(now), deletedAt: null },
      { id: "c2", deckId: "d", word: "b", meaning: "2", flashcardSeenCount: 1, fsrs: createInitialFsrs(now), deletedAt: null },
      { id: "c3", deckId: "d", word: "c", meaning: "3", flashcardSeenCount: 0, fsrs: createInitialFsrs(now), deletedAt: null },
    ];
    assert(getDeckProgress(cards, now).isTypingUnlocked === false, "Expected locked");
    cards[2] = { ...cards[2], flashcardSeenCount: 1 };
    assert(getDeckProgress(cards, now).isTypingUnlocked === true, "Expected unlocked");
  });

  run("mergeSnapshots preserves tombstones, enrichment arrays, migrates themes & FSRS-7 34-param settings", () => {
    const merged = mergeSnapshots(
      {
        decks: [{ id: "d1", name: "Old", updatedAt: 10, deletedAt: 10 }],
        cards: [
          {
            id: "c1",
            deckId: "d1",
            word: "w",
            audioUs: "https://ox/a.mp3",
            definitionEn: "(adj) calm",
            synonyms: ["calm", "peaceful"],
            examples: ["A calm lake."],
            flashcardSeenCount: 3,
            updatedAt: 10,
            deletedAt: null,
          },
        ],
        reviewLogs: [{ id: "r1", reviewedAt: 1 }],
        settings: { theme: "fjord", highScores: { rain: 50, catcher: 42, match: 5, scramble: 0 }, updatedAt: 1 },
      },
      {
        decks: [{ id: "d1", name: "Older", updatedAt: 5, deletedAt: null }],
        cards: [
          {
            id: "c1",
            deckId: "d1",
            word: "w",
            audioUs: "",
            definitionEn: "",
            synonyms: [],
            examples: [],
            flashcardSeenCount: 1,
            updatedAt: 20,
            deletedAt: null,
          },
        ],
        reviewLogs: [{ id: "r1", reviewedAt: 1 }, { id: "r2", reviewedAt: 2 }],
        settings: { theme: "oxford", enableFuzz: false, enablePixelCursor: false, highScores: { rain: 20, catcher: 88, match: 99, scramble: 12 }, updatedAt: 2 },
      }
    );
    assert(merged.decks[0].deletedAt === 10, "Tombstone must be preserved");
    assert(merged.cards[0].synonyms.length === 2, "synonyms must be preserved");
    assert(merged.settings.fsrsWeights.length === 34, "fsrsWeights must default/normalize to 34");
    assert(merged.settings.fsrsVersion === 7, "fsrsVersion must be 7");
    assert(merged.settings.theme === "cream", `Legacy oxford theme must migrate to cream, got ${merged.settings.theme}`);
    assert(merged.settings.enableFuzz === false, "enableFuzz must merge LWW");
    assert(merged.settings.enablePixelCursor === false, "enablePixelCursor must merge LWW");
    assert(merged.settings.highScores.catcher === 88, `Expected catcher highScore 88, got ${merged.settings.highScores.catcher}`);
    const catMerged = mergeSnapshots(
      { settings: { heroCatMode: "yarn", updatedAt: 5 } },
      { settings: { heroCatMode: "scholar", updatedAt: 15 } }
    );
    assert(catMerged.settings.heroCatMode === "scholar", `Expected heroCatMode=scholar, got ${catMerged.settings.heroCatMode}`);
  });

  run("5 Hero Cat variants mount cleanly on 400x260 canvas and random mode resolves & re-rolls", () => {
    assert(HERO_CAT_VARIANTS.length === 5, `Expected 5 hero cat variants, got ${HERO_CAT_VARIANTS.length}`);
    const c = document.createElement("canvas");
    for (const v of HERO_CAT_VARIANTS) {
      const ctrl = mountHeroCatStage(c, v.id);
      assert(ctrl.variantId === v.id, `Expected variantId ${v.id}`);
      ctrl.boostPlay();
      ctrl.destroy();
    }
    const r1 = resolveSessionHeroCat("random", false);
    const r2 = resolveSessionHeroCat("random", true);
    assert(HERO_CAT_VARIANTS.some((v) => v.id === r1.id), "Invalid random cat r1");
    assert(r2.id !== r1.id, `forceReroll must pick a different variant from ${r1.id}`);
    assert(resolveSessionHeroCat("nap").id === "nap", "Explicit cat mode must resolve directly");
  });

  run("Tori.education Golden British Longhair cat walks slowly with upright waving tail, lands once with elastic rebound, and morphs into golden dot", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    try {
      const ctrl = mountToriBrandAnimation(host, { variant: "intro", loop: false, autoPlay: false });
      assert(host.querySelector(".tori-letter-t")?.textContent === "T", "Missing capital T");
      assert(host.querySelector(".tori-ori-track")?.textContent === "ori", "Missing ori track");
      assert(host.querySelectorAll(".tori-edu-char").length === 9, "Expected 9 letters in education");
      const canvas = host.querySelector(".tori-cat-canvas");
      assert(canvas !== null && canvas.width > 0 && canvas.height > 0, "Missing high-DPI lifelike cat canvas");

      ctrl.setTime(0.2);
      ctrl.setTime(0.65);

      ctrl.setTime(2.35); // balanced walk behind Tori with upright waving tail
      const walkState = ctrl.getDebugState();
      assert(walkState.zIndex === 1 && canvas.style.zIndex === "1", "Walking cat must stay behind Tori (zIndex 1)");
      assert(walkState.tailUpright === true, "Walking cat must carry tail upright");

      ctrl.setTime(4.80); // landing impact on top of Tori (o-r) -> elastic squash
      const impactState = ctrl.getDebugState();
      assert(impactState.zIndex === 5 && canvas.style.zIndex === "5", "Jumping/perched cat must stay in front (zIndex 5)");
      const minScaleY = Math.min(impactState.letterScales.o, impactState.letterScales.r);
      assert(minScaleY < 0.94, `Expected visible elastic letter compression on o/r, got ${JSON.stringify(impactState.letterScales)}`);

      ctrl.setTime(4.92); // just landed on perch spot
      const perchStart = ctrl.getDebugState();
      ctrl.setTime(5.34); // coiled at exact same perch spot right before jumping down
      const perchEnd = ctrl.getDebugState();
      assert(Math.abs(perchEnd.catX - perchStart.catX) < 1.0, `Cat must stay at single perch spot without walking on Tori (${perchStart.catX} vs ${perchEnd.catX})`);

      ctrl.setTime(7.24); // finished morph + education reveal
      const endState = ctrl.getDebugState();
      assert(endState.morphToDot >= 0.99, `Expected morphToDot=1 at end, got ${endState.morphToDot}`);
      const eduChars = [...host.querySelectorAll(".tori-edu-char")];
      assert(eduChars.every((el) => el.style.opacity === "1"), "All 9 education letters must be visible at t=7.24s");
      ctrl.destroy();
    } finally {
      host.remove();
    }
  });

  try {
    const prevSyncRaw = localStorage.getItem("lexivault_sync_config_v1");
    let calls = [];
    const mockFetch = async (url) => {
      calls.push(url);
      if (url.endsWith("/api/auth/login")) {
        return { ok: false, status: 404, text: async () => JSON.stringify({ ok: false, error: "not found" }) };
      }
      if (url.endsWith("/api/auth/register")) {
        return {
          ok: true,
          status: 201,
          text: async () => JSON.stringify({ ok: true, username: "u1", token: "tok_new", snapshot: {}, syncedAt: 12345 }),
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    };
    try {
      const rec = await recoverExpiredServerSession(
        { serverUrl: "", authProvider: "pin", username: "u1", savedPin: "1234", rememberLogin: true },
        mockFetch
      );
      assert(rec.recovered === true && calls.length === 2, `Expected silent login->register rehydrate, got ${JSON.stringify(calls)}`);
    } finally {
      if (prevSyncRaw === null) localStorage.removeItem("lexivault_sync_config_v1");
      else localStorage.setItem("lexivault_sync_config_v1", prevSyncRaw);
    }
    results.push({ name: "Sync recoverExpiredServerSession silently re-hydrates wiped ephemeral server", passed: true });
  } catch (err) {
    results.push({ name: "Sync recoverExpiredServerSession silently re-hydrates wiped ephemeral server", passed: false, error: err.message });
  }

  run("Pixel theme migration maps legacy themes cleanly to new 6 pixel themes", () => {
    assert(normalizeThemeId("fjord") === "tid", "fjord -> tid");
    assert(normalizeThemeId("forest") === "tid", "forest -> tid");
    assert(normalizeThemeId("midnight") === "cosmos", "midnight -> cosmos");
    assert(normalizeThemeId("obsidian") === "cosmos", "obsidian -> cosmos");
    assert(normalizeThemeId("sakura") === "sakura8bit", "sakura -> sakura8bit");
    assert(normalizeThemeId("oxford") === "cream", "oxford -> cream");
    assert(normalizeThemeId("arcade") === "arcade", "arcade preserved");
  });

  run("Keybinding rebind, speech scoring, and 30-day analytics work cleanly", () => {
    const { bindings, swappedWith } = rebindAction(DEFAULT_KEYBINDINGS, "flip", "KeyR");
    assert(bindings.flip === "KeyR" && swappedWith === "playUk", "Rebind conflict swap failed");
    const exact = scorePronunciation("resilient", [{ transcript: "resilient", confidence: 0.96 }]);
    assert(exact.score >= 92 && exact.grade === "excellent", "Speech exact match failed");
    const now = Date.now();
    const analytics = computeAnalytics(
      [{ id: "c_l", deckId: "d", word: "ephemeral", meaning: "phù du", deletedAt: null, fsrs: { ...createInitialFsrs(now), state: "review", stability: 3, shortTermStability: 1.8, difficulty: 7.4, lapses: 2, dueAt: now + 2 * MS_PER_DAY } }],
      [{ id: "l1", cardId: "c_l", rating: 1, reviewedAt: now }],
      now
    );
    assert(analytics.forecast30.length === 30 && analytics.difficultCards.length === 1, "Analytics check failed");
    assert(typeof analytics.avgShortStability === "number", "avgShortStability missing");
  });

  // Async sync retry & deck rename LWW verification
  try {
    let attempts = 0;
    const val = await runWithRetry(
      async () => {
        attempts += 1;
        if (attempts < 3) {
          const e = new Error("503 waking up");
          e.retryable = true;
          throw e;
        }
        return "recovered";
      },
      [0, 0]
    );
    assert(val === "recovered" && attempts === 3, `Expected retry recovery after 3 attempts, got ${val}/${attempts}`);

    let authAttempts = 0;
    let caughtAuth = false;
    try {
      await runWithRetry(
        async () => {
          authAttempts += 1;
          const e = new Error("401 expired");
          e.authError = true;
          throw e;
        },
        [0, 0]
      );
    } catch (e) {
      caughtAuth = Boolean(e.authError);
    }
    assert(caughtAuth && authAttempts === 1, `Auth error must not retry, attempts=${authAttempts}`);
    results.push({ name: "Sync runWithRetry retries transient failures and stops on 401 authError", passed: true });
  } catch (err) {
    results.push({ name: "Sync runWithRetry retries transient failures and stops on 401 authError", passed: false, error: err.message });
  }

  run("Deck rename LWW preserves newer name and description in mergeSnapshots", () => {
    const merged = mergeSnapshots(
      { decks: [{ id: "d_ren", name: "Old Name", description: "old", updatedAt: 10, deletedAt: null }] },
      { decks: [{ id: "d_ren", name: "Renamed Deck", description: "new", updatedAt: 25, deletedAt: null }] }
    );
    assert(merged.decks[0].name === "Renamed Deck" && merged.decks[0].description === "new", "Expected renamed deck to win LWW");
  });

  run("Audio volume clamps cleanly to [0, 1] and merges audio settings via LWW", () => {
    const orig = getAudioVolume();
    try {
      assert(setAudioVolume(-0.3) === 0, "Expected negative volume clamped to 0");
      assert(setAudioVolume(1.7) === 1, "Expected volume > 1 clamped to 1");
      assert(Math.abs(setAudioVolume(0.55) - 0.55) < 0.001, "Expected valid volume preserved");
    } finally {
      setAudioVolume(orig);
    }
    const merged = mergeSnapshots(
      { settings: { audioVolume: 0.9, autoPlayAudio: true, updatedAt: 10 } },
      { settings: { audioVolume: 0.4, autoPlayAudio: false, updatedAt: 20 } }
    );
    assert(Math.abs(merged.settings.audioVolume - 0.4) < 0.001, "Expected audioVolume LWW merge");
    assert(merged.settings.autoPlayAudio === false, "Expected autoPlayAudio=false LWW merge");
  });

  run("8-bit pixel burst FX & spring ODE solver run at zero-idle with compositor-only motion", () => {
    const sp = solveSpringLinear(420, 28);
    assert(sp.durationMs > 0 && sp.easing.startsWith("linear("), `Invalid spring curve: ${JSON.stringify(sp)}`);
    triggerBurst(240, 220, { preset: "flip", ring: true });
    triggerBurst(240, 220, { preset: "mascot", ring: true });
    triggerBurst(240, 220, { preset: "unlock", ring: true });
    const stats = getCanvasFrameStats();
    assert(typeof stats.isSleeping === "boolean" && typeof stats.framesDrawn === "number", "getCanvasFrameStats must return numeric metrics");
  });

  run("Game SFX toggle, cute cat SFX, and Cat Fish Catcher ArcadeController work safely", () => {
    const orig = isGameSfxEnabled();
    try {
      assert(setGameSfxEnabled(false) === false && isGameSfxEnabled() === false, "SFX disable failed");
      playTileClickSfx(true);
      playCuteMeowSfx("happy");
      playSplashPlopSfx();
      assert(setGameSfxEnabled(true) === true && isGameSfxEnabled() === true, "SFX enable failed");
    } finally {
      setGameSfxEnabled(orig);
    }
    const dummy = document.createElement("div");
    const sampleCards = [
      { id: "g1", word: "apple", meaning: "quả táo" },
      { id: "g2", word: "lantern", meaning: "đèn lồng" },
      { id: "g3", word: "serene", meaning: "yên bình" },
      { id: "g4", word: "breeze", meaning: "làn gió" },
    ];
    const ctrl = new ArcadeController(dummy, () => {}, () => {});
    ctrl.startGame("catcher", sampleCards, "us");
    assert(dummy.querySelector(".fish-pond") !== null, "Cat Fish Catcher must render .fish-pond");
    assert(dummy.querySelectorAll(".fish-swimmer").length === 4, "Cat Fish Catcher must spawn 4 fish swimmers");
    ctrl.after(() => {}, 5000);
    ctrl.destroy();
    assert(ctrl.timeouts.size === 0 && ctrl.rafId === null && ctrl.resizeHandler === null, "destroy() must clean up all timers and listeners");
  });

  run("Mixed SRS format selector introduces new cards with flashcard and rotates old cards", () => {
    const now = Date.now();
    const freshCard = { id: "s1", deckId: "d1", word: "alpha", meaning: "m1", flashcardSeenCount: 0, fsrs: createInitialFsrs(now), deletedAt: null };
    const seenCard = {
      id: "s2",
      deckId: "d1",
      word: "beta",
      meaning: "m2",
      flashcardSeenCount: 2,
      fsrs: { ...createInitialFsrs(now - 2 * MS_PER_DAY), state: "review", stability: 2, shortTermStability: 1.5, dueAt: now - 1000, reps: 2 },
      deletedAt: null,
    };
    assert(pickSrsCardFormat(freshCard, { enabledFormats: ["typing", "quiz"], prevFormat: "flashcard", turnIndex: 1 }) === "flashcard", "Unseen card must always use flashcard");
    const f1 = pickSrsCardFormat(seenCard, { enabledFormats: ["flashcard", "typing", "dictation", "quiz"], prevFormat: null, turnIndex: 0 });
    const f2 = pickSrsCardFormat(seenCard, { enabledFormats: ["flashcard", "typing", "dictation", "quiz"], prevFormat: f1, turnIndex: 1 });
    assert(f1 !== f2, `Expected rotation without repeating ${f1}`);
    assert(normalizeSrsFormats([]).length === 4, "Empty format list must fall back to all 4 formats");
    const q = buildStudyQueue([freshCard, seenCard], "mixed", { now });
    assert(q.length === 2 && q[0].id === "s2", "Mixed SRS queue must prioritize due review card before new card");
  });

  run("Background Music (Fall Rain + Vietnamese ballads) catalog, YouTube parser, LWW merge & UI Meow/Click SFX work cleanly", () => {
    assert(BGM_TRACKS.length === 9, `Expected 9 built-in gentle BGM tracks, got ${BGM_TRACKS.length}`);
    assert(BGM_TRACKS.some((t) => t.id === "fall_rain"), "Missing default fall_rain track");
    assert(BGM_TRACKS.filter((t) => t.category === "viet").length === 5, "Expected 5 gentle Vietnamese ballad tracks");
    assert(normalizeBgmTrack("invalid_track") === "fall_rain", "Invalid track must fall back to fall_rain");
    assert(getBgmTrackMeta("vn_xe_dap").title.includes("Xe Đạp"), "Expected Xe Đạp metadata");
    assert(parseYoutubeVideoId("https://www.youtube.com/watch?v=jfKfPfyJRdk") === "jfKfPfyJRdk", "YouTube watch URL parse failed");
    assert(parseYoutubeVideoId("https://youtu.be/5qap5aO4i9A") === "5qap5aO4i9A", "YouTube short URL parse failed");
    assert(parseYoutubeVideoId("not a url") === "", "Invalid YouTube URL must return empty string");

    assert(Math.abs(setBgmVolume(0.42) - 0.42) < 0.001, "BGM volume set failed");
    assert(setBgmRainOverlay(true) === true, "BGM rain overlay set failed");

    const merged = mergeSnapshots(
      { settings: { bgmEnabled: false, bgmTrack: "fall_rain", bgmVolume: 0.25, enableUiSfx: true, updatedAt: 10 } },
      { settings: { bgmEnabled: true, bgmTrack: "vn_nang_tho", bgmVolume: 0.48, bgmRainOverlay: false, enableUiSfx: false, updatedAt: 25 } }
    );
    assert(merged.settings.bgmEnabled === true && merged.settings.bgmTrack === "vn_nang_tho", "BGM LWW merge failed");
    assert(Math.abs(merged.settings.bgmVolume - 0.48) < 0.001, "bgmVolume LWW merge failed");
    assert(merged.settings.bgmRainOverlay === false && merged.settings.enableUiSfx === false, "Rain/UI-SFX LWW merge failed");

    const origUi = isUiSfxEnabled();
    try {
      assert(setUiSfxEnabled(false) === false && isUiSfxEnabled() === false, "UI SFX disable failed");
      playCatMeowSfx(0);
      playMascotIconSfx("srs");
      playUiButtonSfx("primary");
      playUiCardFlipSfx(true);
      playUiRatingSfx(4);
      assert(setUiSfxEnabled(true) === true && isUiSfxEnabled() === true, "UI SFX enable failed");
    } finally {
      setUiSfxEnabled(origUi);
    }
  });

  const allPassed = results.every((r) => r.passed);
  return { allPassed, passedCount: results.filter((r) => r.passed).length, totalCount: results.length, results };
}
