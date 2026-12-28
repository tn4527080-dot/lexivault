/**
 * Editorial 3D Atelier Backdrop & Radial Burst Particle Engine.
 * - Calm, museum-grade studio lighting domes + gentle parallax + faint halo arc
 *   + delicate drifting starlight motes & 4-point sparkles (replaces spinning boxes).
 * - Interactive radial burst: 3D-tumbling foil/petal shards + twinkling sparkles
 *   + expanding luminous halo ring on page switches, card flips, and card advances.
 * - Zero external dependencies, DPR capped at 2, pauses when hidden / reduced-motion.
 */

let ambientCleanup = null;
let paletteRefreshFn = null;
let burstTriggerFn = null;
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
  let active = true;
  let targetPx = 0;
  let targetPy = 0;
  let smoothPx = 0;
  let smoothPy = 0;

  let palette = {
    accent: [26, 86, 148],
    glow1: [165, 200, 232],
    glow2: [224, 210, 190],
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
      glow1: parseCssColor(cs.getPropertyValue("--studio-glow-1"), dark ? [56, 189, 248] : [170, 200, 230]),
      glow2: parseCssColor(cs.getPropertyValue("--studio-glow-2"), dark ? [168, 130, 90] : [224, 204, 180]),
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
  paletteRefreshFn = () => {
    readPalette();
    if (reducedMotion) renderFrame(0, 0);
  };
  readPalette();

  // 26 calm, drifting ambient starlight dust motes & occasional 4-point sparkles
  const motes = Array.from({ length: 26 }, (_, i) => {
    const seed = Math.sin((i + 1) * 91.7) * 43758.5453;
    const rand = (n) => {
      const s = Math.sin((i + 1) * 12.9898 + n * 78.233) * 43758.5453;
      return s - Math.floor(s);
    };
    return {
      x: rand(1),
      y: rand(2),
      depth: 0.35 + rand(3) * 0.65,
      size: i % 4 === 0 ? 4.2 + rand(4) * 3.8 : 1.1 + rand(4) * 1.9,
      isStar: i % 4 === 0,
      vx: (rand(5) - 0.5) * 0.008,
      vy: -0.003 - rand(6) * 0.006,
      phase: (seed - Math.floor(seed)) * Math.PI * 2,
      twinkleSpeed: 0.6 + rand(7) * 1.2,
      rot: rand(8) * Math.PI,
    };
  });

  // Active radial burst particles & expanding halo rings
  const bursts = [];
  const halos = [];
  const MAX_BURST_PARTICLES = 160;

  const getPresetSpec = (preset, customCount) => {
    const p = palette;
    switch (preset) {
      case "page":
        return {
          colors: [p.halo, p.sparkle, p.accent, p.pearl],
          shards: customCount ?? 22,
          stars: 10,
          ringRadius: 410,
          speedMin: 1.8,
          speedMax: 5.4,
          lifeMin: 0.85,
          lifeMax: 1.35,
          doubleRing: false,
          upBias: -0.6,
        };
      case "good":
        return {
          colors: [p.good, p.sparkle, p.pearl],
          shards: customCount ?? 26,
          stars: 9,
          ringRadius: 270,
          speedMin: 2.2,
          speedMax: 6.2,
          lifeMin: 0.85,
          lifeMax: 1.4,
          doubleRing: false,
          upBias: -1.1,
        };
      case "easy":
        return {
          colors: [p.easy, p.sparkle, p.pearl],
          shards: customCount ?? 32,
          stars: 11,
          ringRadius: 320,
          speedMin: 2.5,
          speedMax: 7.0,
          lifeMin: 0.9,
          lifeMax: 1.45,
          doubleRing: false,
          upBias: -1.5,
        };
      case "hard":
        return {
          colors: [p.hard, p.sparkle],
          shards: customCount ?? 18,
          stars: 5,
          ringRadius: 210,
          speedMin: 1.8,
          speedMax: 4.8,
          lifeMin: 0.75,
          lifeMax: 1.2,
          doubleRing: false,
          upBias: -0.7,
        };
      case "again":
        return {
          colors: [p.again, p.sparkle],
          shards: customCount ?? 14,
          stars: 3,
          ringRadius: 190,
          speedMin: 1.5,
          speedMax: 3.9,
          lifeMin: 0.65,
          lifeMax: 1.05,
          doubleRing: false,
          upBias: -0.4,
        };
      case "unlock":
        return {
          colors: [p.sparkle, p.good, p.pearl, p.accent],
          shards: customCount ?? 42,
          stars: 14,
          ringRadius: 390,
          speedMin: 2.4,
          speedMax: 7.8,
          lifeMin: 1.0,
          lifeMax: 1.65,
          doubleRing: true,
          upBias: -1.4,
        };
      case "flip":
      default:
        return {
          colors: [p.sparkle, p.accent, p.pearl],
          shards: customCount ?? 22,
          stars: 8,
          ringRadius: 250,
          speedMin: 2.0,
          speedMax: 5.8,
          lifeMin: 0.82,
          lifeMax: 1.35,
          doubleRing: false,
          upBias: -0.9,
        };
    }
  };

  burstTriggerFn = (x, y, options = {}) => {
    if (reducedMotion || !active || width <= 0 || height <= 0) return;
    const cx = Number.isFinite(x) ? x : width / 2;
    const cy = Number.isFinite(y) ? y : height * 0.42;
    const spec = getPresetSpec(options.preset || "flip", options.count);

    // Spawn luminous expanding halo ring(s)
    if (options.ring !== false) {
      halos.push({
        x: cx,
        y: cy,
        r0: 32,
        rMax: Math.max(spec.ringRadius, Math.min(width, height) * 0.34),
        age: 0,
        life: spec.doubleRing ? 0.86 : 0.68,
        color: spec.colors[0],
        lineWidth: 1.35,
      });
      if (spec.doubleRing) {
        halos.push({
          x: cx,
          y: cy,
          r0: 18,
          rMax: Math.max(spec.ringRadius * 1.25, Math.min(width, height) * 0.46),
          age: -0.1,
          life: 0.92,
          color: palette.sparkle,
          lineWidth: 1.0,
        });
      }
    }

    // Spawn 3D-tumbling foil / petal shards radially around origin
    for (let i = 0; i < spec.shards; i++) {
      const angle = (i / spec.shards) * Math.PI * 2 + (Math.random() - 0.5) * 0.48;
      const speed = spec.speedMin + Math.random() * (spec.speedMax - spec.speedMin);
      const rSpawn = 12 + Math.random() * 28;
      bursts.push({
        kind: "shard",
        shape: Math.random() < 0.62 ? "petal" : "diamond",
        x: cx + Math.cos(angle) * rSpawn,
        y: cy + Math.sin(angle) * rSpawn * 0.72,
        vx: Math.cos(angle) * speed * (0.85 + Math.random() * 0.35),
        vy: Math.sin(angle) * speed * 0.82 + spec.upBias - Math.random() * 0.6,
        size: 3.6 + Math.random() * 4.4,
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

    // Spawn twinkling 4-point star sparkles
    for (let i = 0; i < spec.stars; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = spec.speedMin * 0.75 + Math.random() * (spec.speedMax * 0.9);
      const rSpawn = 18 + Math.random() * 44;
      bursts.push({
        kind: "star",
        x: cx + Math.cos(angle) * rSpawn,
        y: cy + Math.sin(angle) * rSpawn * 0.8,
        vx: Math.cos(angle) * speed * 0.7,
        vy: Math.sin(angle) * speed * 0.65 - 0.5,
        size: 5 + Math.random() * 7.5,
        rz: Math.random() * Math.PI,
        vrz: (Math.random() - 0.5) * 1.4,
        age: 0,
        life: 0.65 + Math.random() * 0.55,
        color: i % 2 === 0 ? palette.sparkle : palette.pearl,
      });
    }

    if (bursts.length > MAX_BURST_PARTICLES) {
      bursts.splice(0, bursts.length - MAX_BURST_PARTICLES);
    }
  };

  const resize = () => {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (reducedMotion) renderFrame(0, 0);
  };

  const renderFrame = (timeSec, dt) => {
    ctx.clearRect(0, 0, width, height);

    const px = smoothPx * 42;
    const py = smoothPy * 28;
    const maxDim = Math.max(width, height);

    // 1. Calm studio ambient light domes (soft volumetric mood lighting)
    const g1x = width * 0.22 - px * 0.9;
    const g1y = height * 0.16 - py * 0.8;
    const g1 = ctx.createRadialGradient(g1x, g1y, 0, g1x, g1y, maxDim * 0.56);
    g1.addColorStop(0, rgba(palette.glow1, palette.dark ? 0.20 : 0.22));
    g1.addColorStop(0.55, rgba(palette.glow1, palette.dark ? 0.06 : 0.07));
    g1.addColorStop(1, rgba(palette.glow1, 0));
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, width, height);

    const g2x = width * 0.82 + px * 0.7;
    const g2y = height * 0.78 + py * 0.65;
    const g2 = ctx.createRadialGradient(g2x, g2y, 0, g2x, g2y, maxDim * 0.52);
    g2.addColorStop(0, rgba(palette.glow2, palette.dark ? 0.16 : 0.20));
    g2.addColorStop(0.55, rgba(palette.glow2, palette.dark ? 0.05 : 0.06));
    g2.addColorStop(1, rgba(palette.glow2, 0));
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, width, height);

    // 2. Whisper-thin architectural halo arc breathing gently behind hero stage
    const haloCx = width * 0.5 - px * 0.3;
    const haloCy = height * 0.44 - py * 0.25;
    const haloR = Math.min(width, height) * 0.44 + Math.sin(timeSec * 0.35) * 6;
    ctx.save();
    ctx.beginPath();
    ctx.arc(haloCx, haloCy, haloR, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(palette.halo, palette.dark ? 0.095 : 0.07);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // 3. Delicate drifting starlight dust motes & 4-point sparkles
    for (const m of motes) {
      if (dt > 0) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.y < -0.04) { m.y = 1.04; m.x = Math.random(); }
        if (m.x < -0.04) m.x = 1.04;
        if (m.x > 1.04) m.x = -0.04;
      }
      const mx = m.x * width - px * m.depth * 0.7;
      const my = m.y * height - py * m.depth * 0.6;
      const twinkle = 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(timeSec * m.twinkleSpeed + m.phase));
      const baseAlpha = (palette.dark ? 0.52 : 0.36) * twinkle * m.depth;

      if (m.isStar) {
        drawFourPointStar(
          ctx,
          mx,
          my,
          m.size * (0.85 + 0.25 * twinkle),
          m.rot + timeSec * 0.12,
          rgba(palette.sparkle, 1),
          baseAlpha * 0.92
        );
      } else {
        ctx.beginPath();
        ctx.arc(mx, my, m.size, 0, Math.PI * 2);
        ctx.fillStyle = rgba(palette.sparkle, baseAlpha * 0.55);
        ctx.fill();
      }
    }

    // 4. Expanding luminous halo rings (on flip / page switch / unlock)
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
      const alpha = (1 - t) * (1 - t) * (palette.dark ? 0.62 : 0.46);
      ctx.save();
      ctx.beginPath();
      ctx.arc(h.x, h.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(h.color, alpha);
      ctx.lineWidth = h.lineWidth * (1 + (1 - t) * 0.5);
      ctx.shadowColor = rgba(h.color, alpha * 0.9);
      ctx.shadowBlur = 14;
      ctx.stroke();
      ctx.restore();
    }

    // 5. Interactive radial burst shards & sparkles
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
    if (!active) return;
    const dt = lastTs > 0 ? Math.min(0.05, (tsMs - lastTs) * 0.001) : 1 / 60;
    lastTs = tsMs;
    if (!document.hidden && !reducedMotion) {
      smoothPx += (targetPx - smoothPx) * 0.045;
      smoothPy += (targetPy - smoothPy) * 0.045;
      renderFrame(tsMs * 0.001, dt);
    }
    rafId = requestAnimationFrame(loop);
  };

  const onPointerMove = (e) => {
    if (width <= 0 || height <= 0) return;
    targetPx = e.clientX / width - 0.5;
    targetPy = e.clientY / height - 0.5;
  };
  const onPointerLeave = () => {
    targetPx = 0;
    targetPy = 0;
  };
  const onMotionChange = (e) => {
    reducedMotion = Boolean(e.matches);
    if (reducedMotion) {
      bursts.length = 0;
      halos.length = 0;
      renderFrame(0, 0);
    }
  };

  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onPointerLeave);
  reduceQuery?.addEventListener?.("change", onMotionChange);

  resize();
  if (reducedMotion) {
    renderFrame(0, 0);
  } else {
    rafId = requestAnimationFrame(loop);
  }

  ambientCleanup = () => {
    active = false;
    cancelAnimationFrame(rafId);
    window.removeEventListener("resize", resize);
    window.removeEventListener("pointermove", onPointerMove);
    document.documentElement.removeEventListener("pointerleave", onPointerLeave);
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
  const resetCard = (el) => {
    if (!el) return;
    el.classList.remove("is-tilting");
    el.style.removeProperty("--tilt-x");
    el.style.removeProperty("--tilt-y");
    el.style.removeProperty("--glare-x");
    el.style.removeProperty("--glare-y");
  };

  document.addEventListener(
    "pointermove",
    (e) => {
      if (!canTilt()) return;
      const target = e.target?.closest?.(".deck-card, .bento-tile, .game-tile");
      if (target !== activeCard) {
        resetCard(activeCard);
        activeCard = target || null;
      }
      if (!activeCard) return;

      const rect = activeCard.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(-0.5, Math.min(0.5, (e.clientX - rect.left) / rect.width - 0.5));
      const ny = Math.max(-0.5, Math.min(0.5, (e.clientY - rect.top) / rect.height - 0.5));
      const tiltX = (-ny * 8.5).toFixed(2);
      const tiltY = (nx * 10.5).toFixed(2);
      const glareX = ((nx + 0.5) * 100).toFixed(1);
      const glareY = ((ny + 0.5) * 100).toFixed(1);

      activeCard.classList.add("is-tilting");
      activeCard.style.setProperty("--tilt-x", `${tiltX}deg`);
      activeCard.style.setProperty("--tilt-y", `${tiltY}deg`);
      activeCard.style.setProperty("--glare-x", `${glareX}%`);
      activeCard.style.setProperty("--glare-y", `${glareY}%`);
    },
    { passive: true }
  );

  document.documentElement.addEventListener("pointerleave", () => {
    resetCard(activeCard);
    activeCard = null;
  });
}
