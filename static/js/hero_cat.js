/**
 * Continuous Smooth Hero Cat Pixel Animator (120Hz ready, zero WebGL, zero idle cost when hidden).
 * Plays the aligned 4-frame golden tabby cat playing-with-yarn sprite sheet with:
 * - Rhythmic 16-bit batting loop (smooth 4-frame cadence, speeds up playfully on hover/click boostPlay())
 * - Subtle continuous breathing bob & gentle tail-beat sway (60-120 FPS compositor-grade smoothness)
 * - Animated trailing golden pixel yarn strand waving softly beneath the cat
 * - Orbiting crisp 8-bit pixel '+' sparkles & tiny warm heart bursts on play boost
 * - Automatically pauses rAF when tab is hidden, scrolled offscreen, or reduced-motion is on.
 */

export function mountHeroCatStage(canvasEl) {
  if (!canvasEl || !canvasEl.getContext) {
    return { destroy() {}, boostPlay() {} };
  }
  const ctx = canvasEl.getContext("2d", { alpha: true });
  if (!ctx) return { destroy() {}, boostPlay() {} };

  const W = 320;
  const H = 260;
  const FRAMES = 4;
  // Ordered playful bounce: bat -> up -> catch/laugh -> hug -> up (smooth looping cycle)
  const SEQ = [0, 1, 2, 3];
  const reduceQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let reducedMotion = Boolean(reduceQuery?.matches);

  let rafId = 0;
  let lastTs = 0;
  let elapsed = 0;
  let boostTimer = 0;
  let hovering = false;
  let visible = true;
  let destroyed = false;

  const sheetImg = new Image();
  sheetImg.decoding = "async";
  sheetImg.src = "./img/mascots/mascot-cat-hero-sheet.webp";

  const stillImg = new Image();
  stillImg.decoding = "async";
  stillImg.src = "./img/mascots/mascot-cat-hero.webp";

  let sheetReady = false;
  let stillReady = false;

  // Ambient 8-bit pixel sparkles around the cat
  const sparkles = [
    { x: 46, y: 58, phase: 0.0, color: "#ffe787", size: 2 },
    { x: 274, y: 48, phase: 1.4, color: "#ffffff", size: 2 },
    { x: 288, y: 146, phase: 2.8, color: "#ffc93c", size: 2 },
    { x: 30, y: 162, phase: 4.1, color: "#ffc4d5", size: 2 },
    { x: 162, y: 24, phase: 5.0, color: "#ffe787", size: 2 },
  ];

  // Setup crisp pixel-art canvas sizing
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvasEl.width = Math.round(W * dpr);
  canvasEl.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;

  const drawSparklePlus = (cx, cy, r, color, alpha) => {
    if (alpha <= 0.05) return;
    const x = Math.round(cx);
    const y = Math.round(cy);
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillStyle = color;
    ctx.fillRect(x - r, y - 1, r * 2 + 1, 3);
    ctx.fillRect(x - 1, y - r, 3, r * 2 + 1);
    ctx.globalAlpha = 1;
  };

  const drawPixelHeart = (cx, cy, color, alpha) => {
    if (alpha <= 0.05) return;
    const x = Math.round(cx);
    const y = Math.round(cy);
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillStyle = "#15171c";
    ctx.fillRect(x - 6, y - 4, 5, 4);
    ctx.fillRect(x + 1, y - 4, 5, 4);
    ctx.fillRect(x - 5, y, 10, 3);
    ctx.fillRect(x - 3, y + 3, 6, 2);
    ctx.fillRect(x - 1, y + 5, 2, 2);
    ctx.fillStyle = color;
    ctx.fillRect(x - 5, y - 3, 3, 3);
    ctx.fillRect(x + 2, y - 3, 3, 3);
    ctx.fillRect(x - 4, y - 1, 8, 2);
    ctx.fillRect(x - 2, y + 1, 4, 2);
    ctx.fillRect(x - 1, y + 3, 2, 1);
    ctx.globalAlpha = 1;
  };

  const drawTrailingYarn = (t, catYOff) => {
    // Crisp 8-bit waving golden yarn strand trailing from the cat's belly
    const startX = 186;
    const startY = 198 + catYOff;
    const segs = 16;
    ctx.fillStyle = "#15171c";
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const x = Math.round(startX + Math.sin(u * 3.1 + t * 3.2) * (10 + u * 20) + u * 24);
      const y = Math.round(startY + u * 34 + Math.cos(u * 4.5 + t * 4.0) * 3.2);
      ctx.fillRect(x - 1, y - 1, 6, 6);
    }
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const x = Math.round(startX + Math.sin(u * 3.1 + t * 3.2) * (10 + u * 20) + u * 24);
      const y = Math.round(startY + u * 34 + Math.cos(u * 4.5 + t * 4.0) * 3.2);
      ctx.fillStyle = i % 3 === 0 ? "#ffe787" : "#f5b83d";
      ctx.fillRect(x, y, 4, 4);
    }
  };

  const drawFrame = (t) => {
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = false;

    const boosted = boostTimer > 0 || hovering;
    const speedMult = boostTimer > 0 ? 2.15 : hovering ? 1.45 : 1.0;

    // Gentle continuous breathing bob & micro sway (smooth like theieltsdictionary's sun)
    const bobAmp = reducedMotion ? 0 : boosted ? 6.5 : 4.2;
    const bob = Math.sin(t * 2.8 * speedMult) * bobAmp;
    const sway = reducedMotion ? 0 : Math.sin(t * 1.9 * speedMult) * (boosted ? 0.045 : 0.024);
    const scaleX = reducedMotion ? 1 : 1 + Math.sin(t * 2.8 * speedMult + 0.6) * (boosted ? 0.028 : 0.014);
    const scaleY = reducedMotion ? 1 : 1 - Math.sin(t * 2.8 * speedMult + 0.6) * (boosted ? 0.022 : 0.011);

    // Subtle pixel contact oval shadow on the olive grass beneath the cat
    const shadowW = Math.round(186 - bob * 1.8);
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = "#15171c";
    ctx.fillRect(Math.round((W - shadowW) / 2), 232, shadowW, 8);
    ctx.fillRect(Math.round((W - shadowW + 24) / 2), 229, shadowW - 24, 3);
    ctx.fillRect(Math.round((W - shadowW + 24) / 2), 240, shadowW - 24, 3);
    ctx.globalAlpha = 1;

    // Trailing lively golden pixel yarn strand behind/beneath
    drawTrailingYarn(reducedMotion ? 0 : t * speedMult, bob * 0.55);

    // Draw sprite-sheet frame or pristine still fallback
    ctx.save();
    ctx.translate(W / 2, H / 2 + bob - 4);
    ctx.rotate(sway);
    ctx.scale(scaleX, scaleY);
    if (sheetReady) {
      const fps = boostTimer > 0 ? 7.5 : hovering ? 5.2 : 3.6;
      const frameIdx = reducedMotion ? 0 : SEQ[Math.floor(t * fps) % SEQ.length];
      const fw = Math.floor(sheetImg.naturalWidth / FRAMES);
      const fh = sheetImg.naturalHeight;
      const drawW = 296;
      const drawH = Math.round((fh / fw) * drawW);
      ctx.drawImage(sheetImg, frameIdx * fw, 0, fw, fh, Math.round(-drawW / 2), Math.round(-drawH / 2), drawW, drawH);
    } else if (stillReady) {
      const drawW = 286;
      const drawH = Math.round((stillImg.naturalHeight / stillImg.naturalWidth) * drawW);
      ctx.drawImage(stillImg, Math.round(-drawW / 2), Math.round(-drawH / 2), drawW, drawH);
    }
    ctx.restore();

    // Twinkling 8-bit '+' sparkles around the cat
    for (const sp of sparkles) {
      const wave = reducedMotion ? 0.85 : 0.45 + 0.55 * Math.sin(t * 3.4 + sp.phase);
      const sy = reducedMotion ? sp.y : sp.y + Math.sin(t * 1.8 + sp.phase) * 5;
      const size = wave > 0.78 ? 5 : wave > 0.52 ? 3 : 2;
      drawSparklePlus(sp.x, sy, size, sp.color, wave);
    }

    // Playful floating pixel heart when hovered or clicked
    if (!reducedMotion && boosted) {
      const hp = (t * 1.1) % 1;
      drawPixelHeart(238 + Math.sin(t * 5) * 6, 78 - hp * 36, "#ff6b9d", 1 - hp * 0.85);
    }
  };

  const loop = (tsMs) => {
    if (destroyed || !visible || document.hidden || reducedMotion) {
      rafId = 0;
      return;
    }
    const dt = lastTs > 0 ? Math.min(0.05, Math.max(0.001, (tsMs - lastTs) * 0.001)) : 1 / 60;
    lastTs = tsMs;
    elapsed += dt;
    if (boostTimer > 0) boostTimer = Math.max(0, boostTimer - dt);
    drawFrame(elapsed);
    rafId = requestAnimationFrame(loop);
  };

  const ensureRunning = () => {
    if (destroyed || !visible || document.hidden) return;
    if (reducedMotion) {
      drawFrame(0);
      return;
    }
    if (!rafId && (sheetReady || stillReady)) {
      lastTs = 0;
      rafId = requestAnimationFrame(loop);
    }
  };

  sheetImg.onload = () => {
    sheetReady = true;
    ensureRunning();
  };
  stillImg.onload = () => {
    stillReady = true;
    if (!sheetReady) drawFrame(0);
    ensureRunning();
  };

  const onPointerEnter = () => {
    hovering = true;
    ensureRunning();
  };
  const onPointerLeave = () => {
    hovering = false;
  };
  const onVisibility = () => {
    if (document.hidden && rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    } else if (!document.hidden) {
      ensureRunning();
    }
  };
  const onMotionChange = (e) => {
    reducedMotion = Boolean(e.matches);
    if (reducedMotion && rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
      drawFrame(0);
    } else {
      ensureRunning();
    }
  };

  const hostBtn = canvasEl.closest("button") || canvasEl;
  hostBtn.addEventListener("pointerenter", onPointerEnter);
  hostBtn.addEventListener("pointerleave", onPointerLeave);
  document.addEventListener("visibilitychange", onVisibility);
  reduceQuery?.addEventListener?.("change", onMotionChange);

  let io = null;
  if (typeof IntersectionObserver === "function") {
    io = new IntersectionObserver(
      (entries) => {
        visible = entries.some((en) => en.isIntersecting);
        if (visible) ensureRunning();
        else if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { threshold: 0.05 }
    );
    io.observe(canvasEl);
  }

  return {
    boostPlay() {
      boostTimer = 1.6;
      ensureRunning();
    },
    destroy() {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      hostBtn.removeEventListener("pointerenter", onPointerEnter);
      hostBtn.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      reduceQuery?.removeEventListener?.("change", onMotionChange);
      io?.disconnect();
    },
  };
}
