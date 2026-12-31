/**
 * Grounded Stationary 5-Variant Hero Cat Pixel Animator for Torisfl (120Hz ready, zero WebGL).
 * - All 5 cat styles rest firmly on a grounded cozy floor contact mat (ZERO floating, ZERO bobbing, ZERO tilting!).
 * - Logical 400x260 crisp pixel canvas so the cat generously fills the right side of the hero banner.
 * - Each variant pairs a 4-frame pixel sprite sheet with its own continuous secondary pixel animation:
 *   1. yarn      — waving golden floor yarn strand + sparkles
 *   2. butterfly — flapping 2-state pixel butterfly orbiting in a figure-8 + swaying daisies
 *   3. nap       — staggered rising pixel Zzz sleep bubbles + sleepy stars
 *   4. scholar   — curling rising pixel teacup steam wisps + study sparkles
 *   5. fishbox   — swinging dangling golden pixel koi charm reacting to hover/click
 */

export const HERO_CAT_VARIANTS = [
  {
    id: "yarn",
    name: "Mèo Nghịch Cuộn Len",
    shortLabel: "Cuộn len",
    sheet: "./img/mascots/mascot-cat-yarn-sheet.webp",
    preview: "./img/mascots/mascot-cat-yarn.webp",
    quotes: [
      "Meow! Bấm mình xem 4 bước học!",
      "Cuộn len vàng vui quá đi~",
      "Học vài phút mỗi ngày nhé!",
    ],
  },
  {
    id: "butterfly",
    name: "Mèo Bắt Bướm Hoa",
    shortLabel: "Bắt bướm",
    sheet: "./img/mascots/mascot-cat-butterfly-sheet.webp",
    preview: "./img/mascots/mascot-cat-butterfly.webp",
    quotes: [
      "Kìa! Bướm vàng bay qua kìa!",
      "Bấm mình xem mẹo học nhanh nhé!",
      "Học từ mới nhẹ như cánh bướm!",
    ],
  },
  {
    id: "nap",
    name: "Mèo Ngủ Ôm Sách",
    shortLabel: "Ngủ ôm sách",
    sheet: "./img/mascots/mascot-cat-nap-sheet.webp",
    preview: "./img/mascots/mascot-cat-nap.webp",
    quotes: [
      "Khò khò... Ôn bài xong ngủ ngon lắm!",
      "Ngủ một giấc cho nhớ từ thật lâu~",
      "Bấm mình xem 4 bước học nhé!",
    ],
  },
  {
    id: "scholar",
    name: "Mèo Đọc Sách Uống Trà",
    shortLabel: "Đọc sách",
    sheet: "./img/mascots/mascot-cat-scholar-sheet.webp",
    preview: "./img/mascots/mascot-cat-scholar.webp",
    quotes: [
      "Làm ngụm trà rồi học tiếp nào!",
      "Mỗi ngày vài từ là giỏi ngay!",
      "Bấm mình xem 4 bước học nhé!",
    ],
  },
  {
    id: "fishbox",
    name: "Mèo Hộp Giấy Nghịch Cá",
    shortLabel: "Hộp giấy",
    sheet: "./img/mascots/mascot-cat-fishbox-sheet.webp",
    preview: "./img/mascots/mascot-cat-fishbox.webp",
    quotes: [
      "Hộp giấy ấm quá, vào học cùng mình!",
      "Vồ cá vàng giải trí chút không?",
      "Bấm mình xem 4 bước học nhé!",
    ],
  },
];

export const VALID_HERO_CAT_MODES = new Set([
  "random",
  ...HERO_CAT_VARIANTS.map((v) => v.id),
]);

export function normalizeHeroCatMode(mode) {
  return VALID_HERO_CAT_MODES.has(mode) ? mode : "random";
}

export function getHeroCatVariantById(id) {
  return HERO_CAT_VARIANTS.find((v) => v.id === id) || HERO_CAT_VARIANTS[0];
}

let sessionRandomCatId = "";

export function resolveSessionHeroCat(heroCatMode = "random", forceReroll = false) {
  const mode = normalizeHeroCatMode(heroCatMode);
  if (mode !== "random") {
    return getHeroCatVariantById(mode);
  }
  if (!sessionRandomCatId || forceReroll) {
    const pool = forceReroll && sessionRandomCatId
      ? HERO_CAT_VARIANTS.filter((v) => v.id !== sessionRandomCatId)
      : HERO_CAT_VARIANTS;
    const picked = pool[Math.floor(Math.random() * pool.length)] || HERO_CAT_VARIANTS[0];
    sessionRandomCatId = picked.id;
  }
  return getHeroCatVariantById(sessionRandomCatId);
}

export function mountHeroCatStage(canvasEl, variantId = "yarn") {
  if (!canvasEl || !canvasEl.getContext) {
    return { destroy() {}, boostPlay() {}, variantId: "yarn" };
  }
  const ctx = canvasEl.getContext("2d", { alpha: true });
  if (!ctx) return { destroy() {}, boostPlay() {}, variantId: "yarn" };

  const variant = getHeroCatVariantById(variantId);
  const W = 400;
  const H = 260;
  const FRAMES = 4;
  const SEQ =
    variant.id === "nap"
      ? [0, 0, 1, 1, 2, 3, 3, 0]
      : variant.id === "scholar"
        ? [0, 1, 1, 2, 3, 2, 0]
        : [0, 1, 2, 3, 3, 0];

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
  sheetImg.src = variant.sheet;

  const stillImg = new Image();
  stillImg.decoding = "async";
  stillImg.src = variant.preview;

  let sheetReady = false;
  let stillReady = false;

  const sparkles = [
    { x: 42, y: 52, phase: 0.2, color: "#ffe787" },
    { x: 356, y: 44, phase: 1.8, color: "#ffffff" },
    { x: 186, y: 22, phase: 3.4, color: "#ffc93c" },
  ];

  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvasEl.width = Math.round(W * dpr);
  canvasEl.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;

  const drawSparklePlus = (cx, cy, r, color, alpha) => {
    if (alpha <= 0.08) return;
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
    ctx.fillRect(x - 7, y - 5, 6, 5);
    ctx.fillRect(x + 1, y - 5, 6, 5);
    ctx.fillRect(x - 6, y, 12, 3);
    ctx.fillRect(x - 4, y + 3, 8, 3);
    ctx.fillRect(x - 2, y + 6, 4, 2);
    ctx.fillStyle = color;
    ctx.fillRect(x - 6, y - 4, 4, 4);
    ctx.fillRect(x + 2, y - 4, 4, 4);
    ctx.fillRect(x - 5, y - 1, 10, 3);
    ctx.fillRect(x - 3, y + 2, 6, 2);
    ctx.fillRect(x - 1, y + 4, 2, 2);
    ctx.globalAlpha = 1;
  };

  const drawFloorYarnStrand = (t) => {
    const startX = 278;
    const baseY = 240;
    const segs = 14;
    ctx.fillStyle = "#15171c";
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const x = Math.round(startX + u * 86);
      const y = Math.round(baseY + Math.sin(u * 4.4 + t * 2.5) * (3 * u + 1));
      ctx.fillRect(x - 1, y - 1, 5, 5);
    }
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const x = Math.round(startX + u * 86);
      const y = Math.round(baseY + Math.sin(u * 4.4 + t * 2.5) * (3 * u + 1));
      ctx.fillStyle = i % 3 === 0 ? "#ffe787" : "#f5b83d";
      ctx.fillRect(x, y, 3, 3);
    }
  };

  const drawPixelButterfly = (t, boosted) => {
    const speed = boosted ? 1.55 : 1.0;
    const bx = Math.round(308 + Math.sin(t * 1.9 * speed) * 42);
    const by = Math.round(52 + Math.sin(t * 3.8 * speed) * 16);
    const flapUp = Math.sin(t * 14 * speed) > 0;
    const wingH = flapUp ? 11 : 6;
    const wingY = flapUp ? by - 10 : by - 5;

    // Tiny flight trail dots
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = "#ffe787";
    ctx.fillRect(bx - 16, by + 4, 3, 3);
    ctx.fillRect(bx - 26, by + 9, 2, 2);
    ctx.globalAlpha = 1;

    // Left & right pixel wings (gold + sky blue outline)
    ctx.fillStyle = "#15171c";
    ctx.fillRect(bx - 12, wingY - 2, 11, wingH + 4);
    ctx.fillRect(bx + 2, wingY - 2, 11, wingH + 4);
    ctx.fillStyle = "#ffe787";
    ctx.fillRect(bx - 10, wingY, 8, wingH);
    ctx.fillRect(bx + 3, wingY, 8, wingH);
    ctx.fillStyle = "#7dd3fc";
    ctx.fillRect(bx - 8, wingY + 2, 4, Math.max(2, wingH - 4));
    ctx.fillRect(bx + 5, wingY + 2, 4, Math.max(2, wingH - 4));

    // Butterfly body & antennae
    ctx.fillStyle = "#15171c";
    ctx.fillRect(bx - 1, by - 5, 3, 11);
    ctx.fillRect(bx - 3, by - 8, 2, 3);
    ctx.fillRect(bx + 2, by - 8, 2, 3);
  };

  const drawPixelZ = (cx, cy, size, alpha) => {
    if (alpha <= 0.06) return;
    const x = Math.round(cx);
    const y = Math.round(cy);
    const s = Math.max(2, Math.round(size));
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    // Outline
    ctx.fillStyle = "#15171c";
    ctx.fillRect(x - 1, y - 1, s * 4 + 2, s + 2);
    ctx.fillRect(x + s * 2 - 1, y + s - 1, s + 2, s + 2);
    ctx.fillRect(x + s - 1, y + s * 2 - 1, s + 2, s + 2);
    ctx.fillRect(x - 1, y + s * 3 - 1, s * 4 + 2, s + 2);
    // Warm cream fill
    ctx.fillStyle = "#fff8eb";
    ctx.fillRect(x, y, s * 4, s);
    ctx.fillRect(x + s * 2, y + s, s, s);
    ctx.fillRect(x + s, y + s * 2, s, s);
    ctx.fillRect(x, y + s * 3, s * 4, s);
    ctx.globalAlpha = 1;
  };

  const drawNapBubbles = (t, boosted) => {
    const rate = boosted ? 0.55 : 0.34;
    for (let i = 0; i < 3; i++) {
      const p = (t * rate + i * 0.33) % 1;
      const zx = 292 + i * 16 + Math.sin(p * 5 + i) * 7;
      const zy = 104 - p * 74;
      const sz = i === 0 ? 4 : i === 1 ? 3 : 2.5;
      const alpha = p < 0.18 ? p / 0.18 : 1 - (p - 0.18) / 0.82;
      drawPixelZ(zx, zy, sz, alpha * 0.95);
    }
  };

  const drawTeaSteam = (t, boosted) => {
    const rate = boosted ? 0.85 : 0.52;
    const origins = [
      { x: 318, y: 122, phase: 0 },
      { x: 332, y: 118, phase: 0.5 },
    ];
    for (const o of origins) {
      for (let k = 0; k < 3; k++) {
        const p = (t * rate + o.phase + k * 0.33) % 1;
        const sx = Math.round(o.x + Math.sin(p * 6.2 + o.phase * 4) * 6);
        const sy = Math.round(o.y - p * 54);
        const alpha = (p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8) * 0.78;
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(sx, sy, 4, 6);
        ctx.fillRect(sx + 2, sy - 4, 4, 4);
      }
    }
    ctx.globalAlpha = 1;
  };

  const drawDanglingFishToy = (t, boosted) => {
    const anchorX = 314;
    const anchorY = 2;
    const swing = Math.sin(t * (boosted ? 5.0 : 2.6)) * (boosted ? 0.32 : 0.17);
    const len = 56;
    const fx = Math.round(anchorX + Math.sin(swing) * len);
    const fy = Math.round(anchorY + Math.cos(swing) * len);

    // Pixelated string from top edge down to fish charm
    const steps = 12;
    ctx.fillStyle = "#15171c";
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const sx = Math.round(anchorX + (fx - anchorX) * u);
      const sy = Math.round(anchorY + (fy - anchorY) * u);
      ctx.fillRect(sx, sy, 2, 3);
    }

    // Golden pixel koi fish toy charm
    ctx.fillStyle = "#15171c";
    ctx.fillRect(fx - 14, fy - 7, 22, 14);
    ctx.fillRect(fx + 8, fy - 9, 8, 18);
    ctx.fillStyle = "#ffc93c";
    ctx.fillRect(fx - 12, fy - 5, 18, 10);
    ctx.fillStyle = "#ff9f2e";
    ctx.fillRect(fx + 8, fy - 7, 6, 14);
    ctx.fillStyle = "#fff8eb";
    ctx.fillRect(fx - 6, fy - 3, 6, 4);
    ctx.fillStyle = "#15171c";
    ctx.fillRect(fx - 10, fy - 2, 3, 3);
  };

  const drawFrame = (t) => {
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = false;

    const boosted = boostTimer > 0 || hovering;

    // Grounded cozy pixel floor shadow flush directly under the cat/props (0px gap!)
    ctx.fillStyle = "rgba(21, 23, 28, 0.24)";
    ctx.fillRect(42, 238, 316, 12);
    ctx.fillRect(62, 232, 276, 6);
    ctx.fillRect(62, 250, 276, 4);

    if (variant.id === "yarn") {
      drawFloorYarnStrand(reducedMotion ? 0 : t * (boosted ? 1.6 : 1));
    }

    // Draw stationary grounded cat sprite (ZERO bobbing, ZERO floating, ZERO tilt!)
    if (sheetReady) {
      const baseFps = variant.id === "nap" ? 2.2 : variant.id === "scholar" ? 2.6 : 3.2;
      const fps = boostTimer > 0 ? baseFps * 1.9 : hovering ? baseFps * 1.45 : baseFps;
      const frameIdx = reducedMotion ? 0 : SEQ[Math.floor(t * fps) % SEQ.length];
      const fw = Math.floor(sheetImg.naturalWidth / FRAMES);
      const fh = sheetImg.naturalHeight;
      ctx.drawImage(sheetImg, frameIdx * fw, 0, fw, fh, 0, 0, W, H);
    } else if (stillReady) {
      ctx.drawImage(stillImg, 0, 0, W, H);
    }

    // Variant-specific continuous pixel secondary motion
    const animT = reducedMotion ? 0 : t;
    if (variant.id === "butterfly") {
      drawPixelButterfly(animT, boosted);
    } else if (variant.id === "nap") {
      drawNapBubbles(animT, boosted);
    } else if (variant.id === "scholar") {
      drawTeaSteam(animT, boosted);
    } else if (variant.id === "fishbox") {
      drawDanglingFishToy(animT, boosted);
    }

    // Gentle 8-bit twinkling sparkles
    for (const sp of sparkles) {
      const wave = reducedMotion ? 0.65 : 0.35 + 0.55 * Math.sin(t * 2.8 + sp.phase);
      const size = wave > 0.72 ? 4 : wave > 0.48 ? 3 : 2;
      drawSparklePlus(sp.x, sp.y, size, sp.color, wave);
    }

    // Cute rising pixel heart when user hovers or clicks the cat
    if (!reducedMotion && boosted) {
      const hp = (t * 1.15) % 1;
      drawPixelHeart(76 + Math.sin(t * 4.5) * 6, 78 - hp * 36, "#ff6b9d", 1 - hp * 0.85);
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
    variantId: variant.id,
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
