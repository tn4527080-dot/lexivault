/**
 * LexiVault Main Application Controller — TID Pixel Aesthetic + Official FSRS-7 (34 Params) + 120 FPS.
 * Connects FSRS-7 Dual-Stability SRS, Flashcard, Typing Recall, Dictation, 4-Choice Quiz,
 * Speech Pronunciation Studio, 30-Day Analytics + Leech Deck, Import Enrichment, Sync & Arcade.
 */

import {
  buildDueCountsByDay,
  buildStudyQueue,
  FSRS7_DEFAULT_WEIGHTS,
  getDeckProgress,
  isCardBuried,
  isCardSuspended,
  MS_PER_DAY,
  normalizeSteps,
  normalizeWeights,
  parseStepsInput,
  pickSrsCardFormat,
  previewRatings,
  RATING,
  scheduleCard,
  SRS_REVIEW_FORMATS,
  normalizeSrsFormats,
} from "./fsrs.js";
import {
  evaluateWeights,
  extractTrainingSequences,
  optimizeFsrsParameters,
} from "./fsrs_optimizer.js";
import {
  addCardsBatch,
  buryCardUntilTomorrow,
  createDeck,
  createOrUpdateLeechDeck,
  deleteCard,
  deleteDeck,
  exportBackupBlob,
  getCards,
  getDeckById,
  getDecks,
  getReviewLogs,
  getSettings,
  initStorage,
  normalizeThemeId,
  replaceWithSnapshot,
  restoreCardAndRemoveLog,
  saveCard,
  setOnMutation,
  toggleSuspendCard,
  uid,
  unburyDeckCards,
  updateDeck,
  updateSettings,
} from "./storage.js";
import {
  DEFAULT_KEYBINDINGS,
  emitKeybindingsChanged,
  formatKeyCode,
  isTypingTarget,
  KEYBINDING_LABELS,
  normalizeKeybindings,
  rebindAction,
} from "./keybindings.js";
import {
  getAudioVolume,
  playSampleVoice,
  playWordAudio,
  preloadCardAudio,
  setAudioVolume,
} from "./audio.js";
import {
  getCanvasFrameStats,
  initAmbient3DScene,
  refreshAmbientTheme,
  setPixelBurstsEnabled,
  triggerBurst,
} from "./scene3d.js";
import {
  HERO_CAT_VARIANTS,
  mountHeroCatStage,
  normalizeHeroCatMode,
  resolveSessionHeroCat,
} from "./hero_cat.js";
import { mountToriBrandAnimation, runIntroSplash } from "./tori_brand.js";
import {
  animateCardFollowThrough,
  animateDialogClose,
  animateDialogOpen,
  animateMascotHop,
  animateToastEnter,
  animateToastExit,
  initMotionTokens,
  runPageTransition,
  runThemeIrisTransition,
} from "./motion.js";
import {
  isUiSfxEnabled,
  playCatMeowSfx,
  playMascotIconSfx,
  playTileClickSfx,
  playUiButtonSfx,
  playUiCardFlipSfx,
  playUiModalSfx,
  playUiRatingSfx,
  playUiTabSfx,
  playUiToggleSfx,
  setUiSfxEnabled,
} from "./game_sfx.js";
import {
  BGM_TRACKS,
  getBgmState,
  initBgmFromSettings,
  onBgmStateChange,
  parseYoutubeVideoId,
  selectBgmTrack,
  setBgmRainOverlay,
  setBgmVolume,
  setBgmYoutubeUrl,
  setCustomBgmFile,
  startBgm,
  stopBgm,
  toggleBgm,
} from "./bgm.js";
import {
  enrichWordsBatched,
  guessColumnMapping,
  parseImportFile,
  parseRawTextToRows,
  SAMPLE_CSV_CONTENT,
  searchWordImages,
} from "./importer.js";
import {
  fetchServerHealth,
  loadSyncConfig,
  loginAccount,
  logoutAccount,
  onSyncStatus,
  registerAccount,
  saveGoogleClientIdToServer,
  saveSyncConfig,
  scheduleDebouncedSync,
  signInWithGoogle,
  syncNow,
} from "./sync.js";
import { ArcadeController } from "./games.js";
import { runLexiVaultSelfTests } from "./selftest.js";
import { icon } from "./icons.js";
import {
  isSpeechRecognitionSupported,
  listenAndEvaluate,
  stopActiveRecognition,
} from "./speech.js";
import { computeAnalytics } from "./stats.js";

const THEMES = [
  {
    id: "tid",
    name: "Sân Cỏ TID",
    themeColor: "#6a8042",
    swatch:
      "linear-gradient(90deg, rgba(255,255,255,0.25) 1px, transparent 1px), linear-gradient(rgba(255,255,255,0.25) 1px, transparent 1px), #6a8042",
  },
  {
    id: "sky8bit",
    name: "Bầu Trời 8-Bit",
    themeColor: "#2b8be6",
    swatch:
      "linear-gradient(90deg, rgba(255,255,255,0.26) 1px, transparent 1px), linear-gradient(rgba(255,255,255,0.26) 1px, transparent 1px), #2b8be6",
  },
  {
    id: "cream",
    name: "Vở Ô Ly Kem",
    themeColor: "#2f6f4e",
    swatch:
      "linear-gradient(90deg, rgba(164,118,60,0.24) 1px, transparent 1px), linear-gradient(rgba(164,118,60,0.24) 1px, transparent 1px), #fdf8ee",
  },
  {
    id: "sakura8bit",
    name: "Hoa Đào Pixel",
    themeColor: "#d9487d",
    swatch:
      "linear-gradient(90deg, rgba(255,255,255,0.26) 1px, transparent 1px), linear-gradient(rgba(255,255,255,0.26) 1px, transparent 1px), #d9487d",
  },
  {
    id: "cosmos",
    name: "Vũ Trụ Đêm",
    themeColor: "#1b2355",
    swatch:
      "linear-gradient(90deg, rgba(125,211,252,0.2) 1px, transparent 1px), linear-gradient(rgba(125,211,252,0.2) 1px, transparent 1px), #1b2355",
  },
  {
    id: "arcade",
    name: "Mực Đen CRT",
    themeColor: "#11131a",
    swatch:
      "linear-gradient(90deg, rgba(74,222,128,0.22) 1px, transparent 1px), linear-gradient(rgba(74,222,128,0.22) 1px, transparent 1px), #11131a",
  },
];

const MASCOT_QUOTES = {
  cat: [
    "Meow! Bấm mình xem 4 bước học!",
    "Học vài phút mỗi ngày nhé!",
    "Chơi cuộn len xong ôn bài nào!",
  ],
  srs: [
    "Ôn đúng lúc sắp quên!",
    "Mỗi ngày một chút là nhớ lâu!",
    "Sẵn sàng ôn tập nào!",
  ],
  decks: [
    "Lật 1 lượt mở khóa Điền từ!",
    "Chọn bộ từ yêu thích nhé!",
    "Học đều tay mỗi ngày!",
  ],
  import: [
    "Thả file .xlsx/.csv vào đây!",
    "Tự tìm phát âm & ảnh minh họa!",
    "Thêm nhanh vào bộ thẻ có sẵn!",
  ],
  stats: [
    "Xem tiến độ học của bạn!",
    "Dự báo lịch ôn 30 ngày tới!",
    "Gom từ hay quên ôn riêng nhé!",
  ],
  arcade: [
    "Chơi cùng mèo vàng nào!",
    "Câu cá vàng & vồ cuộn len!",
    "Vừa chơi vừa ôn cực vui!",
  ],
};
const mascotQuoteCursor = {};

const RATING_META = [
  { value: RATING.AGAIN, label: "Học lại", kbKey: "rateAgain" },
  { value: RATING.HARD, label: "Khó", kbKey: "rateHard" },
  { value: RATING.GOOD, label: "Tốt", kbKey: "rateGood" },
  { value: RATING.EASY, label: "Dễ", kbKey: "rateEasy" },
];

const FALLBACK_DISTRACTORS = [
  { word: "clarity", meaning: "sự rõ ràng, minh bạch" },
  { word: "momentum", meaning: "đà phát triển, động lực" },
  { word: "versatile", meaning: "linh hoạt, đa năng" },
  { word: "meticulous", meaning: "tỉ mỉ, cẩn trọng" },
  { word: "catalyst", meaning: "chất xúc tác, nhân tố thúc đẩy" },
  { word: "coherent", meaning: "mạch lạc, chặt chẽ" },
];

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function showToast(message, kind = "info") {
  const wrap = document.getElementById("toastContainer");
  const el = document.createElement("div");
  el.className = `toast ${kind === "error" ? "is-error" : kind === "success" ? "is-success" : ""}`;
  el.textContent = message;
  wrap.appendChild(el);
  animateToastEnter(el);
  setTimeout(async () => {
    await animateToastExit(el);
    el.remove();
  }, 3400);
}

let activeView = "decks";
let studySession = null;
let captureBindingAction = null;
let importRows = [];
let pendingImportTargetDeckId = "";
let arcade = null;
let lastNonZeroVolume = 0.9;
let modalSessionId = 0;
let settingsSyncSubtab = "google";
let studyCoachMsg = "Lật thẻ để kiểm tra trí nhớ nhé!";
let activeHeroCatCtrl = null;

const NAV_ORDER = { decks: 0, import: 1, stats: 2, arcade: 3 };
const VIEW_ELEMENT_IDS = {
  decks: "viewDecks",
  study: "viewStudy",
  import: "viewImport",
  stats: "viewStats",
  arcade: "viewArcade",
};

function prefersReducedMotion() {
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

function volumeIconName(vol) {
  if (vol <= 0) return "volumeX";
  if (vol < 0.5) return "volumeLow";
  return "volume";
}

function updateNavIndicator() {
  const nav = document.querySelector(".main-nav");
  const indicator = document.getElementById("navIndicator");
  if (!nav || !indicator) return;
  const activeBtn = nav.querySelector(".nav-btn.is-active");
  if (!activeBtn) {
    indicator.style.opacity = "0";
    return;
  }
  const navRect = nav.getBoundingClientRect();
  const btnRect = activeBtn.getBoundingClientRect();
  if (btnRect.width <= 0) return;
  indicator.style.opacity = "1";
  indicator.style.setProperty("--ind-x", `${btnRect.left - navRect.left}px`);
  indicator.style.setProperty("--ind-w", `${btnRect.width}px`);
}

function maybeAutoPlayCurrentCard() {
  if (!studySession || !studySession.queue.length) return;
  const vol = getAudioVolume();
  if (vol <= 0) return;
  const settings = getSettings();
  const accent = settings.audioAccent || "us";
  const card = studySession.queue[0];
  if (studySession.mode === "dictation") {
    playWordAudio(card, accent);
    return;
  }
  if (settings.autoPlayAudio === false) return;
  if (
    studySession.mode === "flashcard" ||
    studySession.mode === "pronounce" ||
    (studySession.mode === "quiz" && !studySession.quizReverse)
  ) {
    playWordAudio(card, accent);
  }
}

function burstFromElement(el, preset = "flip", ring = true) {
  if (prefersReducedMotion()) return;
  if (el && typeof el.getBoundingClientRect === "function") {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      triggerBurst(cx, cy, { preset, ring });
      return;
    }
  }
  triggerBurst(window.innerWidth / 2, window.innerHeight * 0.42, { preset, ring });
}

function animateCardExitThen(exitClass, callback) {
  if (!studySession) return;
  if (studySession.isTransitioning) return;
  const wrapper = document.getElementById("activeCardWrapper");
  if (!wrapper || prefersReducedMotion()) {
    callback();
    return;
  }
  studySession.isTransitioning = true;
  document.querySelectorAll(".card-stack-layer").forEach((el) => {
    el.classList.add("is-promoting");
  });
  wrapper.classList.remove("card-enter-next", "card-enter-undo");
  wrapper.classList.add(exitClass);
  setTimeout(() => {
    if (!studySession) return;
    studySession.isTransitioning = false;
    callback();
  }, 210);
}

function getFsrsOpts(applyFuzz = false) {
  const s = getSettings();
  const enableFuzz = applyFuzz && s.enableFuzz !== false;
  return {
    weights: normalizeWeights(s.fsrsWeights),
    learningSteps: s.learningSteps,
    relearningSteps: s.relearningSteps,
    maxInterval: s.maxInterval || 36500,
    enableFuzz,
    dueCountsByDay: enableFuzz ? buildDueCountsByDay(getCards()) : null,
  };
}

function applyTheme(themeId) {
  const valid = normalizeThemeId(themeId);
  document.documentElement.dataset.theme = valid;
  const themeObj = THEMES.find((t) => t.id === valid);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme && themeObj?.themeColor) {
    metaTheme.setAttribute("content", themeObj.themeColor);
  }
  refreshAmbientTheme();
}

function bindInteractiveMascots(rootEl) {
  if (!rootEl) return;
  rootEl.querySelectorAll(".mascot-actor[data-mascot]").forEach((btn) => {
    if (btn.dataset.mascotBound === "1") return;
    btn.dataset.mascotBound = "1";
    btn.addEventListener("click", () => {
      const kind = btn.dataset.mascot || "cat";
      const action = btn.dataset.mascotAction || "";
      const visual = btn.querySelector(".mascot-circle, .hero-cat-canvas, .mascot-sun-img") || btn;
      if (kind === "cat") {
        activeHeroCatCtrl?.boostPlay();
        playCatMeowSfx();
      } else {
        playMascotIconSfx(kind);
      }
      animateMascotHop(visual);
      burstFromElement(visual, "mascot", true);

      const quotes =
        kind === "cat"
          ? resolveSessionHeroCat(getSettings().heroCatMode).quotes
          : MASCOT_QUOTES[kind] || MASCOT_QUOTES.cat;
      const nextIdx = ((mascotQuoteCursor[kind] || 0) + 1) % quotes.length;
      mascotQuoteCursor[kind] = nextIdx;
      const bubble = btn.querySelector(".mascot-bubble");
      if (bubble) {
        bubble.textContent = quotes[nextIdx];
        btn.classList.add("is-talking");
        clearTimeout(btn._talkTimer);
        btn._talkTimer = setTimeout(() => btn.classList.remove("is-talking"), 2200);
      }

      if (action === "guide") {
        openQuickGuideModal();
      } else if (action === "srs") {
        const cards = getCards();
        if (cards.length > 0) startStudySession("__all__", "mixed", false);
        else showToast("Hãy tạo hoặc nhập từ vựng trước khi ôn SRS nhé!", "info");
      } else if (action === "decks") {
        const grid = document.getElementById("decksGrid");
        if (grid) grid.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
      } else if (action === "import") {
        switchView("import");
      } else if (action === "stats") {
        switchView("stats");
      } else if (action === "arcade") {
        switchView("arcade");
      }
    });
  });
}

function openQuickGuideModal() {
  openModal(`
    <div class="modal-head">
      <div class="row-inline" style="gap:10px">
        <img src="./img/mascots/mascot-cat-hero.webp" alt="Mèo vàng Torisfl" width="54" height="44" style="display:block;object-fit:contain;image-rendering:pixelated" />
        <div>
          <h2>4 bước học cùng mèo Torisfl</h2>
        </div>
      </div>
      <button type="button" class="btn btn-sm" id="closeModalBtn">Đóng</button>
    </div>

    <div class="guide-steps-grid">
      <div class="guide-step-card">
        <span class="guide-step-num">01</span>
        <strong>Nhập bộ từ</strong>
        <p style="margin:0;font-size:13px;color:var(--muted)">Kéo thả file <code>.xlsx/.csv</code> hoặc dán danh sách từ — tự thêm phát âm &amp; ảnh.</p>
      </div>
      <div class="guide-step-card">
        <span class="guide-step-num">02</span>
        <strong>Lật thẻ làm quen</strong>
        <p style="margin:0;font-size:13px;color:var(--muted)">Học hết 1 lượt Lật thẻ để mở khóa chế độ Điền từ.</p>
      </div>
      <div class="guide-step-card">
        <span class="guide-step-num">03</span>
        <strong>Ôn tập thông minh</strong>
        <p style="margin:0;font-size:13px;color:var(--muted)">Trộn Lật thẻ, Điền từ, Nghe chép và Trắc nghiệm đúng lúc bạn sắp quên.</p>
      </div>
      <div class="guide-step-card">
        <span class="guide-step-num">04</span>
        <strong>Chơi game ôn từ</strong>
        <p style="margin:0;font-size:13px;color:var(--muted)">Thư giãn với 3 trò chơi mèo vàng và gom từ hay quên để luyện kỹ hơn.</p>
      </div>
    </div>

    <div class="row-inline" style="justify-content:flex-end;margin-top:16px">
      <button type="button" class="btn btn-yellow" id="guideGoImportBtn">Nhập từ</button>
      <button type="button" class="btn btn-arcade" id="guideStartSrsBtn">▶ BẮT ĐẦU HỌC</button>
    </div>
  `);
  document.getElementById("closeModalBtn")?.addEventListener("click", closeModal);
  document.getElementById("guideGoImportBtn")?.addEventListener("click", () => {
    closeModal();
    switchView("import");
  });
  document.getElementById("guideStartSrsBtn")?.addEventListener("click", () => {
    closeModal();
    if (getCards().length > 0) startStudySession("__all__", "mixed", false);
    else switchView("import");
  });
}

function switchView(view) {
  const prevView = activeView;
  activeView = view;
  stopActiveRecognition();
  if (view !== "decks" && activeHeroCatCtrl) {
    activeHeroCatCtrl.destroy();
    activeHeroCatCtrl = null;
  }
  if (view !== "arcade" && arcade) {
    arcade.destroy();
  }

  const applyViewSwap = () => {
    Object.entries(VIEW_ELEMENT_IDS).forEach(([key, id]) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.remove("view-enter-right", "view-enter-left", "view-enter-zoom");
      el.hidden = key !== view;
    });

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.view === view);
    });

    if (view === "decks") renderDashboard();
    if (view === "import") refreshImportDeckDropdown();
    if (view === "stats") renderStatsView();
    if (view === "arcade") renderArcadeMenu();
    requestAnimationFrame(() => {
      updateNavIndicator();
    });
  };

  if (prevView === view) {
    applyViewSwap();
    return;
  }

  let direction = "zoom";
  if (prevView in NAV_ORDER && view in NAV_ORDER) {
    direction = NAV_ORDER[view] >= NAV_ORDER[prevView] ? "forward" : "back";
  }

  const nextEl = document.getElementById(VIEW_ELEMENT_IDS[view]);
  runPageTransition({
    direction,
    updateDom: applyViewSwap,
    nextViewEl: nextEl,
  });

  if (!prefersReducedMotion()) {
    const px = window.innerWidth / 2;
    const py = Math.min(window.innerHeight * 0.34, 300);
    triggerBurst(px, py, {
      preset: "page",
      ring: false,
    });
  }
}

/* ==================== DASHBOARD & BENTO STRIP ==================== */
function computeStreak(logs) {
  if (!logs.length) return 0;
  const days = new Set(
    logs.map((l) => {
      const d = new Date(l.reviewedAt);
      return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    })
  );
  let streak = 0;
  const cursor = new Date();
  const todayKey = `${cursor.getFullYear()}-${cursor.getMonth()}-${cursor.getDate()}`;
  if (!days.has(todayKey)) cursor.setDate(cursor.getDate() - 1);
  while (true) {
    const key = `${cursor.getFullYear()}-${cursor.getMonth()}-${cursor.getDate()}`;
    if (!days.has(key)) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function buildHeatmapCellsHtml(logs) {
  const countsByDay = new Map();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  for (const log of logs) {
    const d = new Date(log.reviewedAt);
    d.setHours(0, 0, 0, 0);
    const key = d.getTime();
    countsByDay.set(key, (countsByDay.get(key) || 0) + 1);
  }
  const cells = [];
  for (let i = 27; i >= 0; i--) {
    const dayTs = startOfToday.getTime() - i * MS_PER_DAY;
    const count = countsByDay.get(dayTs) || 0;
    const level = count === 0 ? 0 : count < 4 ? 1 : count < 10 ? 2 : count < 20 ? 3 : 4;
    const dateLabel = new Date(dayTs).toLocaleDateString("vi-VN");
    cells.push(`<span class="heat-cell" data-level="${level}" title="${dateLabel}: ${count} lượt ôn"></span>`);
  }
  return cells.join("");
}

function buildMaturityBarHtml(analytics) {
  const tot = Math.max(1, analytics.totalCards);
  const pct = (n) => ((n / tot) * 100).toFixed(1);
  return `
    <div class="maturity-stack" role="img" aria-label="Phân bổ từ vựng: ${analytics.newCount} mới, ${analytics.learningCount} đang học, ${analytics.youngReviewCount} đang ôn, ${analytics.masteredCount} đã thuộc vững">
      ${analytics.masteredCount ? `<div class="mat-seg mat-master" style="width:${pct(analytics.masteredCount)}%"></div>` : ""}
      ${analytics.youngReviewCount ? `<div class="mat-seg mat-young" style="width:${pct(analytics.youngReviewCount)}%"></div>` : ""}
      ${analytics.learningCount ? `<div class="mat-seg mat-learn" style="width:${pct(analytics.learningCount)}%"></div>` : ""}
      ${analytics.newCount ? `<div class="mat-seg mat-new" style="width:${pct(analytics.newCount)}%"></div>` : ""}
    </div>
    <div class="maturity-legend">
      <span class="legend-item"><span class="legend-dot mat-master"></span>Thuộc (${analytics.masteredCount})</span>
      <span class="legend-item"><span class="legend-dot mat-young"></span>Đang ôn (${analytics.youngReviewCount})</span>
      <span class="legend-item"><span class="legend-dot mat-learn"></span>Đang học (${analytics.learningCount})</span>
      <span class="legend-item"><span class="legend-dot mat-new"></span>Mới (${analytics.newCount})</span>
    </div>
  `;
}

function renderBentoDashboard(decks, allCards, logs) {
  const prog = getDeckProgress(allCards);
  const analytics = computeAnalytics(allCards, logs);
  const streak = computeStreak(logs);
  const hs = getSettings().highScores || { rain: 0, catcher: 0, match: 0, scramble: 0 };
  const bestGameScore = Math.max(hs.rain || 0, hs.catcher || 0, hs.scramble || 0);

  const heroHost = document.getElementById("tidHeroStage");
  if (heroHost) {
    if (activeHeroCatCtrl) {
      activeHeroCatCtrl.destroy();
      activeHeroCatCtrl = null;
    }
    const activeCat = resolveSessionHeroCat(getSettings().heroCatMode);
    heroHost.innerHTML = `
      <section class="tid-hero" aria-label="Trang chủ Torisfl">
        <span class="pixel-block-deco is-a" aria-hidden="true"></span>
        <span class="pixel-block-deco is-b" aria-hidden="true"></span>
        <div>
          <h1 class="tid-hero-title">
            Chinh phục<br />
            <span class="tid-hero-sweep">Từ vựng Tiếng Anh<span class="tid-cursor-blink" aria-hidden="true"></span></span>
          </h1>
          <p class="tid-hero-sub">Học nhẹ nhàng, nhớ bền lâu.</p>
          <div class="tid-hero-actions">
            <button type="button" class="btn btn-arcade" id="heroStartSrsBtn" ${prog.total === 0 ? "disabled" : ""}>
              ▶ BẮT ĐẦU HỌC (${prog.dueTotal})
            </button>
            <button type="button" class="btn btn-yellow" id="heroOpenGuideBtn">
              4 bước học <span class="tid-hero-cta-arrow" aria-hidden="true">→</span>
            </button>
          </div>
        </div>

        <div class="tid-hero-mascot-col">
          <button
            type="button"
            class="mascot-actor mascot-cat-btn"
            data-mascot="cat"
            data-mascot-action="guide"
            aria-label="${escapeHtml(activeCat.name)} — Xem 4 bước học"
          >
            <span class="mascot-bubble">${escapeHtml(activeCat.quotes[0])}</span>
            <canvas
              id="heroCatCanvas"
              class="hero-cat-canvas"
              width="400"
              height="260"
            ></canvas>
          </button>
        </div>
      </section>
    `;
    const heroCatCanvas = heroHost.querySelector("#heroCatCanvas");
    if (heroCatCanvas) {
      activeHeroCatCtrl = mountHeroCatStage(heroCatCanvas, activeCat.id);
    }
    heroHost.querySelector("#heroStartSrsBtn")?.addEventListener("click", () => {
      if (prog.total > 0) startStudySession("__all__", "mixed", false);
    });
    heroHost.querySelector("#heroOpenGuideBtn")?.addEventListener("click", openQuickGuideModal);
  }

  const skillHost = document.getElementById("tidSkillStrip");
  if (skillHost) {
    skillHost.innerHTML = `
      <div class="tid-skill-strip" role="navigation" aria-label="Lối tắt các mục">
        <button type="button" class="tid-skill-item mascot-actor" data-mascot="srs" data-mascot-action="srs">
          <span class="mascot-bubble">Ôn đúng lúc sắp quên!</span>
          <span class="mascot-circle is-blue">
            <img src="./img/mascots/mascot-srs.webp" alt="Ôn tập" width="96" height="96" decoding="async" />
          </span>
          <span class="tid-skill-title">Ôn tập</span>
          <span class="tid-skill-meta">${prog.dueTotal} cần ôn</span>
        </button>

        <button type="button" class="tid-skill-item mascot-actor" data-mascot="decks" data-mascot-action="decks">
          <span class="mascot-bubble">Lật 1 lượt mở Điền từ!</span>
          <span class="mascot-circle is-green">
            <img src="./img/mascots/mascot-decks.webp" alt="Bộ thẻ" width="96" height="96" decoding="async" />
          </span>
          <span class="tid-skill-title">Bộ thẻ</span>
          <span class="tid-skill-meta">${decks.length} bộ · ${prog.total} từ</span>
        </button>

        <button type="button" class="tid-skill-item mascot-actor" data-mascot="import" data-mascot-action="import">
          <span class="mascot-bubble">Thả file vào đây nhé!</span>
          <span class="mascot-circle is-pink">
            <img src="./img/mascots/mascot-import.webp" alt="Nhập từ" width="96" height="96" decoding="async" />
          </span>
          <span class="tid-skill-title">Nhập từ</span>
          <span class="tid-skill-meta">.xlsx / .csv</span>
        </button>

        <button type="button" class="tid-skill-item mascot-actor" data-mascot="stats" data-mascot-action="stats">
          <span class="mascot-bubble">Xem tiến độ của bạn!</span>
          <span class="mascot-circle is-purple">
            <img src="./img/mascots/mascot-stats.webp" alt="Thống kê" width="96" height="96" decoding="async" />
          </span>
          <span class="tid-skill-title">Thống kê</span>
          <span class="tid-skill-meta">${analytics.trueRetention}% nhớ</span>
        </button>

        <button type="button" class="tid-skill-item mascot-actor" data-mascot="arcade" data-mascot-action="arcade">
          <span class="mascot-bubble">Chơi cùng mèo vàng nào!</span>
          <span class="mascot-circle is-gold">
            <img src="./img/mascots/mascot-arcade.webp" alt="Trò chơi" width="96" height="96" decoding="async" />
          </span>
          <span class="tid-skill-title">Trò chơi</span>
          <span class="tid-skill-meta">Kỷ lục ${bestGameScore}</span>
        </button>
      </div>
    `;
  }

  document.getElementById("statsStrip").innerHTML = `
    <div class="bento-tile is-navy stagger-in" style="--stagger-i:0">
      <div class="bento-hero-top">
        <div>
          <div class="stat-label">${icon("target", 15)} Hôm nay</div>
          <div class="stat-value" style="margin-top:4px">${prog.dueTotal} <span style="font-family:var(--font-sans);font-size:15px;font-weight:600;opacity:0.78">/ ${prog.total}</span></div>
        </div>
        <button type="button" class="btn btn-yellow btn-sm" id="heroQuickStudyBtn" ${prog.total === 0 ? "disabled" : ""}>
          ${icon("sparkles", 14)} Học ngay
        </button>
      </div>
      ${buildMaturityBarHtml(analytics)}
    </div>

    <div class="bento-tile is-sky stagger-in" style="--stagger-i:1">
      <div class="stat-label">${icon("checkCircle", 15)} Tỉ lệ nhớ</div>
      <div class="stat-value">${analytics.trueRetention}%</div>
      <div class="stat-label">${analytics.totalReviews} lượt ôn</div>
    </div>

    <div class="bento-tile is-pink stagger-in" style="--stagger-i:2">
      <div class="stat-label">${icon("flame", 15)} Chuỗi ngày</div>
      <div class="stat-value">${streak} <span style="font-family:var(--font-sans);font-size:15px;font-weight:700">ngày</span></div>
      <div class="stat-label">${analytics.difficultCards.length} từ hay quên</div>
    </div>

    <div class="bento-tile is-yellow stagger-in" style="--stagger-i:3">
      <div class="stat-label">${icon("chart", 15)} 28 ngày qua</div>
      <div class="heatmap-grid">${buildHeatmapCellsHtml(logs)}</div>
    </div>
  `;

  document.getElementById("heroQuickStudyBtn")?.addEventListener("click", () => {
    if (prog.total > 0) startStudySession("__all__", "mixed", false);
  });
  bindInteractiveMascots(document.getElementById("viewDecks"));
}

function renderDashboard() {
  const decks = getDecks();
  const allCards = getCards();
  const logs = getReviewLogs();
  renderBentoDashboard(decks, allCards, logs);

  const grid = document.getElementById("decksGrid");
  if (!decks.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">Chưa có bộ từ nào. Hãy bấm <strong>Tạo bộ</strong> hoặc <strong>Nhập file</strong> để bắt đầu.</div>`;
    return;
  }

  grid.innerHTML = decks
    .map((deck, deckIdx) => {
      const cards = allCards.filter((c) => c.deckId === deck.id);
      const p = getDeckProgress(cards);
      const pct = p.total > 0 ? Math.round((p.seenOnce / p.total) * 100) : 0;
      const lockTitle = `Hoàn thành 1 lượt Flashcard của bộ từ này (${p.seenOnce}/${p.total} từ) để mở khóa`;
      const noCards = p.total === 0;
      return `
        <article class="deck-card stagger-in" style="--stagger-i:${Math.min(deckIdx, 7)}" data-deck-id="${escapeHtml(deck.id)}">
          <div class="deck-card-top">
            <div>
              <h2 class="deck-title">${escapeHtml(deck.name)}</h2>
              ${deck.description ? `<p class="deck-desc">${escapeHtml(deck.description)}</p>` : ""}
            </div>
            <span class="source-badge">${p.total} từ</span>
          </div>

          <div class="deck-counts">
            <span class="count-chip is-new">Mới <strong>${p.newCount}</strong></span>
            <span class="count-chip is-learn">Đang học <strong>${p.learningCount}</strong></span>
            <span class="count-chip is-due">Cần ôn <strong>${p.dueReviewCount}</strong></span>
            ${p.buriedCount > 0 ? `<span class="count-chip">Hoãn <strong>${p.buriedCount}</strong></span>` : ""}
            ${p.suspendedCount > 0 ? `<span class="count-chip">Ẩn <strong>${p.suspendedCount}</strong></span>` : ""}
          </div>

          <div class="unlock-bar">
            <div class="unlock-label">
              <span class="row-inline" style="gap:5px">${icon(p.isTypingUnlocked ? "unlock" : "lock", 13)} Flashcard: ${p.seenOnce}/${p.total}</span>
              <span class="${p.isTypingUnlocked ? "is-unlocked" : ""}">${p.isTypingUnlocked ? "Đã mở" : "Chưa mở"}</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill ${p.isTypingUnlocked ? "is-complete" : ""}" style="width:${pct}%"></div>
            </div>
          </div>

          <div class="deck-actions">
            ${
              p.seenOnce > 0
                ? `<button type="button" class="btn btn-primary" data-start-mixed="${escapeHtml(deck.id)}" ${noCards ? "disabled" : ""}>
                    ${icon("sparkles", 15)} Ôn tập
                  </button>`
                : `<button type="button" class="btn btn-primary" data-start-flash="${escapeHtml(deck.id)}" ${noCards ? "disabled" : ""}>
                    ${icon("cards", 15)} Học thẻ
                  </button>`
            }
            <button type="button" class="btn ${p.isTypingUnlocked ? "btn-yellow" : ""}" data-start-typing="${escapeHtml(deck.id)}" ${!p.isTypingUnlocked ? `disabled title="${escapeHtml(lockTitle)}"` : ""}>
              ${icon(p.isTypingUnlocked ? "penLine" : "lock", 15)} Điền từ
            </button>
          </div>

          <div class="deck-mode-strip ${p.seenOnce > 0 ? "is-four" : ""}" aria-label="Chế độ luyện tập">
            ${
              p.seenOnce > 0
                ? `<button type="button" class="mode-pill-btn" data-start-flash="${escapeHtml(deck.id)}" ${noCards ? "disabled" : ""}>
                    ${icon("cards", 14)} Lật thẻ
                  </button>`
                : ""
            }
            <button type="button" class="mode-pill-btn" data-start-dictation="${escapeHtml(deck.id)}" ${noCards ? "disabled" : ""}>
              ${icon("headphones", 14)} Nghe chép
            </button>
            <button type="button" class="mode-pill-btn" data-start-quiz="${escapeHtml(deck.id)}" ${noCards ? "disabled" : ""}>
              ${icon("listChecks", 14)} Trắc nghiệm
            </button>
            <button type="button" class="mode-pill-btn" data-start-pronounce="${escapeHtml(deck.id)}" ${noCards ? "disabled" : ""}>
              ${icon("mic", 14)} Luyện nói
            </button>
          </div>

          <div class="deck-footer-actions">
            <div class="row-inline" style="gap:10px">
              <button type="button" class="link-btn" data-manage-deck="${escapeHtml(deck.id)}">${icon("bookOpen", 14)} Quản lý</button>
              <button type="button" class="link-btn" data-import-deck="${escapeHtml(deck.id)}">${icon("upload", 13)} Thêm file</button>
              <button type="button" class="link-btn" data-rename-deck="${escapeHtml(deck.id)}">${icon("penLine", 13)} Đổi tên</button>
              ${p.buriedCount > 0 ? `<button type="button" class="link-btn" data-unbury-deck="${escapeHtml(deck.id)}">${icon("refresh", 13)} Bỏ hoãn (${p.buriedCount})</button>` : ""}
            </div>
            <button type="button" class="link-btn is-danger" data-delete-deck="${escapeHtml(deck.id)}">${icon("trash", 14)} Xóa</button>
          </div>
        </article>
      `;
    })
    .join("");

  grid.querySelectorAll("[data-start-mixed]").forEach((btn) => {
    btn.addEventListener("click", () => startStudySession(btn.dataset.startMixed, "mixed"));
  });
  grid.querySelectorAll("[data-start-flash]").forEach((btn) => {
    btn.addEventListener("click", () => startStudySession(btn.dataset.startFlash, "flashcard"));
  });
  grid.querySelectorAll("[data-start-typing]").forEach((btn) => {
    btn.addEventListener("click", () => startStudySession(btn.dataset.startTyping, "typing"));
  });
  grid.querySelectorAll("[data-start-dictation]").forEach((btn) => {
    btn.addEventListener("click", () => startStudySession(btn.dataset.startDictation, "dictation", true));
  });
  grid.querySelectorAll("[data-start-quiz]").forEach((btn) => {
    btn.addEventListener("click", () => startStudySession(btn.dataset.startQuiz, "quiz", true));
  });
  grid.querySelectorAll("[data-start-pronounce]").forEach((btn) => {
    btn.addEventListener("click", () => startStudySession(btn.dataset.startPronounce, "pronounce", true));
  });
  grid.querySelectorAll("[data-manage-deck]").forEach((btn) => {
    btn.addEventListener("click", () => openManageDeckModal(btn.dataset.manageDeck));
  });
  grid.querySelectorAll("[data-import-deck]").forEach((btn) => {
    btn.addEventListener("click", () => openImportForDeck(btn.dataset.importDeck));
  });
  grid.querySelectorAll("[data-rename-deck]").forEach((btn) => {
    btn.addEventListener("click", () => openRenameDeckModal(btn.dataset.renameDeck, false));
  });
  grid.querySelectorAll("[data-unbury-deck]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const count = unburyDeckCards(btn.dataset.unburyDeck);
      renderDashboard();
      showToast(`Đã đưa ${count} thẻ hoãn quay lại hôm nay.`, "success");
    });
  });
  grid.querySelectorAll("[data-delete-deck]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const deck = getDeckById(btn.dataset.deleteDeck);
      if (!deck) return;
      if (confirm(`Xóa bộ từ "${deck.name}" và toàn bộ thẻ bên trong?`)) {
        deleteDeck(deck.id);
        renderDashboard();
        showToast("Đã xóa bộ từ.", "info");
      }
    });
  });
}

/* ==================== ANALYTICS / STATS VIEW ==================== */
function renderStatsView() {
  const root = document.getElementById("statsViewRoot");
  const allCards = getCards();
  const logs = getReviewLogs();
  const analytics = computeAnalytics(allCards, logs);
  const streak = computeStreak(logs);
  const maxBar = Math.max(1, ...analytics.forecast30.map((b) => b.dueCount));

  const barsHtml = analytics.forecast30
    .map((bucket) => {
      const heightPct = bucket.dueCount === 0 ? 4 : Math.max(14, Math.round((bucket.dueCount / maxBar) * 100));
      return `
        <div
          class="f-bar-col"
          tabindex="0"
          role="listitem"
          aria-label="${escapeHtml(bucket.label)} (${escapeHtml(bucket.shortDate)}): ${bucket.dueCount} thẻ cần ôn"
        >
          <span class="f-bar-tooltip">${escapeHtml(bucket.label)} (${escapeHtml(bucket.shortDate)}): ${bucket.dueCount} thẻ</span>
          <span class="f-bar-count">${bucket.dueCount > 0 ? bucket.dueCount : ""}</span>
          <div class="f-bar ${bucket.dueCount === 0 ? "is-zero" : ""} ${bucket.dayOffset === 0 ? "is-today" : ""}" style="height:${heightPct}%"></div>
        </div>
      `;
    })
    .join("");

  const day10 = analytics.forecast30[9]?.shortDate || "+10d";
  const day20 = analytics.forecast30[19]?.shortDate || "+20d";
  const day30 = analytics.forecast30[29]?.shortDate || "+30d";

  const s = getSettings();
  const isPersonalized = Boolean(s.fsrsOptimizedAt);

  root.innerHTML = `
    <div class="tid-page-banner is-purple">
      <div class="tid-banner-copy">
        <h1 class="tid-banner-title">Thống kê học tập</h1>
      </div>
      <button type="button" class="mascot-actor is-banner-mascot" data-mascot="stats" aria-label="Mèo thống kê Torisfl">
        <span class="mascot-bubble">Xem tiến độ của bạn!</span>
        <span class="mascot-circle is-purple">
          <img src="./img/mascots/mascot-stats.webp" alt="Mèo thống kê Torisfl" width="96" height="96" decoding="async" />
        </span>
      </button>
    </div>

    <div class="stats-bento">
      <div class="bento-tile is-sky">
        <div class="stat-label">${icon("checkCircle", 15)} Tỉ lệ nhớ</div>
        <div class="stat-value">${analytics.trueRetention}%</div>
        <div class="stat-label">${analytics.totalReviews} lượt</div>
      </div>
      <div class="bento-tile is-navy">
        <div class="stat-label">${icon("sparkles", 15)} Thuộc vững</div>
        <div class="stat-value">${analytics.masteredCount}</div>
        <div class="stat-label">Đã nhớ chắc</div>
      </div>
      <div class="bento-tile is-yellow">
        <div class="stat-label">${icon("chart", 15)} 30 ngày tới</div>
        <div class="stat-value">${analytics.forecastTotal30}</div>
        <div class="stat-label">${analytics.newCount} thẻ mới</div>
      </div>
      <div class="bento-tile is-pink">
        <div class="stat-label">${icon("flame", 15)} Chuỗi ngày</div>
        <div class="stat-value">${streak}</div>
        <div class="stat-label">ngày liên tiếp</div>
      </div>
    </div>

    <div class="chart-card">
      <div class="chart-head">
        <h2>Phân bổ từ vựng</h2>
        <div class="row-inline">
          <span class="count-chip">Mục tiêu <strong>${Math.round((s.desiredRetention || 0.9) * 100)}%</strong></span>
          ${analytics.suspendedCount ? `<span class="count-chip">Ẩn <strong>${analytics.suspendedCount}</strong></span>` : ""}
          ${analytics.buriedCount ? `<span class="count-chip">Hoãn <strong>${analytics.buriedCount}</strong></span>` : ""}
        </div>
      </div>
      ${buildMaturityBarHtml(analytics)}
    </div>

    <div class="chart-card">
      <div class="chart-head">
        <h2>Dự báo 30 ngày</h2>
        <span class="source-badge">Hôm nay: ${analytics.forecast30[0].dueCount}</span>
      </div>
      <div class="forecast-bars" role="list" aria-label="Biểu đồ cột dự báo thẻ đến hạn trong 30 ngày tới">
        ${barsHtml}
      </div>
      <div class="forecast-axis">
        <span>Hôm nay (${escapeHtml(analytics.forecast30[0].shortDate)})</span>
        <span>+10 ngày (${escapeHtml(day10)})</span>
        <span>+20 ngày (${escapeHtml(day20)})</span>
        <span>+30 ngày (${escapeHtml(day30)})</span>
      </div>
    </div>

    <div class="chart-card">
      <div class="chart-head">
        <h2>Từ hay quên</h2>
        <button type="button" class="btn btn-primary" id="createLeechDeckBtn" ${!analytics.difficultCards.length ? "disabled" : ""}>
          ${icon("sparkles", 15)} Gom thành bộ (${analytics.difficultCards.length})
        </button>
      </div>

      ${
        analytics.difficultCards.length
          ? `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Từ</th>
                    <th>Nghĩa</th>
                    <th>Lần quên</th>
                    <th>Độ khó</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  ${analytics.difficultCards
                    .slice(0, 25)
                    .map(
                      (item) => `
                    <tr>
                      <td>
                        <strong>${escapeHtml(item.card.word)}</strong>
                        ${item.card.ipa ? `<div class="ipa" style="font-size:12px">${escapeHtml(item.card.ipa)}</div>` : ""}
                      </td>
                      <td>${escapeHtml(item.card.meaning)}</td>
                      <td><span class="count-chip" style="color:var(--rating-again)">Quên ${item.lapses} • Học lại ${item.againCount}</span></td>
                      <td><span class="ipa" style="font-size:13px">${item.difficulty > 0 ? item.difficulty + "/10" : "—"}</span></td>
                      <td style="text-align:right">
                        <button type="button" class="btn btn-sm" data-stats-audio="${escapeHtml(item.card.id)}" aria-label="Nghe phát âm ${escapeHtml(item.card.word)}">
                          ${icon("volume", 14)} Nghe
                        </button>
                      </td>
                    </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>`
          : `<div class="empty-state">Chưa có từ hay quên.</div>`
      }
    </div>
  `;

  root.querySelectorAll("[data-stats-audio]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const c = allCards.find((x) => x.id === btn.dataset.statsAudio);
      if (c) playWordAudio(c, getSettings().audioAccent || "us");
    });
  });

  root.querySelector("#openFsrsFromStatsBtn")?.addEventListener("click", () => {
    openSettingsModal("fsrs");
  });

  root.querySelector("#createLeechDeckBtn")?.addEventListener("click", () => {
    const res = createOrUpdateLeechDeck(analytics.difficultCards);
    if (res.addedCount > 0) {
      showToast(`Đã gom ${res.addedCount} từ hay quên vào bộ "${res.deck.name}" (${res.totalCount} từ).`, "success");
    } else {
      showToast(`Bộ "${res.deck.name}" đã có đầy đủ ${res.totalCount} từ hay quên hiện tại.`, "info");
    }
    switchView("decks");
  });
  bindInteractiveMascots(root);
}

/* ==================== STUDY SESSIONS (5 MODES) ==================== */
function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildQuizOptions(card, deckId, reverseDirection) {
  const deckPool = getCards(deckId).filter((c) => c.id !== card.id);
  const otherPool = getCards().filter((c) => c.id !== card.id && c.deckId !== deckId);
  const candidates = [...shuffle(deckPool), ...shuffle(otherPool), ...shuffle(FALLBACK_DISTRACTORS)];

  const answerText = reverseDirection ? card.word : card.meaning;
  const seen = new Set([answerText.trim().toLowerCase()]);
  const distractors = [];

  for (const cand of candidates) {
    const label = reverseDirection ? cand.word : cand.meaning;
    const key = String(label || "").trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    distractors.push({ text: label, isCorrect: false });
    if (distractors.length === 3) break;
  }

  return shuffle([{ text: answerText, isCorrect: true }, ...distractors]);
}

function startStudySession(deckId, mode, practiceAll = false) {
  const isAll = deckId === "__all__";
  const deck = isAll ? { id: "__all__", name: "Tất cả bộ từ" } : getDeckById(deckId);
  if (!deck) return;
  const cards = isAll ? getCards() : getCards(deckId);
  const settings = getSettings();

  let queue;
  if (mode === "mixed" || mode === "flashcard" || mode === "typing" || mode === "dictation" || mode === "quiz") {
    try {
      queue = buildStudyQueue(cards, mode, {
        dailyNewLimit: settings.dailyNewLimit || 30,
        practiceAll,
        weights: settings.fsrsWeights,
      });
    } catch (err) {
      showToast(err.message, "error");
      return;
    }
  } else {
    queue = shuffle(cards.filter((c) => !isCardSuspended(c) && !isCardBuried(c)));
  }

  const initialFormat =
    mode === "mixed" && queue.length
      ? pickSrsCardFormat(queue[0], {
          enabledFormats: settings.srsReviewFormats,
          prevFormat: null,
          turnIndex: 0,
        })
      : mode === "mixed"
        ? "flashcard"
        : mode;

  stopActiveRecognition();
  studyCoachMsg = "Lật thẻ hoặc trả lời để mèo vàng nhắc lịch ôn giúp bạn nhé!";
  studySession = {
    deckId,
    deckName: deck.name,
    sessionMode: mode, // 'mixed' | 'flashcard' | 'typing' | 'dictation' | 'quiz' | 'pronounce'
    mode: initialFormat,
    turnIndex: 0,
    lastCardFormat: null,
    queue,
    flipped: false,
    practiceAll,
    reviewedCount: 0,
    correctCount: 0,
    history: [],
    unlockedJustNow: false,
    // Typing & Dictation state
    typingChecked: false,
    typingInputValue: "",
    typingCorrect: false,
    typingHintLevel: 0,
    dictationShowMeaning: false,
    suggestedRating: RATING.GOOD,
    // Quiz state
    quizReverse: false,
    quizOptions: [],
    quizSelectedIdx: -1,
    // Speech state
    speechListening: false,
    speechInterim: "",
    speechResult: null,
    speechError: "",
    // Motion state
    cardEnterAnim: "next",
    isTransitioning: false,
  };

  if (studySession.mode === "quiz" && queue.length) {
    studySession.quizOptions = buildQuizOptions(queue[0], queue[0].deckId, false);
  }

  switchView("study");
  renderStudyView();

  // Auto-play audio on entry (respects autoPlayAudio setting & volume; Dictation always auto-plays)
  maybeAutoPlayCurrentCard();
}

function maskWordInExample(example, word) {
  if (!example || !word) return "";
  const escaped = word.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return example.replace(new RegExp(escaped, "gi"), "_______");
}

function buildHintText(word, level) {
  const chars = word.trim().split("");
  if (level <= 0) return "";
  return chars
    .map((ch, idx) => {
      if (ch === " " || ch === "-" || ch === "'") return ch;
      if (idx < level) return ch;
      if (level >= 2 && idx === chars.length - 1) return ch;
      return "_";
    })
    .join(" ");
}

function buildCharDiffHtml(attempt, target) {
  const a = attempt.trim();
  const t = target.trim();
  const maxLen = Math.max(a.length, t.length);
  let out = "";
  for (let i = 0; i < maxLen; i++) {
    const ca = a[i];
    const ct = t[i];
    if (ca == null) out += `<span class="diff-miss">${escapeHtml(ct)}</span>`;
    else if (ct == null) out += `<span class="diff-bad">${escapeHtml(ca)}</span>`;
    else if (ca.toLowerCase() === ct.toLowerCase()) out += `<span class="diff-ok">${escapeHtml(ct)}</span>`;
    else out += `<span class="diff-bad">${escapeHtml(ca)}</span>`;
  }
  return out;
}

function buildRichDetailsHtml(card) {
  const examples = Array.isArray(card.examples) && card.examples.length
    ? card.examples
    : card.example
      ? [card.example]
      : [];
  const synonyms = Array.isArray(card.synonyms) ? card.synonyms : [];
  const hasAny = card.definitionEn || synonyms.length || examples.length;
  if (!hasAny) return "";
  return `
    <div class="rich-detail-block">
      ${card.definitionEn ? `<p class="def-en-text">${escapeHtml(card.definitionEn)}</p>` : ""}
      ${
        synonyms.length
          ? `<div class="synonym-list">
              <span class="synonym-label">Đồng nghĩa:</span>
              ${synonyms.map((s) => `<span class="synonym-chip">${escapeHtml(s)}</span>`).join("")}
            </div>`
          : ""
      }
      ${
        examples.length
          ? `<ul class="examples-list">
              ${examples.slice(0, 3).map((ex) => `<li>"${escapeHtml(ex)}"</li>`).join("")}
            </ul>`
          : ""
      }
    </div>
  `;
}

function buildSpeechFeedbackHtml() {
  if (!studySession) return "";
  if (studySession.speechListening) {
    return `<div class="speech-result"><span>Đang lắng nghe... ${studySession.speechInterim ? `<em>"${escapeHtml(studySession.speechInterim)}"</em>` : "hãy đọc rõ từ tiếng Anh vào micro"}</span><span class="speech-score-badge">MIC</span></div>`;
  }
  if (studySession.speechError) {
    return `<div class="speech-result is-retry"><span>${escapeHtml(studySession.speechError)}</span></div>`;
  }
  if (studySession.speechResult) {
    const r = studySession.speechResult;
    return `
      <div class="speech-result is-${r.grade}">
        <div>
          <strong>${escapeHtml(r.label)}</strong>
          ${r.heard ? `<div style="font-size:12.5px;color:var(--muted)">Nghe được: "${escapeHtml(r.heard)}"</div>` : ""}
        </div>
        <span class="speech-score-badge">${r.score}%</span>
      </div>
    `;
  }
  return "";
}

function updateFlashcardSpeechUIInPlace() {
  if (!studySession || studySession.mode !== "flashcard") return false;
  const cardEl = document.getElementById("activeFlashcard");
  if (!cardEl) return false;
  const fbFront = document.getElementById("speechFeedbackFront");
  const fbBack = document.getElementById("speechFeedbackBack");
  const html = buildSpeechFeedbackHtml();
  if (fbFront) fbFront.innerHTML = !studySession.flipped ? html : "";
  if (fbBack) fbBack.innerHTML = studySession.flipped ? html : "";

  const kb = normalizeKeybindings(getSettings().keybindings);
  for (const suf of ["Front", "Back"]) {
    const btn = document.getElementById(`micBtn${suf}`);
    if (!btn) continue;
    btn.classList.toggle("is-listening", studySession.speechListening);
    btn.innerHTML = `${icon(studySession.speechListening ? "micOff" : "mic", 14)} ${studySession.speechListening ? "Dừng mic" : "Luyện nói"} <span class="kbd">${formatKeyCode(kb.pronounce)}</span>`;
  }
  return true;
}

function rerenderStudyPreservingFlip() {
  if (!updateFlashcardSpeechUIInPlace()) {
    renderStudyView();
  }
}

async function triggerPronunciationCheck() {
  if (!studySession || !studySession.queue.length || studySession.isTransitioning) return;
  if (studySession.speechListening) {
    stopActiveRecognition();
    studySession.speechListening = false;
    rerenderStudyPreservingFlip();
    return;
  }
  const card = studySession.queue[0];
  studySession.speechListening = true;
  studySession.speechInterim = "";
  studySession.speechResult = null;
  studySession.speechError = "";
  rerenderStudyPreservingFlip();

  try {
    const res = await listenAndEvaluate(card.word, getSettings().audioAccent || "us", {
      onInterim: (text) => {
        if (!studySession) return;
        studySession.speechInterim = text;
        rerenderStudyPreservingFlip();
      },
    });
    if (!studySession) return;
    studySession.speechListening = false;
    studySession.speechResult = res;
    rerenderStudyPreservingFlip();
  } catch (err) {
    if (!studySession) return;
    studySession.speechListening = false;
    studySession.speechError = err.message || "Không thể chấm phát âm lúc này.";
    rerenderStudyPreservingFlip();
  }
}

const MODE_LABELS = {
  mixed: "Ôn tập",
  flashcard: "Lật thẻ",
  typing: "Điền từ",
  dictation: "Nghe chép",
  quiz: "Trắc nghiệm",
  pronounce: "Luyện nói",
};

const SRS_FORMAT_META = [
  { id: "flashcard", label: "Lật thẻ", ico: "cards" },
  { id: "typing", label: "Điền từ", ico: "penLine" },
  { id: "dictation", label: "Nghe chép", ico: "headphones" },
  { id: "quiz", label: "Trắc nghiệm", ico: "listChecks" },
];

function renderStudyView() {
  const container = document.getElementById("studyContainer");
  if (!studySession) {
    switchView("decks");
    return;
  }
  const kb = normalizeKeybindings(getSettings().keybindings);
  const accent = getSettings().audioAccent || "us";
  const deckCards = studySession.deckId === "__all__" ? getCards() : getCards(studySession.deckId);
  const deckProg = getDeckProgress(deckCards);
  const enabledSrsFormats = normalizeSrsFormats(getSettings().srsReviewFormats);

  const unlockBanner = studySession.unlockedJustNow
    ? `
      <div class="unlock-banner">
        <strong>Đã mở khóa Điền từ cho "${escapeHtml(studySession.deckName)}"!</strong>
        <button type="button" class="btn btn-primary btn-sm" id="jumpTypingBtn">Điền từ ngay</button>
      </div>
    `
    : "";

  const currentVol = Math.round(getAudioVolume() * 100);
  const autoPlayOn = getSettings().autoPlayAudio !== false;
  const srsMixBarHtml =
    studySession.sessionMode === "mixed" && studySession.queue.length
      ? `
        <div class="srs-mix-bar" role="group" aria-label="Hình thức ôn tập SRS">
          <span class="srs-mix-label">Trộn từ cũ:</span>
          <div class="srs-mix-chips">
            ${SRS_FORMAT_META.map((fm) => {
              const on = enabledSrsFormats.includes(fm.id);
              return `<button type="button" class="srs-mix-chip ${on ? "is-on" : ""}" data-srs-fmt="${fm.id}" aria-pressed="${on}">
                ${icon(fm.ico, 13)} ${fm.label}
              </button>`;
            }).join("")}
          </div>
        </div>
      `
      : "";

  const studyAudioBarHtml = studySession.queue.length
    ? `
      <div class="study-audio-toolbar">
        <button
          type="button"
          class="toggle-pill ${autoPlayOn ? "is-on" : ""}"
          id="studyAutoPlayToggle"
          aria-pressed="${autoPlayOn}"
          title="${studySession.mode === "dictation" ? "Nghe chép luôn tự đọc" : "Tự phát âm khi sang từ mới"}"
        >
          ${icon(autoPlayOn ? "zap" : "volumeX", 14)}
          <span>Tự đọc: <strong>${autoPlayOn ? "Bật" : "Tắt"}</strong></span>
        </button>

        <div class="volume-inline-group">
          <button
            type="button"
            class="volume-mute-btn"
            id="studyMuteBtn"
            aria-label="${currentVol === 0 ? "Bật âm" : "Tắt âm"}"
            title="${currentVol === 0 ? "Bật âm" : "Tắt âm"}"
          >
            ${icon(volumeIconName(currentVol / 100), 15)}
          </button>
          <input
            type="range"
            id="studyVolumeRange"
            class="volume-slider-inline"
            min="0"
            max="100"
            step="5"
            value="${currentVol}"
            aria-label="Âm lượng"
          />
          <span class="volume-pct-badge" id="studyVolumePct">${currentVol}%</span>
        </div>
      </div>
    `
    : "";

  const studyCoachHtml = studySession.queue.length
    ? `
      <div class="study-coach-strip">
        <button type="button" class="mascot-actor" data-mascot="srs" aria-label="Mèo đồng hành Torisfl">
          <span class="mascot-circle is-blue">
            <img src="./img/mascots/mascot-srs.webp" alt="Mèo đồng hành Torisfl" width="48" height="48" decoding="async" />
          </span>
        </button>
        <div class="study-coach-msg" id="studyCoachMsg">${escapeHtml(studyCoachMsg)}</div>
      </div>
    `
    : "";

  const headerHtml = `
    <div class="study-topbar">
      <div class="study-meta">
        <span class="study-deck-name">${escapeHtml(studySession.deckName)}</span>
        <span class="pos-badge">${escapeHtml(MODE_LABELS[studySession.mode] || studySession.mode)}</span>
        <span>Còn: <strong>${studySession.queue.length}</strong></span>
      </div>
      <div class="row-inline">
        ${
          studySession.queue.length
            ? `<button type="button" class="btn btn-sm" id="studyBuryBtn" title="Hoãn đến ngày mai">
                ${icon("calendarPause", 14)} Hoãn <span class="kbd">${formatKeyCode(kb.bury)}</span>
              </button>
              <button type="button" class="btn btn-sm" id="studySuspendBtn" title="Tạm ẩn thẻ">
                ${icon("eyeOff", 14)} Ẩn <span class="kbd">${formatKeyCode(kb.suspend)}</span>
              </button>`
            : ""
        }
        ${
          studySession.mode !== "pronounce"
            ? `<button type="button" class="btn btn-sm" id="studyUndoBtn" ${!studySession.history.length ? "disabled" : ""}>
                ${icon("undo", 14)} Hoàn tác <span class="kbd">${formatKeyCode(kb.undo)}</span>
              </button>`
            : ""
        }
        <button type="button" class="btn btn-sm" id="studyExitBtn">
          ${icon("x", 14)} Thoát <span class="kbd">${formatKeyCode(kb.exitSession)}</span>
        </button>
      </div>
    </div>
    ${srsMixBarHtml}
    ${studyAudioBarHtml}
    ${studyCoachHtml}
    ${unlockBanner}
  `;

  if (!studySession.queue.length) {
    const canPracticeTyping = studySession.deckId !== "__all__" && deckProg.isTypingUnlocked && deckProg.total > 0;
    const quizSummary =
      studySession.sessionMode === "quiz" && studySession.reviewedCount > 0
        ? ` Đúng <strong>${studySession.correctCount}/${studySession.reviewedCount}</strong>.`
        : "";
    container.innerHTML = `
      ${headerHtml}
      <div class="complete-card">
        <h2 class="page-title">${studySession.reviewedCount > 0 ? "Hoàn thành!" : "Chưa có thẻ đến hạn"}</h2>
        <p class="page-sub">
          ${studySession.reviewedCount} lượt đã ôn.${quizSummary} Flashcard: <strong>${deckProg.seenOnce}/${deckProg.total}</strong>.
        </p>
        <div class="row-inline" style="justify-content:center">
          <button type="button" class="btn btn-primary" id="practiceReplayBtn">${icon("refresh", 15)} Ôn lại toàn bộ</button>
          ${canPracticeTyping ? `<button type="button" class="btn" id="practiceAllTypingBtn">${icon("penLine", 15)} Điền từ</button>` : ""}
          <button type="button" class="btn" id="doneBackDecksBtn">Về bàn học</button>
        </div>
      </div>
    `;
    bindStudyChrome();
    container.querySelector("#practiceAllTypingBtn")?.addEventListener("click", () => {
      startStudySession(studySession.deckId, "typing", true);
    });
    container.querySelector("#practiceReplayBtn")?.addEventListener("click", () => {
      startStudySession(studySession.deckId, studySession.sessionMode, true);
    });
    container.querySelector("#doneBackDecksBtn")?.addEventListener("click", () => {
      studySession = null;
      switchView("decks");
    });
    return;
  }

  const card = studySession.queue[0];
  const nextCard = studySession.queue[1];
  preloadCardAudio(card, accent);
  if (nextCard) preloadCardAudio(nextCard, accent);

  const previews = previewRatings(
    card,
    Date.now(),
    getSettings().desiredRetention || 0.9,
    studySession.mode,
    getFsrsOpts(false)
  );

  const audioBarHtml = (suffix = "") => `
    <div class="audio-controls">
      <button type="button" class="btn btn-sm" id="playUkBtn${suffix}">${icon("volume", 14)} UK <span class="kbd">${formatKeyCode(kb.playUk)}</span></button>
      <button type="button" class="btn btn-sm" id="playUsBtn${suffix}">${icon("volume", 14)} US <span class="kbd">${formatKeyCode(kb.playUs)}</span></button>
      <button type="button" class="btn btn-sm" id="playSlowBtn${suffix}" title="Phát chậm 0.75x">${icon("turtle", 14)} 0.75x <span class="kbd">${formatKeyCode(kb.slowAudio)}</span></button>
      <button type="button" class="btn btn-sm mic-btn ${studySession.speechListening ? "is-listening" : ""}" id="micBtn${suffix}" title="Đọc từ vào Micro để chấm phát âm">
        ${icon(studySession.speechListening ? "micOff" : "mic", 14)} ${studySession.speechListening ? "Dừng mic" : "Luyện nói"} <span class="kbd">${formatKeyCode(kb.pronounce)}</span>
      </button>
    </div>
  `;

  const enterAnimClass =
    studySession.cardEnterAnim === "undo"
      ? "card-enter-undo"
      : studySession.cardEnterAnim === "next"
        ? "card-enter-next"
        : "";
  studySession.cardEnterAnim = "";

  const stackLayersHtml = `
    ${studySession.queue.length > 2 ? `<div class="card-stack-layer is-back-2" aria-hidden="true"></div>` : ""}
    ${studySession.queue.length > 1 ? `<div class="card-stack-layer is-back-1" aria-hidden="true"></div>` : ""}
  `;

  if (studySession.mode === "flashcard") {
    container.innerHTML = `
      ${headerHtml}
      <div class="card-stage">
        ${stackLayersHtml}
        <div class="active-card-wrapper ${enterAnimClass}" id="activeCardWrapper">
          <div class="flashcard ${studySession.flipped ? "is-flipped" : ""}" id="activeFlashcard" role="button" tabindex="0" aria-label="Nhấn để lật thẻ">
            <div class="card-face card-front">
              <div class="card-badge-row">
                ${card.pos ? `<span class="pos-badge">${escapeHtml(card.pos)}</span>` : ""}
                ${card.audioSource ? `<span class="source-badge">${escapeHtml(card.audioSource)}</span>` : ""}
                <span class="source-badge">${card.flashcardSeenCount > 0 ? `Đã xem ${card.flashcardSeenCount} lần` : "Mới"}</span>
              </div>
              <h2 class="headword">${escapeHtml(card.word)}</h2>
              ${card.ipa ? `<div class="ipa">${escapeHtml(card.ipa)}</div>` : ""}
              ${audioBarHtml("Front")}
              <div id="speechFeedbackFront" style="width:100%;display:flex;justify-content:center">${!studySession.flipped ? buildSpeechFeedbackHtml() : ""}</div>
              <span class="flip-hint">Chạm hoặc <span class="kbd">${formatKeyCode(kb.flip)}</span></span>
            </div>

            <div class="card-face card-back">
              <div class="card-badge-row">
                <span class="source-badge" style="font-family:var(--font-display);font-size:15px;color:var(--ink)">${escapeHtml(card.word)}</span>
                ${card.ipa ? `<span class="ipa" style="font-size:13px">${escapeHtml(card.ipa)}</span>` : ""}
                ${card.pos ? `<span class="pos-badge">${escapeHtml(card.pos)}</span>` : ""}
                <button type="button" class="link-btn" id="flashcardPickImageBtn" title="Chọn lại hình ảnh phù hợp cho từ này" style="font-size:12px">
                  ${icon("image", 13)} ${card.imageUrl ? "Đổi ảnh" : "Thêm ảnh"}
                </button>
              </div>
              ${card.imageUrl ? `<div class="card-image-wrap"><img src="${escapeHtml(card.imageUrl)}" alt="${escapeHtml(card.word)}" referrerpolicy="no-referrer" onerror="this.parentElement.remove()" /></div>` : ""}
              <p class="meaning-vi">${escapeHtml(card.meaning)}</p>
              ${buildRichDetailsHtml(card)}
              ${audioBarHtml("Back")}
              <div id="speechFeedbackBack" style="width:100%;display:flex;justify-content:center">${studySession.flipped ? buildSpeechFeedbackHtml() : ""}</div>
            </div>
          </div>
        </div>
      </div>

      <div id="studyFlashcardFooter">
        ${buildFlashcardFooterHtml(previews, kb)}
      </div>
    `;

    bindStudyChrome();
    container.querySelector("#activeFlashcard").addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      toggleFlip();
    });
    container.querySelector("#flashcardPickImageBtn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      openImagePickerModal(card.id, (updatedCard) => {
        if (studySession && studySession.queue[0]?.id === updatedCard.id) {
          studySession.queue[0] = updatedCard;
          renderStudyView();
        }
        closeModal();
      });
    });
    bindAudioAndMicButtons(container, card, ["Front", "Back"]);
    bindFlashcardFooterButtons();
  } else if (studySession.mode === "typing" || studySession.mode === "dictation") {
    const isDictation = studySession.mode === "dictation";
    const maskedExample = maskWordInExample(card.example, card.word);
    const hintText = buildHintText(card.word, studySession.typingHintLevel);

    container.innerHTML = `
      ${headerHtml}
      <div class="typing-card ${enterAnimClass}" id="activeCardWrapper">
        <div class="card-badge-row">
          ${card.pos ? `<span class="pos-badge">${escapeHtml(card.pos)}</span>` : ""}
          <span class="source-badge">${isDictation ? "Nghe phát âm rồi gõ lại" : "Điền từ Tiếng Anh"}</span>
        </div>

          ${
            isDictation
              ? `<div class="dictation-emblem">${icon("headphones", 30)}</div>
                 <div class="audio-controls">
                   <button type="button" class="btn btn-primary" id="playUsBtnMain">${icon("volume", 16)} US <span class="kbd kbd-on-primary">${formatKeyCode(kb.playUs)}</span></button>
                   <button type="button" class="btn" id="playUkBtnMain">${icon("volume", 15)} UK <span class="kbd">${formatKeyCode(kb.playUk)}</span></button>
                   <button type="button" class="btn btn-soft" id="playSlowBtnMain">${icon("turtle", 15)} 0.75x <span class="kbd">${formatKeyCode(kb.slowAudio)}</span></button>
                 </div>
                 ${
                   studySession.dictationShowMeaning || studySession.typingChecked
                     ? `<p class="meaning-vi" style="font-size:21px">${escapeHtml(card.meaning)}</p>`
                     : `<button type="button" class="link-btn" id="toggleDictMeaningBtn">Xem nghĩa</button>`
                 }`
              : `${card.imageUrl ? `<div class="card-image-wrap"><img src="${escapeHtml(card.imageUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.parentElement.remove()" /></div>` : ""}
                 <h2 class="meaning-vi">${escapeHtml(card.meaning)}</h2>
                 ${maskedExample ? `<p class="example-line">"${escapeHtml(maskedExample)}"</p>` : ""}`
          }

          ${hintText ? `<div class="hint-box">${escapeHtml(hintText)}</div>` : ""}

          <form id="typingForm" class="typing-form" autocomplete="off">
            <input
              id="typingAnswerInput"
              class="typing-input"
              type="text"
              placeholder="${isDictation ? "Gõ từ vừa nghe..." : "Gõ từ tiếng Anh..."}"
              value="${escapeHtml(studySession.typingInputValue)}"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              ${studySession.typingChecked ? "readonly" : ""}
            />
            ${studySession.typingChecked ? "" : `<button type="submit" class="btn btn-primary">Kiểm tra</button>`}
          </form>

          ${
            !studySession.typingChecked
              ? `<div class="row-inline">
                  <button type="button" class="btn btn-sm" id="typingHintBtn">Gợi ý <span class="kbd">${formatKeyCode(kb.hint)}</span></button>
                  <button type="button" class="btn btn-sm" id="typingRevealBtn">Đáp án <span class="kbd">${formatKeyCode(kb.revealAnswer)}</span></button>
                </div>`
              : `<div class="typing-feedback ${studySession.typingCorrect ? "is-correct" : "is-wrong"}">
                  <strong>${studySession.typingCorrect ? "Chính xác!" : "Chưa đúng"}</strong>
                  <div class="diff-chars">${
                    studySession.typingCorrect
                      ? escapeHtml(card.word)
                      : buildCharDiffHtml(studySession.typingInputValue, card.word)
                  }</div>
                  <div style="font-size:14.5px"><strong>${escapeHtml(card.word)}</strong> ${card.ipa ? `<span class="ipa">${escapeHtml(card.ipa)}</span>` : ""}</div>
                  <div style="margin-top:10px">${audioBarHtml("Post")}</div>
                </div>
                ${buildSpeechFeedbackHtml()}
                ${buildRichDetailsHtml(card)}`
          }
        </div>

        ${
          studySession.typingChecked
            ? `<div class="rating-bar">
                ${RATING_META.map(
                  (r) => `
                  <button type="button" class="rate-btn ${studySession.suggestedRating === r.value ? "is-recommended" : ""}" data-rating="${r.value}">
                    <span class="rate-interval">${escapeHtml(previews[r.value].label)}</span>
                    <span class="rate-label">${r.label}</span>
                    <span class="kbd">${formatKeyCode(kb[r.kbKey])}</span>
                  </button>`
                ).join("")}
              </div>
              <p class="page-sub" style="text-align:center;margin:10px auto 0"><span class="kbd">Enter</span> xác nhận • <span class="kbd">${formatKeyCode(kb.rateAgain)}</span>–<span class="kbd">${formatKeyCode(kb.rateEasy)}</span> đánh giá</p>`
            : ""
        }
    `;

    bindStudyChrome();
    bindAudioAndMicButtons(container, card, isDictation ? ["Main", "Post"] : ["Post"]);
    container.querySelector("#toggleDictMeaningBtn")?.addEventListener("click", () => {
      studySession.dictationShowMeaning = true;
      renderStudyView();
    });
    const input = container.querySelector("#typingAnswerInput");
    const form = container.querySelector("#typingForm");
    if (!studySession.typingChecked) setTimeout(() => input?.focus(), 20);
    input?.addEventListener("input", () => {
      studySession.typingInputValue = input.value;
    });
    input?.addEventListener("keydown", (e) => {
      if (e.code === kb.hint && !studySession.typingChecked) {
        e.preventDefault();
        triggerTypingHint();
      } else if (e.code === kb.revealAnswer && !studySession.typingChecked) {
        e.preventDefault();
        revealTypingAnswer();
      }
    });
    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!studySession.typingChecked) checkTypingAnswer(input?.value || "");
    });
    container.querySelector("#typingHintBtn")?.addEventListener("click", triggerTypingHint);
    container.querySelector("#typingRevealBtn")?.addEventListener("click", revealTypingAnswer);
    container.querySelectorAll("[data-rating]").forEach((btn) => {
      btn.addEventListener("click", () => rateCurrentCard(Number(btn.dataset.rating)));
    });
  } else if (studySession.mode === "quiz") {
    const answered = studySession.quizSelectedIdx >= 0;
    const rev = studySession.quizReverse;
    container.innerHTML = `
      ${headerHtml}
      <div class="typing-card ${enterAnimClass}" id="activeCardWrapper">
        <div class="card-badge-row">
          ${card.pos ? `<span class="pos-badge">${escapeHtml(card.pos)}</span>` : ""}
          <button type="button" class="btn btn-sm" id="toggleQuizDirBtn">
            Đổi chiều: ${rev ? "Việt → Anh" : "Anh → Việt"}
          </button>
          <span class="source-badge">Đúng: ${studySession.correctCount}/${studySession.reviewedCount}</span>
        </div>

        ${
          rev
            ? `<h2 class="meaning-vi">${escapeHtml(card.meaning)}</h2>`
            : `<h2 class="headword">${escapeHtml(card.word)}</h2>
               ${card.ipa ? `<div class="ipa">${escapeHtml(card.ipa)}</div>` : ""}
               <div class="audio-controls">
                 <button type="button" class="btn btn-sm" id="playUsBtnQuiz">${icon("volume", 14)} Nghe US <span class="kbd">${formatKeyCode(kb.playUs)}</span></button>
                 <button type="button" class="btn btn-sm" id="playUkBtnQuiz">${icon("volume", 14)} UK <span class="kbd">${formatKeyCode(kb.playUk)}</span></button>
               </div>`
        }

        <div class="quiz-options">
          ${studySession.quizOptions
            .map((opt, idx) => {
              let cls = "";
              if (answered) {
                if (opt.isCorrect) cls = "is-correct";
                else if (idx === studySession.quizSelectedIdx) cls = "is-wrong";
              }
              return `
                <button type="button" class="quiz-opt-btn ${cls}" data-quiz-opt="${idx}" ${answered ? "disabled" : ""}>
                  <span class="kbd">${idx + 1}</span>
                  <span>${escapeHtml(opt.text)}</span>
                </button>`;
            })
            .join("")}
        </div>

        ${
          answered
            ? `${buildRichDetailsHtml(card)}`
            : `<p class="page-sub" style="margin:0">Phím <span class="kbd">1</span>–<span class="kbd">4</span></p>`
        }
      </div>
      ${
        answered
          ? `<div class="rating-bar rating-bar-enter">
              ${RATING_META.map(
                (r) => `
                <button type="button" class="rate-btn ${studySession.suggestedRating === r.value ? "is-recommended" : ""}" data-rating="${r.value}">
                  <span class="rate-interval">${escapeHtml(previews[r.value].label)}</span>
                  <span class="rate-label">${r.label}</span>
                  <span class="kbd">${formatKeyCode(kb[r.kbKey])}</span>
                </button>`
              ).join("")}
            </div>
            <p class="page-sub" style="text-align:center;margin:10px auto 0"><span class="kbd">Enter</span> xác nhận • <span class="kbd">${formatKeyCode(kb.rateAgain)}</span>–<span class="kbd">${formatKeyCode(kb.rateEasy)}</span> đánh giá</p>`
          : ""
      }
    `;

    bindStudyChrome();
    bindAudioAndMicButtons(container, card, ["Quiz"]);
    container.querySelector("#toggleQuizDirBtn")?.addEventListener("click", () => {
      if (answered) return;
      studySession.quizReverse = !studySession.quizReverse;
      studySession.quizOptions = buildQuizOptions(card, card.deckId, studySession.quizReverse);
      renderStudyView();
    });
    container.querySelectorAll("[data-quiz-opt]").forEach((btn) => {
      btn.addEventListener("click", () => selectQuizOption(Number(btn.dataset.quizOpt)));
    });
    container.querySelectorAll("[data-rating]").forEach((btn) => {
      btn.addEventListener("click", () => rateCurrentCard(Number(btn.dataset.rating)));
    });
  } else if (studySession.mode === "pronounce") {
    const supported = isSpeechRecognitionSupported();
    container.innerHTML = `
      ${headerHtml}
      <div class="typing-card ${enterAnimClass}" id="activeCardWrapper">
        <div class="card-badge-row">
          ${card.pos ? `<span class="pos-badge">${escapeHtml(card.pos)}</span>` : ""}
          <span class="source-badge">Phòng luyện phát âm Micro</span>
        </div>
        <h2 class="headword">${escapeHtml(card.word)}</h2>
        ${card.ipa ? `<div class="ipa">${escapeHtml(card.ipa)}</div>` : ""}
        <p class="meaning-vi" style="font-size:20px;color:var(--ink-secondary)">${escapeHtml(card.meaning)}</p>

        <div class="audio-controls">
          <button type="button" class="btn btn-sm" id="playUsBtnPr">${icon("volume", 14)} Nghe mẫu US <span class="kbd">${formatKeyCode(kb.playUs)}</span></button>
          <button type="button" class="btn btn-sm" id="playUkBtnPr">${icon("volume", 14)} Anh–Anh UK <span class="kbd">${formatKeyCode(kb.playUk)}</span></button>
          <button type="button" class="btn btn-sm" id="playSlowBtnPr">${icon("turtle", 14)} Chậm 0.75x <span class="kbd">${formatKeyCode(kb.slowAudio)}</span></button>
        </div>

        <button
          type="button"
          class="pronounce-mic-hero mic-btn ${studySession.speechListening ? "is-listening" : ""}"
          id="micHeroBtn"
          aria-label="${studySession.speechListening ? "Dừng thu âm" : "Bấm để đọc từ vào Micro"}"
        >
          ${icon(studySession.speechListening ? "micOff" : "mic", 34)}
        </button>
        <div class="page-sub" style="margin:0">
          ${
            !supported
              ? "Trình duyệt chưa hỗ trợ mic (dùng Chrome/Edge)."
              : studySession.speechListening
                ? "Đang nghe..."
                : `Nhấn mic hoặc <span class="kbd">${formatKeyCode(kb.pronounce)}</span> để đọc`
          }
        </div>

        ${buildSpeechFeedbackHtml()}

        <div class="row-inline" style="margin-top:6px">
          <button type="button" class="btn btn-primary" id="pronounceNextBtn">Từ tiếp theo ${icon("arrowRight", 15)}</button>
        </div>
      </div>
    `;

    bindStudyChrome();
    bindAudioAndMicButtons(container, card, ["Pr"]);
    container.querySelector("#micHeroBtn")?.addEventListener("click", triggerPronunciationCheck);
    container.querySelector("#pronounceNextBtn")?.addEventListener("click", () => {
      if (!studySession || studySession.isTransitioning) return;
      stopActiveRecognition();
      burstFromElement(document.getElementById("activeCardWrapper"), "flip", false);
      animateCardExitThen("card-exit-next", () => {
        studySession.queue.shift();
        studySession.reviewedCount += 1;
        studySession.speechListening = false;
        studySession.speechInterim = "";
        studySession.speechResult = null;
        studySession.speechError = "";
        studySession.cardEnterAnim = "next";
        renderStudyView();
        maybeAutoPlayCurrentCard();
      });
    });
  }

  requestAnimationFrame(() => {
    bindInteractiveMascots(container);
    if (enterAnimClass) {
      animateCardFollowThrough(container.querySelector("#activeCardWrapper"));
    }
  });
}

function buildFlashcardFooterHtml(previews, kb) {
  if (!studySession) return "";
  if (studySession.flipped) {
    return `<div class="rating-bar rating-bar-enter">
      ${RATING_META.map(
        (r) => `
        <button type="button" class="rate-btn" data-rating="${r.value}">
          <span class="rate-interval">${escapeHtml(previews[r.value].label)}</span>
          <span class="rate-label">${r.label}</span>
          <span class="kbd">${formatKeyCode(kb[r.kbKey])}</span>
        </button>`
      ).join("")}
    </div>`;
  }
  return `<div class="flip-action-row">
    <button type="button" class="btn btn-primary" id="flipCardBtn">
      Lật xem đáp án <span class="kbd kbd-on-primary">${formatKeyCode(kb.flip)}</span>
    </button>
  </div>`;
}

function bindFlashcardFooterButtons() {
  const footer = document.getElementById("studyFlashcardFooter");
  if (!footer) return;
  footer.querySelector("#flipCardBtn")?.addEventListener("click", toggleFlip);
  footer.querySelectorAll("[data-rating]").forEach((btn) => {
    btn.addEventListener("click", () => rateCurrentCard(Number(btn.dataset.rating)));
  });
}

function bindAudioAndMicButtons(container, card, suffixes) {
  for (const suf of suffixes) {
    container.querySelector(`#playUkBtn${suf}`)?.addEventListener("click", (e) => {
      e.stopPropagation();
      playWordAudio(card, "uk", 1.0);
    });
    container.querySelector(`#playUsBtn${suf}`)?.addEventListener("click", (e) => {
      e.stopPropagation();
      playWordAudio(card, "us", 1.0);
    });
    container.querySelector(`#playSlowBtn${suf}`)?.addEventListener("click", (e) => {
      e.stopPropagation();
      playWordAudio(card, getSettings().audioAccent || "us", 0.75);
    });
    container.querySelector(`#micBtn${suf}`)?.addEventListener("click", (e) => {
      e.stopPropagation();
      triggerPronunciationCheck();
    });
  }
}

function bindStudyChrome() {
  const container = document.getElementById("studyContainer");
  container.querySelector("#studyExitBtn")?.addEventListener("click", () => {
    stopActiveRecognition();
    studySession = null;
    switchView("decks");
  });
  container.querySelector("#studyBuryBtn")?.addEventListener("click", buryCurrentCard);
  container.querySelector("#studySuspendBtn")?.addEventListener("click", suspendCurrentCard);
  container.querySelector("#studyUndoBtn")?.addEventListener("click", undoLastReview);
  container.querySelector("#jumpTypingBtn")?.addEventListener("click", () => {
    startStudySession(studySession.deckId, "typing", true);
  });

  // Quick audio toolbar bindings
  container.querySelectorAll("[data-srs-fmt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const fmt = btn.dataset.srsFmt;
      const current = normalizeSrsFormats(getSettings().srsReviewFormats);
      let next;
      if (current.includes(fmt)) {
        if (current.length <= 1) {
          showToast("Cần bật ít nhất 1 hình thức ôn SRS.", "info");
          return;
        }
        next = current.filter((f) => f !== fmt);
      } else {
        next = [...current, fmt];
      }
      updateSettings({ srsReviewFormats: normalizeSrsFormats(next) });
      if (studySession && studySession.queue.length) {
        const curCard = studySession.queue[0];
        if ((curCard.flashcardSeenCount || 0) >= 1 && !next.includes(studySession.mode)) {
          resetStudyCardTransientState();
          studySession.mode = pickSrsCardFormat(curCard, {
            enabledFormats: next,
            prevFormat: studySession.mode,
            turnIndex: studySession.turnIndex,
          });
          if (studySession.mode === "quiz") {
            studySession.quizOptions = buildQuizOptions(curCard, curCard.deckId, studySession.quizReverse);
          }
          renderStudyView();
          maybeAutoPlayCurrentCard();
          return;
        }
      }
      renderStudyView();
    });
  });

  container.querySelector("#studyAutoPlayToggle")?.addEventListener("click", (e) => {
    const next = getSettings().autoPlayAudio === false;
    updateSettings({ autoPlayAudio: next });
    const btn = e.currentTarget;
    btn.classList.toggle("is-on", next);
    btn.setAttribute("aria-pressed", String(next));
    btn.innerHTML = `${icon(next ? "zap" : "volumeX", 14)} <span>Tự đọc: <strong>${next ? "Bật" : "Tắt"}</strong></span>`;
    showToast(next ? "Đã bật tự đọc." : "Đã tắt tự đọc.", "info");
  });

  const volRange = container.querySelector("#studyVolumeRange");
  const volPct = container.querySelector("#studyVolumePct");
  const muteBtn = container.querySelector("#studyMuteBtn");
  const syncVolumeVisuals = (pct) => {
    if (volRange) volRange.value = String(pct);
    if (volPct) volPct.textContent = `${pct}%`;
    if (muteBtn) {
      muteBtn.innerHTML = icon(volumeIconName(pct / 100), 15);
      const label = pct === 0 ? "Bật lại âm lượng" : "Tắt tiếng tạm thời";
      muteBtn.setAttribute("aria-label", label);
      muteBtn.title = label;
    }
  };
  volRange?.addEventListener("input", () => {
    const pct = Math.max(0, Math.min(100, Number(volRange.value) || 0));
    const vol = pct / 100;
    if (vol > 0) lastNonZeroVolume = vol;
    setAudioVolume(vol);
    syncVolumeVisuals(pct);
  });
  volRange?.addEventListener("change", () => {
    const vol = Math.max(0, Math.min(100, Number(volRange.value) || 0)) / 100;
    updateSettings({ audioVolume: vol });
  });
  muteBtn?.addEventListener("click", () => {
    const cur = getAudioVolume();
    const nextVol = cur > 0 ? 0 : Math.max(0.2, lastNonZeroVolume || 0.9);
    if (cur > 0) lastNonZeroVolume = cur;
    setAudioVolume(nextVol);
    updateSettings({ audioVolume: nextVol });
    syncVolumeVisuals(Math.round(nextVol * 100));
  });
}

function resetStudyCardTransientState() {
  studySession.flipped = false;
  studySession.typingChecked = false;
  studySession.typingInputValue = "";
  studySession.typingCorrect = false;
  studySession.typingHintLevel = 0;
  studySession.dictationShowMeaning = false;
  studySession.quizSelectedIdx = -1;
  studySession.suggestedRating = RATING.GOOD;
  studySession.speechListening = false;
  studySession.speechInterim = "";
  studySession.speechResult = null;
  studySession.speechError = "";
}

function resolveNextCardMode() {
  if (!studySession || !studySession.queue.length) return;
  const nextCard = studySession.queue[0];
  if (studySession.sessionMode === "mixed") {
    studySession.mode = pickSrsCardFormat(nextCard, {
      enabledFormats: getSettings().srsReviewFormats,
      prevFormat: studySession.lastCardFormat,
      turnIndex: studySession.turnIndex,
    });
  } else {
    studySession.mode = studySession.sessionMode;
  }
  if (studySession.mode === "quiz") {
    studySession.quizOptions = buildQuizOptions(
      nextCard,
      nextCard.deckId,
      studySession.quizReverse
    );
  }
}

function buryCurrentCard() {
  if (!studySession || !studySession.queue.length || studySession.isTransitioning) return;
  stopActiveRecognition();
  animateCardExitThen("card-exit-next", () => {
    const card = studySession.queue.shift();
    const prevCard = structuredClone(card);
    const prevMode = studySession.mode;
    const prevTurnIndex = studySession.turnIndex;
    buryCardUntilTomorrow(card.id);
    studySession.history.push({ prevCard, logId: null, action: "bury", prevMode, prevTurnIndex });
    studySession.lastCardFormat = prevMode;
    studySession.turnIndex += 1;
    resetStudyCardTransientState();
    resolveNextCardMode();
    studySession.cardEnterAnim = "next";
    renderStudyView();
    maybeAutoPlayCurrentCard();
    showToast(`Đã hoãn "${card.word}" đến mai.`, "info");
  });
}

function suspendCurrentCard() {
  if (!studySession || !studySession.queue.length || studySession.isTransitioning) return;
  stopActiveRecognition();
  animateCardExitThen("card-exit-next", () => {
    const card = studySession.queue.shift();
    const prevCard = structuredClone(card);
    const prevMode = studySession.mode;
    const prevTurnIndex = studySession.turnIndex;
    toggleSuspendCard(card.id);
    studySession.history.push({ prevCard, logId: null, action: "suspend", prevMode, prevTurnIndex });
    studySession.lastCardFormat = prevMode;
    studySession.turnIndex += 1;
    resetStudyCardTransientState();
    resolveNextCardMode();
    studySession.cardEnterAnim = "next";
    renderStudyView();
    maybeAutoPlayCurrentCard();
    showToast(`Đã ẩn "${card.word}".`, "info");
  });
}

function selectQuizOption(idx) {
  if (!studySession || studySession.mode !== "quiz" || studySession.quizSelectedIdx >= 0) return;
  const opt = studySession.quizOptions[idx];
  if (!opt) return;
  const card = studySession.queue[0];
  studySession.quizSelectedIdx = idx;
  studySession.suggestedRating = opt.isCorrect ? RATING.GOOD : RATING.AGAIN;
  if (opt.isCorrect) {
    studySession.correctCount += 1;
    studyCoachMsg = "Chuẩn xác! Chọn mức nhớ bên dưới để tiếp tục nhé.";
    burstFromElement(document.getElementById("activeCardWrapper"), "good", true);
  } else {
    studyCoachMsg = "Chưa đúng rồi — chọn Học lại để mèo nhắc sớm nhé!";
    burstFromElement(document.getElementById("activeCardWrapper"), "again", false);
  }
  playWordAudio(card, getSettings().audioAccent || "us");
  renderStudyView();
}

function advanceQuizCard() {
  if (!studySession || studySession.mode !== "quiz" || studySession.isTransitioning) return;
  if (studySession.quizSelectedIdx >= 0) {
    rateCurrentCard(studySession.suggestedRating);
  }
}

function toggleFlip() {
  if (!studySession || studySession.mode !== "flashcard" || !studySession.queue.length || studySession.isTransitioning) return;
  studySession.flipped = !studySession.flipped;
  const cardEl = document.getElementById("activeFlashcard");
  if (!cardEl) {
    renderStudyView();
    return;
  }
  cardEl.classList.toggle("is-flipped", studySession.flipped);
  cardEl.classList.remove("is-flipping");
  void cardEl.offsetWidth;
  cardEl.classList.add("is-flipping");
  setTimeout(() => cardEl.classList.remove("is-flipping"), 640);
  playUiCardFlipSfx(studySession.flipped);
  burstFromElement(cardEl, "flip", studySession.flipped);
  studyCoachMsg = studySession.flipped
    ? "Nhớ chính xác chứ? Chọn mức độ nhớ bên dưới nhé!"
    : "Lật thẻ để kiểm tra đáp án nhé!";
  const coachEl = document.getElementById("studyCoachMsg");
  if (coachEl) coachEl.textContent = studyCoachMsg;

  const footer = document.getElementById("studyFlashcardFooter");
  if (footer) {
    const kb = normalizeKeybindings(getSettings().keybindings);
    const card = studySession.queue[0];
    const previews = previewRatings(
      card,
      Date.now(),
      getSettings().desiredRetention || 0.9,
      studySession.mode,
      getFsrsOpts(false)
    );
    footer.innerHTML = buildFlashcardFooterHtml(previews, kb);
    bindFlashcardFooterButtons();
  }

  const fbFront = document.getElementById("speechFeedbackFront");
  const fbBack = document.getElementById("speechFeedbackBack");
  if (fbFront && fbBack) {
    const html = buildSpeechFeedbackHtml();
    fbFront.innerHTML = !studySession.flipped ? html : "";
    fbBack.innerHTML = studySession.flipped ? html : "";
  }
}

function triggerTypingHint() {
  if (!studySession || (studySession.mode !== "typing" && studySession.mode !== "dictation") || studySession.typingChecked) return;
  studySession.typingHintLevel = Math.min(3, studySession.typingHintLevel + 1);
  renderStudyView();
}

function revealTypingAnswer() {
  if (!studySession || (studySession.mode !== "typing" && studySession.mode !== "dictation") || studySession.typingChecked) return;
  const card = studySession.queue[0];
  studySession.typingChecked = true;
  studySession.typingCorrect = false;
  studySession.suggestedRating = RATING.AGAIN;
  playWordAudio(card, getSettings().audioAccent || "us");
  renderStudyView();
}

function checkTypingAnswer(rawValue) {
  if (!studySession || (studySession.mode !== "typing" && studySession.mode !== "dictation") || !studySession.queue.length) return;
  const card = studySession.queue[0];
  const norm = (s) => s.trim().toLowerCase().replace(/\s+/g, " ");
  const correct = norm(rawValue) === norm(card.word);
  studySession.typingInputValue = rawValue;
  studySession.typingChecked = true;
  studySession.typingCorrect = correct;
  studySession.suggestedRating = !correct
    ? RATING.AGAIN
    : studySession.typingHintLevel > 0
      ? RATING.HARD
      : RATING.GOOD;
  playWordAudio(card, getSettings().audioAccent || "us");
  renderStudyView();
}

function rateCurrentCard(rating) {
  if (!studySession || !studySession.queue.length || studySession.isTransitioning) return;
  stopActiveRecognition();
  const exitClass =
    rating === RATING.AGAIN
      ? "card-exit-again"
      : rating === RATING.HARD
        ? "card-exit-hard"
        : rating === RATING.EASY
          ? "card-exit-easy"
          : "card-exit-good";
  const burstPreset =
    rating === RATING.AGAIN
      ? "again"
      : rating === RATING.HARD
        ? "hard"
        : rating === RATING.EASY
          ? "easy"
          : "good";
  const coachByRating = {
    [RATING.AGAIN]: "Không sao! Mèo vàng sẽ nhắc lại từ này thật sớm nhé.",
    [RATING.HARD]: "Cố lên! Thêm vài lượt nữa là bạn sẽ nhớ chắc từ này.",
    [RATING.GOOD]: "Quá chuẩn! Mèo vàng đã ghi nhớ tiến độ của bạn.",
    [RATING.EASY]: "Xuất sắc! Từ này sẽ được giãn lịch ôn xa hơn.",
  };
  studyCoachMsg = coachByRating[rating] || studyCoachMsg;
  playUiRatingSfx(rating);
  burstFromElement(
    document.getElementById("activeCardWrapper"),
    burstPreset,
    rating === RATING.GOOD || rating === RATING.EASY
  );

  animateCardExitThen(exitClass, () => {
    const card = studySession.queue.shift();
    const prevCard = structuredClone(card);
    const prevMode = studySession.mode;
    const prevTurnIndex = studySession.turnIndex;
    const cardDeckId = card.deckId;
    const wasUnlocked = getDeckProgress(getCards(cardDeckId)).isTypingUnlocked;

    const now = Date.now();
    const updated = scheduleCard(
      card,
      rating,
      now,
      getSettings().desiredRetention || 0.9,
      prevMode,
      getFsrsOpts(true)
    );
    const log = {
      id: uid("log"),
      cardId: card.id,
      deckId: cardDeckId,
      mode: prevMode,
      rating,
      stateBefore: prevCard.fsrs?.state || "new",
      dueBefore: prevCard.fsrs?.dueAt || now,
      scheduledDays: updated.fsrs.scheduledDays || 0,
      reviewedAt: now,
    };
    saveCard(updated, log);
    studySession.history.push({ prevCard, logId: log.id, prevMode, prevTurnIndex });
    studySession.reviewedCount += 1;

    if (
      !studySession.practiceAll &&
      (updated.fsrs.state === "learning" || updated.fsrs.state === "relearning") &&
      updated.fsrs.dueAt <= now + 8 * 60_000
    ) {
      const insertAt = Math.min(studySession.queue.length, rating === RATING.AGAIN ? 1 : 2);
      studySession.queue.splice(insertAt, 0, updated);
    }

    const nowUnlocked = getDeckProgress(getCards(cardDeckId)).isTypingUnlocked;
    if (!wasUnlocked && nowUnlocked && prevMode === "flashcard" && studySession.deckId !== "__all__") {
      studySession.unlockedJustNow = true;
      showToast("Đã mở khóa Điền từ!", "success");
      triggerBurst(window.innerWidth / 2, window.innerHeight * 0.4, {
        preset: "unlock",
        ring: true,
      });
    }

    studySession.lastCardFormat = prevMode;
    studySession.turnIndex += 1;
    resetStudyCardTransientState();
    resolveNextCardMode();
    studySession.cardEnterAnim = "next";

    renderStudyView();
    maybeAutoPlayCurrentCard();
  });
}

function undoLastReview() {
  if (!studySession || !studySession.history.length || studySession.isTransitioning) return;
  stopActiveRecognition();
  const last = studySession.history.pop();
  restoreCardAndRemoveLog(last.prevCard, last.logId);
  studySession.queue = studySession.queue.filter((c) => c.id !== last.prevCard.id);
  studySession.queue.unshift(last.prevCard);
  if (!last.action) {
    studySession.reviewedCount = Math.max(0, studySession.reviewedCount - 1);
  }
  resetStudyCardTransientState();
  if (last.prevMode) studySession.mode = last.prevMode;
  if (typeof last.prevTurnIndex === "number") studySession.turnIndex = last.prevTurnIndex;
  if (studySession.mode === "quiz") {
    studySession.quizOptions = buildQuizOptions(
      last.prevCard,
      last.prevCard.deckId,
      studySession.quizReverse
    );
  }
  studySession.cardEnterAnim = "undo";
  renderStudyView();
  showToast(last.action === "bury" ? "Đã bỏ hoãn." : last.action === "suspend" ? "Đã bỏ ẩn." : "Đã hoàn tác.");
}

/* ==================== IMPORT VOCABULARY ==================== */
function renderImportTargetBanner() {
  const banner = document.getElementById("importTargetBanner");
  if (!banner) return;
  const targetDeck = pendingImportTargetDeckId ? getDeckById(pendingImportTargetDeckId) : null;
  if (!targetDeck) {
    banner.hidden = true;
    banner.innerHTML = "";
    return;
  }
  banner.hidden = false;
  banner.innerHTML = `
    <span class="row-inline" style="gap:7px">
      ${icon("layers", 15)}
      <span>Đang nhập thêm từ vào bộ: <strong>${escapeHtml(targetDeck.name)}</strong></span>
    </span>
    <button type="button" class="btn btn-sm" id="clearImportTargetBtn">Chuyển sang tạo bộ mới</button>
  `;
  banner.querySelector("#clearImportTargetBtn")?.addEventListener("click", () => {
    pendingImportTargetDeckId = "";
    const select = document.getElementById("importExistingDeck");
    if (select) select.value = "";
    const nameInput = document.getElementById("importDeckName");
    if (nameInput) nameInput.disabled = false;
    renderImportTargetBanner();
  });
}

function openImportForDeck(deckId) {
  const deck = getDeckById(deckId);
  if (!deck) return;
  pendingImportTargetDeckId = deck.id;
  closeModal();
  switchView("import");
  refreshImportDeckDropdown();
  renderImportTargetBanner();
}

function syncImportDeckNameState() {
  const select = document.getElementById("importExistingDeck");
  const nameInput = document.getElementById("importDeckName");
  if (!select || !nameInput) return;
  nameInput.disabled = Boolean(select.value);
}

function refreshImportDeckDropdown() {
  const select = document.getElementById("importExistingDeck");
  const decks = getDecks();
  const validPending = pendingImportTargetDeckId && getDeckById(pendingImportTargetDeckId)
    ? pendingImportTargetDeckId
    : "";
  select.innerHTML =
    `<option value="">— Tạo bộ từ mới theo tên bên trái —</option>` +
    decks.map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)}</option>`).join("");
  if (validPending) {
    select.value = validPending;
  } else {
    pendingImportTargetDeckId = "";
  }
  renderImportTargetBanner();
  syncImportDeckNameState();
}

function populateMappingUI(rows, sourceLabel) {
  importRows = rows;
  document.getElementById("importSourceLabel").textContent = sourceLabel;
  const section = document.getElementById("importMappingSection");
  if (!rows.length) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  refreshImportDeckDropdown();

  const maxCols = Math.max(...rows.map((r) => r.length));
  const colOptions = (allowNone) =>
    (allowNone ? `<option value="-1">Không dùng</option>` : "") +
    Array.from({ length: maxCols }, (_, i) => {
      const sample = (rows[0][i] || "").slice(0, 22);
      return `<option value="${i}">Cột ${i + 1}${sample ? ` (${escapeHtml(sample)})` : ""}</option>`;
    }).join("");

  const guess = guessColumnMapping(rows);
  document.getElementById("colWordSelect").innerHTML = colOptions(false);
  document.getElementById("colMeaningSelect").innerHTML = colOptions(false);
  document.getElementById("colPosSelect").innerHTML = colOptions(true);
  document.getElementById("colExampleSelect").innerHTML = colOptions(true);

  document.getElementById("colWordSelect").value = String(guess.wordCol);
  document.getElementById("colMeaningSelect").value = String(Math.min(maxCols - 1, guess.meaningCol));
  document.getElementById("colPosSelect").value = String(guess.posCol);
  document.getElementById("colExampleSelect").value = String(guess.exampleCol);
  document.getElementById("importHasHeader").checked = guess.hasHeader;
  renderImportPreview();
}

function renderImportPreview() {
  const table = document.getElementById("importPreviewTable");
  if (!importRows.length) {
    table.innerHTML = "";
    return;
  }
  const hasHeader = document.getElementById("importHasHeader").checked;
  const wCol = Number(document.getElementById("colWordSelect").value);
  const mCol = Number(document.getElementById("colMeaningSelect").value);
  const pCol = Number(document.getElementById("colPosSelect").value);
  const eCol = Number(document.getElementById("colExampleSelect").value);

  const dataRows = (hasHeader ? importRows.slice(1) : importRows).slice(0, 8);
  table.innerHTML = `
    <thead>
      <tr>
        <th>Từ tiếng Anh</th>
        <th>Nghĩa tiếng Việt</th>
        <th>Từ loại</th>
        <th>Ví dụ</th>
      </tr>
    </thead>
    <tbody>
      ${dataRows
        .map(
          (r) => `
        <tr>
          <td><strong>${escapeHtml(r[wCol] || "")}</strong></td>
          <td>${escapeHtml(r[mCol] || "")}</td>
          <td>${pCol >= 0 ? escapeHtml(r[pCol] || "") : ""}</td>
          <td>${eCol >= 0 ? escapeHtml(r[eCol] || "") : ""}</td>
        </tr>`
        )
        .join("")}
    </tbody>
  `;
}

async function runImport() {
  const hasHeader = document.getElementById("importHasHeader").checked;
  const wCol = Number(document.getElementById("colWordSelect").value);
  const mCol = Number(document.getElementById("colMeaningSelect").value);
  const pCol = Number(document.getElementById("colPosSelect").value);
  const eCol = Number(document.getElementById("colExampleSelect").value);
  const enrich = document.getElementById("importEnrichToggle").checked;
  const skipDuplicates = document.getElementById("importSkipDuplicates")?.checked !== false;
  const existingDeckId = document.getElementById("importExistingDeck").value || pendingImportTargetDeckId;
  const newDeckName = document.getElementById("importDeckName").value.trim();

  const source = hasHeader ? importRows.slice(1) : importRows;
  const rawItems = source
    .map((r) => ({
      word: (r[wCol] || "").trim(),
      meaning: (r[mCol] || "").trim(),
      pos: pCol >= 0 ? (r[pCol] || "").trim() : "",
      example: eCol >= 0 ? (r[eCol] || "").trim() : "",
    }))
    .filter((item) => item.word && item.meaning);

  if (!rawItems.length) {
    showToast("Không tìm thấy dòng hợp lệ nào có đủ từ tiếng Anh và nghĩa tiếng Việt.", "error");
    return;
  }

  let items = rawItems;
  let skippedCount = 0;
  if (existingDeckId && skipDuplicates) {
    const existingSet = new Set(
      getCards(existingDeckId).map((c) => c.word.trim().toLowerCase())
    );
    const seenInFile = new Set();
    items = [];
    for (const item of rawItems) {
      const key = item.word.trim().toLowerCase();
      if (existingSet.has(key) || seenInFile.has(key)) {
        skippedCount += 1;
        continue;
      }
      seenInFile.add(key);
      items.push(item);
    }
    if (!items.length) {
      showToast(`Tất cả ${skippedCount} từ trong file đã có sẵn trong bộ này.`, "info");
      return;
    }
  }

  const runBtn = document.getElementById("runImportBtn");
  const progWrap = document.getElementById("importProgressWrap");
  const progBar = document.getElementById("importProgressBar");
  const progText = document.getElementById("importProgressText");
  const progPct = document.getElementById("importProgressPct");
  runBtn.disabled = true;

  let enrichMap = {};
  if (enrich) {
    progWrap.hidden = false;
    progText.textContent = `Đang tra phát âm, định nghĩa & ảnh (Anh + Việt): 0/${items.length}...`;
    progBar.style.width = "5%";
    progPct.textContent = "5%";
    try {
      enrichMap = await enrichWordsBatched(
        items.map((x) => ({ word: x.word, meaning: x.meaning, pos: x.pos })),
        (done, total) => {
          const pct = Math.round((done / total) * 100);
          progBar.style.width = `${pct}%`;
          progPct.textContent = `${pct}%`;
          progText.textContent = `Đang tra phát âm, định nghĩa & ảnh (Anh + Việt): ${done}/${total}...`;
        }
      );
    } catch {
      showToast("Không thể kết nối nguồn từ điển; đã nhập từ gốc.");
    }
  }

  const enrichedItems = items.map((item) => {
    const pairKey = `${item.word.toLowerCase()}||${item.meaning.toLowerCase()}`;
    const meta = enrichMap[pairKey] || enrichMap[item.word] || enrichMap[item.word.toLowerCase()] || {};
    const fetchedEx = Array.isArray(meta.examples) ? meta.examples : [];
    return {
      ...item,
      pos: item.pos || meta.pos || "",
      ipa: meta.ipa || "",
      definitionEn: meta.definitionEn || "",
      synonyms: Array.isArray(meta.synonyms) ? meta.synonyms : [],
      examples: item.example ? [item.example, ...fetchedEx.filter((e) => e !== item.example)] : fetchedEx,
      example: item.example || fetchedEx[0] || "",
      audioUk: meta.audioUk || "",
      audioUs: meta.audioUs || "",
      audioSource: meta.audioSource || "",
      imageUrl: meta.imageUrl || "",
    };
  });

  const targetDeckId =
    existingDeckId ||
    createDeck(
      newDeckName || `Bộ từ nhập ${new Date().toLocaleDateString("vi-VN")}`,
      "Nhập từ file kèm phát âm và hình ảnh minh họa."
    ).id;

  const added = addCardsBatch(targetDeckId, enrichedItems);
  const withAudio = added.filter((c) => c.audioUs || c.audioUk).length;
  const withDef = added.filter((c) => c.definitionEn).length;

  runBtn.disabled = false;
  progWrap.hidden = true;
  importRows = [];
  pendingImportTargetDeckId = "";
  renderImportTargetBanner();
  document.getElementById("importMappingSection").hidden = true;
  document.getElementById("importPasteArea").value = "";
  document.getElementById("importDeckName").value = "";
  document.getElementById("importDeckName").disabled = false;
  document.getElementById("importSourceLabel").textContent = "";

  const skipMsg = skippedCount > 0 ? `, bỏ qua ${skippedCount} từ trùng` : "";
  showToast(`Đã nhập ${added.length} từ (${withAudio} có âm thanh, ${withDef} có định nghĩa${skipMsg}).`, "success");
  switchView("decks");
}

/* ==================== ARCADE ==================== */
function renderArcadeMenu() {
  if (arcade) arcade.destroy();
  const select = document.getElementById("arcadeDeckSelect");
  const decks = getDecks();
  const prevVal = select.value;
  select.innerHTML =
    `<option value="__all__">Tất cả bộ từ (${getCards().length} từ)</option>` +
    decks
      .map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)} (${getCards(d.id).length} từ)</option>`)
      .join("");
  if ([...select.options].some((o) => o.value === prevVal)) select.value = prevVal;

  const hs = getSettings().highScores || { rain: 0, catcher: 0, match: 0, scramble: 0 };
  document.getElementById("recordRain").textContent = `Kỷ lục: ${hs.rain || 0}`;
  const recCatcher = document.getElementById("recordCatcher");
  if (recCatcher) recCatcher.textContent = `Kỷ lục: ${hs.catcher || 0}`;
  document.getElementById("recordScramble").textContent = `Kỷ lục: ${hs.scramble || 0}`;
  document.getElementById("arcadeMenu").hidden = false;
  document.getElementById("arcadeStage").hidden = true;
}

/* ==================== MODALS (Animate UI 120 FPS) ==================== */
function openModal(html, opts = {}) {
  const backdrop = document.getElementById("modalBackdrop");
  const card = document.getElementById("modalCard");
  modalSessionId += 1;
  const wasHidden = backdrop.hidden;
  card.classList.toggle("is-settings", Boolean(opts.wide));
  card.innerHTML = html;
  backdrop.hidden = false;
  if (wasHidden) {
    playUiModalSfx(true);
  }
  requestAnimationFrame(() => {
    if (wasHidden) {
      animateDialogOpen(backdrop, card);
    }
  });
}

function closeModal() {
  const backdrop = document.getElementById("modalBackdrop");
  const card = document.getElementById("modalCard");
  if (!backdrop || backdrop.hidden) return;
  captureBindingAction = null;
  playUiModalSfx(false);
  const sid = ++modalSessionId;
  animateDialogClose(backdrop, card).then(() => {
    if (sid !== modalSessionId) return;
    card.classList.remove("is-settings");
    backdrop.hidden = true;
  });
}

function openCreateDeckModal() {
  openModal(`
    <div class="modal-head">
      <h2>Tạo bộ từ mới</h2>
      <button type="button" class="btn btn-sm" id="closeModalBtn">Đóng</button>
    </div>
    <form id="createDeckForm" style="display:flex;flex-direction:column;gap:12px">
      <div class="field">
        <label for="newDeckNameInput">Tên bộ từ</label>
        <input id="newDeckNameInput" class="input" required placeholder="Ví dụ: Giao tiếp công sở" />
      </div>
      <div class="field">
        <label for="newDeckDescInput">Mô tả (tùy chọn)</label>
        <input id="newDeckDescInput" class="input" placeholder="Ghi chú ngắn về bộ từ..." />
      </div>
      <div class="row-inline" style="justify-content:flex-end">
        <button type="submit" class="btn btn-primary">Tạo bộ từ</button>
      </div>
    </form>
  `);
  document.getElementById("closeModalBtn").addEventListener("click", closeModal);
  document.getElementById("createDeckForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const deck = createDeck(
      document.getElementById("newDeckNameInput").value,
      document.getElementById("newDeckDescInput").value
    );
    closeModal();
    renderDashboard();
    openManageDeckModal(deck.id);
  });
}

function openRenameDeckModal(deckId, returnToManage = false) {
  const deck = getDeckById(deckId);
  if (!deck) return;
  openModal(`
    <div class="modal-head">
      <h2>Đổi tên bộ từ</h2>
      <button type="button" class="btn btn-sm" id="closeModalBtn">Đóng</button>
    </div>
    <form id="renameDeckForm" style="display:flex;flex-direction:column;gap:12px">
      <div class="field">
        <label for="renameDeckNameInput">Tên bộ từ mới</label>
        <input id="renameDeckNameInput" class="input" required value="${escapeHtml(deck.name)}" placeholder="Nhập tên bộ từ..." />
      </div>
      <div class="field">
        <label for="renameDeckDescInput">Mô tả (tùy chọn)</label>
        <input id="renameDeckDescInput" class="input" value="${escapeHtml(deck.description || "")}" placeholder="Ghi chú ngắn về bộ từ..." />
      </div>
      <div class="row-inline" style="justify-content:flex-end">
        <button type="button" class="btn" id="cancelRenameBtn">Hủy</button>
        <button type="submit" class="btn btn-primary">Lưu tên mới</button>
      </div>
    </form>
  `);
  const dismiss = () => {
    if (returnToManage) openManageDeckModal(deckId);
    else closeModal();
  };
  document.getElementById("closeModalBtn").addEventListener("click", dismiss);
  document.getElementById("cancelRenameBtn").addEventListener("click", dismiss);
  const input = document.getElementById("renameDeckNameInput");
  input?.focus();
  input?.select();
  document.getElementById("renameDeckForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const newName = document.getElementById("renameDeckNameInput").value.trim();
    const newDesc = document.getElementById("renameDeckDescInput").value.trim();
    if (!newName) {
      showToast("Tên bộ từ không được để trống.", "error");
      return;
    }
    updateDeck(deckId, { name: newName, description: newDesc });
    showToast(`Đã đổi tên bộ từ thành "${newName}".`, "success");
    renderDashboard();
    if (returnToManage) openManageDeckModal(deckId);
    else closeModal();
  });
}

function openImagePickerModal(cardId, onSaved = null) {
  const card = getCards().find((c) => c.id === cardId);
  if (!card) return;

  openModal(`
    <div class="modal-head">
      <h2>Chọn ảnh cho "${escapeHtml(card.word)}"</h2>
      <button type="button" class="btn btn-sm" id="closeModalBtn">Đóng</button>
    </div>

    <div class="img-current-row">
      <div class="img-current-preview">
        ${
          card.imageUrl
            ? `<img src="${escapeHtml(card.imageUrl)}" alt="${escapeHtml(card.word)}" referrerpolicy="no-referrer" />`
            : `<span style="font-size:12px;color:var(--muted)">Chưa có ảnh</span>`
        }
      </div>
      <div style="flex:1;min-width:160px;display:flex;flex-direction:column;gap:6px">
        <div style="font-size:13.5px"><strong>Nghĩa:</strong> ${escapeHtml(card.meaning)}${card.pos ? ` <span class="pos-badge">${escapeHtml(card.pos)}</span>` : ""}</div>
        <div class="row-inline">
          ${card.imageUrl ? `<button type="button" class="btn btn-sm btn-danger" id="removeCardImageBtn">${icon("trash", 13)} Xóa ảnh hiện tại</button>` : ""}
        </div>
      </div>
    </div>

    <form id="imagePickerSearchForm" class="row-inline" style="margin:14px 0 8px">
      <input id="imagePickerQuery" class="input" style="flex:1" value="${escapeHtml(card.word)}" placeholder="Gõ từ khóa tiếng Anh hoặc tiếng Việt (vd: bờ sông, red lantern)..." />
      <button type="submit" class="btn btn-primary">${icon("image", 15)} Tìm ảnh</button>
    </form>

    <div class="img-quick-chips" style="margin-bottom:12px">
      <button type="button" class="btn btn-sm" id="imgModeBilingualBtn">${icon("sparkles", 13)} Tự động (Anh + Việt)</button>
      ${card.meaning ? `<button type="button" class="btn btn-sm" id="imgModeViBtn">Nghĩa Việt</button>` : ""}
      <button type="button" class="btn btn-sm" id="imgModeEnBtn">Chỉ từ Anh</button>
    </div>

    <div id="imagePickerGrid" class="img-picker-grid">
      <div class="img-picker-empty">Đang tìm ảnh song ngữ (Anh + Việt)...</div>
    </div>

    <form id="imagePickerCustomForm" class="row-inline" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border)">
      <input id="imagePickerCustomUrl" class="input" style="flex:1" placeholder="Hoặc dán link ảnh riêng (https://...)" />
      <button type="submit" class="btn btn-sm">Dùng link này</button>
    </form>
  `);

  const finishWithCard = (updated) => {
    if (onSaved) onSaved(updated);
    else closeModal();
  };

  document.getElementById("closeModalBtn").addEventListener("click", () => {
    if (onSaved) onSaved(card);
    else closeModal();
  });

  document.getElementById("removeCardImageBtn")?.addEventListener("click", () => {
    const updated = saveCard({ ...card, imageUrl: "", updatedAt: Date.now() });
    showToast(`Đã xóa ảnh của từ "${card.word}".`, "info");
    finishWithCard(updated);
  });

  const runSearch = async (queryText, mode = "bilingual") => {
    const grid = document.getElementById("imagePickerGrid");
    if (!grid) return;
    grid.innerHTML = `<div class="img-picker-empty">Đang tìm ảnh phong phú cho "${escapeHtml(queryText || card.word)}"...</div>`;
    let images = [];
    if (mode === "bilingual") {
      images = await searchWordImages(card.word, card.pos || "", "", 8, card.meaning || "", card.definitionEn || "");
    } else if (mode === "vi") {
      images = await searchWordImages(card.word, card.pos || "", card.meaning || queryText, 8, card.meaning || "");
    } else if (mode === "en") {
      images = await searchWordImages(card.word, card.pos || "", card.word, 8, "", card.definitionEn || "");
    } else {
      images = await searchWordImages(card.word, card.pos || "", queryText, 8, card.meaning || "", card.definitionEn || "");
    }
    if (!document.getElementById("imagePickerGrid")) return;
    if (!images.length) {
      grid.innerHTML = `<div class="img-picker-empty">Không tìm thấy ảnh phù hợp. Hãy thử gõ từ khóa tiếng Việt hoặc tiếng Anh cụ thể hơn.</div>`;
      return;
    }
    grid.innerHTML = images
      .map(
        (img, idx) => `
          <button type="button" class="img-pick-tile" data-pick-img-idx="${idx}" title="${escapeHtml(img.title || card.word)}">
            <img src="${escapeHtml(img.url)}" alt="${escapeHtml(img.title || card.word)}" referrerpolicy="no-referrer" loading="lazy" onerror="this.closest('.img-pick-tile')?.remove()" />
            <span class="img-pick-source">${escapeHtml(img.source || "Web")}</span>
          </button>
        `
      )
      .join("");
    grid.querySelectorAll("[data-pick-img-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosen = images[Number(btn.dataset.pickImgIdx)];
        if (!chosen?.url) return;
        const updated = saveCard({ ...card, imageUrl: chosen.url, updatedAt: Date.now() });
        showToast(`Đã cập nhật ảnh cho "${card.word}".`, "success");
        finishWithCard(updated);
      });
    });
  };

  document.getElementById("imagePickerSearchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = document.getElementById("imagePickerQuery").value.trim();
    if (!q) return;
    const isDefaultWord = q.toLowerCase() === card.word.trim().toLowerCase();
    runSearch(q, isDefaultWord ? "bilingual" : "custom");
  });

  document.getElementById("imgModeBilingualBtn")?.addEventListener("click", () => {
    document.getElementById("imagePickerQuery").value = card.word;
    runSearch(`${card.word} (${card.meaning})`, "bilingual");
  });
  document.getElementById("imgModeViBtn")?.addEventListener("click", () => {
    document.getElementById("imagePickerQuery").value = card.meaning;
    runSearch(card.meaning, "vi");
  });
  document.getElementById("imgModeEnBtn")?.addEventListener("click", () => {
    document.getElementById("imagePickerQuery").value = card.word;
    runSearch(card.word, "en");
  });

  document.getElementById("imagePickerCustomForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const url = document.getElementById("imagePickerCustomUrl").value.trim();
    if (!/^https?:\/\//i.test(url)) {
      showToast("Vui lòng nhập link ảnh bắt đầu bằng https:// hoặc http://.", "error");
      return;
    }
    const updated = saveCard({ ...card, imageUrl: url, updatedAt: Date.now() });
    showToast(`Đã cập nhật ảnh cho "${card.word}".`, "success");
    finishWithCard(updated);
  });

  runSearch(`${card.word} • ${card.meaning}`, "bilingual");
}

function openManageDeckModal(deckId) {
  const deck = getDeckById(deckId);
  if (!deck) return;
  const cards = getCards(deckId);

  openModal(`
    <div class="modal-head">
      <div class="row-inline" style="gap:8px;min-width:0">
        <h2 style="word-break:break-word">${escapeHtml(deck.name)}</h2>
        <button type="button" class="btn btn-sm" id="renameDeckFromManageBtn" title="Đổi tên bộ từ">
          ${icon("penLine", 13)} Đổi tên
        </button>
      </div>
      <div class="row-inline">
        <button type="button" class="btn btn-sm btn-primary" id="importIntoDeckBtn">
          ${icon("upload", 14)} Nhập từ bằng file
        </button>
        <button type="button" class="btn btn-sm btn-soft" id="enrichAllDeckBtn" ${!cards.length ? "disabled" : ""}>
          ${icon("sparkles", 14)} Cập nhật định nghĩa &amp; âm thanh
        </button>
        <button type="button" class="btn btn-sm" id="closeModalBtn">Đóng</button>
      </div>
    </div>

    <form id="addCardInlineForm" class="field-grid" style="margin-bottom:16px">
      <div class="field"><label>Từ tiếng Anh</label><input id="addWord" class="input" required placeholder="tranquil" /></div>
      <div class="field"><label>Nghĩa tiếng Việt</label><input id="addMeaning" class="input" required placeholder="yên bình" /></div>
      <div class="field"><label>Ví dụ (tùy chọn)</label><input id="addExample" class="input" placeholder="The lake is tranquil." /></div>
      <div class="field" style="justify-content:flex-end"><button type="submit" class="btn btn-primary">Thêm từ mới</button></div>
    </form>

    <div class="table-wrap">
      <table>
        <thead><tr><th>Từ &amp; Định nghĩa</th><th>Nghĩa Việt</th><th>Âm thanh / Dữ liệu</th><th></th></tr></thead>
        <tbody>
          ${
            cards.length
              ? cards
                  .map(
                    (c) => `
              <tr>
                <td>
                  <div class="row-inline" style="gap:8px;flex-wrap:nowrap">
                    ${c.imageUrl ? `<img class="manage-thumb" src="${escapeHtml(c.imageUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()" />` : ""}
                    <div>
                      <strong>${escapeHtml(c.word)}</strong>
                      ${isCardSuspended(c) ? `<span class="pos-badge" style="margin-left:6px">Đang ẩn</span>` : ""}
                      ${!isCardSuspended(c) && isCardBuried(c) ? `<span class="source-badge" style="margin-left:6px">Hoãn hôm nay</span>` : ""}
                      <div class="ipa" style="font-size:11.5px">${escapeHtml(c.ipa || "")}</div>
                      ${c.synonyms?.length ? `<div style="font-size:11.5px;color:var(--muted)">≈ ${escapeHtml(c.synonyms.slice(0, 3).join(", "))}</div>` : ""}
                    </div>
                  </div>
                </td>
                <td>${escapeHtml(c.meaning)}</td>
                <td>
                  <div class="row-inline" style="gap:6px">
                    <button type="button" class="link-btn" data-test-audio="${escapeHtml(c.id)}">${icon("volume", 14)} ${c.audioUs || c.audioUk ? escapeHtml(c.audioSource || "Audio") : "TTS"}</button>
                    <button type="button" class="link-btn" data-pick-image="${escapeHtml(c.id)}">${icon("image", 13)} ${c.imageUrl ? "Đổi ảnh" : "Chọn ảnh"}</button>
                    <button type="button" class="link-btn" data-refetch="${escapeHtml(c.id)}">${icon("refresh", 13)} Tìm lại</button>
                    <button type="button" class="link-btn" data-suspend-card="${escapeHtml(c.id)}">${icon(isCardSuspended(c) ? "eye" : "eyeOff", 13)} ${isCardSuspended(c) ? "Bỏ ẩn" : "Ẩn"}</button>
                  </div>
                </td>
                <td style="text-align:right"><button type="button" class="link-btn is-danger" data-del-card="${escapeHtml(c.id)}">Xóa</button></td>
              </tr>`
                  )
                  .join("")
              : `<tr><td colspan="4" style="text-align:center;color:var(--muted)">Chưa có từ nào trong bộ này.</td></tr>`
          }
        </tbody>
      </table>
    </div>
  `);

  document.getElementById("closeModalBtn").addEventListener("click", () => {
    closeModal();
    renderDashboard();
  });
  document.getElementById("renameDeckFromManageBtn")?.addEventListener("click", () => {
    openRenameDeckModal(deckId, true);
  });
  document.getElementById("importIntoDeckBtn")?.addEventListener("click", () => {
    openImportForDeck(deckId);
  });

  document.getElementById("enrichAllDeckBtn")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = "Đang cập nhật...";
    try {
      const map = await enrichWordsBatched(
        cards.map((c) => ({ word: c.word, meaning: c.meaning || "", pos: c.pos || "" }))
      );
      let updatedCount = 0;
      for (const c of cards) {
        const pairKey = `${c.word.toLowerCase()}||${(c.meaning || "").toLowerCase()}`;
        const meta = map[pairKey] || map[c.word] || map[c.word.toLowerCase()];
        if (!meta) continue;
        saveCard({
          ...c,
          pos: c.pos || meta.pos || "",
          ipa: meta.ipa || c.ipa || "",
          definitionEn: meta.definitionEn || c.definitionEn || "",
          synonyms: meta.synonyms?.length ? meta.synonyms : c.synonyms || [],
          examples: meta.examples?.length ? meta.examples : c.examples || [],
          example: c.example || meta.examples?.[0] || "",
          audioUk: meta.audioUk || c.audioUk || "",
          audioUs: meta.audioUs || c.audioUs || "",
          audioSource: meta.audioSource || c.audioSource || "",
          imageUrl: meta.imageUrl || c.imageUrl || "",
          updatedAt: Date.now(),
        });
        updatedCount += 1;
      }
      showToast(`Đã cập nhật ảnh song ngữ & từ điển cho ${updatedCount} từ trong bộ.`, "success");
      openManageDeckModal(deckId);
    } catch {
      showToast("Không kết nối được nguồn từ điển.", "error");
      openManageDeckModal(deckId);
    }
  });

  document.getElementById("addCardInlineForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const word = document.getElementById("addWord").value.trim();
    const meaning = document.getElementById("addMeaning").value.trim();
    const example = document.getElementById("addExample").value.trim();
    if (!word || !meaning) return;
    let meta = {};
    try {
      const map = await enrichWordsBatched([{ word, meaning, pos: "" }]);
      meta = map[`${word.toLowerCase()}||${meaning.toLowerCase()}`] || map[word] || map[word.toLowerCase()] || {};
    } catch {
      // Proceed without enrichment.
    }
    addCardsBatch(deckId, [{ word, meaning, example: example || meta.examples?.[0] || "", ...meta }]);
    openManageDeckModal(deckId);
    renderDashboard();
    showToast(`Đã thêm từ "${word}".`, "success");
  });

  document.querySelectorAll("[data-test-audio]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const c = cards.find((x) => x.id === btn.dataset.testAudio);
      if (c) playWordAudio(c, getSettings().audioAccent || "us");
    });
  });
  document.querySelectorAll("[data-pick-image]").forEach((btn) => {
    btn.addEventListener("click", () => {
      openImagePickerModal(btn.dataset.pickImage, () => {
        openManageDeckModal(deckId);
        renderDashboard();
      });
    });
  });
  document.querySelectorAll("[data-refetch]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const c = cards.find((x) => x.id === btn.dataset.refetch);
      if (!c) return;
      btn.textContent = "...";
      const map = await enrichWordsBatched([{ word: c.word, meaning: c.meaning || "", pos: c.pos || "" }]);
      const pairKey = `${c.word.toLowerCase()}||${(c.meaning || "").toLowerCase()}`;
      const meta = map[pairKey] || map[c.word] || map[c.word.toLowerCase()] || {};
      saveCard({
        ...c,
        ...meta,
        pos: meta.pos || c.pos,
        definitionEn: meta.definitionEn || c.definitionEn || "",
        synonyms: meta.synonyms?.length ? meta.synonyms : c.synonyms || [],
        examples: meta.examples?.length ? meta.examples : c.examples || [],
        example: c.example || meta.examples?.[0] || "",
        updatedAt: Date.now(),
      });
      showToast(`Đã cập nhật phát âm & từ điển cho "${c.word}".`, "success");
      openManageDeckModal(deckId);
    });
  });
  document.querySelectorAll("[data-suspend-card]").forEach((btn) => {
    btn.addEventListener("click", () => {
      toggleSuspendCard(btn.dataset.suspendCard);
      openManageDeckModal(deckId);
      renderDashboard();
    });
  });
  document.querySelectorAll("[data-del-card]").forEach((btn) => {
    btn.addEventListener("click", () => {
      deleteCard(btn.dataset.delCard);
      openManageDeckModal(deckId);
      renderDashboard();
    });
  });
}

function openSettingsModal(activeTab = "appearance", opts = {}) {
  if (opts.syncSubtab) settingsSyncSubtab = opts.syncSubtab;
  const validTab = ["appearance", "music", "shortcuts", "fsrs", "sync"].includes(activeTab)
    ? activeTab
    : "appearance";
  const s = getSettings();
  const kb = normalizeKeybindings(s.keybindings);
  const retPct = Math.round((s.desiredRetention || 0.9) * 100);
  const weights = normalizeWeights(s.fsrsWeights);
  const extracted = extractTrainingSequences(getReviewLogs());
  const sampleCount = extracted.sampleCount;
  const evalNow = sampleCount > 0 ? evaluateWeights(extracted.sequences, weights) : null;

  openModal(
    `
    <div class="modal-head">
      <h2>Cài đặt Torisfl</h2>
      <button type="button" class="btn btn-sm" id="closeModalBtn">Đóng</button>
    </div>

    <div class="settings-tabs" role="tablist">
      <button type="button" class="tab-btn ${validTab === "appearance" ? "is-active" : ""}" data-set-tab="appearance">
        ${icon("palette", 13)} Giao diện
      </button>
      <button type="button" class="tab-btn ${validTab === "music" ? "is-active" : ""}" data-set-tab="music">
        ${icon("music", 13)} Nhạc nền
      </button>
      <button type="button" class="tab-btn ${validTab === "shortcuts" ? "is-active" : ""}" data-set-tab="shortcuts">
        ${icon("keyboard", 13)} Âm &amp; Phím
      </button>
      <button type="button" class="tab-btn ${validTab === "fsrs" ? "is-active" : ""}" data-set-tab="fsrs">
        ${icon("cpu", 13)} FSRS-7
      </button>
      <button type="button" class="tab-btn ${validTab === "sync" ? "is-active" : ""}" data-set-tab="sync">
        ${icon("refresh", 13)} Đồng bộ
      </button>
    </div>

    <div id="settingsTabBody"></div>
  `,
    { wide: true }
  );

  const mySid = modalSessionId;
  document.getElementById("closeModalBtn").addEventListener("click", closeModal);
  document.querySelectorAll("[data-set-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      captureBindingAction = null;
      openSettingsModal(btn.dataset.setTab);
    });
  });

  const body = document.getElementById("settingsTabBody");

  if (validTab === "appearance") {
    const currentTheme = normalizeThemeId(document.documentElement.dataset.theme || s.theme || "tid");
    const currentCatMode = normalizeHeroCatMode(s.heroCatMode);
    const activeCatNow = resolveSessionHeroCat(currentCatMode);
    const pixelCursorOn = s.enablePixelCursor !== false;
    const pixelBurstsOn = s.enablePixelBursts !== false;

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:14px">
        <div class="settings-section-card">
          <div class="settings-section-head">
            <strong>Mèo vàng trang chủ (5 kiểu hoạt ảnh)</strong>
            <span class="count-chip">Đang hiện: ${escapeHtml(activeCatNow.shortLabel)}</span>
          </div>
          <div class="cat-variant-grid">
            <button type="button" class="cat-variant-btn ${currentCatMode === "random" ? "is-active" : ""}" data-hero-cat-mode="random">
              <span class="cat-variant-thumb is-random" aria-hidden="true">🎲</span>
              <span class="cat-variant-name">Ngẫu nhiên</span>
              <span class="cat-variant-sub">Đổi mỗi lần vào web</span>
            </button>
            ${HERO_CAT_VARIANTS.map(
              (v) => `
              <button type="button" class="cat-variant-btn ${currentCatMode === v.id ? "is-active" : ""}" data-hero-cat-mode="${v.id}">
                <span class="cat-variant-thumb">
                  <img src="${v.preview}" alt="${escapeHtml(v.name)}" width="96" height="62" loading="lazy" />
                </span>
                <span class="cat-variant-name">${escapeHtml(v.name)}</span>
              </button>`
            ).join("")}
          </div>
        </div>

        <div class="settings-section-card">
          <div class="settings-section-head">
            <strong>Phong cách nền Pixel</strong>
          </div>
          <div class="settings-theme-grid">
            ${THEMES.map(
              (t) => `
              <button type="button" class="theme-swatch-btn ${t.id === currentTheme ? "is-active" : ""}" data-settings-theme="${t.id}">
                <span class="swatch-preview" style="background:${t.swatch};background-size:12px 12px"></span>
                <span>${escapeHtml(t.name)}</span>
              </button>`
            ).join("")}
          </div>
        </div>

        <div class="settings-section-card">
          <div class="settings-section-head">
            <strong>Hiệu ứng tương tác Pixel</strong>
          </div>
          <label class="uiverse-switch-row">
            <span class="uiverse-switch">
              <input type="checkbox" id="pixelCursorToggle" ${pixelCursorOn ? "checked" : ""} />
              <span class="uiverse-slider"></span>
            </span>
            <span><strong>Con trỏ chuột Pixel 16-bit</strong> (giống theieltsdictionary.com)</span>
          </label>
          <label class="uiverse-switch-row">
            <span class="uiverse-switch">
              <input type="checkbox" id="pixelBurstsToggle" ${pixelBurstsOn ? "checked" : ""} />
              <span class="uiverse-slider"></span>
            </span>
            <span><strong>Pháo hoa Pixel 8-bit</strong> khi lật thẻ, bấm mascot &amp; chuyển trang</span>
          </label>
        </div>
      </div>
    `;

    body.querySelectorAll("[data-hero-cat-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = normalizeHeroCatMode(btn.dataset.heroCatMode);
        updateSettings({ heroCatMode: mode });
        const picked = resolveSessionHeroCat(mode, mode === "random");
        if (activeView === "decks") {
          renderDashboard();
        }
        openSettingsModal("appearance");
        showToast(
          mode === "random"
            ? `Đã bật mèo ngẫu nhiên (hiện tại: ${picked.name})!`
            : `Đã đổi sang ${picked.name}!`,
          "success"
        );
      });
    });

    body.querySelectorAll("[data-settings-theme]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const id = btn.dataset.settingsTheme;
        const rect = btn.getBoundingClientRect();
        const ox = e.clientX || rect.left + rect.width / 2;
        const oy = e.clientY || rect.top + rect.height / 2;
        runThemeIrisTransition(ox, oy, () => {
          applyTheme(id);
          updateSettings({ theme: id });
          body.querySelectorAll("[data-settings-theme]").forEach((b) =>
            b.classList.toggle("is-active", b.dataset.settingsTheme === id)
          );
        });
        triggerBurst(ox, oy, { preset: "flip", ring: false, count: 16 });
      });
    });

    body.querySelector("#pixelCursorToggle")?.addEventListener("change", (e) => {
      const checked = Boolean(e.target.checked);
      document.documentElement.dataset.pixelCursor = String(checked);
      updateSettings({ enablePixelCursor: checked });
      showToast(checked ? "Đã bật con trỏ Pixel 16-bit." : "Đã chuyển về con trỏ hệ thống.", "info");
    });

    body.querySelector("#pixelBurstsToggle")?.addEventListener("change", (e) => {
      const checked = Boolean(e.target.checked);
      setPixelBurstsEnabled(checked);
      updateSettings({ enablePixelBursts: checked });
      showToast(checked ? "Đã bật pháo hoa Pixel 8-bit." : "Đã tắt pháo hoa Pixel.", "info");
    });
  } else if (validTab === "music") {
    const bgm = getBgmState();
    const bgmPct = Math.round((typeof bgm.volume === "number" ? bgm.volume : 0.32) * 100);
    const ambientTracks = BGM_TRACKS.filter((t) => t.category === "ambient");
    const vietTracks = BGM_TRACKS.filter((t) => t.category === "viet");

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:14px">
        <div class="bgm-now-card">
          <div class="bgm-now-top">
            <div class="bgm-now-info">
              <span class="bgm-now-badge">${escapeHtml(bgm.trackMeta.badge || "Nhạc nền")}</span>
              <div>
                <strong id="bgmNowTitle">${escapeHtml(bgm.trackMeta.title)}</strong>
                <div class="bgm-now-sub">${escapeHtml(bgm.trackMeta.subtitle)}</div>
              </div>
            </div>
            <button type="button" class="btn ${bgm.playing ? "btn-yellow" : "btn-primary"}" id="bgmTogglePlayBtn">
              ${icon(bgm.playing ? "pause" : "play", 14)} ${bgm.playing ? "Tạm dừng" : "Phát nhạc"}
            </button>
          </div>

          <div class="bgm-controls-row">
            <div class="field" style="flex:1;min-width:190px">
              <label for="bgmVolumeRange">Âm lượng nhạc nền: <strong id="bgmVolumeLabel">${bgmPct}%</strong></label>
              <div class="settings-volume-row">
                ${icon("music", 15)}
                <input id="bgmVolumeRange" type="range" min="0" max="100" step="2" value="${bgmPct}" />
              </div>
            </div>

            <label class="uiverse-switch-row" style="margin-top:16px">
              <span class="uiverse-switch">
                <input type="checkbox" id="bgmRainOverlayToggle" ${bgm.rainOverlay ? "checked" : ""} />
                <span class="uiverse-slider"></span>
              </span>
              <span>${icon("rain", 14)} <strong>Tiếng mưa rơi nhẹ</strong></span>
            </label>
          </div>

          <div style="font-size:12px;color:var(--muted)">
            Nhạc nền tự động hạ nhỏ êm ái mỗi khi phát âm từ vựng Oxford để bạn nghe rõ tuyệt đối.
          </div>
        </div>

        <div class="settings-section-card">
          <div class="settings-section-head">
            <strong>Nhạc Mưa &amp; Không Lời Nhẹ Nhàng (Ưu tiên)</strong>
            <span class="count-chip">Không quảng cáo • Chạy ngoại tuyến</span>
          </div>
          <div class="bgm-track-grid">
            ${ambientTracks
              .map(
                (t) => `
              <button type="button" class="bgm-track-card ${bgm.trackId === t.id ? "is-active" : ""}" data-bgm-track="${t.id}">
                <div class="bgm-track-head">
                  <span class="bgm-track-title">${escapeHtml(t.title)}</span>
                  <span class="bgm-track-tag">${escapeHtml(t.badge)}</span>
                </div>
                <span class="bgm-track-sub">${escapeHtml(t.subtitle)}</span>
              </button>`
              )
              .join("")}
          </div>
        </div>

        <div class="settings-section-card">
          <div class="settings-section-head">
            <strong>Nhạc Việt Nổi Tiếng Nhẹ Nhàng (Piano &amp; Acoustic)</strong>
            <span class="count-chip">Hòa âm chậm • Êm dịu</span>
          </div>
          <div class="bgm-track-grid">
            ${vietTracks
              .map(
                (t) => `
              <button type="button" class="bgm-track-card ${bgm.trackId === t.id ? "is-active" : ""}" data-bgm-track="${t.id}">
                <div class="bgm-track-head">
                  <span class="bgm-track-title">${escapeHtml(t.title)}</span>
                  <span class="bgm-track-tag is-viet">${escapeHtml(t.badge)}</span>
                </div>
                <span class="bgm-track-sub">${escapeHtml(t.subtitle)}</span>
              </button>`
              )
              .join("")}
          </div>
        </div>

        <div class="settings-section-card">
          <div class="settings-section-head">
            <strong>Nhạc Cá Nhân (YouTube hoặc File MP3 trên máy)</strong>
          </div>
          <div class="bgm-custom-box">
            <div class="row-inline" style="gap:8px;width:100%">
              <input id="bgmYoutubeInput" class="input" style="flex:1" value="${escapeHtml(bgm.youtubeUrl || "")}" placeholder="Dán link YouTube nhạc chill / nhạc Việt yêu thích..." />
              <button type="button" class="btn btn-sm btn-primary" id="bgmYoutubePlayBtn">Phát YouTube</button>
            </div>
            <div class="row-inline" style="gap:10px;justify-content:space-between;width:100%;flex-wrap:wrap">
              <div class="row-inline" style="gap:8px">
                <button type="button" class="btn btn-sm" id="bgmPickFileBtn">${icon("upload", 13)} Chọn file .mp3 / .wav từ máy</button>
                <input type="file" id="bgmLocalFileInput" accept="audio/*" hidden />
                <span style="font-size:12px;color:var(--muted)">${bgm.customFileName ? `Đang nạp: ${escapeHtml(bgm.customFileName)}` : "Phát cục bộ, lặp lại mượt mà"}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    body.querySelector("#bgmTogglePlayBtn")?.addEventListener("click", () => {
      const playing = toggleBgm();
      updateSettings({ bgmEnabled: playing });
      openSettingsModal("music");
    });

    const bgmVolSlider = body.querySelector("#bgmVolumeRange");
    const bgmVolLabel = body.querySelector("#bgmVolumeLabel");
    bgmVolSlider?.addEventListener("input", () => {
      const pct = Math.max(0, Math.min(100, Number(bgmVolSlider.value) || 0));
      setBgmVolume(pct / 100);
      if (bgmVolLabel) bgmVolLabel.textContent = `${pct}%`;
    });
    bgmVolSlider?.addEventListener("change", () => {
      const vol = Math.max(0, Math.min(100, Number(bgmVolSlider.value) || 0)) / 100;
      updateSettings({ bgmVolume: vol });
    });

    body.querySelector("#bgmRainOverlayToggle")?.addEventListener("change", (e) => {
      const on = Boolean(e.target.checked);
      setBgmRainOverlay(on);
      updateSettings({ bgmRainOverlay: on });
      showToast(on ? "Đã bật lớp tiếng mưa rơi dịu nhẹ." : "Đã tắt lớp tiếng mưa rơi.", "info");
    });

    body.querySelectorAll("[data-bgm-track]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const trackId = btn.dataset.bgmTrack;
        selectBgmTrack(trackId, true);
        updateSettings({ bgmTrack: trackId, bgmEnabled: true });
        openSettingsModal("music");
      });
    });

    body.querySelector("#bgmYoutubePlayBtn")?.addEventListener("click", () => {
      const rawUrl = body.querySelector("#bgmYoutubeInput")?.value.trim() || "";
      const vid = parseYoutubeVideoId(rawUrl);
      if (!vid) {
        showToast("Link YouTube chưa hợp lệ. Hãy dán link dạng youtube.com/watch?v=... hoặc youtu.be/...", "error");
        return;
      }
      setBgmYoutubeUrl(rawUrl);
      selectBgmTrack("custom_youtube", true);
      updateSettings({ bgmYoutubeUrl: rawUrl, bgmTrack: "custom_youtube", bgmEnabled: true });
      openSettingsModal("music");
      showToast("Đang phát nhạc nền YouTube ở góc màn hình!", "success");
    });

    const localInput = body.querySelector("#bgmLocalFileInput");
    body.querySelector("#bgmPickFileBtn")?.addEventListener("click", () => localInput?.click());
    localInput?.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setCustomBgmFile(file);
      updateSettings({ bgmEnabled: true });
      openSettingsModal("music");
      showToast(`Đang phát "${file.name}" làm nhạc nền!`, "success");
    });
  } else if (validTab === "shortcuts") {
    const volPct = Math.round((typeof s.audioVolume === "number" ? s.audioVolume : 0.9) * 100);
    const autoOn = s.autoPlayAudio !== false;
    const uiSfxOn = s.enableUiSfx !== false;
    body.innerHTML = `
      <div class="field-grid" style="margin-bottom:14px">
        <div class="field">
          <label for="accentSelect">Giọng đọc</label>
          <select id="accentSelect" class="select">
            <option value="us" ${s.audioAccent === "us" ? "selected" : ""}>Anh–Mỹ (US)</option>
            <option value="uk" ${s.audioAccent === "uk" ? "selected" : ""}>Anh–Anh (UK)</option>
          </select>
        </div>
        <div class="field">
          <label for="dailyNewInput">Từ mới/ngày</label>
          <input id="dailyNewInput" class="input" type="number" min="5" max="200" value="${s.dailyNewLimit || 30}" />
        </div>
      </div>

      <div class="info-box" style="display:flex;flex-direction:column;gap:12px;margin-bottom:16px">
        <div class="field">
          <label for="audioVolumeRange">Âm lượng giọng đọc &amp; hiệu ứng: <strong id="audioVolumeLabel">${volPct}%</strong></label>
          <div class="settings-volume-row">
            <span id="settingsVolIcon">${icon(volumeIconName(volPct / 100), 16)}</span>
            <input id="audioVolumeRange" type="range" min="0" max="100" step="5" value="${volPct}" />
            <button type="button" class="btn btn-sm" id="testVolumeBtn">${icon("volume", 14)} Nghe thử</button>
          </div>
        </div>

        <label class="uiverse-switch-row">
          <span class="uiverse-switch">
            <input type="checkbox" id="autoPlayAudioToggle" ${autoOn ? "checked" : ""} />
            <span class="uiverse-slider"></span>
          </span>
          <span><strong>Tự đọc từ mới</strong></span>
        </label>

        <div class="row-inline" style="justify-content:space-between;gap:10px;flex-wrap:wrap">
          <label class="uiverse-switch-row" style="margin:0">
            <span class="uiverse-switch">
              <input type="checkbox" id="uiSfxToggle" ${uiSfxOn ? "checked" : ""} />
              <span class="uiverse-slider"></span>
            </span>
            <span><strong>Âm thanh tương tác</strong> (Mèo kêu Meow, bấm nút, biểu tượng, lật thẻ)</span>
          </label>
          <button type="button" class="btn btn-sm" id="testMeowBtn" data-silent-click="1">🐱 Nghe mèo kêu</button>
        </div>
      </div>

      <div class="row-inline" style="justify-content:space-between;margin-bottom:10px">
        <strong style="font-size:14px">Phím tắt</strong>
        <button type="button" class="btn btn-sm" id="resetKbBtn">Mặc định</button>
      </div>

      <div class="kb-list">
        ${Object.entries(KEYBINDING_LABELS)
          .map(
            ([action, label]) => `
          <div class="kb-row">
            <span>${escapeHtml(label)}</span>
            <button type="button" class="btn btn-sm kb-btn ${captureBindingAction === action ? "is-capturing" : ""}" data-rebind="${action}">
              ${captureBindingAction === action ? "Nhấn 1 phím..." : formatKeyCode(kb[action])}
            </button>
          </div>`
          )
          .join("")}
      </div>
    `;

    body.querySelector("#accentSelect").addEventListener("change", (e) => {
      updateSettings({ audioAccent: e.target.value });
    });
    body.querySelector("#dailyNewInput").addEventListener("change", (e) => {
      const n = Math.max(5, Math.min(200, Number(e.target.value) || 30));
      updateSettings({ dailyNewLimit: n });
    });
    const volSlider = body.querySelector("#audioVolumeRange");
    const volLabel = body.querySelector("#audioVolumeLabel");
    const volIconEl = body.querySelector("#settingsVolIcon");
    volSlider?.addEventListener("input", () => {
      const pct = Math.max(0, Math.min(100, Number(volSlider.value) || 0));
      const vol = pct / 100;
      if (vol > 0) lastNonZeroVolume = vol;
      setAudioVolume(vol);
      if (volLabel) volLabel.textContent = `${pct}%`;
      if (volIconEl) volIconEl.innerHTML = icon(volumeIconName(vol), 16);
    });
    volSlider?.addEventListener("change", () => {
      const vol = Math.max(0, Math.min(100, Number(volSlider.value) || 0)) / 100;
      updateSettings({ audioVolume: vol });
    });
    body.querySelector("#testVolumeBtn")?.addEventListener("click", () => {
      const accent = body.querySelector("#accentSelect")?.value || "us";
      const vol = Math.max(0, Math.min(100, Number(volSlider?.value ?? 90))) / 100;
      if (vol <= 0) {
        showToast("Âm lượng đang ở 0% — kéo thanh lên để nghe thử.", "info");
        return;
      }
      playSampleVoice(accent, vol);
    });
    body.querySelector("#autoPlayAudioToggle")?.addEventListener("change", (e) => {
      const checked = Boolean(e.target.checked);
      updateSettings({ autoPlayAudio: checked });
      showToast(checked ? "Đã bật tự đọc." : "Đã tắt tự đọc.", "info");
    });
    body.querySelector("#uiSfxToggle")?.addEventListener("change", (e) => {
      const checked = Boolean(e.target.checked);
      setUiSfxEnabled(checked);
      updateSettings({ enableUiSfx: checked });
      if (checked) playUiToggleSfx(true);
      showToast(checked ? "Đã bật âm thanh mèo kêu & bấm nút." : "Đã tắt âm thanh tương tác UI.", "info");
    });
    body.querySelector("#testMeowBtn")?.addEventListener("click", () => {
      const prev = isUiSfxEnabled();
      setUiSfxEnabled(true);
      playCatMeowSfx();
      if (!prev) setUiSfxEnabled(false);
    });
    body.querySelector("#resetKbBtn").addEventListener("click", () => {
      updateSettings({ keybindings: { ...DEFAULT_KEYBINDINGS } });
      emitKeybindingsChanged();
      openSettingsModal("shortcuts");
      showToast("Đã khôi phục phím tắt mặc định.");
    });
    body.querySelectorAll("[data-rebind]").forEach((btn) => {
      btn.addEventListener("click", () => {
        captureBindingAction = btn.dataset.rebind;
        openSettingsModal("shortcuts");
      });
    });
  } else if (validTab === "fsrs") {
    const optDate = s.fsrsOptimizedAt
      ? new Date(s.fsrsOptimizedAt).toLocaleString("vi-VN")
      : "Mặc định FSRS-7";
    const enabledFmts = normalizeSrsFormats(s.srsReviewFormats);
    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:14px">
        <div class="info-box" style="display:flex;flex-direction:column;gap:8px">
          <div class="row-inline" style="justify-content:space-between">
            <strong style="font-size:13.5px">FSRS-7 Dual-Stability (34 tham số chính thức)</strong>
            <span class="count-chip">S_long + S_short + Newton</span>
          </div>
          <div style="font-size:12.5px;color:var(--muted)">
            Đường cong quên 2 thành phần dài/ngắn hạn, giảm chấn độ khó có trọng số bất ngờ khi quên, và giải lịch ôn chính xác bằng Newton-Raphson.
          </div>
        </div>

        <div class="info-box" style="display:flex;flex-direction:column;gap:8px">
          <strong style="font-size:13.5px">Hình thức ôn SRS từ cũ</strong>
          <div class="row-inline" style="gap:14px">
            ${SRS_FORMAT_META.map(
              (fm) => `<label class="row-inline" style="cursor:pointer;font-size:13.5px;gap:6px">
                <input type="checkbox" data-settings-srs-fmt="${fm.id}" ${enabledFmts.includes(fm.id) ? "checked" : ""} />
                <span>${fm.label}</span>
              </label>`
            ).join("")}
          </div>
        </div>

        <div class="field-grid">
          <div class="field">
            <label for="retentionRange">Tỉ lệ nhớ: <strong id="retentionVal">${retPct}%</strong></label>
            <input id="retentionRange" type="range" min="80" max="95" step="1" value="${retPct}" />
          </div>
          <div class="field">
            <label for="maxIntervalSelect">Ôn tối đa</label>
            <select id="maxIntervalSelect" class="select">
              <option value="365" ${Number(s.maxInterval) === 365 ? "selected" : ""}>1 năm</option>
              <option value="1825" ${Number(s.maxInterval) === 1825 ? "selected" : ""}>5 năm</option>
              <option value="36500" ${!s.maxInterval || Number(s.maxInterval) >= 36500 ? "selected" : ""}>100 năm</option>
            </select>
          </div>
          <div class="field">
            <label for="learnStepsInput">Bước học (phút)</label>
            <input id="learnStepsInput" class="input" value="${escapeHtml((s.learningSteps || [1, 10]).join(", "))}" placeholder="1, 10" />
          </div>
          <div class="field">
            <label for="relearnStepsInput">Bước học lại (phút)</label>
            <input id="relearnStepsInput" class="input" value="${escapeHtml((s.relearningSteps || [10]).join(", "))}" placeholder="10" />
          </div>
        </div>

        <label class="uiverse-switch-row">
          <span class="uiverse-switch">
            <input type="checkbox" id="fuzzToggle" ${s.enableFuzz !== false ? "checked" : ""} />
            <span class="uiverse-slider"></span>
          </span>
          <span><strong>Cân bằng tải Fuzzing</strong> (dàn đều thẻ sang ngày ít lịch ôn)</span>
        </label>

        <div class="info-box" style="display:flex;flex-direction:column;gap:8px">
          <div class="row-inline" style="justify-content:space-between">
            <strong>FSRS-7 Optimizer (34 tham số)</strong>
            <span class="source-badge">${sampleCount}/30 mẫu</span>
          </div>
          <div style="font-size:12.5px;color:var(--muted)">
            Cập nhật: ${escapeHtml(optDate)}
            ${evalNow ? ` • Log-Loss: <strong>${evalNow.logLoss.toFixed(4)}</strong> • RMSE: <strong>${(evalNow.rmse * 100).toFixed(2)}%</strong>` : ""}
          </div>
          <div class="row-inline">
            <button type="button" class="btn btn-primary btn-sm" id="runOptimizerBtn">
              ${icon("cpu", 14)} Tối ưu 34 tham số
            </button>
            <button type="button" class="btn btn-sm" id="resetFsrsWeightsBtn">
              ${icon("refresh", 14)} Mặc định FSRS-7
            </button>
          </div>
        </div>

        <div class="field">
          <label for="weightsInput">34 tham số FSRS-7 (w0..w33)</label>
          <textarea id="weightsInput" class="textarea" style="min-height:84px;font-family:var(--font-mono);font-size:12px">${weights.join(", ")}</textarea>
          <div class="row-inline" style="justify-content:flex-end;margin-top:6px">
            <button type="button" class="btn btn-sm" id="saveWeightsBtn">Lưu 34 tham số</button>
          </div>
        </div>
      </div>
    `;

    body.querySelectorAll("[data-settings-srs-fmt]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const picked = [...body.querySelectorAll("[data-settings-srs-fmt]")]
          .filter((el) => el.checked)
          .map((el) => el.dataset.settingsSrsFmt);
        if (!picked.length) {
          cb.checked = true;
          showToast("Cần bật ít nhất 1 hình thức ôn.", "info");
          return;
        }
        updateSettings({ srsReviewFormats: normalizeSrsFormats(picked) });
      });
    });

    body.querySelector("#retentionRange").addEventListener("input", (e) => {
      const val = Number(e.target.value);
      body.querySelector("#retentionVal").textContent = `${val}%`;
      updateSettings({ desiredRetention: val / 100 });
    });
    body.querySelector("#maxIntervalSelect").addEventListener("change", (e) => {
      updateSettings({ maxInterval: Number(e.target.value) || 36500 });
      showToast("Đã cập nhật khoảng cách ôn tối đa.");
    });
    body.querySelector("#learnStepsInput").addEventListener("change", (e) => {
      const parsed = parseStepsInput(e.target.value, [1, 10]);
      e.target.value = parsed.join(", ");
      updateSettings({ learningSteps: parsed });
      showToast(`Đã lưu bước học: ${parsed.join("p → ")}p.`);
    });
    body.querySelector("#relearnStepsInput").addEventListener("change", (e) => {
      const parsed = parseStepsInput(e.target.value, [10]);
      e.target.value = parsed.join(", ");
      updateSettings({ relearningSteps: parsed });
      showToast(`Đã lưu bước học lại: ${parsed.join("p → ")}p.`);
    });
    body.querySelector("#fuzzToggle").addEventListener("change", (e) => {
      updateSettings({ enableFuzz: e.target.checked });
      showToast(e.target.checked ? "Đã bật cân bằng tải Fuzzing." : "Đã tắt Fuzzing.");
    });
    body.querySelector("#runOptimizerBtn").addEventListener("click", () => {
      const res = optimizeFsrsParameters(getReviewLogs(), weights, { minSamples: 30, iterations: 32 });
      if (!res.ok) {
        showToast(`Cần tối thiểu ${res.minSamples} lượt ôn lặp để tối ưu (hiện có ${res.sampleCount}). Hãy học thêm rồi quay lại nhé!`, "info");
        return;
      }
      if (res.improved) {
        updateSettings({
          fsrsVersion: 7,
          fsrsWeights: res.weights,
          fsrsOptimizedAt: Date.now(),
          fsrsMetrics: {
            logLoss: res.logLossAfter,
            rmse: res.rmseAfter,
            sampleCount: res.sampleCount,
          },
        });
        showToast(`Tối ưu FSRS-7 thành công! Log-Loss giảm ${res.logLossBefore} → ${res.logLossAfter}.`, "success");
      } else {
        showToast(`Bộ 34 tham số hiện tại đã tối ưu trên ${res.sampleCount} lượt ôn (Log-Loss ${res.logLossBefore}).`, "info");
      }
      openSettingsModal("fsrs");
      if (activeView === "stats") renderStatsView();
    });
    body.querySelector("#resetFsrsWeightsBtn").addEventListener("click", () => {
      updateSettings({ fsrsVersion: 7, fsrsWeights: [...FSRS7_DEFAULT_WEIGHTS], fsrsOptimizedAt: 0, fsrsMetrics: null });
      showToast("Đã khôi phục 34 tham số mặc định FSRS-7.");
      openSettingsModal("fsrs");
      if (activeView === "stats") renderStatsView();
    });
    body.querySelector("#saveWeightsBtn").addEventListener("click", () => {
      const nums = body
        .querySelector("#weightsInput")
        .value.split(/[,\s]+/)
        .map((x) => Number(x.trim()))
        .filter((n) => Number.isFinite(n));
      if (nums.length !== 34) {
        showToast(`Cần đúng 34 số cho FSRS-7 (bạn nhập ${nums.length} số).`, "error");
        return;
      }
      updateSettings({ fsrsVersion: 7, fsrsWeights: normalizeWeights(nums), fsrsOptimizedAt: Date.now() });
      showToast("Đã lưu 34 tham số FSRS-7!", "success");
      openSettingsModal("fsrs");
    });
  } else {
    const cfg = loadSyncConfig();
    const sub = ["google", "server", "gist", "backup"].includes(settingsSyncSubtab)
      ? settingsSyncSubtab
      : "google";
    const googleSvg = `<svg class="google-g-svg" width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;
    body.innerHTML = `
      <div class="tabs" style="margin-bottom:14px">
        <button type="button" class="tab-btn ${sub === "google" ? "is-active" : ""}" data-sync-sub="google">Google</button>
        <button type="button" class="tab-btn ${sub === "server" ? "is-active" : ""}" data-sync-sub="server">PIN</button>
        <button type="button" class="tab-btn ${sub === "gist" ? "is-active" : ""}" data-sync-sub="gist">Gist</button>
        <button type="button" class="tab-btn ${sub === "backup" ? "is-active" : ""}" data-sync-sub="backup">Sao lưu</button>
      </div>
      <div id="syncTabBody"></div>
    `;
    body.querySelectorAll("[data-sync-sub]").forEach((btn) => {
      btn.addEventListener("click", () => openSettingsModal("sync", { syncSubtab: btn.dataset.syncSub }));
    });

    const subBody = body.querySelector("#syncTabBody");
    if (sub === "google") {
      const isLocalIp = window.location.hostname === "127.0.0.1";
      const currentOrigin = window.location.origin;
      const localhostOrigin = isLocalIp
        ? `${window.location.protocol}//localhost${window.location.port ? ":" + window.location.port : ""}`
        : currentOrigin;
      const lastSyncStr = cfg.lastSyncedAt
        ? new Date(cfg.lastSyncedAt).toLocaleString("vi-VN")
        : "Chưa đồng bộ";

      if (cfg.authProvider === "google" && (cfg.token || cfg.googleEmail)) {
        subBody.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:14px">
            <div class="google-profile-card">
              ${
                cfg.googlePicture
                  ? `<img class="google-profile-avatar" src="${escapeHtml(cfg.googlePicture)}" alt="" width="48" height="48" referrerpolicy="no-referrer" />`
                  : `<span class="google-profile-avatar is-fallback">${googleSvg}</span>`
              }
              <div style="min-width:0;flex:1">
                <div style="font-weight:800;font-size:15px;color:var(--ink)">${escapeHtml(cfg.googleName || "Tài khoản Google")}</div>
                <div style="font-size:13px;color:var(--muted);word-break:break-all">${escapeHtml(cfg.googleEmail || cfg.username)}</div>
                <div style="font-size:12px;color:var(--rating-good);font-weight:700;margin-top:2px">Google Drive &amp; Máy chủ • ${escapeHtml(lastSyncStr)}</div>
              </div>
            </div>
            <div class="row-inline">
              <button type="button" class="btn btn-primary" id="googleSyncNowBtn">${icon("refresh", 14)} Đồng bộ ngay</button>
              <button type="button" class="btn" id="googleSwitchAccountBtn">${googleSvg} Đổi tài khoản</button>
              <button type="button" class="btn btn-danger" id="googleLogoutBtn">Đăng xuất</button>
            </div>
          </div>
        `;
        subBody.querySelector("#googleSyncNowBtn")?.addEventListener("click", async () => {
          const r = await syncNow();
          if (r.ok) {
            showToast("Đã đồng bộ với Google Drive & Máy chủ!", "success");
            applyTheme(getSettings().theme);
            renderDashboard();
            openSettingsModal("sync", { syncSubtab: "google" });
            return;
          }
          if (r.authError) {
            try {
              await signInWithGoogle({ silent: false });
              showToast("Đã làm mới phiên Google & đồng bộ thành công!", "success");
              applyTheme(getSettings().theme);
              renderDashboard();
              openSettingsModal("sync", { syncSubtab: "google" });
            } catch (err) {
              showToast(err.message || "Không thể làm mới phiên Google.", "error");
            }
          } else {
            showToast(r.error || "Không thể đồng bộ lúc này.", "error");
          }
        });
        subBody.querySelector("#googleSwitchAccountBtn")?.addEventListener("click", async () => {
          try {
            await signInWithGoogle({ silent: false });
            showToast("Đã chuyển tài khoản Google & đồng bộ!", "success");
            applyTheme(getSettings().theme);
            renderDashboard();
            openSettingsModal("sync", { syncSubtab: "google" });
          } catch (err) {
            showToast(err.message || "Đăng nhập Google thất bại.", "error");
          }
        });
        subBody.querySelector("#googleLogoutBtn")?.addEventListener("click", () => {
          logoutAccount();
          showToast("Đã đăng xuất khỏi Google.", "info");
          openSettingsModal("sync", { syncSubtab: "google" });
        });
      } else {
        const hasClientId = Boolean(cfg.googleClientId);
        subBody.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:14px">
            ${
              hasClientId
                ? `<div class="settings-section-card" style="align-items:flex-start">
                    <div style="font-size:13.5px;color:var(--ink-secondary)">
                      Đăng nhập 1 chạm bằng Gmail để tự động lưu &amp; gộp tiến độ giữa <strong>Điện thoại</strong> và <strong>Laptop</strong> qua Google Drive cá nhân — không lo mất sao lưu khi vào lại web.
                    </div>
                    ${
                      isLocalIp
                        ? `<div class="info-box" style="width:100%;font-size:12.5px">
                            Google yêu cầu địa chỉ <code>localhost</code> thay vì <code>127.0.0.1</code> khi thử trên máy tính.
                            <a href="${escapeHtml(localhostOrigin)}" style="font-weight:800;color:var(--accent);margin-left:4px">Mở bằng ${escapeHtml(localhostOrigin)} →</a>
                          </div>`
                        : ""
                    }
                    <button type="button" class="btn btn-google-signin" id="googleSignInBtn">
                      ${googleSvg}
                      <span>Đăng nhập bằng Google</span>
                    </button>
                  </div>`
                : `<div class="info-box" style="font-size:13.5px">
                    <strong>Đăng nhập Google (đồng bộ Điện thoại &amp; Laptop):</strong><br/>
                    Dán mã <code>Google OAuth Client ID</code> 1 lần duy nhất ở bên dưới. Máy chủ sẽ tự lưu để lần sau mở trên điện thoại chỉ cần bấm 1 nút <strong>Đăng nhập bằng Google</strong>.
                  </div>`
            }

            <details class="settings-section-card" ${hasClientId ? "" : "open"}>
              <summary style="cursor:pointer;font-weight:800;font-size:13.5px;color:var(--ink)">
                ${hasClientId ? "Cấu hình Google Client ID" : "Thiết lập Google Client ID (1 lần duy nhất)"}
              </summary>
              <form id="googleClientIdForm" style="display:flex;flex-direction:column;gap:10px;margin-top:10px">
                <div class="field">
                  <label for="googleClientIdInput">Google Web Client ID</label>
                  <input id="googleClientIdInput" class="input" value="${escapeHtml(cfg.googleClientId || "")}" placeholder="1234567890-xxxx.apps.googleusercontent.com" />
                </div>
                <div class="row-inline">
                  <button type="submit" class="btn btn-primary btn-sm">Lưu &amp; Bật Google</button>
                  <button type="button" class="btn btn-sm" id="copyOriginBtn">Sao chép Origin (${escapeHtml(localhostOrigin)})</button>
                </div>
              </form>
              <ol style="margin:10px 0 0;padding-left:18px;font-size:12.5px;color:var(--muted);display:flex;flex-direction:column;gap:5px">
                <li>Mở <a href="https://console.cloud.google.com/apis/library/drive.googleapis.com" target="_blank" rel="noopener" style="color:var(--accent);font-weight:700">Google Drive API</a> và bấm <strong>Enable</strong>.</li>
                <li>Vào <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener" style="color:var(--accent);font-weight:700">Google Cloud Credentials</a> → <strong>Create Credentials → OAuth client ID → Web application</strong>.</li>
                <li>Thêm link web vào ô <strong>Authorized JavaScript origins</strong> (ví dụ <code>${escapeHtml(localhostOrigin)}</code> và <code>https://flashcard-hu8k.onrender.com</code>), rồi dán mã Client ID vào ô trên.</li>
              </ol>
            </details>
          </div>
        `;

        // Auto-sync googleClientId from server if empty on this device
        if (!hasClientId) {
          fetchServerHealth().then((health) => {
            if (mySid !== modalSessionId) return;
            if (health?.googleClientId) {
              openSettingsModal("sync", { syncSubtab: "google" });
            }
          });
        }

        subBody.querySelector("#googleSignInBtn")?.addEventListener("click", async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          try {
            const res = await signInWithGoogle({ silent: false });
            showToast(
              res.driveSynced
                ? `Đăng nhập Google thành công (${res.email || res.name}) & đã sao lưu Google Drive!`
                : `Đăng nhập Google thành công (${res.email || res.name})!`,
              "success"
            );
            applyTheme(getSettings().theme);
            renderDashboard();
            openSettingsModal("sync", { syncSubtab: "google" });
          } catch (err) {
            showToast(err.message || "Đăng nhập Google thất bại.", "error");
            btn.disabled = false;
          }
        });

        subBody.querySelector("#googleClientIdForm")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const cid = document.getElementById("googleClientIdInput")?.value.trim() || "";
          try {
            await saveGoogleClientIdToServer(cid);
            showToast(
              cid ? "Đã lưu Google Client ID! Bạn có thể bấm Đăng nhập bằng Google ngay." : "Đã xóa Google Client ID.",
              "success"
            );
            openSettingsModal("sync", { syncSubtab: "google" });
          } catch (err) {
            showToast(err.message || "Google Client ID không hợp lệ.", "error");
          }
        });

        subBody.querySelector("#copyOriginBtn")?.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(localhostOrigin);
            showToast(`Đã sao chép: ${localhostOrigin}`, "success");
          } catch {
            showToast(`Origin của bạn: ${localhostOrigin}`, "info");
          }
        });
      }
    } else if (sub === "server") {
      subBody.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:12px">
          <div id="syncLanInfo"></div>
          ${
            cfg.token && cfg.authProvider !== "google"
              ? `<div class="info-box">Tài khoản: <strong>@${escapeHtml(cfg.username)}</strong>${cfg.rememberLogin !== false && cfg.savedPin ? ' <span class="source-badge" style="margin-left:6px">Tự khôi phục phiên</span>' : ""}</div>
                 <div class="row-inline">
                   <button type="button" class="btn btn-primary" id="syncNowBtn">Đồng bộ ngay</button>
                   <button type="button" class="btn btn-danger" id="logoutBtn">Đăng xuất</button>
                 </div>`
              : `<form id="syncAuthForm" style="display:flex;flex-direction:column;gap:10px">
                   <div class="field"><label>Tài khoản</label><input id="syncUsername" class="input" required placeholder="minh_english" /></div>
                   <div class="field"><label>Mã PIN (≥ 4 ký tự)</label><input id="syncPin" class="input" type="password" required minlength="4" placeholder="••••" /></div>
                   <label class="uiverse-switch-row">
                     <span class="uiverse-switch"><input type="checkbox" id="syncRememberToggle" checked /><span class="uiverse-slider"></span></span>
                     <span>Tự duy trì đăng nhập &amp; chống lỗi khi vào lại web</span>
                   </label>
                   <div class="row-inline">
                     <button type="submit" class="btn btn-primary" data-auth-mode="register">Đăng ký</button>
                     <button type="button" class="btn" id="syncLoginBtn">Đăng nhập</button>
                   </div>
                 </form>`
          }
        </div>
      `;
      fetchServerHealth().then((health) => {
        if (mySid !== modalSessionId) return;
        const lanEl = document.getElementById("syncLanInfo");
        if (lanEl && health?.lanUrls?.length) {
          lanEl.innerHTML = `<div class="info-box">LAN: <strong>${health.lanUrls.map(escapeHtml).join(", ")}</strong></div>`;
        }
      });
      subBody.querySelector("#syncNowBtn")?.addEventListener("click", async () => {
        const r = await syncNow();
        showToast(r.ok ? "Đã đồng bộ dữ liệu!" : r.error || "Không thể đồng bộ", r.ok ? "success" : "error");
        renderDashboard();
      });
      subBody.querySelector("#logoutBtn")?.addEventListener("click", () => {
        logoutAccount();
        openSettingsModal("sync", { syncSubtab: "server" });
      });
      subBody.querySelector("#syncAuthForm")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          const remember = document.getElementById("syncRememberToggle")?.checked !== false;
          await registerAccount(
            document.getElementById("syncUsername").value,
            document.getElementById("syncPin").value,
            "",
            remember
          );
          showToast("Đã tạo tài khoản đồng bộ!", "success");
          openSettingsModal("sync", { syncSubtab: "server" });
          renderDashboard();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
      subBody.querySelector("#syncLoginBtn")?.addEventListener("click", async () => {
        try {
          const remember = document.getElementById("syncRememberToggle")?.checked !== false;
          await loginAccount(
            document.getElementById("syncUsername").value,
            document.getElementById("syncPin").value,
            "",
            remember
          );
          showToast("Đăng nhập & đồng bộ thành công!", "success");
          openSettingsModal("sync", { syncSubtab: "server" });
          renderDashboard();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    } else if (sub === "gist") {
      subBody.innerHTML = `
        <form id="gistForm" style="display:flex;flex-direction:column;gap:12px">
          <div class="field"><label>GitHub Token (quyền <code>gist</code>)</label><input id="gistTokenInput" class="input" type="password" value="${escapeHtml(cfg.githubToken || "")}" placeholder="ghp_..." /></div>
          <div class="field"><label>Gist ID (tùy chọn)</label><input id="gistIdInput" class="input" value="${escapeHtml(cfg.gistId || "")}" placeholder="Tự động" /></div>
          <div class="row-inline">
            <button type="submit" class="btn btn-primary">Lưu &amp; Đồng bộ</button>
            <button type="button" class="btn" id="clearGistBtn">Xóa</button>
          </div>
        </form>
      `;
      subBody.querySelector("#gistForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        saveSyncConfig({
          githubToken: document.getElementById("gistTokenInput").value.trim(),
          gistId: document.getElementById("gistIdInput").value.trim(),
        });
        const r = await syncNow();
        showToast(r.ok ? "Đã đồng bộ GitHub Gist!" : r.error || "Lỗi đồng bộ", r.ok ? "success" : "error");
        renderDashboard();
      });
      subBody.querySelector("#clearGistBtn").addEventListener("click", () => {
        saveSyncConfig({ githubToken: "", gistId: "" });
        openSettingsModal("sync", { syncSubtab: "gist" });
      });
    } else {
      subBody.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:14px">
          <div class="info-box">Xuất / nhập toàn bộ dữ liệu (.json).</div>
          <div class="row-inline">
            <button type="button" class="btn btn-primary" id="exportJsonBtn">Xuất file</button>
            <label class="btn" style="cursor:pointer">Nhập file<input id="importJsonInput" type="file" accept=".json" hidden /></label>
          </div>
        </div>
      `;
      subBody.querySelector("#exportJsonBtn").addEventListener("click", () => {
        const blob = exportBackupBlob();
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `torisfl-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(a.href);
      });
      subBody.querySelector("#importJsonInput").addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const parsed = JSON.parse(await file.text());
          await replaceWithSnapshot(parsed);
          applyTheme(getSettings().theme);
          renderDashboard();
          showToast("Đã khôi phục dữ liệu từ file sao lưu!", "success");
          closeModal();
        } catch (err) {
          showToast(err.message || "File sao lưu không hợp lệ.", "error");
        }
      });
    }
  }
}

function openSyncModal(activeTab = "google") {
  openSettingsModal("sync", { syncSubtab: activeTab });
}

/* ==================== GLOBAL KEYBOARD HANDLER ==================== */
function handleGlobalKeydown(e) {
  if (captureBindingAction) {
    e.preventDefault();
    if (e.code === "Escape") {
      captureBindingAction = null;
      openSettingsModal("shortcuts");
      return;
    }
    const { bindings, swappedWith } = rebindAction(
      getSettings().keybindings,
      captureBindingAction,
      e.code
    );
    updateSettings({ keybindings: bindings });
    emitKeybindingsChanged();
    const label = KEYBINDING_LABELS[captureBindingAction];
    const swapMsg = swappedWith
      ? ` (đã hoán đổi với ${KEYBINDING_LABELS[swappedWith]})`
      : "";
    showToast(`Đã gán ${formatKeyCode(e.code)} cho "${label}"${swapMsg}.`, "success");
    captureBindingAction = null;
    openSettingsModal("shortcuts");
    return;
  }

  const openBackdrop = document.getElementById("modalBackdrop");
  if (e.code === "Escape" && openBackdrop && !openBackdrop.hidden) {
    e.preventDefault();
    closeModal();
    return;
  }

  if (activeView !== "study" || !studySession) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  const kb = normalizeKeybindings(getSettings().keybindings);
  const typingInInput = isTypingTarget(document.activeElement);

  if (e.code === kb.exitSession) {
    e.preventDefault();
    stopActiveRecognition();
    studySession = null;
    switchView("decks");
    return;
  }

  const isTextStudyMode = studySession.mode === "typing" || studySession.mode === "dictation";
  if (isTextStudyMode && studySession.typingChecked) {
    if (e.code === "Enter") {
      e.preventDefault();
      rateCurrentCard(studySession.suggestedRating);
      return;
    }
    if (typingInInput && !document.activeElement?.readOnly) return;
  } else if (typingInInput) {
    return;
  }

  const card = studySession.queue[0];

  // Shared audio / mic / undo shortcuts
  if (card && e.code === kb.playUk) {
    e.preventDefault();
    playWordAudio(card, "uk", 1.0);
    return;
  }
  if (card && e.code === kb.playUs) {
    e.preventDefault();
    playWordAudio(card, "us", 1.0);
    return;
  }
  if (card && e.code === kb.slowAudio) {
    e.preventDefault();
    playWordAudio(card, getSettings().audioAccent || "us", 0.75);
    return;
  }
  if (card && e.code === kb.pronounce && studySession.mode !== "quiz") {
    e.preventDefault();
    triggerPronunciationCheck();
    return;
  }
  if (card && e.code === kb.bury) {
    e.preventDefault();
    buryCurrentCard();
    return;
  }
  if (card && e.code === kb.suspend) {
    e.preventDefault();
    suspendCurrentCard();
    return;
  }
  if (e.code === kb.undo && studySession.mode !== "pronounce") {
    e.preventDefault();
    undoLastReview();
    return;
  }

  if (studySession.mode === "flashcard") {
    if (e.code === kb.flip) {
      e.preventDefault();
      toggleFlip();
    } else if (studySession.flipped && e.code === kb.rateAgain) {
      e.preventDefault();
      rateCurrentCard(RATING.AGAIN);
    } else if (studySession.flipped && e.code === kb.rateHard) {
      e.preventDefault();
      rateCurrentCard(RATING.HARD);
    } else if (studySession.flipped && e.code === kb.rateGood) {
      e.preventDefault();
      rateCurrentCard(RATING.GOOD);
    } else if (studySession.flipped && e.code === kb.rateEasy) {
      e.preventDefault();
      rateCurrentCard(RATING.EASY);
    }
  } else if (isTextStudyMode && studySession.typingChecked) {
    if (e.code === kb.rateAgain) {
      e.preventDefault();
      rateCurrentCard(RATING.AGAIN);
    } else if (e.code === kb.rateHard) {
      e.preventDefault();
      rateCurrentCard(RATING.HARD);
    } else if (e.code === kb.rateGood) {
      e.preventDefault();
      rateCurrentCard(RATING.GOOD);
    } else if (e.code === kb.rateEasy) {
      e.preventDefault();
      rateCurrentCard(RATING.EASY);
    }
  } else if (studySession.mode === "quiz") {
    if (studySession.quizSelectedIdx < 0) {
      if (e.code === "Digit1") { e.preventDefault(); selectQuizOption(0); }
      else if (e.code === "Digit2") { e.preventDefault(); selectQuizOption(1); }
      else if (e.code === "Digit3") { e.preventDefault(); selectQuizOption(2); }
      else if (e.code === "Digit4") { e.preventDefault(); selectQuizOption(3); }
    } else if (e.code === "Enter" || e.code === "Space") {
      e.preventDefault();
      rateCurrentCard(studySession.suggestedRating);
    } else if (e.code === kb.rateAgain) {
      e.preventDefault();
      rateCurrentCard(RATING.AGAIN);
    } else if (e.code === kb.rateHard) {
      e.preventDefault();
      rateCurrentCard(RATING.HARD);
    } else if (e.code === kb.rateGood) {
      e.preventDefault();
      rateCurrentCard(RATING.GOOD);
    } else if (e.code === kb.rateEasy) {
      e.preventDefault();
      rateCurrentCard(RATING.EASY);
    }
  }
}

/* ==================== BOOTSTRAP ==================== */
async function bootstrap() {
  await initStorage();
  setOnMutation(() => scheduleDebouncedSync(1500));

  onSyncStatus(({ state, message, config }) => {
    const pill = document.getElementById("openSyncBtn");
    const txt = document.getElementById("syncStatusText");
    if (!pill || !txt) return;
    pill.dataset.state = state;
    txt.textContent = message;
    let avatarEl = pill.querySelector(".sync-avatar");
    const pic = config?.authProvider === "google" ? config.googlePicture : "";
    if (pic) {
      if (!avatarEl) {
        avatarEl = document.createElement("img");
        avatarEl.className = "sync-avatar";
        avatarEl.alt = "";
        avatarEl.width = 20;
        avatarEl.height = 20;
        avatarEl.referrerPolicy = "no-referrer";
        pill.insertBefore(avatarEl, txt);
      }
      avatarEl.src = pic;
    } else if (avatarEl) {
      avatarEl.remove();
    }
  });

  applyTheme(getSettings().theme || "tid");
  document.documentElement.dataset.pixelCursor = String(getSettings().enablePixelCursor !== false);
  setPixelBurstsEnabled(getSettings().enablePixelBursts !== false);
  initMotionTokens();
  const initVol = typeof getSettings().audioVolume === "number" ? getSettings().audioVolume : 0.9;
  setAudioVolume(initVol);
  if (initVol > 0) lastNonZeroVolume = initVol;
  setUiSfxEnabled(getSettings().enableUiSfx !== false);
  initBgmFromSettings(getSettings());

  const updateBgmHeaderPill = (bgm) => {
    const btn = document.getElementById("bgmQuickBtn");
    const lbl = document.getElementById("bgmQuickLabel");
    if (!btn || !lbl) return;
    btn.dataset.playing = String(Boolean(bgm.playing));
    lbl.textContent = bgm.playing ? (bgm.trackMeta.shortTitle || bgm.trackMeta.title.slice(0, 12)) : "Nhạc";
    btn.title = bgm.playing
      ? `Đang phát: ${bgm.trackMeta.title} — Bấm để tắt (Chuột phải mở chọn nhạc)`
      : "Bật nhạc nền dịu nhẹ (Chuột phải mở chọn bài trong Cài đặt)";
  };
  onBgmStateChange(updateBgmHeaderPill);
  updateBgmHeaderPill(getBgmState());

  const bgmBtn = document.getElementById("bgmQuickBtn");
  bgmBtn?.addEventListener("click", () => {
    const playing = toggleBgm();
    updateSettings({ bgmEnabled: playing });
    const st = getBgmState();
    showToast(
      playing ? `Đang phát nhạc nền: ${st.trackMeta.title}` : "Đã tạm dừng nhạc nền.",
      playing ? "success" : "info"
    );
  });
  bgmBtn?.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    openSettingsModal("music");
  });

  // Global smart tactile UI click & toggle feedback (zero double-sound on mascots, word audio & arcade)
  document.addEventListener(
    "click",
    (e) => {
      const target = e.target?.closest?.(
        "button, .nav-btn, .tab-btn, .theme-swatch-btn, .cat-variant-btn, .img-pick-tile, .bgm-track-card, .mode-pill-btn, .link-btn, .sync-pill, .icon-btn, .bgm-pill"
      );
      if (!target || target.disabled) return;
      if (target.dataset.silentClick === "1") return;
      if (target.closest(".mascot-actor, #toriFooterBrand, #arcadeStage, #toriIntroSplash")) return;
      if (
        target.matches(
          "[data-test-audio], [data-stats-audio], [data-play-uk], [data-play-us], .audio-btn, .rate-btn, #testVolumeBtn, #pixelGuideFab"
        )
      ) {
        return;
      }
      if (target.matches(".nav-btn, .tab-btn")) {
        playUiTabSfx();
      } else if (target.matches(".btn-danger, .is-danger")) {
        playUiButtonSfx("danger");
      } else if (target.id === "closeModalBtn") {
        playUiButtonSfx("close");
      } else if (target.matches(".btn-primary, .btn-arcade, .btn-yellow, .bgm-track-card")) {
        playUiButtonSfx("primary");
      } else {
        playUiButtonSfx("default");
      }
    },
    true
  );

  document.addEventListener(
    "change",
    (e) => {
      const inp = e.target;
      if (inp && inp.type === "checkbox" && inp.id !== "uiSfxToggle") {
        playUiToggleSfx(Boolean(inp.checked));
      }
    },
    true
  );

  initAmbient3DScene();
  runIntroSplash();
  const footerBrandHost = document.getElementById("toriFooterBrand");
  if (footerBrandHost) {
    mountToriBrandAnimation(footerBrandHost, { variant: "footer", loop: true, autoPlay: true });
  }
  renderDashboard();
  bindInteractiveMascots(document.getElementById("viewImport"));
  bindInteractiveMascots(document.getElementById("viewArcade"));
  requestAnimationFrame(() => {
    updateNavIndicator();
  });
  let navResizeTimer = null;
  window.addEventListener("resize", () => {
    updateNavIndicator();
    clearTimeout(navResizeTimer);
    navResizeTimer = setTimeout(() => {
      updateNavIndicator();
    }, 180);
  });

  document.getElementById("brandHomeBtn").addEventListener("click", () => {
    studySession = null;
    switchView("decks");
  });
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      studySession = null;
      switchView(btn.dataset.view);
    });
  });
  document.getElementById("newDeckBtn").addEventListener("click", openCreateDeckModal);
  document.getElementById("quickImportBtn").addEventListener("click", () => switchView("import"));
  document.getElementById("openSettingsBtn").addEventListener("click", () => openSettingsModal("appearance"));
  document.getElementById("openSyncBtn").addEventListener("click", () => openSettingsModal("sync"));
  document.getElementById("pixelGuideFab")?.addEventListener("click", () => {
    playCatMeowSfx();
    openQuickGuideModal();
  });

  document.getElementById("modalBackdrop").addEventListener("click", (e) => {
    if (e.target.id === "modalBackdrop") closeModal();
  });

  const dropzone = document.getElementById("importDropzone");
  const fileInput = document.getElementById("importFileInput");
  const handleFile = async (file) => {
    if (!file) return;
    try {
      const rows = await parseImportFile(file);
      populateMappingUI(rows, `File: ${file.name} (${rows.length} dòng)`);
      if (!document.getElementById("importDeckName").value) {
        document.getElementById("importDeckName").value = file.name.replace(/\.[^.]+$/, "");
      }
    } catch (err) {
      showToast(err.message, "error");
    }
  };
  dropzone.addEventListener("click", () => fileInput.click());
  dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });
  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("is-dragover");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("is-dragover"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("is-dragover");
    handleFile(e.dataTransfer.files?.[0]);
  });
  fileInput.addEventListener("change", async (e) => {
    await handleFile(e.target.files?.[0]);
    fileInput.value = "";
  });
  document.getElementById("importExistingDeck").addEventListener("change", (e) => {
    pendingImportTargetDeckId = e.target.value || "";
    renderImportTargetBanner();
    syncImportDeckNameState();
  });
  document.getElementById("parsePasteBtn").addEventListener("click", () => {
    const raw = document.getElementById("importPasteArea").value;
    const rows = parseRawTextToRows(raw);
    if (!rows.length) {
      showToast("Chưa có dữ liệu dán để phân tích.", "error");
      return;
    }
    populateMappingUI(rows, `Văn bản dán (${rows.length} dòng)`);
  });
  document.getElementById("downloadSampleCsvBtn").addEventListener("click", () => {
    const blob = new Blob(["\uFEFF" + SAMPLE_CSV_CONTENT], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "torisfl-sample.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  });
  ["colWordSelect", "colMeaningSelect", "colPosSelect", "colExampleSelect", "importHasHeader"].forEach((id) => {
    document.getElementById(id).addEventListener("change", renderImportPreview);
  });
  document.getElementById("runImportBtn").addEventListener("click", runImport);
  document.getElementById("clearImportBtn").addEventListener("click", () => {
    importRows = [];
    document.getElementById("importMappingSection").hidden = true;
    document.getElementById("importPasteArea").value = "";
    document.getElementById("importSourceLabel").textContent = "";
  });

  arcade = new ArcadeController(
    document.getElementById("arcadeStage"),
    () => renderArcadeMenu(),
    showToast
  );
  document.querySelectorAll("[data-game]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sel = document.getElementById("arcadeDeckSelect").value;
      const cards = sel === "__all__" ? getCards() : getCards(sel);
      if (cards.length < 4) {
        showToast("Cần ít nhất 4 từ vựng trong bộ đã chọn để chơi.", "error");
        return;
      }
      document.getElementById("arcadeMenu").hidden = true;
      document.getElementById("arcadeStage").hidden = false;
      arcade.startGame(btn.dataset.game, cards, getSettings().audioAccent || "us");
    });
  });

  window.addEventListener("keydown", handleGlobalKeydown);
  window.addEventListener("lexivault:keybindings-changed", () => {
    if (activeView === "study") renderStudyView();
  });

  window.addEventListener("online", () => {
    const cfg = loadSyncConfig();
    if (cfg.autoSync && (cfg.token || cfg.githubToken)) {
      syncNow().then(() => {
        applyTheme(getSettings().theme || "tid");
        setAudioVolume(typeof getSettings().audioVolume === "number" ? getSettings().audioVolume : 0.9);
        if (activeView === "decks") renderDashboard();
        if (activeView === "stats") renderStatsView();
      });
    }
  });
  window.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      const cfg = loadSyncConfig();
      if (cfg.autoSync && (cfg.token || cfg.githubToken)) {
        syncNow().then(() => {
          applyTheme(getSettings().theme || "tid");
          setAudioVolume(typeof getSettings().audioVolume === "number" ? getSettings().audioVolume : 0.9);
          if (activeView === "decks") renderDashboard();
          if (activeView === "stats") renderStatsView();
        });
      }
    }
  });
  // Background health check so mobile/new devices auto-receive saved Google Client ID from server
  fetchServerHealth().catch(() => {});
  const cfg = loadSyncConfig();
  if (cfg.token || cfg.githubToken || cfg.googleAccessToken) {
    syncNow().then(() => {
      applyTheme(getSettings().theme || "tid");
      setAudioVolume(typeof getSettings().audioVolume === "number" ? getSettings().audioVolume : 0.9);
      if (activeView === "decks") renderDashboard();
    });
  }

  window.runLexiVaultSelfTests = runLexiVaultSelfTests;

  if ("serviceWorker" in navigator && !window.location.search.includes("selftest=1")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  if (new URLSearchParams(window.location.search).get("selftest") === "1") {
    const report = await runLexiVaultSelfTests();
    const pre = document.createElement("pre");
    pre.id = "selftestReport";
    pre.className = "info-box";
    pre.style.marginBottom = "18px";
    pre.style.fontFamily = "var(--font-mono)";
    pre.style.fontSize = "12px";
    pre.style.overflowX = "auto";
    pre.textContent = JSON.stringify(report, null, 2);
    document.querySelector(".app-main")?.prepend(pre);
  }

  if (new URLSearchParams(window.location.search).get("bench") === "1") {
    const sampleFrames = (durationMs) =>
      new Promise((resolve) => {
        const deltas = [];
        let last = 0;
        const start = performance.now();
        const tick = (now) => {
          if (last > 0) deltas.push(now - last);
          last = now;
          if (now - start < durationMs) requestAnimationFrame(tick);
          else resolve(deltas);
        };
        requestAnimationFrame(tick);
      });

    await new Promise((r) => setTimeout(r, 250));
    const canvasBeforeIdle = getCanvasFrameStats().framesDrawn;
    await sampleFrames(500);
    const canvasAfterIdle = getCanvasFrameStats();
    const idleCanvasFrames = canvasAfterIdle.framesDrawn - canvasBeforeIdle;

    const deltas = [];
    const collect = (arr) => deltas.push(...arr);
    switchView("stats");
    collect(await sampleFrames(420));
    switchView("decks");
    collect(await sampleFrames(420));
    openSettingsModal("shortcuts");
    collect(await sampleFrames(320));
    closeModal();
    collect(await sampleFrames(280));
    const firstDeck = getDecks()[0];
    if (firstDeck) {
      startStudySession(firstDeck.id, "flashcard");
      collect(await sampleFrames(260));
      toggleFlip();
      collect(await sampleFrames(620));
      studySession = null;
      switchView("decks");
      collect(await sampleFrames(300));
    }

    const sorted = [...deltas].sort((a, b) => a - b);
    const avg = deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : 0;
    const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
    const p95 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 0;
    const max = sorted.length ? sorted[sorted.length - 1] : 0;
    let activeBackdropBlurs = 0;
    document.querySelectorAll("*").forEach((el) => {
      const bf = getComputedStyle(el).backdropFilter;
      if (bf && bf !== "none") activeBackdropBlurs += 1;
    });
    const activeWebglCanvases = [...document.querySelectorAll("canvas")].filter((c) => {
      if (c.id === "ambient3dCanvas" || c.id === "heroCatCanvas") return false;
      return Boolean(c.getContext?.("webgl2") || c.getContext?.("webgl"));
    }).length;
    const benchReport = {
      idleCanvasFrames,
      idleCanvasSleeping: canvasAfterIdle.isSleeping,
      activeWebglCanvases,
      activeBackdropBlurs,
      samples: deltas.length,
      medianFrameMs: Number(median.toFixed(2)),
      avgFrameMs: Number(avg.toFixed(2)),
      p95FrameMs: Number(p95.toFixed(2)),
      maxFrameMs: Number(max.toFixed(2)),
      estimatedFps: median > 0 ? Math.round(1000 / median) : 0,
    };
    const pre = document.createElement("pre");
    pre.id = "benchReport";
    pre.className = "info-box";
    pre.style.marginBottom = "18px";
    pre.style.fontFamily = "var(--font-mono)";
    pre.style.fontSize = "12px";
    pre.textContent = JSON.stringify(benchReport, null, 2);
    document.querySelector(".app-main")?.prepend(pre);
  }
}

bootstrap();
