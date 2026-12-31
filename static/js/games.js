/**
 * Torisfl Cat Arcade — Three eye-pleasing, cat-hosted pixel vocabulary mini-games:
 * 1. Mèo Vồ Cuộn Len (Pastel Sunny Meadow Yarn Catcher — typing reflex)
 * 2. Mèo Câu Cá Vàng (Sunny Koi Pond Fish Catcher — rapid recognition, click or keys 1-4)
 * 3. Mèo Nghe & Ghép Chữ (Warm Cream Cat Sound Desk — listening & letterpress spelling)
 */

import { playWordAudio } from "./audio.js";
import { getSettings, updateSettings } from "./storage.js";
import { icon } from "./icons.js";
import { triggerBurst } from "./scene3d.js";
import {
  isGameSfxEnabled,
  playCuteMeowSfx,
  playMatchSfx,
  playMismatchSfx,
  playPawShootSfx,
  playShieldHitSfx,
  playSplashPlopSfx,
  playTileClickSfx,
  playVictorySfx,
  playYarnPopSfx,
  setGameSfxEnabled,
} from "./game_sfx.js";

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function isReducedMotion() {
  return Boolean(
    typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

function recordHighScore(gameKey, score) {
  const cur = getSettings().highScores || { rain: 0, catcher: 0, match: 0, scramble: 0 };
  if (score > (cur[gameKey] || 0)) {
    updateSettings({ highScores: { ...cur, [gameKey]: score } });
    return true;
  }
  return false;
}

function triggerBurstAtEl(el, preset = "good") {
  if (isReducedMotion()) return;
  if (el && typeof el.getBoundingClientRect === "function") {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      triggerBurst(r.left + r.width / 2, r.top + r.height / 2, { preset, ring: true });
      return;
    }
  }
  triggerBurst(window.innerWidth / 2, window.innerHeight * 0.45, { preset, ring: true });
}

function renderSfxToggleBtn() {
  const on = isGameSfxEnabled();
  return `
    <button
      type="button"
      class="btn btn-sm sfx-toggle-btn ${on ? "is-on" : ""}"
      id="gameSfxToggleBtn"
      title="${on ? "Tắt âm thanh game" : "Bật âm thanh game"}"
      aria-pressed="${on}"
    >
      ${icon(on ? "soundOn" : "soundOff", 14)}
      <span>Âm thanh</span>
    </button>
  `;
}

function bindSfxToggle(container) {
  const btn = container.querySelector("#gameSfxToggleBtn");
  if (!btn) return;
  btn.addEventListener("click", () => {
    const next = setGameSfxEnabled(!isGameSfxEnabled());
    btn.classList.toggle("is-on", next);
    btn.setAttribute("aria-pressed", String(next));
    btn.title = next ? "Tắt âm thanh game" : "Bật âm thanh game";
    btn.innerHTML = `${icon(next ? "soundOn" : "soundOff", 14)}<span>Âm thanh</span>`;
    if (next) playCuteMeowSfx("happy");
  });
}

function renderCatHostBadge(initialMood = "Meow~ Bắt đầu nào!") {
  return `
    <div class="game-cat-host" id="gameCatHost">
      <span class="game-cat-avatar">
        <img src="./img/mascots/mascot-arcade.webp" alt="Mèo Torisfl" width="36" height="36" decoding="async" />
      </span>
      <span class="game-cat-mood" id="gameCatMood">${escapeHtml(initialMood)}</span>
    </div>
  `;
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, rr);
  } else {
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
}

const YARN_PALETTES = [
  { fill: "#ffc93c", mid: "#f59e0b", hi: "#fff3b0", pillBorder: "#d97706" },
  { fill: "#ff85b3", mid: "#ec4899", hi: "#ffd6e6", pillBorder: "#db2777" },
  { fill: "#5eead4", mid: "#14b8a6", hi: "#ccfbf1", pillBorder: "#0d9488" },
  { fill: "#a78bfa", mid: "#7c3aed", hi: "#ede9fe", pillBorder: "#6d28d9" },
];

const FISH_STYLES = [
  { name: "gold", body: "#ffc93c", fin: "#f97316", belly: "#fff7d6" },
  { name: "coral", body: "#ff7aa8", fin: "#e11d48", belly: "#ffe4ef" },
  { name: "mint", body: "#34d399", fin: "#059669", belly: "#d1fae5" },
  { name: "sky", body: "#60a5fa", fin: "#2563eb", belly: "#dbeafe" },
];

function buildPixelFishSvg(style) {
  return `
    <svg class="koi-fish-svg" viewBox="0 0 64 40" width="58" height="36" shape-rendering="crispEdges" aria-hidden="true">
      <!-- Tail -->
      <rect x="2" y="10" width="10" height="6" fill="#15171c"/>
      <rect x="2" y="24" width="10" height="6" fill="#15171c"/>
      <rect x="6" y="14" width="8" height="12" fill="#15171c"/>
      <rect x="4" y="12" width="6" height="4" fill="${style.fin}"/>
      <rect x="4" y="24" width="6" height="4" fill="${style.fin}"/>
      <rect x="8" y="16" width="6" height="8" fill="${style.fin}"/>
      <!-- Top & bottom fins -->
      <rect x="24" y="4" width="16" height="6" fill="#15171c"/>
      <rect x="26" y="6" width="12" height="4" fill="${style.fin}"/>
      <rect x="28" y="30" width="12" height="6" fill="#15171c"/>
      <rect x="30" y="30" width="8" height="4" fill="${style.fin}"/>
      <!-- Body outline -->
      <rect x="14" y="10" width="38" height="20" fill="#15171c"/>
      <rect x="18" y="8" width="30" height="24" fill="#15171c"/>
      <rect x="52" y="14" width="6" height="12" fill="#15171c"/>
      <!-- Body fill -->
      <rect x="16" y="12" width="34" height="16" fill="${style.body}"/>
      <rect x="20" y="10" width="26" height="20" fill="${style.body}"/>
      <rect x="50" y="16" width="6" height="8" fill="${style.body}"/>
      <!-- Cream belly & shine -->
      <rect x="22" y="24" width="22" height="4" fill="${style.belly}"/>
      <rect x="24" y="12" width="14" height="3" fill="${style.belly}"/>
      <!-- Cute big pixel eye -->
      <rect x="44" y="14" width="6" height="6" fill="#15171c"/>
      <rect x="45" y="15" width="2" height="2" fill="#ffffff"/>
      <!-- Rosy cheek -->
      <rect x="42" y="21" width="4" height="2" fill="#ff9bb5"/>
    </svg>
  `;
}

export class ArcadeController {
  constructor(containerEl, onExit, onToast) {
    this.container = containerEl;
    this.onExit = onExit;
    this.onToast = onToast;
    this.rafId = null;
    this.timerId = null;
    this.keydownHandler = null;
    this.resizeHandler = null;
    this.timeouts = new Set();
  }

  after(fn, ms) {
    const id = setTimeout(() => {
      this.timeouts.delete(id);
      fn();
    }, ms);
    this.timeouts.add(id);
    return id;
  }

  destroy() {
    if (this.rafId != null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.timerId != null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    for (const id of this.timeouts) {
      clearTimeout(id);
    }
    this.timeouts.clear();
    if (this.keydownHandler) {
      window.removeEventListener("keydown", this.keydownHandler);
      this.keydownHandler = null;
    }
    if (this.resizeHandler) {
      window.removeEventListener("resize", this.resizeHandler);
      this.resizeHandler = null;
    }
  }

  startGame(gameType, cards, accent = "us") {
    this.destroy();
    const usable = cards.filter((c) => c.word && c.meaning && !c.deletedAt);
    if (usable.length < 4) {
      this.onToast("Cần ít nhất 4 từ vựng trong bộ đã chọn để chơi.", "error");
      return;
    }
    if (gameType === "rain") this.startYarnRain(usable, accent);
    else if (gameType === "catcher" || gameType === "match") this.startCatFishCatcher(usable, accent);
    else if (gameType === "scramble") this.startAudioScramble(usable, accent);
  }

  renderResultPodium({ title, score, maxHint = "", isNew = false, stars = 1, metrics = [], onRetry }) {
    const clampedStars = Math.max(0, Math.min(3, stars));
    const starsHtml = [0, 1, 2]
      .map(
        (i) =>
          `<span class="podium-star ${i < clampedStars ? "is-lit" : ""}" style="--star-delay:${i * 110}ms">${icon(i < clampedStars ? "starFilled" : "star", 34)}</span>`
      )
      .join("");
    const metricsHtml = metrics
      .map(
        (m) => `
        <div class="podium-metric">
          <span class="podium-metric-val">${escapeHtml(m.value)}</span>
          <span class="podium-metric-label">${escapeHtml(m.label)}</span>
        </div>`
      )
      .join("");

    this.container.innerHTML = `
      <div class="game-stage-panel podium-card">
        <div class="podium-cat-badge">
          <img src="./img/mascots/mascot-arcade.webp" alt="Mèo Torisfl chúc mừng" width="84" height="84" decoding="async" />
        </div>
        ${isNew ? `<div class="podium-ribbon">${icon("trophy", 15)} Kỷ lục mới!</div>` : ""}
        <div class="podium-stars" aria-label="${clampedStars} trên 3 sao">${starsHtml}</div>
        <h2 class="page-title">${escapeHtml(title)}</h2>
        <div class="podium-score-hero">
          <strong>${score}</strong>
          ${maxHint ? `<span>${escapeHtml(maxHint)}</span>` : `<span>điểm</span>`}
        </div>
        ${metrics.length ? `<div class="podium-metrics">${metricsHtml}</div>` : ""}
        <div class="row-inline" style="justify-content:center;margin-top:6px">
          <button class="btn btn-primary" id="retryBtn" type="button">${icon("play", 13)} Chơi lại</button>
          <button class="btn" id="backArcadeBtn" type="button">Về góc trò chơi</button>
        </div>
      </div>
    `;
    this.container.querySelector("#retryBtn").addEventListener("click", () => onRetry());
    this.container.querySelector("#backArcadeBtn").addEventListener("click", () => this.onExit());
    playVictorySfx();
    this.after(() => triggerBurstAtEl(this.container.querySelector(".podium-stars"), "unlock"), 80);
  }

  /* ================= 1. Mèo Vồ Cuộn Len (Sunny Pastel Meadow Yarn Catcher) ================= */
  startYarnRain(cards, accent) {
    let score = 0;
    let lives = 3;
    let combo = 0;
    let maxCombo = 0;
    let caughtCount = 0;
    let wave = 1;
    let frozenUntil = 0;
    let hitFlash = 0;
    let catBounce = 0;
    let catLookX = 0;
    let currentTyped = "";
    let yarns = [];
    let beams = [];
    let particles = [];
    let popups = [];
    let spawnTimer = 0;
    let lastTs = performance.now();
    let ended = false;
    const reduceMotion = isReducedMotion();
    const MAX_PARTICLES = 120;

    this.container.innerHTML = `
      <div class="game-stage-panel is-pastel-stage">
        <div class="game-hud">
          <div class="hud-title-group">
            ${renderCatHostBadge("Meow~ Gõ từ để bắt cuộn len!")}
            <span class="hud-wave-badge" id="rainWave">Đợt 1</span>
          </div>
          <div class="hud-group">
            <span class="hud-pill">Điểm: <strong id="rainScore">0</strong></span>
            <span class="hud-pill hud-combo" id="rainComboPill">${icon("flame", 13)} <strong id="rainCombo">0</strong>x</span>
            <span id="rainLives" class="lives-strip hud-pill" aria-label="3 mạng">${icon("heart", 15, "heart-full")}${icon("heart", 15, "heart-full")}${icon("heart", 15, "heart-full")}</span>
            ${renderSfxToggleBtn()}
          </div>
          <button class="btn btn-sm" id="gameCloseBtn" type="button">Thoát</button>
        </div>

        <div class="rain-arena is-meadow" id="rainArena">
          <canvas id="rainCanvas" class="rain-canvas"></canvas>
          <div class="rain-frost-overlay" id="rainFrostOverlay" aria-hidden="true"></div>
        </div>

        <div class="rain-controls-wrap">
          <div class="rain-lock-bar">
            <span id="rainLockStatus" class="rain-lock-status">Gõ từ tiếng Anh tương ứng với cuộn len</span>
          </div>
          <form id="rainForm" class="rain-input-row" autocomplete="off">
            <input id="rainInput" class="typing-input" type="text" placeholder="Gõ từ tiếng Anh và nhấn Enter..." autocapitalize="off" spellcheck="false" />
            <button class="btn btn-primary" type="submit">${icon("sparkles", 14)} Vồ len</button>
          </form>
        </div>
      </div>
    `;

    this.container.querySelector("#gameCloseBtn").addEventListener("click", () => {
      this.destroy();
      this.onExit();
    });
    bindSfxToggle(this.container);

    const arena = this.container.querySelector("#rainArena");
    const frostOverlay = this.container.querySelector("#rainFrostOverlay");
    const canvas = this.container.querySelector("#rainCanvas");
    const ctx = canvas.getContext("2d");
    const input = this.container.querySelector("#rainInput");
    const lockStatusEl = this.container.querySelector("#rainLockStatus");
    const moodEl = this.container.querySelector("#gameCatMood");
    const scoreEl = this.container.querySelector("#rainScore");
    const waveEl = this.container.querySelector("#rainWave");
    const comboEl = this.container.querySelector("#rainCombo");
    const comboPill = this.container.querySelector("#rainComboPill");
    const livesEl = this.container.querySelector("#rainLives");

    let viewW = 640;
    let viewH = 400;
    const clouds = [
      { x: 90, y: 54, w: 72, spd: 8 },
      { x: 310, y: 38, w: 92, spd: 6 },
      { x: 520, y: 66, w: 68, spd: 10 },
    ];

    const resize = () => {
      const rect = arena.getBoundingClientRect();
      viewW = Math.max(280, Math.round(rect.width || 640));
      viewH = Math.max(260, Math.round(rect.height || 400));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(viewW * dpr));
      canvas.height = Math.max(1, Math.floor(viewH * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    this.resizeHandler = resize;
    window.addEventListener("resize", this.resizeHandler);

    const setMood = (txt) => {
      if (moodEl) moodEl.textContent = txt;
    };

    const findLockedYarn = () => {
      if (!currentTyped) return null;
      return (
        yarns
          .filter((m) => m.wordLower.startsWith(currentTyped))
          .sort((a, b) => b.y - a.y)[0] || null
      );
    };

    const updateLockStatus = () => {
      if (!lockStatusEl) return;
      if (!currentTyped) {
        lockStatusEl.textContent = "Gõ từ tiếng Anh tương ứng với cuộn len";
        lockStatusEl.classList.remove("is-locked", "is-miss");
        return;
      }
      const locked = findLockedYarn();
      if (locked) {
        lockStatusEl.textContent = `Mèo đã ngắm trúng • khớp ${currentTyped.length}/${locked.wordLower.length} chữ`;
        lockStatusEl.classList.add("is-locked");
        lockStatusEl.classList.remove("is-miss");
      } else {
        lockStatusEl.textContent = `Chưa có cuộn len nào bắt đầu bằng "${currentTyped}"`;
        lockStatusEl.classList.add("is-miss");
        lockStatusEl.classList.remove("is-locked");
      }
    };

    const spawnYarn = () => {
      const card = cards[Math.floor(Math.random() * cards.length)];
      const isFreeze = Math.random() < 0.14;
      const palette = isFreeze
        ? { fill: "#7dd3fc", mid: "#0284c7", hi: "#e0f2fe", pillBorder: "#0284c7" }
        : YARN_PALETTES[Math.floor(Math.random() * YARN_PALETTES.length)];
      const pad = Math.min(92, viewW * 0.17);
      yarns.push({
        card,
        wordLower: card.word.trim().toLowerCase(),
        label: card.meaning,
        x: pad + Math.random() * Math.max(40, viewW - pad * 2),
        y: -30,
        radius: isFreeze ? 19 : 18,
        vy: 25 + Math.min(40, score * 0.06) + Math.random() * 10,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() > 0.5 ? 1 : -1) * (1.2 + Math.random() * 0.9),
        palette,
        isFreeze,
      });
    };

    const emitPop = (x, y, palette, isMiss = false) => {
      const colors = isMiss
        ? ["#ef4444", "#fca5a5", "#ffffff"]
        : [palette.fill, palette.hi, "#ffe787", "#ffffff"];
      for (let i = 0; i < 16; i++) {
        const ang = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.35;
        const spd = 65 + Math.random() * 140;
        particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 45,
          size: i % 3 === 0 ? 7 : 5,
          life: 0.45 + Math.random() * 0.25,
          maxLife: 0.7,
          color: colors[i % colors.length],
        });
      }
      if (particles.length > MAX_PARTICLES) {
        particles.splice(0, particles.length - MAX_PARTICLES);
      }
    };

    const addPopup = (x, y, text, color = "#15171c", bg = "#ffe787") => {
      popups.push({
        x: Math.max(60, Math.min(viewW - 60, x)),
        y: Math.max(28, y),
        text,
        color,
        bg,
        life: 0.95,
        maxLife: 0.95,
      });
    };

    const updateHud = () => {
      wave = 1 + Math.floor(score / 80);
      scoreEl.textContent = String(score);
      waveEl.textContent = `Đợt ${wave}`;
      comboEl.textContent = String(combo);
      comboPill.classList.toggle("is-hot", combo >= 3);
      arena.classList.toggle("is-danger", lives === 1);
      const alive = Math.max(0, lives);
      const dead = Math.max(0, 3 - alive);
      livesEl.innerHTML =
        icon("heart", 15, "heart-full").repeat(alive) +
        icon("heartOff", 15, "heart-empty").repeat(dead);
      livesEl.setAttribute("aria-label", `${alive} mạng`);
    };

    const endGame = () => {
      if (ended) return;
      ended = true;
      const isNew = recordHighScore("rain", score);
      const stars = score >= 160 ? 3 : score >= 70 ? 2 : score >= 20 ? 1 : 0;
      this.destroy();
      this.renderResultPodium({
        title: "Hoàn thành Mèo Vồ Cuộn Len",
        score,
        isNew,
        stars,
        metrics: [
          { label: "Đợt cao nhất", value: `Đợt ${wave}` },
          { label: "Cuộn len bắt được", value: String(caughtCount) },
          { label: "Combo tốt nhất", value: `${maxCombo}x` },
        ],
        onRetry: () => this.startYarnRain(cards, accent),
      });
    };

    input.addEventListener("input", () => {
      currentTyped = input.value.trim().toLowerCase();
      updateLockStatus();
    });

    this.container.querySelector("#rainForm").addEventListener("submit", (e) => {
      e.preventDefault();
      if (ended) return;
      const guess = input.value.trim().toLowerCase();
      input.value = "";
      currentTyped = "";
      if (!guess) {
        updateLockStatus();
        return;
      }

      const hits = yarns
        .map((m, idx) => ({ m, idx }))
        .filter(({ m }) => m.wordLower === guess)
        .sort((a, b) => b.m.y - a.m.y);

      if (hits.length) {
        const { m, idx } = hits[0];
        yarns.splice(idx, 1);
        combo += 1;
        if (combo > maxCombo) maxCombo = combo;
        caughtCount += 1;
        const pts = 10 + Math.min(30, combo * 2);
        score += pts;
        catBounce = 1;

        beams.push({
          x1: viewW / 2,
          y1: viewH - 42,
          x2: m.x,
          y2: m.y,
          life: 0.24,
          maxLife: 0.24,
          color: m.isFreeze ? "#38bdf8" : "#ffc93c",
        });

        emitPop(m.x, m.y, m.palette, false);
        addPopup(m.x, m.y - 14, `+${pts} 🐾`, "#15171c", m.isFreeze ? "#bae6fd" : "#ffe787");
        if (combo >= 3) {
          addPopup(m.x, m.y - 40, `MEOW ${combo}x!`, "#ffffff", "#ff6b9d");
          setMood(`Tuyệt cú mèo! Combo ${combo}x!`);
        } else {
          setMood(`Bắt gọn "${m.card.word}"! Meow~`);
        }
        if (m.isFreeze) {
          frozenUntil = performance.now() + 4500;
          addPopup(viewW / 2, viewH * 0.42, "❄ LÀM CHẬM!", "#15171c", "#bae6fd");
        }

        playPawShootSfx();
        playYarnPopSfx(m.isFreeze);
        if (combo >= 2) this.after(() => playCuteMeowSfx("happy"), 70);
        playWordAudio(m.card, accent);
        updateHud();
      } else {
        combo = 0;
        setMood("Meow?! Thử gõ lại nhé!");
        playMismatchSfx();
        updateHud();
      }
      updateLockStatus();
    });

    const drawPixelCatPlayer = (cx, baseY, lookX, bounce, ts) => {
      const hop = Math.sin(bounce * Math.PI) * 14;
      const y = Math.round(baseY - hop);
      const x = Math.round(cx);
      ctx.save();
      // Swishing tail
      const tailWag = Math.round(Math.sin(ts * 0.006) * 6);
      ctx.fillStyle = "#15171c";
      ctx.fillRect(x + 20, y - 16 + tailWag, 14, 8);
      ctx.fillRect(x + 30, y - 24 + tailWag, 8, 12);
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(x + 22, y - 14 + tailWag, 10, 4);
      ctx.fillRect(x + 32, y - 22 + tailWag, 4, 8);
      ctx.fillStyle = "#fff8eb";
      ctx.fillRect(x + 32, y - 24 + tailWag, 4, 4);

      // Cute golden cat body & head
      ctx.fillStyle = "#15171c";
      ctx.fillRect(x - 22, y - 34, 44, 32);
      ctx.fillRect(x - 20, y - 44, 12, 12); // left ear
      ctx.fillRect(x + 8, y - 44, 12, 12); // right ear
      // Golden fur
      ctx.fillStyle = "#f6ba3d";
      ctx.fillRect(x - 19, y - 31, 38, 26);
      ctx.fillRect(x - 17, y - 41, 6, 10);
      ctx.fillRect(x + 11, y - 41, 6, 10);
      // Pink inner ears
      ctx.fillStyle = "#ff9bb5";
      ctx.fillRect(x - 16, y - 38, 4, 5);
      ctx.fillRect(x + 12, y - 38, 4, 5);
      // Cream muzzle & tummy
      ctx.fillStyle = "#fff6e5";
      ctx.fillRect(x - 11, y - 19, 22, 14);
      // Expressive eyes tracking locked yarn
      const ex = Math.max(-2, Math.min(2, Math.round(lookX * 2)));
      ctx.fillStyle = "#15171c";
      ctx.fillRect(x - 12 + ex, y - 26, 5, 5);
      ctx.fillRect(x + 7 + ex, y - 26, 5, 5);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x - 11 + ex, y - 25, 2, 2);
      ctx.fillRect(x + 8 + ex, y - 25, 2, 2);
      // Cute pink nose & happy smile
      ctx.fillStyle = "#ff6b9d";
      ctx.fillRect(x - 2, y - 18, 4, 3);
      ctx.fillStyle = "#15171c";
      ctx.fillRect(x - 5, y - 14, 10, 2);
      // Cute front paws
      ctx.fillStyle = "#15171c";
      ctx.fillRect(x - 18, y - 8, 12, 8);
      ctx.fillRect(x + 6, y - 8, 12, 8);
      ctx.fillStyle = "#fff6e5";
      ctx.fillRect(x - 16, y - 6, 8, 4);
      ctx.fillRect(x + 8, y - 6, 8, 4);
      ctx.restore();
    };

    const drawYarnBall = (m, isLocked, ts) => {
      ctx.save();
      ctx.translate(m.x, m.y);

      // Trailing curly yarn tail above ball
      ctx.strokeStyle = "#15171c";
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(0, -m.radius);
      ctx.quadraticCurveTo(Math.sin(ts * 0.008 + m.x) * 10, -m.radius - 14, 4, -m.radius - 26);
      ctx.stroke();
      ctx.strokeStyle = m.palette.fill;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Yarn sphere
      ctx.save();
      ctx.rotate(m.rot);
      ctx.fillStyle = m.palette.fill;
      ctx.beginPath();
      ctx.arc(0, 0, m.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = "#15171c";
      ctx.stroke();

      // Crisp yarn wrap arcs
      ctx.strokeStyle = m.palette.mid;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-4, -2, m.radius * 0.68, -0.8, 1.4);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(5, 3, m.radius * 0.65, 2.2, 4.5);
      ctx.stroke();
      ctx.fillStyle = m.palette.hi;
      ctx.fillRect(-7, -9, 6, 4);
      ctx.restore();

      // Golden lock target ring
      if (isLocked) {
        ctx.strokeStyle = "#15171c";
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, m.radius + 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();

      // Crisp white neo-brutalist meaning capsule (super easy on the eyes!)
      ctx.font = "700 13.5px 'Be Vietnam Pro', system-ui, sans-serif";
      const rawText = m.label.length > 26 ? `${m.label.slice(0, 25)}…` : m.label;
      const fullText = (m.isFreeze ? "❄ " : "") + rawText;
      const tw = Math.min(viewW - 24, Math.max(88, ctx.measureText(fullText).width + 26));
      const pillH = 29;
      const pillX = Math.max(12, Math.min(viewW - tw - 12, m.x - tw / 2));
      const pillY = Math.min(viewH - 72, m.y + m.radius + 7);

      // Hard offset neo-brutalist shadow
      drawRoundedRectPath(ctx, pillX + 3, pillY + 3, tw, pillH, 10);
      ctx.fillStyle = "#15171c";
      ctx.fill();

      drawRoundedRectPath(ctx, pillX, pillY, tw, pillH, 10);
      ctx.fillStyle = isLocked ? "#ffe787" : "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#15171c";
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.fillStyle = "#15171c";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(fullText, pillX + tw / 2, pillY + pillH / 2 + 0.5, tw - 14);

      if (isLocked && currentTyped) {
        const matched = m.wordLower.slice(0, currentTyped.length);
        const remain = "•".repeat(Math.max(0, m.wordLower.length - currentTyped.length));
        const tag = `${matched}${remain}`;
        ctx.font = "800 12px 'JetBrains Mono', ui-monospace, monospace";
        const pw = Math.max(54, ctx.measureText(tag).width + 18);
        const px = Math.max(10, Math.min(viewW - pw - 10, m.x - pw / 2));
        const py = Math.max(8, m.y - m.radius - 28);
        drawRoundedRectPath(ctx, px, py, pw, 22, 7);
        ctx.fillStyle = "#15171c";
        ctx.fill();
        ctx.fillStyle = "#ffe787";
        ctx.fillText(tag, px + pw / 2, py + 11.5);
      }
    };

    spawnYarn();
    updateHud();
    this.after(() => input.focus(), 40);

    const tick = (ts) => {
      if (ended) return;
      const dt = Math.min(0.05, Math.max(0.0005, (ts - lastTs) / 1000));
      lastTs = ts;
      const w = viewW;
      const h = viewH;
      const frozen = ts < frozenUntil;
      frostOverlay.classList.toggle("is-frozen", frozen);

      // 1. Bright sunny pastel sky gradient (matches TID cream/sky web aesthetic!)
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, frozen ? "#cdeeff" : "#d9f2ff");
      sky.addColorStop(0.68, "#fff8eb");
      sky.addColorStop(1, "#f2f6df");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Subtle 32px pixel grid lines matching the website
      ctx.strokeStyle = "rgba(106, 128, 66, 0.08)";
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 32) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 0; gy < h; gy += 32) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      // 2. Fluffy pixel clouds
      for (const cl of clouds) {
        if (!reduceMotion) cl.x += cl.spd * dt;
        if (cl.x > w + 60) cl.x = -cl.w - 20;
        ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
        ctx.fillRect(Math.round(cl.x), cl.y, cl.w, 16);
        ctx.fillRect(Math.round(cl.x + 12), cl.y - 10, cl.w - 24, 12);
      }

      // 3. Soft olive meadow hills at bottom
      ctx.fillStyle = "#95b55e";
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.quadraticCurveTo(w * 0.25, h - 78, w * 0.55, h - 42);
      ctx.quadraticCurveTo(w * 0.82, h - 84, w, h - 40);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = hitFlash > 0.1 ? "#fca5a5" : "#6a8042";
      ctx.fillRect(0, h - 34, w, 34);
      ctx.fillStyle = "#15171c";
      ctx.fillRect(0, h - 36, w, 3);

      // 4. Spawn & update yarn balls
      spawnTimer += dt;
      const spawnInterval = Math.max(1.4, 2.9 - score * 0.007);
      if (spawnTimer >= spawnInterval && yarns.length < 6) {
        spawnTimer = 0;
        spawnYarn();
      }

      const locked = findLockedYarn();
      catLookX = locked ? (locked.x - w / 2) / (w / 2) : Math.sin(ts * 0.0014) * 0.6;
      catBounce = Math.max(0, catBounce - dt * 3.4);
      hitFlash = Math.max(0, hitFlash - dt * 2.5);

      for (let i = yarns.length - 1; i >= 0; i--) {
        const m = yarns[i];
        m.y += m.vy * dt * (frozen ? 0.28 : 1);
        m.rot += m.vrot * dt * (frozen ? 0.35 : 1);

        if (m.y >= h - 44) {
          yarns.splice(i, 1);
          lives -= 1;
          combo = 0;
          hitFlash = 1;
          emitPop(m.x, h - 40, m.palette, true);
          addPopup(m.x, h - 72, "Lỡ rồi! -1 ♥", "#ffffff", "#dc2626");
          setMood("Meow?! Lỡ mất 1 cuộn len rồi!");
          playShieldHitSfx();
          updateHud();
          updateLockStatus();
          if (lives <= 0) {
            endGame();
            return;
          }
          continue;
        }
        drawYarnBall(m, m === locked, ts);
      }

      // 5. Golden yarn paw-beams
      for (let i = beams.length - 1; i >= 0; i--) {
        const b = beams[i];
        b.life -= dt;
        if (b.life <= 0) {
          beams.splice(i, 1);
          continue;
        }
        const a = b.life / b.maxLife;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.strokeStyle = "#15171c";
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        ctx.lineTo(b.x2, b.y2);
        ctx.stroke();
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.restore();
      }

      // 6. Golden pixel cat player on meadow
      drawPixelCatPlayer(w / 2, h - 10, catLookX, catBounce, ts);

      // 7. Crisp 8-bit confetti pixels
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        p.vy += 320 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const a = Math.max(0, p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.fillStyle = "#15171c";
        ctx.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, p.size + 2, p.size + 2);
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
        ctx.restore();
      }

      // 8. Rising cute score popups
      for (let i = popups.length - 1; i >= 0; i--) {
        const pop = popups[i];
        pop.life -= dt;
        if (pop.life <= 0) {
          popups.splice(i, 1);
          continue;
        }
        pop.y -= 34 * dt;
        const a = Math.min(1, (pop.life / pop.maxLife) * 1.4);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.font = "800 13px 'Be Vietnam Pro', system-ui, sans-serif";
        const tw = ctx.measureText(pop.text).width + 18;
        drawRoundedRectPath(ctx, pop.x - tw / 2, pop.y - 12, tw, 24, 8);
        ctx.fillStyle = pop.bg;
        ctx.fill();
        ctx.strokeStyle = "#15171c";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = pop.color;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(pop.text, pop.x, pop.y + 0.5);
        ctx.restore();
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  /* ================= 2. Mèo Câu Cá Vàng (Sunny Koi Pond Reflex Catcher) ================= */
  startCatFishCatcher(cards, accent) {
    const totalRounds = Math.min(10, Math.max(6, cards.length));
    const roundPool = shuffle(cards);
    let roundIdx = 0;
    let score = 0;
    let lives = 3;
    let combo = 0;
    let maxCombo = 0;
    let correctCount = 0;
    let roundLocked = false;
    let roundRemainingMs = 9500;
    const ROUND_DURATION_MS = 9500;
    let fishActors = [];
    let currentTarget = null;
    let lastTs = performance.now();

    this.container.innerHTML = `
      <div class="game-stage-panel is-pastel-stage">
        <div class="game-hud">
          <div class="hud-title-group">
            ${renderCatHostBadge("Meow~ Câu đúng cá vàng nhé!")}
            <span class="hud-wave-badge" id="fishRound">Vòng 1/${totalRounds}</span>
          </div>
          <div class="hud-group">
            <span class="hud-pill">Điểm: <strong id="fishScore">0</strong></span>
            <span class="hud-pill hud-combo" id="fishComboPill">${icon("flame", 13)} <strong id="fishCombo">0</strong>x</span>
            <span id="fishLives" class="lives-strip hud-pill" aria-label="3 mạng">${icon("heart", 15, "heart-full")}${icon("heart", 15, "heart-full")}${icon("heart", 15, "heart-full")}</span>
            ${renderSfxToggleBtn()}
          </div>
          <button class="btn btn-sm" id="gameCloseBtn" type="button">Thoát</button>
        </div>

        <div class="fish-dock-bar">
          <div class="fish-cat-fisher">
            <span class="fish-cat-circle">
              <img src="./img/mascots/mascot-arcade.webp" alt="Mèo câu cá" width="56" height="56" decoding="async" />
            </span>
          </div>
          <div class="fish-target-bubble">
            <div class="fish-target-top">
              <span class="pos-badge" id="fishPosBadge">từ vựng</span>
              <button type="button" class="btn btn-sm btn-yellow" id="fishHintAudioBtn" title="Nghe phát âm (R)">
                ${icon("volume", 14)} Nghe gợi ý <span class="kbd">R</span>
              </button>
            </div>
            <div class="fish-target-meaning" id="fishTargetMeaning">...</div>
            <div class="fish-timer-track" aria-hidden="true">
              <div class="fish-timer-fill" id="fishTimerFill" style="width:100%"></div>
            </div>
          </div>
        </div>

        <div class="fish-pond" id="fishPond">
          <div class="pond-lily is-l1" aria-hidden="true"></div>
          <div class="pond-lily is-l2" aria-hidden="true"></div>
          <div class="fish-lanes" id="fishLanes"></div>
        </div>

        <p class="page-sub" style="text-align:center;margin:10px auto 0;font-size:13px">
          Chạm vào chú cá mang từ đúng hoặc bấm phím <span class="kbd">1</span>–<span class="kbd">4</span>
        </p>
      </div>
    `;

    this.container.querySelector("#gameCloseBtn").addEventListener("click", () => {
      this.destroy();
      this.onExit();
    });
    bindSfxToggle(this.container);

    const moodEl = this.container.querySelector("#gameCatMood");
    const roundEl = this.container.querySelector("#fishRound");
    const scoreEl = this.container.querySelector("#fishScore");
    const comboEl = this.container.querySelector("#fishCombo");
    const comboPill = this.container.querySelector("#fishComboPill");
    const livesEl = this.container.querySelector("#fishLives");
    const posBadge = this.container.querySelector("#fishPosBadge");
    const meaningEl = this.container.querySelector("#fishTargetMeaning");
    const timerFill = this.container.querySelector("#fishTimerFill");
    const pondEl = this.container.querySelector("#fishPond");
    const lanesEl = this.container.querySelector("#fishLanes");

    const setMood = (txt) => {
      if (moodEl) moodEl.textContent = txt;
    };

    const updateHud = () => {
      roundEl.textContent = `Vòng ${Math.min(roundIdx + 1, totalRounds)}/${totalRounds}`;
      scoreEl.textContent = String(score);
      comboEl.textContent = String(combo);
      comboPill.classList.toggle("is-hot", combo >= 2);
      const alive = Math.max(0, lives);
      const dead = Math.max(0, 3 - alive);
      livesEl.innerHTML =
        icon("heart", 15, "heart-full").repeat(alive) +
        icon("heartOff", 15, "heart-empty").repeat(dead);
      livesEl.setAttribute("aria-label", `${alive} mạng`);
    };

    const finishGame = () => {
      const isNew = recordHighScore("catcher", score);
      const stars =
        correctCount >= Math.ceil(totalRounds * 0.85)
          ? 3
          : correctCount >= Math.ceil(totalRounds * 0.55)
            ? 2
            : correctCount > 0
              ? 1
              : 0;
      this.destroy();
      this.renderResultPodium({
        title: "Hoàn thành Mèo Câu Cá Vàng",
        score,
        isNew,
        stars,
        metrics: [
          { label: "Cá câu đúng", value: `${correctCount}/${totalRounds}` },
          { label: "Combo tốt nhất", value: `${maxCombo}x` },
          { label: "Mạng còn lại", value: `${Math.max(0, lives)} ♥` },
        ],
        onRetry: () => this.startCatFishCatcher(cards, accent),
      });
    };

    const spawnRound = () => {
      if (roundIdx >= totalRounds || lives <= 0) {
        finishGame();
        return;
      }
      roundLocked = false;
      roundRemainingMs = ROUND_DURATION_MS;
      currentTarget = roundPool[roundIdx % roundPool.length];
      posBadge.textContent = currentTarget.pos || "từ vựng";
      meaningEl.textContent = currentTarget.meaning;

      const distractors = shuffle(cards.filter((c) => c.id !== currentTarget.id)).slice(0, 3);
      const options = shuffle([currentTarget, ...distractors]);
      const styles = shuffle([...FISH_STYLES]);
      const pondW = Math.max(320, pondEl.clientWidth || 680);

      lanesEl.innerHTML = "";
      fishActors = options.map((card, i) => {
        const lane = document.createElement("div");
        lane.className = "fish-lane";

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "fish-swimmer";
        btn.dataset.fishIdx = String(i);
        const dir = i % 2 === 0 ? 1 : -1;
        btn.innerHTML = `
          <span class="fish-sprite-wrap ${dir < 0 ? "is-flipped" : ""}">
            ${buildPixelFishSvg(styles[i % styles.length])}
          </span>
          <span class="fish-word-tag">
            <span class="kbd">${i + 1}</span>
            <strong>${escapeHtml(card.word)}</strong>
          </span>
        `;
        btn.addEventListener("click", () => catchFish(i));
        lane.appendChild(btn);
        lanesEl.appendChild(lane);

        const maxTravel = Math.max(60, pondW - 240);
        const startX = (maxTravel * (0.15 + Math.random() * 0.65));
        const speed = (58 + Math.min(48, roundIdx * 5) + Math.random() * 28) * dir;
        return {
          card,
          el: btn,
          spriteWrap: btn.querySelector(".fish-sprite-wrap"),
          x: startX,
          vx: speed,
          bobPhase: Math.random() * Math.PI * 2,
        };
      });

      updateHud();
    };

    const showSplashTag = (el, text, kind = "good") => {
      if (!el) return;
      const badge = document.createElement("span");
      badge.className = `fish-splash-pop is-${kind}`;
      badge.textContent = text;
      el.appendChild(badge);
      this.after(() => badge.remove(), 750);
    };

    const catchFish = (idx) => {
      if (roundLocked) return;
      const actor = fishActors[idx];
      if (!actor) return;
      roundLocked = true;

      const isRight = actor.card.id === currentTarget.id;
      if (isRight) {
        combo += 1;
        if (combo > maxCombo) maxCombo = combo;
        correctCount += 1;
        const speedBonus = Math.round((roundRemainingMs / ROUND_DURATION_MS) * 15);
        const pts = 20 + speedBonus + Math.min(20, (combo - 1) * 5);
        score += pts;
        actor.el.classList.add("is-caught");
        showSplashTag(actor.el, `+${pts} 🐾`, "good");
        setMood(combo >= 2 ? `Cá vàng ngon tuyệt! ${combo}x!` : `Câu trúng "${currentTarget.word}"!`);
        playSplashPlopSfx();
        playMatchSfx(combo);
        if (combo >= 2) this.after(() => playCuteMeowSfx("excited"), 90);
        playWordAudio(currentTarget, accent);
        triggerBurstAtEl(actor.el, "good");
      } else {
        combo = 0;
        lives -= 1;
        actor.el.classList.add("is-wrong");
        const rightActor = fishActors.find((a) => a.card.id === currentTarget.id);
        rightActor?.el.classList.add("is-correct-hint");
        showSplashTag(actor.el, "Nhầm cá!", "bad");
        setMood(`Meow?! Đáp án là "${currentTarget.word}"!`);
        playMismatchSfx();
        playCuteMeowSfx("oops");
      }
      updateHud();

      this.after(() => {
        roundIdx += 1;
        spawnRound();
      }, isRight ? 760 : 1050);
    };

    this.container.querySelector("#fishHintAudioBtn").addEventListener("click", () => {
      if (currentTarget) {
        playWordAudio(currentTarget, accent);
        playTileClickSfx(true);
      }
    });

    this.keydownHandler = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || roundLocked) return;
      if (e.code === "Digit1") { e.preventDefault(); catchFish(0); }
      else if (e.code === "Digit2") { e.preventDefault(); catchFish(1); }
      else if (e.code === "Digit3") { e.preventDefault(); catchFish(2); }
      else if (e.code === "Digit4") { e.preventDefault(); catchFish(3); }
      else if (e.code === "KeyR" && currentTarget) {
        e.preventDefault();
        playWordAudio(currentTarget, accent);
      }
    };
    window.addEventListener("keydown", this.keydownHandler);

    const reduceMotion = isReducedMotion();
    const animatePond = (ts) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      if (!roundLocked) {
        roundRemainingMs = Math.max(0, roundRemainingMs - dt * 1000);
        const pct = (roundRemainingMs / ROUND_DURATION_MS) * 100;
        timerFill.style.width = `${pct.toFixed(1)}%`;
        timerFill.classList.toggle("is-low", pct < 28);

        if (roundRemainingMs <= 0) {
          roundLocked = true;
          combo = 0;
          lives -= 1;
          const rightActor = fishActors.find((a) => a.card.id === currentTarget?.id);
          rightActor?.el.classList.add("is-correct-hint");
          setMood(`Hết giờ! Đáp án là "${currentTarget?.word || ""}"!`);
          playMismatchSfx();
          playCuteMeowSfx("oops");
          updateHud();
          this.after(() => {
            roundIdx += 1;
            spawnRound();
          }, 950);
        }
      }

      const pondW = Math.max(300, pondEl.clientWidth || 680);
      for (const a of fishActors) {
        const btnW = a.el.offsetWidth || 190;
        const maxX = Math.max(12, pondW - btnW - 24);
        if (!reduceMotion && !roundLocked) {
          a.x += a.vx * dt;
          if (a.x <= 8) {
            a.x = 8;
            a.vx = Math.abs(a.vx);
            a.spriteWrap?.classList.remove("is-flipped");
          } else if (a.x >= maxX) {
            a.x = maxX;
            a.vx = -Math.abs(a.vx);
            a.spriteWrap?.classList.add("is-flipped");
          }
        }
        const bobY = reduceMotion ? 0 : Math.sin(ts * 0.004 + a.bobPhase) * 3.2;
        a.el.style.transform = `translate3d(${a.x.toFixed(1)}px, ${bobY.toFixed(1)}px, 0)`;
      }

      this.rafId = requestAnimationFrame(animatePond);
    };

    spawnRound();
    this.rafId = requestAnimationFrame(animatePond);
  }

  /* ================= 3. Mèo Nghe & Ghép Chữ (Warm Cream Cat Sound Desk) ================= */
  startAudioScramble(cards, accent) {
    const totalRounds = Math.min(10, cards.length);
    const pool = shuffle(cards).slice(0, totalRounds);
    let round = 0;
    let score = 0;
    let streak = 0;
    let maxStreak = 0;
    let hintUsedCount = 0;
    let chosen = [];
    let tiles = [];
    let roundLocked = false;
    let eqTimer = null;

    const eqBarsHtml = Array.from({ length: 9 }, (_, i) => {
      const base = [0.35, 0.72, 0.52, 0.96, 0.65, 0.88, 0.48, 0.76, 0.4][i];
      return `<span class="eq-bar" style="--eq-base:${base};--eq-delay:${i * 70}ms"></span>`;
    }).join("");

    const formatChar = (ch) => (ch === " " ? "␣" : ch);

    const pulseEqualizer = (durationMs = 1550) => {
      const eq = this.container.querySelector("#scrambleEq");
      if (!eq) return;
      eq.classList.add("is-playing");
      if (eqTimer) clearTimeout(eqTimer);
      eqTimer = this.after(() => {
        eq?.classList.remove("is-playing");
      }, durationMs);
    };

    const renderRound = () => {
      if (round >= pool.length) {
        const maxScore = totalRounds * 20;
        const pct = maxScore > 0 ? score / maxScore : 0;
        const stars = pct >= 0.85 ? 3 : pct >= 0.55 ? 2 : score > 0 ? 1 : 0;
        const isNew = recordHighScore("scramble", score);
        this.destroy();
        this.renderResultPodium({
          title: "Hoàn thành Mèo Nghe & Ghép Chữ",
          score,
          maxHint: `/ ${maxScore} điểm`,
          isNew,
          stars,
          metrics: [
            { label: "Số vòng", value: `${totalRounds}` },
            { label: "Chuỗi đúng", value: `${maxStreak}x` },
            { label: "Gợi ý đã dùng", value: String(hintUsedCount) },
          ],
          onRetry: () => this.startAudioScramble(cards, accent),
        });
        return;
      }

      const card = pool[round];
      const cleanWord = card.word.trim().toLowerCase();
      tiles = shuffle(cleanWord.split("").map((ch, i) => ({ ch, id: i, used: false })));
      chosen = [];
      roundLocked = false;

      const progressHtml = Array.from({ length: totalRounds }, (_, i) => {
        const cls = i < round ? "is-done" : i === round ? "is-current" : "";
        return `<span class="scramble-prog-seg ${cls}"></span>`;
      }).join("");

      this.container.innerHTML = `
        <div class="game-stage-panel is-pastel-stage">
          <div class="game-hud">
            <div class="hud-title-group">
              ${renderCatHostBadge("Meow~ Nghe kỹ và ghép chữ nhé!")}
              <span class="hud-wave-badge" id="scrambleRound">Vòng ${round + 1}/${totalRounds}</span>
            </div>
            <div class="hud-group">
              <span class="hud-pill hud-combo ${streak >= 2 ? "is-hot" : ""}" id="scrambleStreakPill">${icon("flame", 13)} <strong id="scrambleStreak">${streak}</strong>x</span>
              <span class="hud-pill">Điểm: <strong id="scrambleScore">${score}</strong></span>
              ${renderSfxToggleBtn()}
            </div>
            <button class="btn btn-sm" id="gameCloseBtn" type="button">Thoát</button>
          </div>

          <div class="scramble-progress-track" id="scrambleProgress" aria-hidden="true">${progressHtml}</div>

          <div class="scramble-box">
            <div class="scramble-soundstage is-cat-desk">
              ${card.imageUrl ? `<div class="scramble-photo"><img src="${escapeHtml(card.imageUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.parentElement.remove()" /></div>` : ""}
              <div class="scramble-prompt-meta">
                <span class="pos-badge">${cleanWord.length} ký tự</span>
                <div class="meaning-vi scramble-meaning">${escapeHtml(card.meaning)}</div>
                <div class="scramble-audio-row">
                  <button class="btn btn-yellow" id="scrambleAudioBtn" type="button" title="Nghe phát âm (R)">
                    ${icon("volume", 16)}
                    <span>Nghe phát âm</span>
                    <span class="kbd">R</span>
                  </button>
                  <div class="audio-eq" id="scrambleEq" aria-hidden="true">${eqBarsHtml}</div>
                </div>
              </div>
            </div>

            <div class="scramble-tray">
              <div class="letter-slots" id="scrambleSlots"></div>
            </div>

            <div class="letter-pool" id="scramblePool"></div>

            <div id="scrambleFeedback" class="scramble-feedback-pill">
              Chọn chữ hoặc gõ bàn phím
            </div>

            <div class="row-inline" style="justify-content:center">
              <button class="btn btn-sm btn-soft" id="scrambleHintBtn" type="button">${icon("lightbulb", 14)} Gợi ý (-5)</button>
              <button class="btn btn-sm" id="scrambleClearBtn" type="button">${icon("undo", 14)} Xếp lại</button>
              <button class="btn btn-sm" id="scrambleSkipBtn" type="button">Bỏ qua ${icon("arrowRight", 14)}</button>
            </div>
          </div>
        </div>
      `;

      const slotsEl = this.container.querySelector("#scrambleSlots");
      const poolEl = this.container.querySelector("#scramblePool");
      const feedbackEl = this.container.querySelector("#scrambleFeedback");
      const moodEl = this.container.querySelector("#gameCatMood");
      const scoreEl = this.container.querySelector("#scrambleScore");
      const streakEl = this.container.querySelector("#scrambleStreak");
      const streakPill = this.container.querySelector("#scrambleStreakPill");

      const updateSlots = (popIndex = -1, winWave = false) => {
        slotsEl.innerHTML = cleanWord
          .split("")
          .map((_, i) => {
            const t = chosen[i];
            const isNext = !t && i === chosen.length;
            const cls = [
              "letter-slot",
              t ? "is-filled" : "",
              isNext ? "is-next" : "",
              i === popIndex ? "is-popping" : "",
              winWave ? "is-win-wave" : "",
            ]
              .filter(Boolean)
              .join(" ");
            return `<button type="button" class="${cls}" style="--wave-i:${i}" data-slot="${i}" ${t ? "" : "tabindex='-1'"}>${t ? escapeHtml(formatChar(t.ch)) : ""}</button>`;
          })
          .join("");

        slotsEl.querySelectorAll("[data-slot]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (roundLocked) return;
            const si = Number(btn.dataset.slot);
            if (si >= 0 && si < chosen.length) {
              const removed = chosen.splice(si, 1)[0];
              removed.used = false;
              playTileClickSfx(false);
              feedbackEl.className = "scramble-feedback-pill";
              feedbackEl.textContent = "Đã trả lại chữ. Ghép tiếp nhé!";
              updateSlots();
              updatePool();
            }
          });
        });
      };

      const updatePool = () => {
        poolEl.innerHTML = tiles
          .map(
            (t, idx) =>
              `<button type="button" class="letter-tile" data-tile="${idx}" ${t.used ? "disabled" : ""}>${escapeHtml(formatChar(t.ch))}</button>`
          )
          .join("");
        poolEl.querySelectorAll("[data-tile]").forEach((btn) => {
          btn.addEventListener("click", () => pickTile(Number(btn.dataset.tile)));
        });
      };

      const pickTile = (tileIdx) => {
        if (roundLocked) return;
        const tile = tiles[tileIdx];
        if (!tile || tile.used) return;
        tile.used = true;
        chosen.push(tile);
        playTileClickSfx(true);

        const attempt = chosen.map((t) => t.ch).join("");
        const popIdx = chosen.length - 1;

        if (attempt.length === cleanWord.length) {
          if (attempt === cleanWord) {
            roundLocked = true;
            score += 20;
            streak += 1;
            if (streak > maxStreak) maxStreak = streak;
            scoreEl.textContent = String(score);
            streakEl.textContent = String(streak);
            streakPill.classList.toggle("is-hot", streak >= 2);
            if (moodEl) moodEl.textContent = streak >= 2 ? `Đỉnh quá meow! ${streak}x!` : "Chính xác rồi nya~!";
            updateSlots(popIdx, true);
            updatePool();
            feedbackEl.className = "scramble-feedback-pill is-correct";
            feedbackEl.innerHTML = `<strong>Chính xác! 🐾</strong> ${escapeHtml(card.word)} ${card.ipa ? `<span class="ipa">${escapeHtml(card.ipa)}</span>` : ""}`;
            playMatchSfx(streak);
            if (streak >= 2) this.after(() => playCuteMeowSfx("excited"), 80);
            playWordAudio(card, accent);
            pulseEqualizer(1500);
            triggerBurstAtEl(slotsEl, "good");
            this.after(() => {
              round += 1;
              renderRound();
            }, 900);
          } else {
            streak = 0;
            streakEl.textContent = "0";
            streakPill.classList.remove("is-hot");
            if (moodEl) moodEl.textContent = "Meow?! Thử đổi lại vị trí chữ nhé!";
            updateSlots(popIdx, false);
            updatePool();
            slotsEl.classList.remove("is-shaking");
            void slotsEl.offsetWidth;
            slotsEl.classList.add("is-shaking");
            playMismatchSfx();
            playCuteMeowSfx("oops");
            feedbackEl.className = "scramble-feedback-pill is-wrong";
            feedbackEl.innerHTML = `<strong>Chưa đúng:</strong> "${escapeHtml(attempt)}" — bấm ô chữ để sửa lại.`;
          }
        } else {
          feedbackEl.className = "scramble-feedback-pill";
          feedbackEl.textContent = `Còn ${cleanWord.length - attempt.length} ký tự nữa...`;
          updateSlots(popIdx, false);
          updatePool();
        }
      };

      this.container.querySelector("#gameCloseBtn").addEventListener("click", () => {
        this.destroy();
        this.onExit();
      });
      bindSfxToggle(this.container);
      this.container.querySelector("#scrambleAudioBtn").addEventListener("click", () => {
        playWordAudio(card, accent);
        pulseEqualizer(1550);
      });
      this.container.querySelector("#scrambleClearBtn").addEventListener("click", () => {
        if (roundLocked) return;
        chosen = [];
        tiles.forEach((t) => (t.used = false));
        playTileClickSfx(false);
        feedbackEl.className = "scramble-feedback-pill";
        feedbackEl.textContent = "Đã xếp lại bàn chữ.";
        updateSlots();
        updatePool();
      });
      this.container.querySelector("#scrambleSkipBtn").addEventListener("click", () => {
        if (roundLocked) return;
        streak = 0;
        round += 1;
        renderRound();
      });
      this.container.querySelector("#scrambleHintBtn").addEventListener("click", () => {
        if (roundLocked) return;
        let matchLen = 0;
        while (matchLen < chosen.length && chosen[matchLen].ch === cleanWord[matchLen]) {
          matchLen += 1;
        }
        if (matchLen >= cleanWord.length) return;
        while (chosen.length > matchLen) {
          const popped = chosen.pop();
          popped.used = false;
        }
        const neededChar = cleanWord[matchLen];
        const tileIdx = tiles.findIndex((t) => !t.used && t.ch === neededChar);
        if (tileIdx >= 0) {
          hintUsedCount += 1;
          score = Math.max(0, score - 5);
          scoreEl.textContent = String(score);
          pickTile(tileIdx);
        }
      });

      if (this.keydownHandler) window.removeEventListener("keydown", this.keydownHandler);
      this.keydownHandler = (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || roundLocked) return;
        if (e.code === "KeyR" && !tiles.some((t) => t.ch === "r" && !t.used)) {
          e.preventDefault();
          playWordAudio(card, accent);
          pulseEqualizer(1550);
          return;
        }
        if (e.key === "Backspace") {
          if (chosen.length) {
            e.preventDefault();
            const last = chosen.pop();
            last.used = false;
            playTileClickSfx(false);
            updateSlots();
            updatePool();
          }
          return;
        }
        if (e.key.length === 1) {
          const ch = e.key.toLowerCase();
          const idx = tiles.findIndex((t) => !t.used && t.ch === ch);
          if (idx >= 0) {
            e.preventDefault();
            pickTile(idx);
          }
        }
      };
      window.addEventListener("keydown", this.keydownHandler);

      updateSlots();
      updatePool();
      playWordAudio(card, accent);
      pulseEqualizer(1550);
    };

    renderRound();
  }
}
