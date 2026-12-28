/**
 * On-Demand 60fps Burst FX Canvas + rAF-Throttled Zero-Reflow 3D Pointer Tilt.
 * - Studio light domes, halo ring, and twinkling sparkles moved to pure CSS (#studioBackdrop)
 *   so idle CPU/GPU canvas usage is literally 0%.
 * - Canvas rAF loop wakes ONLY when triggerBurst() spawns particles/halos and sleeps
 *   immediately (rafId = 0) once all particles clear.
 * - Replaces expensive ctx.shadowBlur with fast concentric alpha strokes; DPR capped at 1.5.
 */

let ambientCleanup = null;
let paletteRefreshFn = null;
let burstTriggerFn = null;
let statsGetterFn = () => ({ isSleeping: true, framesDrawn: 0 });
let tiltInitialized = false;

function parseCssColor(raw, fallback = [26, 86, 148]) {
  const s = String(raw || "").trim();
  const hexMatch = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    let h = hexMatch[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
    ];
  }
  const rgbMatch = s.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (rgbMatch) {
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
  }
  return fallback;
}

function rgba([r, g, b], a) {
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, a)).toFixed(4)})`;
}

function isDarkTheme() {
  const cs = getComputedStyle(document.documentElement).colorScheme || "";
  if (cs.includes("dark")) return true;
  const theme = document.documentElement.dataset.theme || "";
  return theme === "midnight" || theme === "obsidian";
}

function drawFourPointStar(ctx, x, y, outerR, rot, fillStyle, alpha) {
  if (alpha <= 0.01 || outerR <= 0.2) return;
  const innerR = outerR * 0.24;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / 4;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.fill();
  ctx.restore();
}

function drawPetalShard(ctx, p, colorRgb, alpha) {
  if (alpha <= 0.01) return;
  const scaleX = Math.cos(p.ry);
  const scaleY = 0.55 + 0.45 * Math.abs(Math.cos(p.rx));
  const glint = 0.6 + 0.4 * Math.abs(Math.cos(p.rx) * Math.cos(p.ry));
  const w = p.size * (0.55 + 0.45 * Math.abs(scaleX));
  const h = p.size * 1.45 * scaleY;

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rz);
  ctx.scale(scaleX >= 0 ? 1 : -1, 1);

  if (p.shape === "petal") {
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.55);
    ctx.bezierCurveTo(w * 0.72, -h * 0.35, w * 0.68, h * 0.32, 0, h * 0.58);
    ctx.bezierCurveTo(-w * 0.68, h * 0.32, -w * 0.72, -h * 0.35, 0, -h * 0.55);
    ctx.closePath();
  } else {
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.56);
    ctx.lineTo(w * 0.52, 0);
    ctx.lineTo(0, h * 0.56);
    ctx.lineTo(-w * 0.52, 0);
    ctx.closePath();
  }

  const r = Math.min(255, Math.round(colorRgb[0] + (255 - colorRgb[0]) * (glint - 0.6) * 0.9));
  const g = Math.min(255, Math.round(colorRgb[1] + (255 - colorRgb[1]) * (glint - 0.6) * 0.9));
  const b = Math.min(255, Math.round(colorRgb[2] + (255 - colorRgb[2]) * (glint - 0.6) * 0.9));
  ctx.fillStyle = rgba([r, g, b], alpha * (0.65 + 0.35 * glint));
  ctx.fill();
  ctx.restore();
}

export function refreshAmbientTheme() {
  if (typeof paletteRefreshFn === "function") paletteRefreshFn();
}

export function triggerBurst(x, y, options = {}) {
  if (typeof burstTriggerFn === "function") {
    burstTriggerFn(x, y, options);
  }
}

export function getCanvasFrameStats() {
  return statsGetterFn();
}

export function initAmbient3DScene() {
  if (ambientCleanup) return ambientCleanup;
  const canvas = document.getElementById("ambient3dCanvas");
  if (!canvas || !canvas.getContext) return () => {};
  const ctx = canvas.getContext("2d");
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
    accent: [26, 86, 148],
    sparkle: [199, 162, 102],
    halo: [26, 86, 148],
    pearl: [255, 252, 246],
    again: [200, 55, 55],
    hard: [180, 93, 5],
    good: [24, 107, 66],
    easy: [30, 86, 201],
    dark: false,
  };

  const readPalette = () => {
    const cs = getComputedStyle(document.documentElement);
    const dark = isDarkTheme();
    palette = {
      accent: parseCssColor(cs.getPropertyValue("--accent"), [26, 86, 148]),
      sparkle: parseCssColor(cs.getPropertyValue("--sparkle-color"), dark ? [240, 204, 138] : [186, 144, 78]),
      halo: parseCssColor(cs.getPropertyValue("--halo-color"), [26, 86, 148]),
      pearl: dark ? [255, 248, 236] : [255, 253, 248],
      again: parseCssColor(cs.getPropertyValue("--rating-again"), [200, 55, 55]),
      hard: parseCssColor(cs.getPropertyValue("--rating-hard"), [180, 93, 5]),
      good: parseCssColor(cs.getPropertyValue("--rating-good"), [24, 107, 66]),
      easy: parseCssColor(cs.getPropertyValue("--rating-easy"), [30, 86, 201]),
      dark,
    };
  };
  paletteRefreshFn = readPalette;
  readPalette();

  const bursts = [];
  const halos = [];
  const MAX_BURST_PARTICLES = 120;

  statsGetterFn = () => ({ isSleeping: rafId === 0, framesDrawn });

  const getPresetSpec = (preset, customCount) => {
    const p = palette;
    switch (preset) {
      case "page":
        return {
          colors: [p.halo, p.sparkle, p.accent, p.pearl],
          shards: customCount ?? 18,
          stars: 8,
          ringRadius: 360,
          speedMin: 1.8,
          speedMax: 5.2,
          lifeMin: 0.78,
          lifeMax: 1.2,
          doubleRing: false,
          upBias: -0.6,
        };
      case "good":
        return {
          colors: [p.good, p.sparkle, p.pearl],
          shards: customCount ?? 22,
          stars: 8,
          ringRadius: 250,
          speedMin: 2.2,
          speedMax: 6.0,
          lifeMin: 0.8,
          lifeMax: 1.28,
          doubleRing: false,
          upBias: -1.1,
        };
      case "easy":
        return {
          colors: [p.easy, p.sparkle, p.pearl],
          shards: customCount ?? 26,
          stars: 9,
          ringRadius: 290,
          speedMin: 2.5,
          speedMax: 6.6,
          lifeMin: 0.85,
          lifeMax: 1.32,
          doubleRing: false,
          upBias: -1.4,
        };
      case "hard":
        return {
          colors: [p.hard, p.sparkle],
          shards: customCount ?? 15,
          stars: 4,
          ringRadius: 190,
          speedMin: 1.8,
          speedMax: 4.5,
          lifeMin: 0.7,
          lifeMax: 1.1,
          doubleRing: false,
          upBias: -0.7,
        };
      case "again":
        return {
          colors: [p.again, p.sparkle],
          shards: customCount ?? 12,
          stars: 3,
          ringRadius: 175,
          speedMin: 1.5,
          speedMax: 3.8,
          lifeMin: 0.62,
          lifeMax: 0.98,
          doubleRing: false,
          upBias: -0.4,
        };
      case "unlock":
        return {
          colors: [p.sparkle, p.good, p.pearl, p.accent],
          shards: customCount ?? 36,
          stars: 12,
          ringRadius: 360,
          speedMin: 2.4,
          speedMax: 7.4,
          lifeMin: 0.92,
          lifeMax: 1.48,
          doubleRing: true,
          upBias: -1.4,
        };
      case "flip":
      default:
        return {
          colors: [p.sparkle, p.accent, p.pearl],
          shards: customCount ?? 18,
          stars: 7,
          ringRadius: 230,
          speedMin: 2.0,
          speedMax: 5.4,
          lifeMin: 0.76,
          lifeMax: 1.22,
          doubleRing: false,
          upBias: -0.9,
        };
    }
  };

  const renderBurstFrame = (dt) => {
    ctx.clearRect(0, 0, width, height);
    framesDrawn += 1;

    // Fast concentric-stroke halo rings (zero shadowBlur overhead)
    for (let i = halos.length - 1; i >= 0; i--) {
      const h = halos[i];
      h.age += dt;
      if (h.age < 0) continue;
      if (h.age >= h.life) {
        halos.splice(i, 1);
        continue;
      }
      const t = h.age / h.life;
      const easeOut = 1 - Math.pow(1 - t, 3);
      const radius = h.r0 + (h.rMax - h.r0) * easeOut;
      const alpha = (1 - t) * (1 - t) * (palette.dark ? 0.58 : 0.44);

      ctx.beginPath();
      ctx.arc(h.x, h.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(h.color, alpha * 0.28);
      ctx.lineWidth = h.lineWidth * 4.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(h.x, h.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(h.color, alpha);
      ctx.lineWidth = h.lineWidth;
      ctx.stroke();
    }

    // 3D-tumbling foil / petal shards & 4-point sparkles
    const frameScale = dt * 60;
    const drag = Math.pow(0.955, Math.max(0.2, frameScale));
    for (let i = bursts.length - 1; i >= 0; i--) {
      const p = bursts[i];
      p.age += dt;
      if (p.age >= p.life) {
        bursts.splice(i, 1);
        continue;
      }
      const t = p.age / p.life;
      const alpha = t < 0.12 ? t / 0.12 : Math.pow(1 - (t - 0.12) / 0.88, 1.5);

      p.vx *= drag;
      p.vy = p.vy * drag + (p.kind === "shard" ? 0.055 : 0.015) * frameScale;
      p.x += (p.vx + (p.kind === "shard" ? Math.sin(p.age * p.swayFreq) * p.swayAmp : 0)) * frameScale;
      p.y += p.vy * frameScale;

      if (p.kind === "shard") {
        p.rx += p.vrx * dt;
        p.ry += p.vry * dt;
        p.rz += p.vrz * dt;
        drawPetalShard(ctx, p, p.color, alpha * (palette.dark ? 0.92 : 0.82));
      } else {
        p.rz += p.vrz * dt;
        const twinkle = 0.72 + 0.28 * Math.sin(p.age * 14);
        drawFourPointStar(
          ctx,
          p.x,
          p.y,
          p.size * (0.45 + 0.75 * Math.sin(t * Math.PI)),
          p.rz,
          rgba(p.color, 1),
          alpha * twinkle
        );
      }
    }
  };

  const loop = (tsMs) => {
    if (!active || document.hidden || reducedMotion) {
      rafId = 0;
      ctx.clearRect(0, 0, width, height);
      return;
    }
    const dt = lastTs > 0 ? Math.min(0.05, (tsMs - lastTs) * 0.001) : 1 / 60;
    lastTs = tsMs;
    renderBurstFrame(dt);
    if (bursts.length > 0 || halos.length > 0) {
      rafId = requestAnimationFrame(loop);
    } else {
      ctx.clearRect(0, 0, width, height);
      rafId = 0;
    }
  };

  const ensureLoopRunning = () => {
    if (!rafId && active && !document.hidden && !reducedMotion) {
      lastTs = 0;
      rafId = requestAnimationFrame(loop);
    }
  };

  burstTriggerFn = (x, y, options = {}) => {
    if (reducedMotion || !active || width <= 0 || height <= 0 || document.hidden) return;
    const cx = Number.isFinite(x) ? x : width / 2;
    const cy = Number.isFinite(y) ? y : height * 0.42;
    const spec = getPresetSpec(options.preset || "flip", options.count);

    if (options.ring !== false) {
      halos.push({
        x: cx,
        y: cy,
        r0: 32,
        rMax: Math.max(spec.ringRadius, Math.min(width, height) * 0.34),
        age: 0,
        life: spec.doubleRing ? 0.82 : 0.62,
        color: spec.colors[0],
        lineWidth: 1.25,
      });
      if (spec.doubleRing) {
        halos.push({
          x: cx,
          y: cy,
          r0: 18,
          rMax: Math.max(spec.ringRadius * 1.22, Math.min(width, height) * 0.44),
          age: -0.09,
          life: 0.88,
          color: palette.sparkle,
          lineWidth: 1.0,
        });
      }
    }

    for (let i = 0; i < spec.shards; i++) {
      const angle = (i / spec.shards) * Math.PI * 2 + (Math.random() - 0.5) * 0.48;
      const speed = spec.speedMin + Math.random() * (spec.speedMax - spec.speedMin);
      const rSpawn = 12 + Math.random() * 26;
      bursts.push({
        kind: "shard",
        shape: Math.random() < 0.62 ? "petal" : "diamond",
        x: cx + Math.cos(angle) * rSpawn,
        y: cy + Math.sin(angle) * rSpawn * 0.72,
        vx: Math.cos(angle) * speed * (0.85 + Math.random() * 0.35),
        vy: Math.sin(angle) * speed * 0.82 + spec.upBias - Math.random() * 0.6,
        size: 3.6 + Math.random() * 4.2,
        rx: Math.random() * Math.PI * 2,
        ry: Math.random() * Math.PI * 2,
        rz: Math.random() * Math.PI * 2,
        vrx: (Math.random() - 0.5) * 5.2,
        vry: (Math.random() - 0.5) * 5.6,
        vrz: (Math.random() - 0.5) * 3.8,
        swayFreq: 2.2 + Math.random() * 2.5,
        swayAmp: 0.16 + Math.random() * 0.25,
        age: 0,
        life: spec.lifeMin + Math.random() * (spec.lifeMax - spec.lifeMin),
        color: spec.colors[i % spec.colors.length],
      });
    }

    for (let i = 0; i < spec.stars; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = spec.speedMin * 0.75 + Math.random() * (spec.speedMax * 0.9);
      const rSpawn = 18 + Math.random() * 40;
      bursts.push({
        kind: "star",
        x: cx + Math.cos(angle) * rSpawn,
        y: cy + Math.sin(angle) * rSpawn * 0.8,
        vx: Math.cos(angle) * speed * 0.7,
        vy: Math.sin(angle) * speed * 0.65 - 0.5,
        size: 5 + Math.random() * 7,
        rz: Math.random() * Math.PI,
        vrz: (Math.random() - 0.5) * 1.4,
        age: 0,
        life: 0.62 + Math.random() * 0.5,
        color: i % 2 === 0 ? palette.sparkle : palette.pearl,
      });
    }

    if (bursts.length > MAX_BURST_PARTICLES) {
      bursts.splice(0, bursts.length - MAX_BURST_PARTICLES);
    }
    ensureLoopRunning();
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
      bursts.length = 0;
      halos.length = 0;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      ctx.clearRect(0, 0, width, height);
    }
  };

  window.addEventListener("resize", resize);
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

export function initInteractive3DTilt() {
  if (tiltInitialized) return;
  tiltInitialized = true;

  const canTilt = () => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
    if (window.matchMedia?.("(pointer: coarse)").matches) return false;
    return true;
  };

  let activeCard = null;
  let activeRect = null;
  let pendingX = 0;
  let pendingY = 0;
  let tiltRaf = 0;

  const resetCard = (el) => {
    if (!el) return;
    el.classList.remove("is-tilting");
    el.style.removeProperty("--tilt-x");
    el.style.removeProperty("--tilt-y");
    el.style.removeProperty("--glare-x");
    el.style.removeProperty("--glare-y");
  };

  const invalidateRect = () => {
    activeRect = null;
  };
  window.addEventListener("scroll", invalidateRect, { passive: true, capture: true });
  window.addEventListener("resize", invalidateRect, { passive: true });

  const applyTilt = () => {
    tiltRaf = 0;
    if (!activeCard) return;
    if (!activeRect) activeRect = activeCard.getBoundingClientRect();
    if (activeRect.width <= 0 || activeRect.height <= 0) return;

    const nx = Math.max(-0.5, Math.min(0.5, (pendingX - activeRect.left) / activeRect.width - 0.5));
    const ny = Math.max(-0.5, Math.min(0.5, (pendingY - activeRect.top) / activeRect.height - 0.5));
    activeCard.classList.add("is-tilting");
    activeCard.style.setProperty("--tilt-x", `${(-ny * 8.5).toFixed(2)}deg`);
    activeCard.style.setProperty("--tilt-y", `${(nx * 10.5).toFixed(2)}deg`);
    activeCard.style.setProperty("--glare-x", `${((nx + 0.5) * 100).toFixed(1)}%`);
    activeCard.style.setProperty("--glare-y", `${((ny + 0.5) * 100).toFixed(1)}%`);
  };

  document.addEventListener(
    "pointermove",
    (e) => {
      if (!canTilt()) return;
      const target = e.target?.closest?.(".deck-card, .bento-tile, .game-tile");
      if (target !== activeCard) {
        resetCard(activeCard);
        activeCard = target || null;
        activeRect = activeCard ? activeCard.getBoundingClientRect() : null;
      }
      if (!activeCard) return;
      pendingX = e.clientX;
      pendingY = e.clientY;
      if (!tiltRaf) {
        tiltRaf = requestAnimationFrame(applyTilt);
      }
    },
    { passive: true }
  );

  document.documentElement.addEventListener("pointerleave", () => {
    if (tiltRaf) {
      cancelAnimationFrame(tiltRaf);
      tiltRaf = 0;
    }
    resetCard(activeCard);
    activeCard = null;
    activeRect = null;
  });
}
