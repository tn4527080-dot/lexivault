/**
 * LexiVault Arcade Pavilion — Three high-craft vocabulary mini-games:
 * 1. Mưa Từ Vựng (Orbital Observatory Defense — 60fps Canvas, zero shadowBlur)
 * 2. Lật Thẻ Ghép Cặp (Velvet Atelier 3D Collector Card Table)
 * 3. Nghe & Xếp Chữ (Zero-flicker Acoustic Ivory/Obsidian Letterpress Arena)
 */

import { playWordAudio } from "./audio.js";
import { getSettings, updateSettings } from "./storage.js";
import { icon } from "./icons.js";
import { triggerBurst } from "./scene3d.js";
import {
  isGameSfxEnabled,
  playCardFlipSfx,
  playExplosionSfx,
  playLaserSfx,
  playMatchSfx,
  playMismatchSfx,
  playShieldHitSfx,
  playTileClickSfx,
  playVictorySfx,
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

function parseHexRgb(raw, fallback = [56, 189, 248]) {
  const s = String(raw || "").trim();
  const m = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return fallback;
  let h = m[1];
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function rgbaStr([r, g, b], a) {
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

function isReducedMotion() {
  return Boolean(
    typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

function recordHighScore(gameKey, score) {
  const cur = getSettings().highScores || { rain: 0, match: 0, scramble: 0 };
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
      title="${on ? "Tắt âm thanh hiệu ứng game" : "Bật âm thanh hiệu ứng game"}"
      aria-pressed="${on}"
    >
      ${icon(on ? "soundOn" : "soundOff", 14)}
      <span>SFX</span>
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
    btn.title = next ? "Tắt âm thanh hiệu ứng game" : "Bật âm thanh hiệu ứng game";
    btn.innerHTML = `${icon(next ? "soundOn" : "soundOff", 14)}<span>SFX</span>`;
    if (next) playTileClickSfx(true);
  });
}

function buildMeteorOffsets(count = 10) {
  const offsets = [];
  for (let i = 0; i < count; i++) {
    offsets.push(0.82 + Math.random() * 0.34);
  }
  return offsets;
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
      this.onToast("Cần ít nhất 4 từ vựng trong bộ đã chọn để chơi mini-game.", "error");
      return;
    }
    if (gameType === "rain") this.startMeteorRain(usable, accent);
    else if (gameType === "match") this.startMemoryMatch(usable, accent);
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
          <button class="btn" id="backArcadeBtn" type="button">Về danh sách game</button>
        </div>
      </div>
    `;
    this.container.querySelector("#retryBtn").addEventListener("click", () => onRetry());
    this.container.querySelector("#backArcadeBtn").addEventListener("click", () => this.onExit());
    playVictorySfx();
    this.after(() => triggerBurstAtEl(this.container.querySelector(".podium-stars"), "unlock"), 80);
  }

  /* ================= 1. Mưa Từ Vựng (Orbital Observatory Defense) ================= */
  startMeteorRain(cards, accent) {
    let score = 0;
    let lives = 3;
    let combo = 0;
    let maxCombo = 0;
    let destroyedCount = 0;
    let wave = 1;
    let frozenUntil = 0;
    let shieldHitFlash = 0;
    let shakeMag = 0;
    let turretAngle = -Math.PI / 2;
    let turretRecoil = 0;
    let muzzleFlash = 0;
    let currentTyped = "";
    let meteors = [];
    let lasers = [];
    let particles = [];
    let shockwaves = [];
    let popups = [];
    let snowflakes = [];
    let spawnTimer = 0;
    let lastTs = performance.now();
    let ended = false;
    const reduceMotion = isReducedMotion();
    const MAX_PARTICLES = 180;

    this.container.innerHTML = `
      <div class="game-stage-panel">
        <div class="game-hud">
          <div class="hud-title-group">
            <strong>Mưa Từ Vựng</strong>
            <span class="hud-wave-badge" id="rainWave">Đợt 1</span>
          </div>
          <div class="hud-group">
            <span class="hud-pill">Điểm: <strong id="rainScore">0</strong></span>
            <span class="hud-pill hud-combo" id="rainComboPill">${icon("flame", 13)} <strong id="rainCombo">0</strong>x</span>
            <span id="rainLives" class="lives-strip hud-pill" aria-label="3 mạng">${icon("heart", 15, "heart-full")}${icon("heart", 15, "heart-full")}${icon("heart", 15, "heart-full")}</span>
            ${renderSfxToggleBtn()}
          </div>
          <button class="btn btn-sm" id="gameCloseBtn" type="button">Đóng trò chơi</button>
        </div>

        <div class="rain-arena" id="rainArena">
          <canvas id="rainCanvas" class="rain-canvas"></canvas>
          <div class="rain-frost-overlay" id="rainFrostOverlay" aria-hidden="true"></div>
        </div>

        <div class="rain-controls-wrap">
          <div class="rain-lock-bar">
            <span id="rainLockStatus" class="rain-lock-status">Gõ từ tiếng Anh tương ứng với nghĩa trên thiên thạch để khóa mục tiêu</span>
          </div>
          <form id="rainForm" class="rain-input-row" autocomplete="off">
            <input id="rainInput" class="typing-input" type="text" placeholder="Gõ từ tiếng Anh và nhấn Enter..." autocapitalize="off" spellcheck="false" />
            <button class="btn btn-primary" type="submit">${icon("zap", 14)} Bắn</button>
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
    const scoreEl = this.container.querySelector("#rainScore");
    const waveEl = this.container.querySelector("#rainWave");
    const comboEl = this.container.querySelector("#rainCombo");
    const comboPill = this.container.querySelector("#rainComboPill");
    const livesEl = this.container.querySelector("#rainLives");

    // Pre-rendered offscreen sky backdrop for 0-cost per-frame atmospheric depth
    const bgCanvas = document.createElement("canvas");
    const bgCtx = bgCanvas.getContext("2d");
    let viewW = 640;
    let viewH = 400;
    let twinkleStars = [];

    const readThemeAccentRgb = () => {
      const raw = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
      return parseHexRgb(raw, [56, 189, 248]);
    };

    const rebuildBackdrop = () => {
      const accentRgb = readThemeAccentRgb();
      bgCanvas.width = Math.max(1, Math.floor(viewW));
      bgCanvas.height = Math.max(1, Math.floor(viewH));
      bgCtx.clearRect(0, 0, viewW, viewH);

      // Zenith-to-horizon deep cosmic sky
      const skyGrad = bgCtx.createLinearGradient(0, 0, 0, viewH);
      skyGrad.addColorStop(0, "#060d1c");
      skyGrad.addColorStop(0.55, "#0d1b36");
      skyGrad.addColorStop(1, "#162d4d");
      bgCtx.fillStyle = skyGrad;
      bgCtx.fillRect(0, 0, viewW, viewH);

      // Soft theme-accented nebula glow clouds
      const neb1 = bgCtx.createRadialGradient(
        viewW * 0.22,
        viewH * 0.26,
        10,
        viewW * 0.22,
        viewH * 0.26,
        viewW * 0.44
      );
      neb1.addColorStop(0, rgbaStr(accentRgb, 0.2));
      neb1.addColorStop(1, "rgba(0,0,0,0)");
      bgCtx.fillStyle = neb1;
      bgCtx.fillRect(0, 0, viewW, viewH);

      const neb2 = bgCtx.createRadialGradient(
        viewW * 0.8,
        viewH * 0.18,
        10,
        viewW * 0.8,
        viewH * 0.18,
        viewW * 0.36
      );
      neb2.addColorStop(0, "rgba(249, 115, 22, 0.13)");
      neb2.addColorStop(1, "rgba(0,0,0,0)");
      bgCtx.fillStyle = neb2;
      bgCtx.fillRect(0, 0, viewW, viewH);

      // Subtle radar latitude arcs above turret
      bgCtx.strokeStyle = rgbaStr(accentRgb, 0.08);
      bgCtx.lineWidth = 1;
      for (const frac of [0.35, 0.62, 0.92]) {
        bgCtx.beginPath();
        bgCtx.arc(viewW / 2, viewH - 22, Math.min(viewW, viewH) * frac, Math.PI * 1.08, Math.PI * 1.92);
        bgCtx.stroke();
      }

      // 55 static background stars
      for (let i = 0; i < 55; i++) {
        const sx = Math.random() * viewW;
        const sy = Math.random() * (viewH * 0.78);
        const sr = 0.55 + Math.random() * 1.25;
        bgCtx.fillStyle = `rgba(241, 247, 255, ${(0.28 + Math.random() * 0.58).toFixed(2)})`;
        bgCtx.beginPath();
        bgCtx.arc(sx, sy, sr, 0, Math.PI * 2);
        bgCtx.fill();
      }

      // Distant layered observatory mountain silhouettes
      const drawRidge = (baseY, amp, freq, phase, color) => {
        bgCtx.fillStyle = color;
        bgCtx.beginPath();
        bgCtx.moveTo(0, viewH);
        const steps = 18;
        for (let i = 0; i <= steps; i++) {
          const px = (viewW * i) / steps;
          const py =
            baseY -
            Math.abs(Math.sin(i * freq + phase)) * amp -
            Math.sin(i * freq * 2.1 + phase * 1.4) * (amp * 0.3);
          bgCtx.lineTo(px, py);
        }
        bgCtx.lineTo(viewW, viewH);
        bgCtx.closePath();
        bgCtx.fill();
      };
      drawRidge(viewH - 36, 34, 0.65, 0.4, "rgba(13, 27, 50, 0.72)");
      drawRidge(viewH - 20, 22, 0.9, 1.9, "#07101f");

      // Seed 20 dynamic twinkling foreground stars
      twinkleStars = Array.from({ length: 20 }, () => ({
        x: Math.random() * viewW,
        y: Math.random() * (viewH * 0.72),
        r: 1 + Math.random() * 1.35,
        phase: Math.random() * Math.PI * 2,
        speed: 1.5 + Math.random() * 2.8,
      }));
    };

    const resize = () => {
      const rect = arena.getBoundingClientRect();
      viewW = Math.max(280, Math.round(rect.width || 640));
      viewH = Math.max(260, Math.round(rect.height || 400));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(viewW * dpr));
      canvas.height = Math.max(1, Math.floor(viewH * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      rebuildBackdrop();
    };
    resize();
    this.resizeHandler = resize;
    window.addEventListener("resize", this.resizeHandler);

    const findLockedMeteor = () => {
      if (!currentTyped) return null;
      const matches = meteors
        .filter((m) => m.wordLower.startsWith(currentTyped))
        .sort((a, b) => b.y - a.y);
      return matches[0] || null;
    };

    const updateLockStatus = () => {
      if (!lockStatusEl) return;
      if (!currentTyped) {
        lockStatusEl.textContent = "Gõ từ tiếng Anh tương ứng với nghĩa trên thiên thạch để khóa mục tiêu";
        lockStatusEl.classList.remove("is-locked", "is-miss");
        return;
      }
      const locked = findLockedMeteor();
      if (locked) {
        lockStatusEl.textContent = `Đã khóa mục tiêu • khớp ${currentTyped.length}/${locked.wordLower.length} ký tự`;
        lockStatusEl.classList.add("is-locked");
        lockStatusEl.classList.remove("is-miss");
      } else {
        lockStatusEl.textContent = `Chưa có thiên thạch bắt đầu bằng "${currentTyped}"`;
        lockStatusEl.classList.add("is-miss");
        lockStatusEl.classList.remove("is-locked");
      }
    };

    const spawnMeteor = () => {
      const card = cards[Math.floor(Math.random() * cards.length)];
      const isFreeze = Math.random() < 0.14;
      const pad = Math.min(82, viewW * 0.16);
      meteors.push({
        card,
        wordLower: card.word.trim().toLowerCase(),
        label: card.meaning,
        x: pad + Math.random() * Math.max(40, viewW - pad * 2),
        y: -34,
        radius: isFreeze ? 18 : 16 + Math.random() * 4,
        vy: 26 + Math.min(44, score * 0.065) + Math.random() * 11,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.9,
        offsets: buildMeteorOffsets(10),
        isFreeze,
        emberTimer: 0,
      });
    };

    const pushParticle = (p) => {
      particles.push(p);
      if (particles.length > MAX_PARTICLES) {
        particles.splice(0, particles.length - MAX_PARTICLES);
      }
    };

    const emitExplosion = (x, y, isFreeze, isShieldHit = false) => {
      shockwaves.push({
        x,
        y,
        r: 8,
        rMax: isShieldHit ? 78 : isFreeze ? 74 : 58,
        life: 0.38,
        maxLife: 0.38,
        color: isShieldHit ? [248, 113, 113] : isFreeze ? [125, 211, 252] : [251, 191, 36],
      });

      const debrisCount = isShieldHit ? 10 : 12;
      for (let i = 0; i < debrisCount; i++) {
        const ang = (Math.PI * 2 * i) / debrisCount + (Math.random() - 0.5) * 0.45;
        const spd = 70 + Math.random() * 150;
        pushParticle({
          kind: "shard",
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 35,
          size: 3 + Math.random() * 4.5,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 9,
          life: 0.58 + Math.random() * 0.25,
          maxLife: 0.83,
          color: isShieldHit
            ? [239, 68, 68]
            : isFreeze
              ? i % 2 === 0
                ? [186, 230, 253]
                : [56, 189, 248]
              : i % 2 === 0
                ? [124, 45, 18]
                : [249, 115, 22],
        });
      }

      for (let i = 0; i < 14; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 45 + Math.random() * 170;
        pushParticle({
          kind: "spark",
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 20,
          size: 1.8 + Math.random() * 2.2,
          life: 0.34 + Math.random() * 0.22,
          maxLife: 0.56,
          color: isShieldHit ? [254, 202, 202] : isFreeze ? [224, 242, 254] : [254, 240, 138],
        });
      }
    };

    const addPopup = (x, y, text, color = "#fef08a") => {
      popups.push({
        x: Math.max(54, Math.min(viewW - 54, x)),
        y: Math.max(26, y),
        text,
        color,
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
        title: "Kết thúc Mưa Từ Vựng",
        score,
        isNew,
        stars,
        metrics: [
          { label: "Đợt cao nhất", value: `Đợt ${wave}` },
          { label: "Từ bắn hạ", value: String(destroyedCount) },
          { label: "Combo tốt nhất", value: `${maxCombo}x` },
        ],
        onRetry: () => this.startMeteorRain(cards, accent),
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

      const hits = meteors
        .map((m, idx) => ({ m, idx }))
        .filter(({ m }) => m.wordLower === guess)
        .sort((a, b) => b.m.y - a.m.y);

      if (hits.length) {
        const { m, idx } = hits[0];
        meteors.splice(idx, 1);
        combo += 1;
        if (combo > maxCombo) maxCombo = combo;
        destroyedCount += 1;
        const pts = 10 + Math.min(30, combo * 2);
        score += pts;

        const tx = viewW / 2;
        const ty = viewH - 22;
        turretAngle = Math.atan2(m.y - ty, m.x - tx);
        turretRecoil = 8;
        muzzleFlash = 0.14;
        if (!reduceMotion) shakeMag = Math.max(shakeMag, m.isFreeze ? 5 : 4);

        const muzzleX = tx + Math.cos(turretAngle) * 20;
        const muzzleY = ty + Math.sin(turretAngle) * 20;
        lasers.push({
          x1: muzzleX,
          y1: muzzleY,
          x2: m.x,
          y2: m.y,
          life: 0.24,
          maxLife: 0.24,
          isFreeze: m.isFreeze,
        });

        emitExplosion(m.x, m.y, m.isFreeze, false);
        addPopup(m.x, m.y - 14, `+${pts}`, m.isFreeze ? "#7dd3fc" : "#fef08a");
        if (combo >= 3) {
          addPopup(m.x, m.y - 34, `${combo}x COMBO`, "#fb923c");
        }
        if (m.isFreeze) {
          frozenUntil = performance.now() + 4500;
          addPopup(viewW / 2, viewH * 0.42, "ĐÓNG BĂNG!", "#bae6fd");
        }

        playLaserSfx();
        playExplosionSfx(m.isFreeze);
        playWordAudio(m.card, accent);
        updateHud();
      } else {
        combo = 0;
        playMismatchSfx();
        updateHud();
      }
      updateLockStatus();
    });

    spawnMeteor();
    updateHud();
    this.after(() => input.focus(), 40);

    const drawMeteorBody = (m, isLocked, frozen, ts) => {
      ctx.save();
      ctx.translate(m.x, m.y);

      if (m.isFreeze) {
        // Cryo tapered frost tail
        const tailH = 44 + (frozen ? 12 : 0);
        const tailGrad = ctx.createLinearGradient(0, 0, 0, -tailH);
        tailGrad.addColorStop(0, "rgba(186, 230, 253, 0.72)");
        tailGrad.addColorStop(0.55, "rgba(56, 189, 248, 0.28)");
        tailGrad.addColorStop(1, "rgba(2, 132, 199, 0)");
        ctx.fillStyle = tailGrad;
        ctx.beginPath();
        ctx.moveTo(-m.radius * 0.65, 2);
        ctx.lineTo(0, -tailH);
        ctx.lineTo(m.radius * 0.65, 2);
        ctx.closePath();
        ctx.fill();

        // Outer icy halo
        ctx.fillStyle = "rgba(56, 189, 248, 0.22)";
        ctx.beginPath();
        ctx.arc(0, 0, m.radius + 9, 0, Math.PI * 2);
        ctx.fill();

        // Rotating 6-faceted ice crystal polygon
        ctx.save();
        ctx.rotate(m.rot);
        const r = m.radius;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 - Math.PI / 6;
          const rr = i % 2 === 0 ? r : r * 0.86;
          const px = Math.cos(a) * rr;
          const py = Math.sin(a) * rr;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        const iceGrad = ctx.createLinearGradient(-r, -r, r, r);
        iceGrad.addColorStop(0, "#f0f9ff");
        iceGrad.addColorStop(0.45, "#7dd3fc");
        iceGrad.addColorStop(1, "#0369a1");
        ctx.fillStyle = iceGrad;
        ctx.fill();
        ctx.strokeStyle = "rgba(240, 249, 255, 0.9)";
        ctx.lineWidth = 1.25;
        ctx.stroke();

        // Specular inner facet glint
        ctx.fillStyle = "rgba(255, 255, 255, 0.48)";
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.78);
        ctx.lineTo(r * 0.42, -r * 0.12);
        ctx.lineTo(-r * 0.3, r * 0.28);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        // Layered fiery plasma flame tail
        const flicker = Math.sin(ts * 0.02 + m.x) * 6;
        const tailH = 48 + flicker;
        const tailGrad = ctx.createLinearGradient(0, 4, 0, -tailH);
        tailGrad.addColorStop(0, "rgba(254, 240, 138, 0.86)");
        tailGrad.addColorStop(0.35, "rgba(249, 115, 22, 0.56)");
        tailGrad.addColorStop(1, "rgba(239, 68, 68, 0)");
        ctx.fillStyle = tailGrad;
        ctx.beginPath();
        ctx.moveTo(-m.radius * 0.78, 4);
        ctx.quadraticCurveTo(-m.radius * 0.35, -tailH * 0.65, 0, -tailH);
        ctx.quadraticCurveTo(m.radius * 0.35, -tailH * 0.65, m.radius * 0.78, 4);
        ctx.closePath();
        ctx.fill();

        // Soft glowing amber corona (concentric circle, no shadowBlur)
        ctx.fillStyle = "rgba(249, 115, 22, 0.2)";
        ctx.beginPath();
        ctx.arc(0, 0, m.radius + 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(251, 191, 36, 0.18)";
        ctx.beginPath();
        ctx.arc(0, 2, m.radius + 5, 0, Math.PI * 2);
        ctx.fill();

        // Rotating 10-vertex bumpy magma rock hull
        ctx.save();
        ctx.rotate(m.rot);
        ctx.beginPath();
        const cnt = m.offsets.length;
        for (let i = 0; i < cnt; i++) {
          const a = (i / cnt) * Math.PI * 2;
          const rr = m.radius * m.offsets[i];
          const px = Math.cos(a) * rr;
          const py = Math.sin(a) * rr;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        const rockGrad = ctx.createRadialGradient(-m.radius * 0.28, -m.radius * 0.34, 2, 0, m.radius * 0.22, m.radius * 1.15);
        rockGrad.addColorStop(0, "#3b2319");
        rockGrad.addColorStop(0.55, "#6b2b15");
        rockGrad.addColorStop(0.88, "#ea580c");
        rockGrad.addColorStop(1, "#fde047");
        ctx.fillStyle = rockGrad;
        ctx.fill();
        ctx.strokeStyle = "rgba(253, 186, 116, 0.45)";
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // Dark craters
        ctx.fillStyle = "rgba(28, 12, 6, 0.65)";
        ctx.beginPath();
        ctx.arc(-m.radius * 0.28, -m.radius * 0.18, m.radius * 0.24, 0, Math.PI * 2);
        ctx.arc(m.radius * 0.32, m.radius * 0.18, m.radius * 0.18, 0, Math.PI * 2);
        ctx.fill();

        // Glowing magma crack
        ctx.strokeStyle = "rgba(254, 240, 138, 0.72)";
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.moveTo(-m.radius * 0.12, m.radius * 0.46);
        ctx.lineTo(m.radius * 0.14, m.radius * 0.16);
        ctx.lineTo(-m.radius * 0.04, -m.radius * 0.1);
        ctx.stroke();
        ctx.restore();
      }

      // Rotating 4-corner holographic lock-on reticle
      if (isLocked) {
        ctx.save();
        ctx.rotate(ts * 0.0022);
        const rr = m.radius + 11;
        const arm = 7;
        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 2;
        for (let c = 0; c < 4; c++) {
          ctx.rotate(Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(rr - arm, -rr);
          ctx.lineTo(rr, -rr);
          ctx.lineTo(rr, -rr + arm);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore();

      // High-contrast frosted meaning capsule clamped strictly inside canvas bounds
      ctx.font = "600 13.5px 'Plus Jakarta Sans', system-ui, sans-serif";
      const rawText = m.label.length > 26 ? `${m.label.slice(0, 25)}…` : m.label;
      const prefix = m.isFreeze ? "❄ " : "";
      const fullText = prefix + rawText;
      const tw = Math.min(viewW - 24, Math.max(82, ctx.measureText(fullText).width + 26));
      const pillH = 29;
      const pillX = Math.max(12, Math.min(viewW - tw - 12, m.x - tw / 2));
      const pillY = Math.min(viewH - 66, m.y + m.radius + 8);

      drawRoundedRectPath(ctx, pillX, pillY, tw, pillH, 14.5);
      ctx.fillStyle = "rgba(8, 17, 32, 0.9)";
      ctx.fill();
      ctx.strokeStyle = isLocked
        ? "#fef08a"
        : m.isFreeze
          ? "#38bdf8"
          : "rgba(251, 146, 60, 0.72)";
      ctx.lineWidth = isLocked ? 1.8 : 1.25;
      ctx.stroke();

      ctx.fillStyle = m.isFreeze ? "#e0f2fe" : "#f4f8ff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(fullText, pillX + tw / 2, pillY + pillH / 2 + 0.5, tw - 14);

      // Matched prefix pill above locked meteor
      if (isLocked && currentTyped) {
        const matched = m.wordLower.slice(0, currentTyped.length);
        const remain = "•".repeat(Math.max(0, m.wordLower.length - currentTyped.length));
        const tag = `${matched}${remain}`;
        ctx.font = "600 12px 'JetBrains Mono', ui-monospace, monospace";
        const pw = Math.max(54, ctx.measureText(tag).width + 18);
        const px = Math.max(10, Math.min(viewW - pw - 10, m.x - pw / 2));
        const py = Math.max(8, m.y - m.radius - 28);
        drawRoundedRectPath(ctx, px, py, pw, 22, 11);
        ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
        ctx.fill();
        ctx.strokeStyle = "rgba(254, 240, 138, 0.85)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = "#fef08a";
        ctx.fillText(tag, px + pw / 2, py + 11.5);
      }
    };

    const tick = (ts) => {
      if (ended) return;
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      const w = viewW;
      const h = viewH;
      const accentRgb = readThemeAccentRgb();
      const frozen = ts < frozenUntil;
      frostOverlay.classList.toggle("is-frozen", frozen);

      ctx.save();
      if (!reduceMotion && shakeMag > 0.15) {
        const ox = (Math.random() - 0.5) * shakeMag * 2;
        const oy = (Math.random() - 0.5) * shakeMag * 2;
        ctx.translate(ox, oy);
        shakeMag *= Math.pow(0.04, dt);
      } else {
        shakeMag = 0;
      }

      // 1. Pre-rendered sky backdrop blit
      ctx.drawImage(bgCanvas, 0, 0, w, h);

      // 2. Dynamic twinkling stars
      for (const s of twinkleStars) {
        const alpha = 0.28 + 0.62 * (0.5 + 0.5 * Math.sin(ts * 0.001 * s.speed + s.phase));
        ctx.fillStyle = `rgba(248, 251, 255, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Cryo snowfall when frozen
      if (frozen) {
        if (snowflakes.length < 36 && Math.random() < 0.45) {
          snowflakes.push({
            x: Math.random() * w,
            y: -6,
            r: 1.5 + Math.random() * 2.2,
            vy: 32 + Math.random() * 36,
            vx: (Math.random() - 0.5) * 18,
          });
        }
      }
      for (let i = snowflakes.length - 1; i >= 0; i--) {
        const f = snowflakes[i];
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        if (f.y > h + 8) {
          snowflakes.splice(i, 1);
          continue;
        }
        ctx.fillStyle = "rgba(224, 242, 254, 0.72)";
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Spawn meteors
      spawnTimer += dt;
      const spawnInterval = Math.max(1.35, 2.95 - score * 0.0075);
      if (spawnTimer >= spawnInterval && meteors.length < 6) {
        spawnTimer = 0;
        spawnMeteor();
      }

      // 5. Target lock & turret tracking
      const lockedMeteor = findLockedMeteor();
      const turretX = w / 2;
      const turretY = h - 22;
      const desiredAngle = lockedMeteor
        ? Math.atan2(lockedMeteor.y - turretY, lockedMeteor.x - turretX)
        : -Math.PI / 2 + Math.sin(ts * 0.0011) * 0.28;
      turretAngle += (desiredAngle - turretAngle) * Math.min(1, dt * 10);
      turretRecoil = Math.max(0, turretRecoil - dt * 38);
      muzzleFlash = Math.max(0, muzzleFlash - dt);
      shieldHitFlash = Math.max(0, shieldHitFlash - dt * 2.8);

      // Dashed targeting sightline
      if (lockedMeteor) {
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = "rgba(254, 240, 138, 0.36)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(turretX, turretY);
        ctx.lineTo(lockedMeteor.x, lockedMeteor.y);
        ctx.stroke();
        ctx.restore();
      }

      // 6. Update & draw meteors
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i];
        m.y += m.vy * dt * (frozen ? 0.26 : 1);
        m.rot += m.vrot * dt * (frozen ? 0.35 : 1);

        // Emit subtle trail motes
        m.emberTimer += dt;
        if (m.emberTimer >= (frozen ? 0.16 : 0.085)) {
          m.emberTimer = 0;
          pushParticle({
            kind: "mote",
            x: m.x + (Math.random() - 0.5) * m.radius * 0.9,
            y: m.y - m.radius * 0.65,
            vx: (Math.random() - 0.5) * 14,
            vy: -18 - Math.random() * 24,
            size: 1.4 + Math.random() * 1.8,
            life: 0.42,
            maxLife: 0.42,
            color: m.isFreeze ? [186, 230, 253] : [251, 146, 60],
          });
        }

        if (m.y >= h - 34) {
          meteors.splice(i, 1);
          lives -= 1;
          combo = 0;
          shieldHitFlash = 1;
          if (!reduceMotion) shakeMag = 9;
          emitExplosion(m.x, h - 30, false, true);
          addPopup(m.x, h - 62, "-1 KHIÊN", "#fca5a5");
          playShieldHitSfx();
          updateHud();
          updateLockStatus();
          if (lives <= 0) {
            ctx.restore();
            endGame();
            return;
          }
          continue;
        }
        drawMeteorBody(m, m === lockedMeteor, frozen, ts);
      }

      // 7. Curved hex energy shield horizon
      const shieldRgb = frozen
        ? [56, 189, 248]
        : shieldHitFlash > 0.1
          ? [248, 113, 113]
          : lives === 1
            ? [248, 113, 113]
            : lives === 2
              ? [251, 191, 36]
              : accentRgb;
      const pulseAlpha = lives === 1 && !frozen ? 0.55 + 0.35 * Math.sin(ts * 0.014) : 0.78;
      ctx.beginPath();
      ctx.moveTo(-16, h);
      ctx.quadraticCurveTo(w / 2, h - 54, w + 16, h);
      ctx.closePath();
      ctx.fillStyle = rgbaStr(shieldRgb, 0.14 + shieldHitFlash * 0.22);
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(-16, h - 2);
      ctx.quadraticCurveTo(w / 2, h - 56, w + 16, h - 2);
      ctx.strokeStyle = rgbaStr(shieldRgb, 0.28 + shieldHitFlash * 0.3);
      ctx.lineWidth = 7;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-16, h - 2);
      ctx.quadraticCurveTo(w / 2, h - 56, w + 16, h - 2);
      ctx.strokeStyle = rgbaStr(shieldRgb, pulseAlpha);
      ctx.lineWidth = 2;
      ctx.stroke();

      // Shimmer diagonal sweep along shield band
      const shimmerX = ((ts * 0.11) % (w + 180)) - 90;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-16, h);
      ctx.quadraticCurveTo(w / 2, h - 54, w + 16, h);
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = rgbaStr([255, 255, 255], 0.12);
      ctx.beginPath();
      ctx.moveTo(shimmerX, h - 58);
      ctx.lineTo(shimmerX + 46, h - 58);
      ctx.lineTo(shimmerX + 18, h);
      ctx.lineTo(shimmerX - 28, h);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 8. Multi-layer plasma beams
      for (let i = lasers.length - 1; i >= 0; i--) {
        const l = lasers[i];
        l.life -= dt;
        if (l.life <= 0) {
          lasers.splice(i, 1);
          continue;
        }
        const t = l.life / l.maxLife;
        const midX = (l.x1 + l.x2) / 2 + (Math.random() - 0.5) * 9 * t;
        const midY = (l.y1 + l.y2) / 2 + (Math.random() - 0.5) * 9 * t;
        const beamRgb = l.isFreeze ? [125, 211, 252] : [251, 191, 36];

        ctx.save();
        ctx.lineCap = "round";
        ctx.strokeStyle = rgbaStr(l.isFreeze ? [56, 189, 248] : accentRgb, 0.32 * t);
        ctx.lineWidth = 10 * t + 2;
        ctx.beginPath();
        ctx.moveTo(l.x1, l.y1);
        ctx.lineTo(l.x2, l.y2);
        ctx.stroke();

        ctx.strokeStyle = rgbaStr(beamRgb, 0.92 * t);
        ctx.lineWidth = 3.2 * t + 0.8;
        ctx.beginPath();
        ctx.moveTo(l.x1, l.y1);
        ctx.quadraticCurveTo(midX, midY, l.x2, l.y2);
        ctx.stroke();

        ctx.strokeStyle = rgbaStr([255, 255, 255], t);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(l.x1, l.y1);
        ctx.lineTo(l.x2, l.y2);
        ctx.stroke();
        ctx.restore();
      }

      // 9. Articulated rotating twin-barrel plasma turret
      ctx.save();
      ctx.translate(turretX, turretY);
      ctx.save();
      ctx.rotate(turretAngle);
      const bx = 22 - turretRecoil;
      ctx.fillStyle = "#64748b";
      ctx.fillRect(0, -6.5, bx, 4);
      ctx.fillRect(0, 2.5, bx, 4);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(2, -5.5, Math.max(2, bx - 4), 1.6);
      ctx.fillRect(2, 3.5, Math.max(2, bx - 4), 1.6);
      if (muzzleFlash > 0) {
        const mfAlpha = muzzleFlash / 0.14;
        ctx.fillStyle = rgbaStr([254, 240, 138], mfAlpha * 0.8);
        ctx.beginPath();
        ctx.arc(bx + 3, 0, 11 * mfAlpha, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rgbaStr([255, 255, 255], mfAlpha);
        ctx.beginPath();
        ctx.arc(bx + 2, 0, 5 * mfAlpha, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Metallic turret dome
      const domeGrad = ctx.createRadialGradient(-4, -5, 2, 0, 2, 18);
      domeGrad.addColorStop(0, "#64748b");
      domeGrad.addColorStop(1, "#0f172a");
      ctx.fillStyle = domeGrad;
      ctx.beginPath();
      ctx.arc(0, 4, 18, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = rgbaStr(shieldRgb, 0.72);
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Glowing turret core
      ctx.fillStyle = rgbaStr(shieldRgb, 0.36);
      ctx.beginPath();
      ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = frozen ? "#e0f2fe" : "#7dd3fc";
      ctx.beginPath();
      ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 10. Shockwave rings
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.life -= dt;
        if (sw.life <= 0) {
          shockwaves.splice(i, 1);
          continue;
        }
        const p = 1 - sw.life / sw.maxLife;
        const r = sw.r + (sw.rMax - sw.r) * (1 - Math.pow(1 - p, 3));
        ctx.strokeStyle = rgbaStr(sw.color, (1 - p) * 0.78);
        ctx.lineWidth = 2.6 * (1 - p) + 0.8;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 11. Debris shards, sparks, and trail motes
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        const alpha = Math.max(0, p.life / p.maxLife);
        if (p.kind === "shard") {
          p.vy += 260 * dt;
          p.vx *= Math.pow(0.28, dt);
          p.rot += p.vrot * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = rgbaStr(p.color, alpha);
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.lineTo(p.size * 0.8, p.size * 0.45);
          ctx.lineTo(-p.size * 0.7, p.size * 0.65);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        } else {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          ctx.fillStyle = rgbaStr(p.color, alpha);
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * alpha + 0.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 12. Rising score/status popups
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = popups.length - 1; i >= 0; i--) {
        const pop = popups[i];
        pop.life -= dt;
        if (pop.life <= 0) {
          popups.splice(i, 1);
          continue;
        }
        pop.y -= 36 * dt;
        const a = Math.min(1, (pop.life / pop.maxLife) * 1.4);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.font = "700 14.5px 'Plus Jakarta Sans', system-ui, sans-serif";
        ctx.fillStyle = "rgba(6, 12, 24, 0.78)";
        ctx.fillText(pop.text, pop.x + 1, pop.y + 1.5);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }

      ctx.restore();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  /* ================= 2. Lật Thẻ Ghép Cặp (Velvet Collector Card Table) ================= */
  startMemoryMatch(cards, accent) {
    const pairCount = Math.min(6, cards.length);
    const selected = shuffle(cards).slice(0, pairCount);
    const tiles = shuffle(
      selected.flatMap((card) => [
        { pairId: card.id, kind: "en", card },
        { pairId: card.id, kind: "vi", card },
      ])
    );

    let openIndexes = [];
    const matchedIds = new Set();
    let moves = 0;
    let combo = 0;
    let maxCombo = 0;
    let locked = false;
    const startMs = Date.now();

    this.container.innerHTML = `
      <div class="game-stage-panel">
        <div class="game-hud">
          <strong>Lật Thẻ Ghép Cặp</strong>
          <div class="hud-group">
            <span class="hud-pill">Cặp: <strong id="matchPairs">0/${pairCount}</strong></span>
            <span class="hud-pill hud-combo" id="matchComboPill">${icon("flame", 13)} <strong id="matchCombo">0</strong>x</span>
            <span class="hud-pill">Lượt: <strong id="matchMoves">0</strong></span>
            <span class="hud-pill">Thời gian: <strong id="matchTime">0s</strong></span>
            ${renderSfxToggleBtn()}
          </div>
          <button class="btn btn-sm" id="gameCloseBtn" type="button">Đóng trò chơi</button>
        </div>
        <div class="match-table">
          <div class="match-grid" id="matchGrid"></div>
        </div>
      </div>
    `;

    this.container.querySelector("#gameCloseBtn").addEventListener("click", () => {
      this.destroy();
      this.onExit();
    });
    bindSfxToggle(this.container);

    const grid = this.container.querySelector("#matchGrid");
    const pairsEl = this.container.querySelector("#matchPairs");
    const comboEl = this.container.querySelector("#matchCombo");
    const comboPill = this.container.querySelector("#matchComboPill");
    const movesEl = this.container.querySelector("#matchMoves");
    const timeEl = this.container.querySelector("#matchTime");

    this.timerId = setInterval(() => {
      timeEl.textContent = `${Math.floor((Date.now() - startMs) / 1000)}s`;
    }, 500);

    const spawnTileBadge = (tileEl, text) => {
      const badge = document.createElement("span");
      badge.className = "match-float-badge";
      badge.textContent = text;
      tileEl.appendChild(badge);
      this.after(() => badge.remove(), 820);
    };

    tiles.forEach((tile, idx) => {
      const btn = document.createElement("button");
      btn.className = "match-tile";
      btn.type = "button";
      btn.dataset.index = String(idx);
      const isEn = tile.kind === "en";
      const backHtml = isEn
        ? `<span class="match-tag is-en">ENG</span>
           <strong class="match-word">${escapeHtml(tile.card.word)}</strong>
           ${tile.card.ipa ? `<span class="ipa match-ipa">${escapeHtml(tile.card.ipa)}</span>` : ""}
           <span class="match-sound-dot" aria-hidden="true">${icon("soundOn", 12)}</span>`
        : `<span class="match-tag is-vi">VI</span>
           ${tile.card.imageUrl ? `<img class="match-photo" src="${escapeHtml(tile.card.imageUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()" />` : ""}
           <span class="match-meaning">${escapeHtml(tile.card.meaning)}</span>`;

      btn.innerHTML = `
        <div class="match-inner">
          <div class="match-face match-front">
            <span class="match-front-filigree" aria-hidden="true">
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45"><path d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5L12 2Z"/></svg>
            </span>
          </div>
          <div class="match-face match-back ${isEn ? "is-en" : "is-vi"}">${backHtml}</div>
        </div>
      `;

      btn.addEventListener("click", () => {
        if (locked || openIndexes.includes(idx) || matchedIds.has(tile.pairId)) return;
        btn.classList.add("is-open");
        playCardFlipSfx();
        if (tile.kind === "en") playWordAudio(tile.card, accent);
        openIndexes.push(idx);

        if (openIndexes.length === 2) {
          moves += 1;
          movesEl.textContent = String(moves);
          const [i1, i2] = openIndexes;
          const t1 = tiles[i1];
          const t2 = tiles[i2];
          const el1 = grid.children[i1];
          const el2 = grid.children[i2];

          if (t1.pairId === t2.pairId && t1.kind !== t2.kind) {
            matchedIds.add(t1.pairId);
            combo += 1;
            if (combo > maxCombo) maxCombo = combo;
            comboEl.textContent = String(combo);
            comboPill.classList.toggle("is-hot", combo >= 2);
            el1.classList.add("is-matched", "just-matched");
            el2.classList.add("is-matched", "just-matched");
            spawnTileBadge(el2, combo >= 2 ? `Ghép đúng! ${combo}x` : "Ghép đúng!");
            this.after(() => {
              el1.classList.remove("just-matched");
              el2.classList.remove("just-matched");
            }, 680);
            playMatchSfx(combo);
            triggerBurstAtEl(el2, "good");
            openIndexes = [];
            pairsEl.textContent = `${matchedIds.size}/${pairCount}`;

            if (matchedIds.size === pairCount) {
              const sec = Math.max(1, Math.floor((Date.now() - startMs) / 1000));
              const comboBonus = maxCombo >= 2 ? maxCombo * 25 : 0;
              const score = Math.max(80, Math.round(1000 - sec * 9 - moves * 14 + comboBonus));
              const stars = moves <= pairCount + 3 ? 3 : moves <= pairCount + 7 ? 2 : 1;
              const isNew = recordHighScore("match", score);
              this.after(() => {
                this.destroy();
                this.renderResultPodium({
                  title: "Hoàn thành Lật Thẻ Ghép Cặp",
                  score,
                  isNew,
                  stars,
                  metrics: [
                    { label: "Thời gian", value: `${sec}s` },
                    { label: "Số lượt lật", value: String(moves) },
                    { label: "Combo tốt nhất", value: `${maxCombo}x` },
                  ],
                  onRetry: () => this.startMemoryMatch(cards, accent),
                });
              }, 480);
            }
          } else {
            locked = true;
            combo = 0;
            comboEl.textContent = "0";
            comboPill.classList.remove("is-hot");
            el1.classList.add("is-wrong");
            el2.classList.add("is-wrong");
            playMismatchSfx();
            this.after(() => {
              el1?.classList.remove("is-open", "is-wrong");
              el2?.classList.remove("is-open", "is-wrong");
              openIndexes = [];
              locked = false;
            }, 680);
          }
        }
      });
      grid.appendChild(btn);
    });
  }

  /* ================= 3. Nghe & Xếp Chữ (Zero-Flicker Acoustic Letterpress Arena) ================= */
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
          title: "Hoàn thành Nghe & Xếp Chữ",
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
        <div class="game-stage-panel">
          <div class="game-hud">
            <strong>Nghe &amp; Xếp Chữ</strong>
            <div class="hud-group">
              <span class="hud-pill">Vòng: <strong id="scrambleRound">${round + 1}/${totalRounds}</strong></span>
              <span class="hud-pill hud-combo ${streak >= 2 ? "is-hot" : ""}" id="scrambleStreakPill">${icon("flame", 13)} <strong id="scrambleStreak">${streak}</strong>x</span>
              <span class="hud-pill">Điểm: <strong id="scrambleScore">${score}</strong></span>
              ${renderSfxToggleBtn()}
            </div>
            <button class="btn btn-sm" id="gameCloseBtn" type="button">Đóng trò chơi</button>
          </div>

          <div class="scramble-progress-track" id="scrambleProgress" aria-hidden="true">${progressHtml}</div>

          <div class="scramble-box">
            <div class="scramble-soundstage">
              ${card.imageUrl ? `<div class="scramble-photo"><img src="${escapeHtml(card.imageUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.parentElement.remove()" /></div>` : ""}
              <div class="scramble-prompt-meta">
                <span class="pos-badge">${cleanWord.length} ký tự</span>
                <div class="meaning-vi scramble-meaning">${escapeHtml(card.meaning)}</div>
                <div class="scramble-audio-row">
                  <button class="audio-medallion" id="scrambleAudioBtn" type="button" title="Nghe phát âm Oxford (R)">
                    ${icon("volume", 18)}
                    <span>Nghe Oxford</span>
                    <span class="kbd kbd-on-primary">R</span>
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
              Nhấn các quân chữ 3D hoặc gõ trực tiếp trên bàn phím (Backspace để xóa).
            </div>

            <div class="row-inline" style="justify-content:center">
              <button class="btn btn-sm btn-soft" id="scrambleHintBtn" type="button">${icon("lightbulb", 14)} Gợi ý 1 chữ (-5)</button>
              <button class="btn btn-sm" id="scrambleClearBtn" type="button">${icon("undo", 14)} Xếp lại</button>
              <button class="btn btn-sm" id="scrambleSkipBtn" type="button">Bỏ qua ${icon("arrowRight", 14)}</button>
            </div>
          </div>
        </div>
      `;

      const slotsEl = this.container.querySelector("#scrambleSlots");
      const poolEl = this.container.querySelector("#scramblePool");
      const feedbackEl = this.container.querySelector("#scrambleFeedback");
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
              feedbackEl.textContent = "Đã trả lại quân chữ. Tiếp tục ghép từ nhé!";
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
            updateSlots(popIdx, true);
            updatePool();
            feedbackEl.className = "scramble-feedback-pill is-correct";
            feedbackEl.innerHTML = `<strong>Chính xác!</strong> ${escapeHtml(card.word)} ${card.ipa ? `<span class="ipa">${escapeHtml(card.ipa)}</span>` : ""}`;
            playMatchSfx(streak);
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
            updateSlots(popIdx, false);
            updatePool();
            slotsEl.classList.remove("is-shaking");
            void slotsEl.offsetWidth;
            slotsEl.classList.add("is-shaking");
            playMismatchSfx();
            feedbackEl.className = "scramble-feedback-pill is-wrong";
            feedbackEl.innerHTML = `<strong>Chưa đúng:</strong> "${escapeHtml(attempt)}" — chạm vào ô chữ để sửa lại.`;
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
        // Backtrack mismatched tail if user already filled wrong letter(s)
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
