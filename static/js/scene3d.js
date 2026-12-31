/**
 * Ultra-Light 120Hz On-Demand 8-Bit Pixel Confetti & Firework Canvas.
 * - Zero idle CPU/GPU cost: sleeps immediately (rafId = 0, isSleeping = true) when no bursts exist.
 * - Integer-snapped ctx.fillRect square pixel particles, 8-bit '+' sparkles & stepped rings.
 * - Zero ctx.shadowBlur, zero pointermove layout reads, native delta-time (120Hz/144Hz/240Hz ready).
 */

let ambientCleanup = null;
let paletteRefreshFn = null;
let burstTriggerFn = null;
let statsGetterFn = () => ({ isSleeping: true, framesDrawn: 0 });
let burstsEnabled = true;

export function setPixelBurstsEnabled(enabled) {
  burstsEnabled = Boolean(enabled);
}

export function refreshAmbientTheme() {
  if (typeof paletteRefreshFn === "function") paletteRefreshFn();
}

export function triggerBurst(x, y, options = {}) {
  if (!burstsEnabled) return;
  if (typeof burstTriggerFn === "function") {
    burstTriggerFn(x, y, options);
  }
}

export function getCanvasFrameStats() {
  return statsGetterFn();
}

// No-op kept for module export compatibility (card hover/press handled purely by GPU CSS)
export function initInteractive3DTilt() {}

export function initAmbient3DScene() {
  if (ambientCleanup) return ambientCleanup;
  const canvas = document.getElementById("ambient3dCanvas");
  if (!canvas || !canvas.getContext) return () => {};
  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return () => {};

  const reduceQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let reducedMotion = Boolean(reduceQuery?.matches);

  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = 0;
  let lastTs = 0;
  let framesDrawn = 0;
  let active = true;

  let palette = {
    gold: "#ffc93c",
    orange: "#ed7a13",
    blue: "#0068ff",
    green: "#149e63",
    pink: "#ff6b9d",
    purple: "#8b5cf6",
    cream: "#fff8eb",
    ink: "#15171c",
    again: "#ef4444",
    hard: "#ed7a13",
    good: "#149e63",
    easy: "#0068ff",
  };

  const readPalette = () => {
    const cs = getComputedStyle(document.documentElement);
    const pick = (v, fb) => (cs.getPropertyValue(v) || "").trim() || fb;
    palette = {
      gold: pick("--tid-yellow", "#ffc93c"),
      orange: pick("--tid-orange", "#ed7a13"),
      blue: pick("--accent", "#0068ff"),
      green: pick("--rating-good", "#149e63"),
      pink: pick("--tid-pink", "#ff6b9d"),
      purple: "#8b5cf6",
      cream: "#ffffff",
      ink: pick("--ink-border", "#15171c"),
      again: pick("--rating-again", "#ef4444"),
      hard: pick("--rating-hard", "#ed7a13"),
      good: pick("--rating-good", "#149e63"),
      easy: pick("--rating-easy", "#0068ff"),
    };
  };
  paletteRefreshFn = readPalette;
  readPalette();

  const particles = [];
  const rings = [];
  const MAX_PARTICLES = 96;

  statsGetterFn = () => ({ isSleeping: rafId === 0, framesDrawn });

  const getSpec = (preset, customCount) => {
    const p = palette;
    switch (preset) {
      case "firework":
      case "mascot":
      case "unlock":
        return {
          colors: [p.gold, p.orange, p.pink, p.blue, p.green, p.cream],
          count: customCount ?? 26,
          speedMin: 120,
          speedMax: 340,
          lifeMin: 0.48,
          lifeMax: 0.85,
          ringSize: 130,
          upBias: -140,
        };
      case "good":
        return {
          colors: [p.green, p.gold, p.cream],
          count: customCount ?? 18,
          speedMin: 110,
          speedMax: 280,
          lifeMin: 0.42,
          lifeMax: 0.72,
          ringSize: 100,
          upBias: -110,
        };
      case "easy":
        return {
          colors: [p.easy, p.gold, p.cream],
          count: customCount ?? 22,
          speedMin: 130,
          speedMax: 310,
          lifeMin: 0.45,
          lifeMax: 0.76,
          ringSize: 115,
          upBias: -125,
        };
      case "hard":
        return {
          colors: [p.hard, p.gold],
          count: customCount ?? 12,
          speedMin: 90,
          speedMax: 210,
          lifeMin: 0.36,
          lifeMax: 0.62,
          ringSize: 80,
          upBias: -80,
        };
      case "again":
        return {
          colors: [p.again, p.orange],
          count: customCount ?? 10,
          speedMin: 80,
          speedMax: 185,
          lifeMin: 0.32,
          lifeMax: 0.56,
          ringSize: 72,
          upBias: -60,
        };
      case "page":
        return {
          colors: [p.gold, p.blue, p.green],
          count: customCount ?? 12,
          speedMin: 90,
          speedMax: 220,
          lifeMin: 0.35,
          lifeMax: 0.6,
          ringSize: 96,
          upBias: -70,
        };
      case "flip":
      default:
        return {
          colors: [p.gold, p.blue, p.pink, p.cream],
          count: customCount ?? 14,
          speedMin: 100,
          speedMax: 250,
          lifeMin: 0.38,
          lifeMax: 0.65,
          ringSize: 92,
          upBias: -95,
        };
    }
  };

  const renderFrame = (dt) => {
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = false;
    framesDrawn += 1;

    // Stepped 8-bit square shockwave rings
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.age += dt;
      if (r.age >= r.life) {
        rings.splice(i, 1);
        continue;
      }
      const t = r.age / r.life;
      const easeOut = 1 - Math.pow(1 - t, 3);
      const half = Math.round(r.r0 + (r.rMax - r.r0) * easeOut);
      ctx.globalAlpha = (1 - t) * 0.65;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      ctx.strokeRect(Math.round(r.x - half), Math.round(r.y - half), half * 2, half * 2);
    }

    // Crisp 8-bit pixel confetti squares & pixel '+' sparkles
    const drag = Math.pow(0.08, dt);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        particles.splice(i, 1);
        continue;
      }
      const t = p.age / p.life;
      p.vx *= drag;
      p.vy = p.vy * drag + 420 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      const alpha = t < 0.72 ? 1 : (1 - t) / 0.28;
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      const s = p.size;

      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      if (p.kind === "plus") {
        ctx.fillStyle = p.color;
        ctx.fillRect(px - s, py - 2, s * 2, 4);
        ctx.fillRect(px - 2, py - s, 4, s * 2);
      } else {
        ctx.fillStyle = palette.ink;
        ctx.fillRect(px - 1, py - 1, s + 2, s + 2);
        ctx.fillStyle = p.color;
        ctx.fillRect(px, py, s, s);
      }
    }
    ctx.globalAlpha = 1;
  };

  const loop = (tsMs) => {
    if (!active || document.hidden || reducedMotion) {
      rafId = 0;
      ctx.clearRect(0, 0, width, height);
      return;
    }
    const dt = lastTs > 0 ? Math.min(0.05, Math.max(0.0005, (tsMs - lastTs) * 0.001)) : 1 / 120;
    lastTs = tsMs;
    renderFrame(dt);
    if (particles.length > 0 || rings.length > 0) {
      rafId = requestAnimationFrame(loop);
    } else {
      ctx.clearRect(0, 0, width, height);
      rafId = 0;
    }
  };

  const ensureRunning = () => {
    if (!rafId && active && !document.hidden && !reducedMotion) {
      lastTs = 0;
      rafId = requestAnimationFrame(loop);
    }
  };

  burstTriggerFn = (x, y, options = {}) => {
    if (!burstsEnabled || reducedMotion || !active || width <= 0 || height <= 0 || document.hidden) return;
    const cx = Number.isFinite(x) ? x : width / 2;
    const cy = Number.isFinite(y) ? y : height * 0.42;
    const spec = getSpec(options.preset || "flip", options.count);

    if (options.ring !== false) {
      rings.push({
        x: cx,
        y: cy,
        r0: 14,
        rMax: spec.ringSize,
        age: 0,
        life: 0.34,
        color: spec.colors[0],
      });
    }

    for (let i = 0; i < spec.count; i++) {
      const angle = (i / spec.count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const speed = spec.speedMin + Math.random() * (spec.speedMax - spec.speedMin);
      particles.push({
        kind: i % 4 === 0 ? "plus" : "pixel",
        x: cx + Math.cos(angle) * 10,
        y: cy + Math.sin(angle) * 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed + spec.upBias,
        size: i % 3 === 0 ? 8 : 6,
        age: 0,
        life: spec.lifeMin + Math.random() * (spec.lifeMax - spec.lifeMin),
        color: spec.colors[i % spec.colors.length],
      });
    }

    if (particles.length > MAX_PARTICLES) {
      particles.splice(0, particles.length - MAX_PARTICLES);
    }
    ensureRunning();
  };

  const resize = () => {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const onMotionChange = (e) => {
    reducedMotion = Boolean(e.matches);
    if (reducedMotion) {
      particles.length = 0;
      rings.length = 0;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      ctx.clearRect(0, 0, width, height);
    }
  };

  window.addEventListener("resize", resize, { passive: true });
  reduceQuery?.addEventListener?.("change", onMotionChange);
  resize();

  ambientCleanup = () => {
    active = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    window.removeEventListener("resize", resize);
    reduceQuery?.removeEventListener?.("change", onMotionChange);
    ambientCleanup = null;
    paletteRefreshFn = null;
    burstTriggerFn = null;
  };
  return ambientCleanup;
}
