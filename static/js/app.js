/**
 * LexiVault v2 Main Application Controller.
 * Connects FSRS-4.5, Flashcard, Typing Recall, Dictation, 4-Choice Quiz,
 * Speech Pronunciation Studio, 30-Day Analytics + Leech Deck, Import Enrichment, Sync & Arcade.
 */

import {
  buildDueCountsByDay,
  buildStudyQueue,
  FSRS6_DEFAULT_WEIGHTS,
  getDeckProgress,
  isCardBuried,
  isCardSuspended,
  MS_PER_DAY,
  normalizeWeights,
  parseStepsInput,
  previewRatings,
  RATING,
  scheduleCard,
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
  initInteractive3DTilt,
  refreshAmbientTheme,
  triggerBurst,
} from "./scene3d.js";
import {
  applyLiquidGlass,
  destroyGlass,
  destroyGlassTree,
  refreshAllGlass,
} from "./glass.js";
import {
  animateCardFollowThrough,
  animateDialogClose,
  animateDialogOpen,
  animatePopoverClose,
  animatePopoverOpen,
  animateToastEnter,
  animateToastExit,
  initMotionTokens,
  runPageTransition,
  runThemeIrisTransition,
} from "./motion.js";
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
  saveSyncConfig,
  scheduleDebouncedSync,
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
  { id: "fjord", name: "Sương Bắc Âu", swatch: "radial-gradient(#c6d2e1 1px, #edf2f7 1px)" },
  { id: "forest", name: "Rừng Thông Tĩnh", swatch: "repeating-linear-gradient(-45deg, #d5eae0 0 2px, #ebf2ed 2px 10px)" },
  { id: "midnight", name: "Đêm Tĩnh Lặng", swatch: "linear-gradient(135deg, #0d1520, #163350)" },
  { id: "oxford", name: "Thư Viện Cổ Điển", swatch: "repeating-linear-gradient(#f5efe6 0 9px, #e3cfd2 9px 10px)" },
  { id: "sakura", name: "Sớm Hoa Anh Đào", swatch: "linear-gradient(135deg, #f9f0f3, #f3cdd8)" },
  { id: "obsidian", name: "Than Chì Tối Giản", swatch: "linear-gradient(135deg, #141417, #3a2c19)" },
];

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
  if (kind === "info") {
    applyLiquidGlass(el, "toast");
  }
  animateToastEnter(el);
  setTimeout(async () => {
    await animateToastExit(el);
    destroyGlass(el);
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
      triggerBurst(r.left + r.width / 2, r.top + r.height / 2, { preset, ring });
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
  const valid = THEMES.some((t) => t.id === themeId) ? themeId : "fjord";
  document.documentElement.dataset.theme = valid;
  renderThemePopover();
  refreshAmbientTheme();
}

function renderThemePopover() {
  const grid = document.getElementById("themeGrid");
  const current = document.documentElement.dataset.theme || "fjord";
  grid.innerHTML = THEMES.map(
    (t) => `
      <button type="button" class="theme-swatch-btn ${t.id === current ? "is-active" : ""}" data-theme-pick="${t.id}">
        <span class="swatch-preview" style="background:${t.swatch};background-size:10px 10px"></span>
        <span>${escapeHtml(t.name)}</span>
      </button>
    `
  ).join("");
  grid.querySelectorAll("[data-theme-pick]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const id = btn.dataset.themePick;
      const popover = document.getElementById("themePopover");
      const toggleBtn = document.getElementById("themeToggleBtn");
      const rect = btn.getBoundingClientRect();
      const ox = e.clientX || rect.left + rect.width / 2;
      const oy = e.clientY || rect.top + rect.height / 2;
      toggleBtn?.setAttribute("aria-expanded", "false");
      animatePopoverClose(popover).then(() => destroyGlass(popover));
      runThemeIrisTransition(ox, oy, () => {
        applyTheme(id);
        updateSettings({ theme: id });
        refreshAllGlass();
      });
      triggerBurst(ox, oy, { preset: "flip", ring: false, count: 16 });
    });
  });
}

function switchView(view) {
  const prevView = activeView;
  activeView = view;
  stopActiveRecognition();
  if (view !== "arcade" && arcade) arcade.destroy();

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
    triggerBurst(window.innerWidth / 2, Math.min(window.innerHeight * 0.34, 300), {
      preset: "page",
      ring: true,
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
      <span class="legend-item"><span class="legend-dot mat-master"></span>Thuộc vững (${analytics.masteredCount})</span>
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

  // Pick deck with highest due cards for quick start CTA
  let bestDeckId = null;
  let bestDue = -1;
  for (const d of decks) {
    const dp = getDeckProgress(allCards.filter((c) => c.deckId === d.id));
    if (dp.total > 0 && dp.dueTotal > bestDue) {
      bestDue = dp.dueTotal;
      bestDeckId = d.id;
    }
  }

  document.getElementById("statsStrip").innerHTML = `
    <div class="bento-tile bento-hero stagger-in" style="--stagger-i:0">
      <div class="bento-hero-top">
        <div>
          <div class="stat-label">${icon("target", 15)} Cần ôn hôm nay</div>
          <div class="stat-value" style="margin-top:4px">${prog.dueTotal} <span style="font-family:var(--font-sans);font-size:15px;font-weight:500;color:var(--muted)">/ ${prog.total} thẻ</span></div>
        </div>
        <button type="button" class="btn btn-primary" id="heroQuickStudyBtn" ${!bestDeckId ? "disabled" : ""}>
          ${icon("cards", 16)} Ôn ngay hôm nay
        </button>
      </div>
      ${buildMaturityBarHtml(analytics)}
    </div>

    <div class="bento-tile stagger-in" style="--stagger-i:1">
      <div class="stat-label">${icon("checkCircle", 15)} Tỉ lệ nhớ thực tế</div>
      <div class="stat-value">${analytics.trueRetention}%</div>
      <div class="stat-label">${analytics.totalReviews} lượt ôn đã ghi nhận</div>
    </div>

    <div class="bento-tile stagger-in" style="--stagger-i:2">
      <div class="stat-label">${icon("flame", 15)} Chuỗi ngày học</div>
      <div class="stat-value">${streak} <span style="font-family:var(--font-sans);font-size:14px;font-weight:500;color:var(--muted)">ngày</span></div>
      <div class="stat-label">${analytics.difficultCards.length} từ cần chú ý ôn kỹ</div>
    </div>

    <div class="bento-tile stagger-in" style="--stagger-i:3">
      <div class="stat-label">${icon("chart", 15)} 28 ngày gần đây</div>
      <div class="heatmap-grid">${buildHeatmapCellsHtml(logs)}</div>
    </div>
  `;

  document.getElementById("heroQuickStudyBtn")?.addEventListener("click", () => {
    if (bestDeckId) startStudySession(bestDeckId, "flashcard");
  });
}

function renderDashboard() {
  const viewEl = document.getElementById("viewDecks");
  destroyGlassTree(viewEl);
  const decks = getDecks();
  const allCards = getCards();
  const logs = getReviewLogs();
  renderBentoDashboard(decks, allCards, logs);

  const grid = document.getElementById("decksGrid");
  if (!decks.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">Chưa có bộ từ nào. Hãy bấm <strong>Tạo bộ từ mới</strong> hoặc <strong>Nhập file từ vựng</strong> để bắt đầu.</div>`;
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
              <span class="row-inline" style="gap:5px">${icon(p.isTypingUnlocked ? "unlock" : "lock", 13)} Lượt Flashcard đầu</span>
              <span class="${p.isTypingUnlocked ? "is-unlocked" : ""}">${p.seenOnce}/${p.total} • ${p.isTypingUnlocked ? "Đã mở khóa Điền từ" : "Đang khóa Điền từ"}</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill ${p.isTypingUnlocked ? "is-complete" : ""}" style="width:${pct}%"></div>
            </div>
          </div>

          <div class="deck-actions">
            <button type="button" class="btn btn-primary" data-start-flash="${escapeHtml(deck.id)}" ${noCards ? "disabled" : ""}>
              ${icon("cards", 15)} Học Flashcard
            </button>
            <button type="button" class="btn ${p.isTypingUnlocked ? "btn-soft" : ""}" data-start-typing="${escapeHtml(deck.id)}" ${!p.isTypingUnlocked ? `disabled title="${escapeHtml(lockTitle)}"` : ""}>
              ${icon(p.isTypingUnlocked ? "penLine" : "lock", 15)} Điền từ Tiếng Anh
            </button>
          </div>

          <div class="deck-mode-strip" aria-label="Chế độ luyện tập bổ sung">
            <button type="button" class="mode-pill-btn" data-start-dictation="${escapeHtml(deck.id)}" ${noCards ? "disabled" : ""} title="Nghe phát âm Oxford rồi gõ lại từ tiếng Anh">
              ${icon("headphones", 14)} Nghe chép
            </button>
            <button type="button" class="mode-pill-btn" data-start-quiz="${escapeHtml(deck.id)}" ${noCards ? "disabled" : ""} title="Trắc nghiệm nhanh 4 đáp án">
              ${icon("listChecks", 14)} Trắc nghiệm
            </button>
            <button type="button" class="mode-pill-btn" data-start-pronounce="${escapeHtml(deck.id)}" ${noCards ? "disabled" : ""} title="Nói vào Micro để chấm điểm phát âm">
              ${icon("mic", 14)} Luyện nói
            </button>
          </div>

          <div class="deck-footer-actions">
            <div class="row-inline" style="gap:10px">
              <button type="button" class="link-btn" data-manage-deck="${escapeHtml(deck.id)}">${icon("bookOpen", 14)} Quản lý / Sửa từ</button>
              <button type="button" class="link-btn" data-import-deck="${escapeHtml(deck.id)}" title="Nhập thêm từ bằng file vào bộ này">${icon("upload", 13)} Nhập file</button>
              <button type="button" class="link-btn" data-rename-deck="${escapeHtml(deck.id)}" title="Đổi tên bộ thẻ">${icon("penLine", 13)} Đổi tên</button>
              ${p.buriedCount > 0 ? `<button type="button" class="link-btn" data-unbury-deck="${escapeHtml(deck.id)}">${icon("refresh", 13)} Bỏ hoãn (${p.buriedCount})</button>` : ""}
            </div>
            <button type="button" class="link-btn is-danger" data-delete-deck="${escapeHtml(deck.id)}">${icon("trash", 14)} Xóa bộ</button>
          </div>
        </article>
      `;
    })
    .join("");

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

  requestAnimationFrame(() => {
    document
      .getElementById("viewDecks")
      ?.querySelectorAll(".bento-tile, .deck-card")
      .forEach((el) => el.classList.add("lg-surface"));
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
    <div class="section-head">
      <div>
        <h1 class="page-title">Thống kê &amp; Dự báo FSRS-6</h1>
        <p class="page-sub">Theo dõi tỉ lệ nhớ dài hạn, khối lượng ôn 30 ngày tới, hiệu năng mô hình FSRS-6 và tự động gom nhóm các từ hay quên.</p>
      </div>
      <button type="button" class="btn btn-soft" id="openFsrsFromStatsBtn">
        ${icon("cpu", 15)} Mở FSRS-6 Optimizer &amp; Cài đặt
      </button>
    </div>

    <div class="stats-bento">
      <div class="bento-tile">
        <div class="stat-label">${icon("checkCircle", 15)} Tỉ lệ nhớ thực tế</div>
        <div class="stat-value">${analytics.trueRetention}%</div>
        <div class="stat-label">${analytics.totalReviews} lượt ôn tập</div>
      </div>
      <div class="bento-tile">
        <div class="stat-label">${icon("sparkles", 15)} Đã thuộc vững</div>
        <div class="stat-value">${analytics.masteredCount}</div>
        <div class="stat-label">Độ ổn định FSRS ≥ 21 ngày</div>
      </div>
      <div class="bento-tile">
        <div class="stat-label">${icon("chart", 15)} Cần ôn 30 ngày tới</div>
        <div class="stat-value">${analytics.forecastTotal30}</div>
        <div class="stat-label">Chưa tính ${analytics.newCount} thẻ mới</div>
      </div>
      <div class="bento-tile">
        <div class="stat-label">${icon("flame", 15)} Chuỗi ngày học</div>
        <div class="stat-value">${streak}</div>
        <div class="stat-label">Ngày liên tiếp có ôn tập</div>
      </div>
    </div>

    <div class="chart-card">
      <div class="chart-head">
        <div>
          <h2>Động cơ bộ nhớ FSRS-6 (21 tham số)</h2>
          <p class="page-sub" style="margin-top:2px">
            Trạng thái tham số: <strong>${isPersonalized ? "Đã cá nhân hóa theo lịch sử học" : "Tham số chuẩn toàn cầu FSRS-6"}</strong>
            • Cân bằng tải Fuzzing: <strong>${s.enableFuzz !== false ? "Đang bật" : "Đang tắt"}</strong>
            • Mục tiêu nhớ: <strong>${Math.round((s.desiredRetention || 0.9) * 100)}%</strong>
          </p>
        </div>
        <div class="row-inline">
          <span class="count-chip">Độ ổn định TB <strong>${analytics.avgStability} ngày</strong></span>
          <span class="count-chip">Độ khó TB <strong>${analytics.avgDifficulty || "—"}/10</strong></span>
          ${analytics.suspendedCount ? `<span class="count-chip">Đang ẩn <strong>${analytics.suspendedCount}</strong></span>` : ""}
          ${analytics.buriedCount ? `<span class="count-chip">Hoãn hôm nay <strong>${analytics.buriedCount}</strong></span>` : ""}
        </div>
      </div>
      ${buildMaturityBarHtml(analytics)}
    </div>

    <div class="chart-card">
      <div class="chart-head">
        <h2>Dự báo số thẻ cần ôn 30 ngày tới</h2>
        <span class="source-badge">Hôm nay: ${analytics.forecast30[0].dueCount} thẻ</span>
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
        <div>
          <h2>Từ hay quên (Leech &amp; Độ khó cao)</h2>
          <p class="page-sub" style="margin-top:2px">Tự động nhận diện các từ từng bấm "Học lại", quên nhiều lần hoặc có độ khó FSRS ≥ 6.8.</p>
        </div>
        <button type="button" class="btn btn-primary" id="createLeechDeckBtn" ${!analytics.difficultCards.length ? "disabled" : ""}>
          ${icon("sparkles", 15)} Gom từ hay quên thành bộ riêng (${analytics.difficultCards.length})
        </button>
      </div>

      ${
        analytics.difficultCards.length
          ? `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Từ vựng</th>
                    <th>Nghĩa tiếng Việt</th>
                    <th>Lần quên / Học lại</th>
                    <th>Độ khó FSRS</th>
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
          : `<div class="empty-state">Tuyệt vời! Hiện chưa có từ nào bị đánh dấu hay quên. Khi bạn bấm <strong>Học lại (Again)</strong> ở một từ trong lúc ôn, từ đó sẽ tự động xuất hiện ở đây để bạn gom thành bộ ôn riêng.</div>`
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
  const deck = getDeckById(deckId);
  if (!deck) return;
  const cards = getCards(deckId);
  const settings = getSettings();

  let queue;
  if (mode === "flashcard" || mode === "typing") {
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

  stopActiveRecognition();
  studySession = {
    deckId,
    deckName: deck.name,
    mode, // 'flashcard' | 'typing' | 'dictation' | 'quiz' | 'pronounce'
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

  if (mode === "quiz" && queue.length) {
    studySession.quizOptions = buildQuizOptions(queue[0], deckId, false);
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
  flashcard: "Flashcard",
  typing: "Điền từ Tiếng Anh",
  dictation: "Nghe chép chính tả",
  quiz: "Trắc nghiệm 4 đáp án",
  pronounce: "Luyện phát âm",
};

function renderStudyView() {
  const container = document.getElementById("studyContainer");
  destroyGlassTree(container);
  if (!studySession) {
    switchView("decks");
    return;
  }
  const kb = normalizeKeybindings(getSettings().keybindings);
  const accent = getSettings().audioAccent || "us";
  const deckCards = getCards(studySession.deckId);
  const deckProg = getDeckProgress(deckCards);

  const unlockBanner = studySession.unlockedJustNow
    ? `
      <div class="unlock-banner">
        <strong>Chúc mừng! Bạn đã hoàn thành lượt Flashcard đầu của bộ "${escapeHtml(studySession.deckName)}" và mở khóa chế độ Điền từ Tiếng Anh.</strong>
        <button type="button" class="btn btn-primary btn-sm" id="jumpTypingBtn">Chuyển sang Điền từ Tiếng Anh ngay</button>
      </div>
    `
    : "";

  const currentVol = Math.round(getAudioVolume() * 100);
  const autoPlayOn = getSettings().autoPlayAudio !== false;
  const studyAudioBarHtml = studySession.queue.length
    ? `
      <div class="study-audio-toolbar">
        <button
          type="button"
          class="toggle-pill ${autoPlayOn ? "is-on" : ""}"
          id="studyAutoPlayToggle"
          aria-pressed="${autoPlayOn}"
          title="${studySession.mode === "dictation" ? "Chế độ Nghe chép luôn tự đọc âm thanh" : "Bật hoặc tắt tự động phát âm mỗi khi chuyển sang từ mới"}"
        >
          ${icon(autoPlayOn ? "zap" : "volumeX", 14)}
          <span>Tự đọc khi sang từ mới: <strong>${autoPlayOn ? "Bật" : "Tắt"}</strong></span>
        </button>

        <div class="volume-inline-group">
          <button
            type="button"
            class="volume-mute-btn"
            id="studyMuteBtn"
            aria-label="${currentVol === 0 ? "Bật lại âm lượng" : "Tắt tiếng tạm thời"}"
            title="${currentVol === 0 ? "Bật lại âm lượng" : "Tắt tiếng tạm thời"}"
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
            aria-label="Âm lượng giọng đọc"
          />
          <span class="volume-pct-badge" id="studyVolumePct">${currentVol}%</span>
        </div>
      </div>
    `
    : "";

  const headerHtml = `
    <div class="study-topbar">
      <div class="study-meta">
        <span class="study-deck-name">${escapeHtml(studySession.deckName)}</span>
        <span class="pos-badge">${escapeHtml(MODE_LABELS[studySession.mode] || studySession.mode)}</span>
        <span>Còn lại: <strong>${studySession.queue.length}</strong></span>
      </div>
      <div class="row-inline">
        ${
          studySession.queue.length
            ? `<button type="button" class="btn btn-sm" id="studyBuryBtn" title="Hoãn thẻ này đến ngày mai">
                ${icon("calendarPause", 14)} Hoãn <span class="kbd">${formatKeyCode(kb.bury)}</span>
              </button>
              <button type="button" class="btn btn-sm" id="studySuspendBtn" title="Tạm ẩn thẻ cho tới khi bật lại trong Quản lý từ">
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
    ${studyAudioBarHtml}
    ${unlockBanner}
  `;

  if (!studySession.queue.length) {
    const canPracticeTyping = deckProg.isTypingUnlocked && deckProg.total > 0;
    const quizSummary =
      studySession.mode === "quiz" && studySession.reviewedCount > 0
        ? ` Trả lời đúng <strong>${studySession.correctCount}/${studySession.reviewedCount}</strong> câu.`
        : "";
    container.innerHTML = `
      ${headerHtml}
      <div class="complete-card">
        <h2 class="page-title">${studySession.reviewedCount > 0 ? "Hoàn thành phiên học!" : "Không có thẻ đến hạn"}</h2>
        <p class="page-sub">
          Đã luyện ${studySession.reviewedCount} lượt trong phiên này.${quizSummary} Tiến độ lượt Flashcard đầu: <strong>${deckProg.seenOnce}/${deckProg.total}</strong>.
        </p>
        <div class="row-inline" style="justify-content:center">
          ${canPracticeTyping ? `<button type="button" class="btn btn-primary" id="practiceAllTypingBtn">${icon("penLine", 15)} Luyện điền toàn bộ bộ từ</button>` : ""}
          <button type="button" class="btn" id="practiceReplayBtn">${icon("refresh", 15)} Luyện lại chế độ này</button>
          <button type="button" class="btn" id="doneBackDecksBtn">Về danh sách bộ từ</button>
        </div>
      </div>
    `;
    bindStudyChrome();
    container.querySelector("#practiceAllTypingBtn")?.addEventListener("click", () => {
      startStudySession(studySession.deckId, "typing", true);
    });
    container.querySelector("#practiceReplayBtn")?.addEventListener("click", () => {
      startStudySession(studySession.deckId, studySession.mode, true);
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
              <span class="flip-hint">Nhấn thẻ hoặc <span class="kbd">${formatKeyCode(kb.flip)}</span> để lật 3D xem nghĩa</span>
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
          <span class="source-badge">${isDictation ? "Nghe phát âm Oxford rồi gõ lại" : "Điền từ Tiếng Anh"}</span>
        </div>

        ${
          isDictation
            ? `<div class="dictation-emblem">${icon("headphones", 30)}</div>
               <div class="audio-controls">
                 <button type="button" class="btn btn-primary" id="playUsBtnMain">${icon("volume", 16)} Nghe chuẩn (US) <span class="kbd kbd-on-primary">${formatKeyCode(kb.playUs)}</span></button>
                 <button type="button" class="btn" id="playUkBtnMain">${icon("volume", 15)} Anh–Anh (UK) <span class="kbd">${formatKeyCode(kb.playUk)}</span></button>
                 <button type="button" class="btn btn-soft" id="playSlowBtnMain">${icon("turtle", 15)} Nghe chậm 0.75x <span class="kbd">${formatKeyCode(kb.slowAudio)}</span></button>
               </div>
               ${
                 studySession.dictationShowMeaning || studySession.typingChecked
                   ? `<p class="meaning-vi" style="font-size:21px">${escapeHtml(card.meaning)}</p>`
                   : `<button type="button" class="link-btn" id="toggleDictMeaningBtn">Hiện gợi ý nghĩa tiếng Việt</button>`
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
            placeholder="${isDictation ? "Gõ chính xác từ bạn vừa nghe..." : "Nhập từ tiếng Anh..."}"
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
                <button type="button" class="btn btn-sm" id="typingHintBtn">Gợi ý chữ cái <span class="kbd">${formatKeyCode(kb.hint)}</span></button>
                <button type="button" class="btn btn-sm" id="typingRevealBtn">Xem đáp án <span class="kbd">${formatKeyCode(kb.revealAnswer)}</span></button>
              </div>`
            : `<div class="typing-feedback ${studySession.typingCorrect ? "is-correct" : "is-wrong"}">
                <strong>${studySession.typingCorrect ? "Chính xác!" : "Chưa chính xác"}</strong>
                <div class="diff-chars">${
                  studySession.typingCorrect
                    ? escapeHtml(card.word)
                    : buildCharDiffHtml(studySession.typingInputValue, card.word)
                }</div>
                <div style="font-size:14.5px">Đáp án chuẩn: <strong>${escapeHtml(card.word)}</strong> ${card.ipa ? `<span class="ipa">${escapeHtml(card.ipa)}</span>` : ""}</div>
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
            <p class="page-sub" style="text-align:center;margin:10px auto 0">Nhấn <span class="kbd">Enter</span> để xác nhận mức gợi ý đang đóng khung hoặc bấm <span class="kbd">${formatKeyCode(kb.rateAgain)}</span>–<span class="kbd">${formatKeyCode(kb.rateEasy)}</span>.</p>`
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
            ? `${buildRichDetailsHtml(card)}
               <button type="button" class="btn btn-primary" id="quizNextBtn">
                 Câu tiếp theo ${icon("arrowRight", 15)} <span class="kbd kbd-on-primary">Enter</span>
               </button>`
            : `<p class="page-sub" style="margin:0">Chọn đáp án đúng hoặc nhấn phím <span class="kbd">1</span>–<span class="kbd">4</span>.</p>`
        }
      </div>
    `;

    bindStudyChrome();
    bindAudioAndMicButtons(container, card, ["Quiz"]);
    container.querySelector("#toggleQuizDirBtn")?.addEventListener("click", () => {
      if (answered) return;
      studySession.quizReverse = !studySession.quizReverse;
      studySession.quizOptions = buildQuizOptions(card, studySession.deckId, studySession.quizReverse);
      renderStudyView();
    });
    container.querySelectorAll("[data-quiz-opt]").forEach((btn) => {
      btn.addEventListener("click", () => selectQuizOption(Number(btn.dataset.quizOpt)));
    });
    container.querySelector("#quizNextBtn")?.addEventListener("click", advanceQuizCard);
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
              ? "Trình duyệt hiện tại không hỗ trợ Web Speech API (khuyên dùng Chrome hoặc Edge)."
              : studySession.speechListening
                ? "Đang nghe... hãy đọc rõ từ trên vào micro"
                : `Bấm Micro hoặc nhấn <span class="kbd">${formatKeyCode(kb.pronounce)}</span> rồi đọc to từ "${escapeHtml(card.word)}"`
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
    const toolbar = container.querySelector(".study-audio-toolbar");
    if (toolbar) applyLiquidGlass(toolbar, "toolbar");
    const typingCard = container.querySelector(".typing-card");
    if (typingCard) typingCard.classList.add("lg-surface");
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
  container.querySelector("#studyAutoPlayToggle")?.addEventListener("click", (e) => {
    const next = getSettings().autoPlayAudio === false;
    updateSettings({ autoPlayAudio: next });
    const btn = e.currentTarget;
    btn.classList.toggle("is-on", next);
    btn.setAttribute("aria-pressed", String(next));
    btn.innerHTML = `${icon(next ? "zap" : "volumeX", 14)} <span>Tự đọc khi sang từ mới: <strong>${next ? "Bật" : "Tắt"}</strong></span>`;
    showToast(next ? "Đã bật tự động đọc từ khi sang từ mới." : "Đã tắt tự động đọc từ khi sang từ mới.", "info");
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
  studySession.speechListening = false;
  studySession.speechInterim = "";
  studySession.speechResult = null;
  studySession.speechError = "";
  if (studySession.mode === "quiz" && studySession.queue.length) {
    studySession.quizOptions = buildQuizOptions(
      studySession.queue[0],
      studySession.deckId,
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
    buryCardUntilTomorrow(card.id);
    studySession.history.push({ prevCard, logId: null, action: "bury" });
    resetStudyCardTransientState();
    studySession.cardEnterAnim = "next";
    renderStudyView();
    maybeAutoPlayCurrentCard();
    showToast(`Đã hoãn "${card.word}" đến ngày mai.`, "info");
  });
}

function suspendCurrentCard() {
  if (!studySession || !studySession.queue.length || studySession.isTransitioning) return;
  stopActiveRecognition();
  animateCardExitThen("card-exit-next", () => {
    const card = studySession.queue.shift();
    const prevCard = structuredClone(card);
    toggleSuspendCard(card.id);
    studySession.history.push({ prevCard, logId: null, action: "suspend" });
    resetStudyCardTransientState();
    studySession.cardEnterAnim = "next";
    renderStudyView();
    maybeAutoPlayCurrentCard();
    showToast(`Đã tạm ẩn "${card.word}". Có thể bật lại trong Quản lý từ.`, "info");
  });
}

function selectQuizOption(idx) {
  if (!studySession || studySession.mode !== "quiz" || studySession.quizSelectedIdx >= 0) return;
  const opt = studySession.quizOptions[idx];
  if (!opt) return;
  const card = studySession.queue[0];
  const prevCard = structuredClone(card);
  const now = Date.now();
  const rating = opt.isCorrect ? RATING.GOOD : RATING.AGAIN;
  const updated = scheduleCard(
    card,
    rating,
    now,
    getSettings().desiredRetention || 0.9,
    "quiz",
    getFsrsOpts(true)
  );
  const log = {
    id: uid("log"),
    cardId: card.id,
    deckId: card.deckId,
    mode: "quiz",
    rating,
    stateBefore: prevCard.fsrs?.state || "new",
    dueBefore: prevCard.fsrs?.dueAt || now,
    scheduledDays: updated.fsrs.scheduledDays || 0,
    reviewedAt: now,
  };
  saveCard(updated, log);
  studySession.history.push({ prevCard, logId: log.id });
  studySession.quizSelectedIdx = idx;
  studySession.reviewedCount += 1;
  if (opt.isCorrect) {
    studySession.correctCount += 1;
    burstFromElement(document.getElementById("activeCardWrapper"), "good", true);
  }
  playWordAudio(card, getSettings().audioAccent || "us");
  renderStudyView();
}

function advanceQuizCard() {
  if (!studySession || studySession.mode !== "quiz" || studySession.isTransitioning) return;
  burstFromElement(document.getElementById("activeCardWrapper"), "flip", false);
  animateCardExitThen("card-exit-next", () => {
    studySession.queue.shift();
    studySession.quizSelectedIdx = -1;
    if (studySession.queue.length) {
      studySession.quizOptions = buildQuizOptions(
        studySession.queue[0],
        studySession.deckId,
        studySession.quizReverse
      );
    }
    studySession.cardEnterAnim = "next";
    renderStudyView();
    maybeAutoPlayCurrentCard();
  });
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
  burstFromElement(cardEl, "flip", studySession.flipped);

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
  burstFromElement(
    document.getElementById("activeCardWrapper"),
    burstPreset,
    rating === RATING.GOOD || rating === RATING.EASY
  );

  animateCardExitThen(exitClass, () => {
    const card = studySession.queue.shift();
    const prevCard = structuredClone(card);
    const wasUnlocked = getDeckProgress(getCards(studySession.deckId)).isTypingUnlocked;

    const now = Date.now();
    const updated = scheduleCard(
      card,
      rating,
      now,
      getSettings().desiredRetention || 0.9,
      studySession.mode,
      getFsrsOpts(true)
    );
    const log = {
      id: uid("log"),
      cardId: card.id,
      deckId: card.deckId,
      mode: studySession.mode,
      rating,
      stateBefore: prevCard.fsrs?.state || "new",
      dueBefore: prevCard.fsrs?.dueAt || now,
      scheduledDays: updated.fsrs.scheduledDays || 0,
      reviewedAt: now,
    };
    saveCard(updated, log);
    studySession.history.push({ prevCard, logId: log.id });
    studySession.reviewedCount += 1;

    if (
      !studySession.practiceAll &&
      (updated.fsrs.state === "learning" || updated.fsrs.state === "relearning") &&
      updated.fsrs.dueAt <= now + 8 * 60_000
    ) {
      const insertAt = Math.min(studySession.queue.length, rating === RATING.AGAIN ? 1 : 2);
      studySession.queue.splice(insertAt, 0, updated);
    }

    const nowUnlocked = getDeckProgress(getCards(studySession.deckId)).isTypingUnlocked;
    if (!wasUnlocked && nowUnlocked && studySession.mode === "flashcard") {
      studySession.unlockedJustNow = true;
      showToast("Đã mở khóa chế độ Điền từ Tiếng Anh cho bộ từ này!", "success");
      triggerBurst(window.innerWidth / 2, window.innerHeight * 0.4, {
        preset: "unlock",
        ring: true,
      });
    }

    studySession.flipped = false;
    studySession.typingChecked = false;
    studySession.typingInputValue = "";
    studySession.typingCorrect = false;
    studySession.typingHintLevel = 0;
    studySession.dictationShowMeaning = false;
    studySession.speechListening = false;
    studySession.speechInterim = "";
    studySession.speechResult = null;
    studySession.speechError = "";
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
  studySession.cardEnterAnim = "undo";
  renderStudyView();
  showToast(last.action === "bury" ? "Đã hoàn tác hoãn thẻ." : last.action === "suspend" ? "Đã bỏ ẩn thẻ." : "Đã hoàn tác thẻ vừa đánh giá.");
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
    progText.textContent = `Đang tải Oxford, định nghĩa & từ đồng nghĩa: 0/${items.length}...`;
    progBar.style.width = "5%";
    progPct.textContent = "5%";
    try {
      enrichMap = await enrichWordsBatched(
        items.map((x) => x.word),
        (done, total) => {
          const pct = Math.round((done / total) * 100);
          progBar.style.width = `${pct}%`;
          progPct.textContent = `${pct}%`;
          progText.textContent = `Đang tải Oxford, định nghĩa & từ đồng nghĩa: ${done}/${total}...`;
        }
      );
    } catch {
      showToast("Không thể kết nối nguồn từ điển; đã nhập từ gốc.");
    }
  }

  const enrichedItems = items.map((item) => {
    const meta = enrichMap[item.word] || enrichMap[item.word.toLowerCase()] || {};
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
      "Nhập từ file & tự động lấy phát âm Oxford, định nghĩa Anh–Anh, đồng nghĩa."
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
  showToast(`Đã nhập ${added.length} từ (${withAudio} có âm thanh Oxford, ${withDef} có định nghĩa Anh–Anh${skipMsg}).`, "success");
  switchView("decks");
}

/* ==================== ARCADE ==================== */
function renderArcadeMenu() {
  if (arcade) arcade.destroy();
  const viewEl = document.getElementById("viewArcade");
  destroyGlassTree(viewEl);
  const select = document.getElementById("arcadeDeckSelect");
  const decks = getDecks();
  const prevVal = select.value;
  select.innerHTML =
    `<option value="__all__">Tất cả bộ từ (${getCards().length} từ)</option>` +
    decks
      .map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)} (${getCards(d.id).length} từ)</option>`)
      .join("");
  if ([...select.options].some((o) => o.value === prevVal)) select.value = prevVal;

  const hs = getSettings().highScores || { rain: 0, match: 0, scramble: 0 };
  document.getElementById("recordRain").textContent = `Kỷ lục: ${hs.rain || 0}`;
  document.getElementById("recordMatch").textContent = `Kỷ lục: ${hs.match || 0}`;
  document.getElementById("recordScramble").textContent = `Kỷ lục: ${hs.scramble || 0}`;
  document.getElementById("arcadeMenu").hidden = false;
  document.getElementById("arcadeStage").hidden = true;
  requestAnimationFrame(() => {
    document
      .getElementById("arcadeMenu")
      ?.querySelectorAll(".game-tile")
      .forEach((el) => el.classList.add("lg-surface"));
  });
}

/* ==================== MODALS (Animate UI + Liquid Glass) ==================== */
function openModal(html) {
  const backdrop = document.getElementById("modalBackdrop");
  const card = document.getElementById("modalCard");
  modalSessionId += 1;
  const wasHidden = backdrop.hidden;
  destroyGlassTree(card);
  card.innerHTML = html;
  backdrop.hidden = false;
  requestAnimationFrame(() => {
    applyLiquidGlass(card, "modal");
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
  const sid = ++modalSessionId;
  animateDialogClose(backdrop, card).then(() => {
    if (sid !== modalSessionId) return;
    destroyGlassTree(card);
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

    <form id="imagePickerSearchForm" class="row-inline" style="margin:14px 0">
      <input id="imagePickerQuery" class="input" style="flex:1" value="${escapeHtml(card.word)}" placeholder="Gõ từ khóa tiếng Anh để tìm ảnh chuẩn hơn (vd: red lantern)..." />
      <button type="submit" class="btn btn-primary">${icon("image", 15)} Tìm ảnh</button>
    </form>

    <div id="imagePickerGrid" class="img-picker-grid">
      <div class="img-picker-empty">Đang tìm ảnh gợi ý...</div>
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

  const runSearch = async (queryText) => {
    const grid = document.getElementById("imagePickerGrid");
    if (!grid) return;
    grid.innerHTML = `<div class="img-picker-empty">Đang tìm ảnh cho "${escapeHtml(queryText)}"...</div>`;
    const isDefaultQuery = queryText.trim().toLowerCase() === card.word.trim().toLowerCase();
    const images = await searchWordImages(card.word, card.pos || "", isDefaultQuery ? "" : queryText, 6);
    if (!document.getElementById("imagePickerGrid")) return;
    if (!images.length) {
      grid.innerHTML = `<div class="img-picker-empty">Không tìm thấy ảnh phù hợp. Hãy thử gõ từ khóa mô tả cụ thể hơn (ví dụ: <code>${escapeHtml(card.word)} photo</code>).</div>`;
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
    runSearch(q);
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

  runSearch(card.word);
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
      <div class="field" style="justify-content:flex-end"><button type="submit" class="btn btn-primary">Thêm từ + tìm Oxford</button></div>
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
      const map = await enrichWordsBatched(cards.map((c) => c.word));
      let updatedCount = 0;
      for (const c of cards) {
        const meta = map[c.word] || map[c.word.toLowerCase()];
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
      showToast(`Đã làm giàu từ điển cho ${updatedCount} từ trong bộ.`, "success");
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
      const map = await enrichWordsBatched([word]);
      meta = map[word] || {};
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
      const map = await enrichWordsBatched([c.word]);
      const meta = map[c.word] || {};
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

function openSettingsModal(activeTab = "shortcuts") {
  const s = getSettings();
  const kb = normalizeKeybindings(s.keybindings);
  const retPct = Math.round((s.desiredRetention || 0.9) * 100);
  const weights = normalizeWeights(s.fsrsWeights);
  const { sequences, sampleCount } = extractTrainingSequences(getReviewLogs());
  const evalNow = sampleCount > 0 ? evaluateWeights(sequences, weights) : null;

  openModal(`
    <div class="modal-head">
      <h2>Cài đặt học &amp; FSRS-6</h2>
      <button type="button" class="btn btn-sm" id="closeModalBtn">Đóng</button>
    </div>

    <div class="tabs">
      <button type="button" class="tab-btn ${activeTab === "shortcuts" ? "is-active" : ""}" data-set-tab="shortcuts">
        ${icon("keyboard", 14)} Phím tắt &amp; Âm thanh
      </button>
      <button type="button" class="tab-btn ${activeTab === "fsrs" ? "is-active" : ""}" data-set-tab="fsrs">
        ${icon("cpu", 14)} FSRS-6 Nâng cao
      </button>
    </div>

    <div id="settingsTabBody"></div>
  `);

  document.getElementById("closeModalBtn").addEventListener("click", closeModal);
  document.querySelectorAll("[data-set-tab]").forEach((btn) => {
    btn.addEventListener("click", () => openSettingsModal(btn.dataset.setTab));
  });

  const body = document.getElementById("settingsTabBody");
  if (activeTab === "shortcuts") {
    const volPct = Math.round((typeof s.audioVolume === "number" ? s.audioVolume : 0.9) * 100);
    const autoOn = s.autoPlayAudio !== false;
    body.innerHTML = `
      <div class="field-grid" style="margin-bottom:14px">
        <div class="field">
          <label for="accentSelect">Giọng phát âm ưu tiên</label>
          <select id="accentSelect" class="select">
            <option value="us" ${s.audioAccent === "us" ? "selected" : ""}>Anh–Mỹ (Oxford US)</option>
            <option value="uk" ${s.audioAccent === "uk" ? "selected" : ""}>Anh–Anh (Oxford UK)</option>
          </select>
        </div>
        <div class="field">
          <label for="dailyNewInput">Giới hạn từ mới mỗi ngày (sau lượt đầu)</label>
          <input id="dailyNewInput" class="input" type="number" min="5" max="200" value="${s.dailyNewLimit || 30}" />
        </div>
      </div>

      <div class="info-box" style="display:flex;flex-direction:column;gap:12px;margin-bottom:16px">
        <div class="field">
          <label for="audioVolumeRange">Âm lượng giọng đọc: <strong id="audioVolumeLabel">${volPct}%</strong></label>
          <div class="settings-volume-row">
            <span id="settingsVolIcon">${icon(volumeIconName(volPct / 100), 16)}</span>
            <input id="audioVolumeRange" type="range" min="0" max="100" step="5" value="${volPct}" />
            <button type="button" class="btn btn-sm" id="testVolumeBtn">${icon("volume", 14)} Nghe thử</button>
          </div>
        </div>

        <label class="row-inline" style="cursor:pointer;font-size:14px">
          <input type="checkbox" id="autoPlayAudioToggle" ${autoOn ? "checked" : ""} />
          <span><strong>Tự động đọc từ khi sang từ mới</strong> <span style="color:var(--muted);font-size:12.5px">(áp dụng cho Flashcard, Trắc nghiệm Anh→Việt và Luyện nói)</span></span>
        </label>
      </div>

      <div class="row-inline" style="justify-content:space-between;margin-bottom:10px">
        <strong style="font-size:14px">Gán phím tắt tùy thích (an toàn với Unikey/EVKey)</strong>
        <button type="button" class="btn btn-sm" id="resetKbBtn">Khôi phục mặc định</button>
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
      showToast(checked ? "Đã bật tự động đọc từ khi sang từ mới." : "Đã tắt tự động đọc từ khi sang từ mới.", "info");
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
  } else {
    const optDate = s.fsrsOptimizedAt
      ? new Date(s.fsrsOptimizedAt).toLocaleString("vi-VN")
      : "Chưa chạy (đang dùng bộ tham số chuẩn FSRS-6)";
    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:14px">
        <div class="info-box">
          <strong>FSRS-6 (21 tham số)</strong> — hỗ trợ đường cong quên cá nhân hóa (<code>w20</code>), tính ôn lặp cùng ngày (<code>w17–w19</code>), giảm chấn độ khó tuyến tính chống "ease hell" và cân bằng tải thông minh.
        </div>

        <div class="field-grid">
          <div class="field">
            <label for="retentionRange">Tỉ lệ nhớ mục tiêu: <strong id="retentionVal">${retPct}%</strong></label>
            <input id="retentionRange" type="range" min="80" max="95" step="1" value="${retPct}" />
          </div>
          <div class="field">
            <label for="maxIntervalSelect">Khoảng cách ôn tối đa</label>
            <select id="maxIntervalSelect" class="select">
              <option value="365" ${Number(s.maxInterval) === 365 ? "selected" : ""}>1 năm (365 ngày)</option>
              <option value="1825" ${Number(s.maxInterval) === 1825 ? "selected" : ""}>5 năm (1825 ngày)</option>
              <option value="36500" ${!s.maxInterval || Number(s.maxInterval) >= 36500 ? "selected" : ""}>100 năm (Anki mặc định)</option>
            </select>
          </div>
          <div class="field">
            <label for="learnStepsInput">Bước học (phút, ngăn bởi dấu phẩy)</label>
            <input id="learnStepsInput" class="input" value="${escapeHtml((s.learningSteps || [1, 10]).join(", "))}" placeholder="1, 10" />
          </div>
          <div class="field">
            <label for="relearnStepsInput">Bước học lại khi quên (phút)</label>
            <input id="relearnStepsInput" class="input" value="${escapeHtml((s.relearningSteps || [10]).join(", "))}" placeholder="10" />
          </div>
        </div>

        <label class="row-inline" style="cursor:pointer;font-size:14px">
          <input type="checkbox" id="fuzzToggle" ${s.enableFuzz !== false ? "checked" : ""} />
          <span><strong>Fuzzing &amp; Cân bằng tải thông minh</strong> — tự dàn đều thẻ sang các ngày ít lịch ôn trong biên độ Anki</span>
        </label>

        <div class="info-box" style="display:flex;flex-direction:column;gap:8px">
          <div class="row-inline" style="justify-content:space-between">
            <strong>Tối ưu hóa tham số cá nhân (FSRS-6 Optimizer)</strong>
            <span class="source-badge">Dữ liệu hiện có: ${sampleCount}/30 mẫu</span>
          </div>
          <div style="font-size:12.5px;color:var(--muted)">
            Lần tối ưu gần nhất: ${escapeHtml(optDate)}
            ${evalNow ? ` • Log-Loss: <strong>${evalNow.logLoss.toFixed(4)}</strong> • RMSE: <strong>${(evalNow.rmse * 100).toFixed(2)}%</strong>` : ""}
          </div>
          <div class="row-inline">
            <button type="button" class="btn btn-primary btn-sm" id="runOptimizerBtn">
              ${icon("cpu", 14)} Tối ưu tham số từ lịch sử học
            </button>
            <button type="button" class="btn btn-sm" id="resetFsrsWeightsBtn">
              ${icon("refresh", 14)} Khôi phục chuẩn FSRS-6
            </button>
          </div>
        </div>

        <div class="field">
          <label for="weightsInput">21 tham số FSRS-6 hiện tại (có thể dán trực tiếp từ Anki FSRS-6)</label>
          <textarea id="weightsInput" class="textarea" style="min-height:72px">${weights.join(", ")}</textarea>
          <div class="row-inline" style="justify-content:flex-end;margin-top:6px">
            <button type="button" class="btn btn-sm" id="saveWeightsBtn">Lưu 21 tham số thủ công</button>
          </div>
        </div>
      </div>
    `;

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
          fsrsWeights: res.weights,
          fsrsOptimizedAt: Date.now(),
          fsrsMetrics: {
            logLoss: res.logLossAfter,
            rmse: res.rmseAfter,
            sampleCount: res.sampleCount,
          },
        });
        showToast(`Tối ưu FSRS-6 thành công! Log-Loss giảm ${res.logLossBefore} → ${res.logLossAfter}.`, "success");
      } else {
        showToast(`Bộ tham số hiện tại đã tối ưu trên ${res.sampleCount} lượt ôn (Log-Loss ${res.logLossBefore}).`, "info");
      }
      openSettingsModal("fsrs");
      if (activeView === "stats") renderStatsView();
    });
    body.querySelector("#resetFsrsWeightsBtn").addEventListener("click", () => {
      updateSettings({ fsrsWeights: [...FSRS6_DEFAULT_WEIGHTS], fsrsOptimizedAt: 0, fsrsMetrics: null });
      showToast("Đã khôi phục 21 tham số mặc định FSRS-6.");
      openSettingsModal("fsrs");
      if (activeView === "stats") renderStatsView();
    });
    body.querySelector("#saveWeightsBtn").addEventListener("click", () => {
      const nums = body
        .querySelector("#weightsInput")
        .value.split(/[,\s]+/)
        .map((x) => Number(x.trim()))
        .filter((n) => Number.isFinite(n));
      if (nums.length !== 21) {
        showToast(`Cần đúng 21 số (bạn nhập ${nums.length} số).`, "error");
        return;
      }
      updateSettings({ fsrsWeights: normalizeWeights(nums), fsrsOptimizedAt: Date.now() });
      showToast("Đã lưu 21 tham số FSRS-6!", "success");
      openSettingsModal("fsrs");
    });
  }
}

async function openSyncModal(activeTab = "server") {
  const cfg = loadSyncConfig();
  const health = await fetchServerHealth();
  const lanList = health?.lanUrls?.length
    ? `<div class="info-box">Mở trên điện thoại cùng Wi-Fi để tiếp tục học: <strong>${health.lanUrls.map(escapeHtml).join(", ")}</strong></div>`
    : "";

  openModal(`
    <div class="modal-head">
      <h2>Đồng bộ đa thiết bị &amp; Sao lưu</h2>
      <button type="button" class="btn btn-sm" id="closeModalBtn">Đóng</button>
    </div>

    <div class="tabs">
      <button type="button" class="tab-btn ${activeTab === "server" ? "is-active" : ""}" data-sync-tab="server">Tài khoản Server</button>
      <button type="button" class="tab-btn ${activeTab === "gist" ? "is-active" : ""}" data-sync-tab="gist">GitHub Gist</button>
      <button type="button" class="tab-btn ${activeTab === "backup" ? "is-active" : ""}" data-sync-tab="backup">File sao lưu</button>
    </div>

    <div id="syncTabBody"></div>
  `);

  document.getElementById("closeModalBtn").addEventListener("click", closeModal);
  document.querySelectorAll("[data-sync-tab]").forEach((btn) => {
    btn.addEventListener("click", () => openSyncModal(btn.dataset.syncTab));
  });

  const body = document.getElementById("syncTabBody");
  if (activeTab === "server") {
    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:12px">
        ${lanList}
        ${
          cfg.token
            ? `<div class="info-box">Đang đăng nhập tài khoản <strong>@${escapeHtml(cfg.username)}</strong>. Mọi thay đổi được đồng bộ tự động.</div>
               <div class="row-inline">
                 <button type="button" class="btn btn-primary" id="syncNowBtn">Đồng bộ ngay</button>
                 <button type="button" class="btn btn-danger" id="logoutBtn">Đăng xuất</button>
               </div>`
            : `<form id="syncAuthForm" style="display:flex;flex-direction:column;gap:10px">
                 <div class="field"><label>Tên tài khoản (3–40 ký tự a-z, 0-9, _ -)</label><input id="syncUsername" class="input" required placeholder="minh_english" /></div>
                 <div class="field"><label>Mã PIN (tối thiểu 4 ký tự)</label><input id="syncPin" class="input" type="password" required minlength="4" placeholder="••••" /></div>
                 <div class="row-inline">
                   <button type="submit" class="btn btn-primary" data-auth-mode="register">Tạo tài khoản &amp; Đồng bộ</button>
                   <button type="button" class="btn" id="syncLoginBtn">Đăng nhập tài khoản cũ</button>
                 </div>
               </form>`
        }
      </div>
    `;
    body.querySelector("#syncNowBtn")?.addEventListener("click", async () => {
      const r = await syncNow();
      showToast(r.ok ? "Đã đồng bộ dữ liệu!" : r.error || "Không thể đồng bộ", r.ok ? "success" : "error");
      renderDashboard();
    });
    body.querySelector("#logoutBtn")?.addEventListener("click", () => {
      logoutAccount();
      openSyncModal("server");
    });
    body.querySelector("#syncAuthForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await registerAccount(
          document.getElementById("syncUsername").value,
          document.getElementById("syncPin").value
        );
        showToast("Đã tạo tài khoản đồng bộ!", "success");
        openSyncModal("server");
        renderDashboard();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
    body.querySelector("#syncLoginBtn")?.addEventListener("click", async () => {
      try {
        await loginAccount(
          document.getElementById("syncUsername").value,
          document.getElementById("syncPin").value
        );
        showToast("Đăng nhập & đồng bộ thành công!", "success");
        openSyncModal("server");
        renderDashboard();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  } else if (activeTab === "gist") {
    body.innerHTML = `
      <form id="gistForm" style="display:flex;flex-direction:column;gap:12px">
        <div class="info-box">Đồng bộ đám mây miễn phí qua GitHub Gist riêng tư (tự tạo <code>lexivault-sync.json</code>).</div>
        <div class="field"><label>GitHub Personal Access Token (quyền <code>gist</code>)</label><input id="gistTokenInput" class="input" type="password" value="${escapeHtml(cfg.githubToken || "")}" placeholder="ghp_..." /></div>
        <div class="field"><label>Gist ID (tùy chọn — để trống để tự tìm/tạo)</label><input id="gistIdInput" class="input" value="${escapeHtml(cfg.gistId || "")}" placeholder="Tự động" /></div>
        <div class="row-inline">
          <button type="submit" class="btn btn-primary">Lưu &amp; Đồng bộ ngay</button>
          <button type="button" class="btn" id="clearGistBtn">Xóa cấu hình Gist</button>
        </div>
      </form>
    `;
    body.querySelector("#gistForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      saveSyncConfig({
        githubToken: document.getElementById("gistTokenInput").value.trim(),
        gistId: document.getElementById("gistIdInput").value.trim(),
      });
      const r = await syncNow();
      showToast(r.ok ? "Đã đồng bộ GitHub Gist!" : r.error || "Lỗi đồng bộ", r.ok ? "success" : "error");
      renderDashboard();
    });
    body.querySelector("#clearGistBtn").addEventListener("click", () => {
      saveSyncConfig({ githubToken: "", gistId: "" });
      openSyncModal("gist");
    });
  } else {
    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:14px">
        <div class="info-box">Xuất toàn bộ bộ từ, tiến độ FSRS, lịch sử ôn và phím tắt thành file <code>.lexivault.json</code> để lưu trữ lâu dài.</div>
        <div class="row-inline">
          <button type="button" class="btn btn-primary" id="exportJsonBtn">Xuất file sao lưu</button>
          <label class="btn" style="cursor:pointer">Nhập file sao lưu<input id="importJsonInput" type="file" accept=".json" hidden /></label>
        </div>
      </div>
    `;
    body.querySelector("#exportJsonBtn").addEventListener("click", () => {
      const blob = exportBackupBlob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `lexivault-backup-${new Date().toISOString().slice(0, 10)}.lexivault.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    });
    body.querySelector("#importJsonInput").addEventListener("change", async (e) => {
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

/* ==================== GLOBAL KEYBOARD HANDLER ==================== */
function handleGlobalKeydown(e) {
  if (captureBindingAction) {
    e.preventDefault();
    if (e.code === "Escape") {
      captureBindingAction = null;
      openSettingsModal();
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
    openSettingsModal();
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
      advanceQuizCard();
    }
  }
}

/* ==================== BOOTSTRAP ==================== */
async function bootstrap() {
  await initStorage();
  setOnMutation(() => scheduleDebouncedSync(1500));

  onSyncStatus(({ state, message }) => {
    const pill = document.getElementById("openSyncBtn");
    const txt = document.getElementById("syncStatusText");
    pill.dataset.state = state;
    txt.textContent = message;
  });

  applyTheme(getSettings().theme || "fjord");
  initMotionTokens();
  const initVol = typeof getSettings().audioVolume === "number" ? getSettings().audioVolume : 0.9;
  setAudioVolume(initVol);
  if (initVol > 0) lastNonZeroVolume = initVol;
  initAmbient3DScene();
  initInteractive3DTilt();
  renderDashboard();
  requestAnimationFrame(() => {
    updateNavIndicator();
    applyLiquidGlass(document.querySelector(".main-nav"), "nav");
    applyLiquidGlass(document.getElementById("navIndicator"), "lens");
    document.getElementById("openSyncBtn")?.classList.add("lg-surface");
    document.getElementById("themeToggleBtn")?.classList.add("lg-surface");
    document.getElementById("openSettingsBtn")?.classList.add("lg-surface");
  });
  let navResizeTimer = null;
  window.addEventListener("resize", () => {
    updateNavIndicator();
    clearTimeout(navResizeTimer);
    navResizeTimer = setTimeout(() => {
      updateNavIndicator();
      refreshAllGlass();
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
  document.getElementById("openSettingsBtn").addEventListener("click", () => openSettingsModal("shortcuts"));
  document.getElementById("openSyncBtn").addEventListener("click", () => openSyncModal("server"));

  const themeBtn = document.getElementById("themeToggleBtn");
  const themePop = document.getElementById("themePopover");
  themeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = themePop.hidden;
    themeBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      animatePopoverOpen(themePop);
      requestAnimationFrame(() => applyLiquidGlass(themePop, "popover"));
    } else {
      animatePopoverClose(themePop).then(() => destroyGlass(themePop));
    }
  });
  document.addEventListener("click", (e) => {
    if (!themePop.hidden && !themePop.contains(e.target) && e.target !== themeBtn) {
      themeBtn.setAttribute("aria-expanded", "false");
      animatePopoverClose(themePop).then(() => destroyGlass(themePop));
    }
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
    a.download = "lexivault-sample.csv";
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
        applyTheme(getSettings().theme || "fjord");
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
          applyTheme(getSettings().theme || "fjord");
          setAudioVolume(typeof getSettings().audioVolume === "number" ? getSettings().audioVolume : 0.9);
          if (activeView === "decks") renderDashboard();
          if (activeView === "stats") renderStatsView();
        });
      }
    }
  });
  const cfg = loadSyncConfig();
  if (cfg.token || cfg.githubToken) {
    syncNow().then(() => {
      applyTheme(getSettings().theme || "fjord");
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
    const p95 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 0;
    const max = sorted.length ? sorted[sorted.length - 1] : 0;
    const benchReport = {
      idleCanvasFrames,
      idleCanvasSleeping: canvasAfterIdle.isSleeping,
      activeSvgFilters: document.querySelectorAll('svg defs filter[id^="lg-filter-"]').length,
      samples: deltas.length,
      avgFrameMs: Number(avg.toFixed(2)),
      p95FrameMs: Number(p95.toFixed(2)),
      maxFrameMs: Number(max.toFixed(2)),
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
