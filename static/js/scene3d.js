/**
 * Offline-ready Ambient 3D Spatial Canvas + Interactive Pointer-Tracked 3D Tilt.
 * Zero external dependencies, theme-aware, DPR capped at 2, pauses when hidden
 * or when prefers-reduced-motion is enabled.
 */

let ambientCleanup = null;
let paletteRefreshFn = null;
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
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function isDarkTheme() {
  const cs = getComputedStyle(document.documentElement).colorScheme || "";
  if (cs.includes("dark")) return true;
  const theme = document.documentElement.dataset.theme || "";
  return theme === "midnight" || theme === "obsidian";
}

function rotatePoint(p, rx, ry, rz) {
  let { x, y, z } = p;
  // Rotate X
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  let y1 = y * cx - z * sx;
  let z1 = y * sx + z * cx;
  y = y1;
  z = z1;
  // Rotate Y
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  let x2 = x * cy + z * sy;
  let z2 = -x * sy + z * cy;
  x = x2;
  z = z2;
  // Rotate Z
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const x3 = x * cz - y * sz;
  const y3 = x * sz + y * cz;
  return { x: x3, y: y3, z };
}

function createSlabGeometry(w, h, d) {
  const hw = w / 2;
  const hh = h / 2;
  const hd = d / 2;
  const verts = [
    { x: -hw, y: -hh, z: -hd },
    { x: hw, y: -hh, z: -hd },
    { x: hw, y: hh, z: -hd },
    { x: -hw, y: hh, z: -hd },
    { x: -hw, y: -hh, z: hd },
    { x: hw, y: -hh, z: hd },
    { x: hw, y: hh, z: hd },
    { x: -hw, y: hh, z: hd },
  ];
  // 6 quads ordered counter-clockwise facing outward
  const faces = [
    [4, 5, 6, 7], // front
    [1, 0, 3, 2], // back
    [5, 1, 2, 6], // right
    [0, 4, 7, 3], // left
    [0, 1, 5, 4], // top
    [7, 6, 2, 3], // bottom
  ];
  return { verts, faces };
}

function createRingPoints(radius, segments = 24) {
  const pts = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius, z: 0 });
  }
  return pts;
}

export function refreshAmbientTheme() {
  if (typeof paletteRefreshFn === "function") paletteRefreshFn();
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
  let active = true;
  let targetPx = 0;
  let targetPy = 0;
  let smoothPx = 0;
  let smoothPy = 0;

  let palette = {
    accent: [26, 86, 148],
    card: [255, 255, 255],
    border: [180, 198, 220],
    dark: false,
  };

  const readPalette = () => {
    const cs = getComputedStyle(document.documentElement);
    palette = {
      accent: parseCssColor(cs.getPropertyValue("--accent"), [26, 86, 148]),
      card: parseCssColor(cs.getPropertyValue("--card"), [255, 255, 255]),
      border: parseCssColor(cs.getPropertyValue("--border-strong"), [176, 193, 212]),
      dark: isDarkTheme(),
    };
  };
  paletteRefreshFn = () => {
    readPalette();
    if (reducedMotion) renderFrame(0);
  };
  readPalette();

  // 9 spatially distributed floating 3D flashcard slabs & prism rings
  const objects = [
    { kind: "slab", x: -0.44, y: -0.32, z: 320, w: 120, h: 82, d: 10, rx: 0.35, ry: 0.45, rz: -0.18, srx: 0.14, sry: 0.22, srz: 0.05, phase: 0.0, tint: "accent" },
    { kind: "slab", x: 0.43, y: -0.26, z: 420, w: 145, h: 98, d: 12, rx: -0.28, ry: -0.5, rz: 0.22, srx: -0.11, sry: 0.18, srz: -0.04, phase: 1.3, tint: "card" },
    { kind: "slab", x: 0.46, y: 0.28, z: 260, w: 104, h: 72, d: 9, rx: 0.42, ry: -0.22, rz: 0.14, srx: 0.16, sry: -0.19, srz: 0.06, phase: 2.4, tint: "accent" },
    { kind: "slab", x: -0.46, y: 0.30, z: 460, w: 152, h: 102, d: 12, rx: -0.32, ry: 0.36, rz: -0.26, srx: 0.09, sry: -0.16, srz: 0.04, phase: 3.1, tint: "card" },
    { kind: "slab", x: -0.08, y: -0.43, z: 580, w: 96, h: 66, d: 8, rx: 0.55, ry: 0.12, rz: 0.08, srx: 0.12, sry: 0.15, srz: -0.03, phase: 4.5, tint: "accent" },
    { kind: "slab", x: 0.14, y: 0.44, z: 540, w: 112, h: 76, d: 9, rx: -0.45, ry: -0.28, rz: -0.1, srx: -0.1, sry: 0.13, srz: 0.04, phase: 5.2, tint: "card" },
    { kind: "ring", x: 0.36, y: 0.02, z: 520, radius: 74, rx: 1.05, ry: 0.2, rz: 0.1, srx: 0.09, sry: 0.14, srz: 0.08, phase: 0.8 },
    { kind: "ring", x: -0.37, y: 0.04, z: 620, radius: 92, rx: 0.92, ry: -0.35, rz: 0.3, srx: -0.07, sry: 0.11, srz: -0.06, phase: 2.9 },
    { kind: "slab", x: 0.02, y: 0.02, z: 760, w: 170, h: 116, d: 10, rx: 0.2, ry: -0.18, rz: 0.05, srx: 0.05, sry: 0.07, srz: 0.02, phase: 1.9, tint: "card" },
  ].map((obj) => {
    if (obj.kind === "slab") {
      return { ...obj, geom: createSlabGeometry(obj.w, obj.h, obj.d) };
    }
    return { ...obj, ring: createRingPoints(obj.radius, 28) };
  });

  const resize = () => {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (reducedMotion) renderFrame(0);
  };

  const renderFrame = (timeSec) => {
    ctx.clearRect(0, 0, width, height);
    const fov = Math.min(width, height) * 0.9 + 340;
    const cx = width / 2;
    const cy = height / 2;
    const camOffsetX = smoothPx * 38;
    const camOffsetY = smoothPy * 26;

    // Sort far-to-near (painter's algorithm)
    const sorted = objects
      .map((o) => {
        const floatY = Math.sin(timeSec * 0.42 + o.phase) * 14;
        const floatX = Math.cos(timeSec * 0.31 + o.phase) * 9;
        return {
          o,
          wx: o.x * width + floatX - camOffsetX * (420 / o.z),
          wy: o.y * height + floatY - camOffsetY * (420 / o.z),
          wz: o.z,
          rx: o.rx + timeSec * o.srx + smoothPy * 0.22,
          ry: o.ry + timeSec * o.sry + smoothPx * 0.28,
          rz: o.rz + timeSec * o.srz,
        };
      })
      .sort((a, b) => b.wz - a.wz);

    const lightDir = { x: -0.35, y: -0.68, z: 0.64 };

    for (const item of sorted) {
      const { o, wx, wy, wz, rx, ry, rz } = item;
      const depthFade = Math.max(0.28, Math.min(1, 1 - (wz - 220) / 820));

      if (o.kind === "ring") {
        const projected = o.ring.map((p) => {
          const rp = rotatePoint(p, rx, ry, rz);
          const scale = fov / (fov + wz + rp.z);
          return { x: cx + (wx + rp.x) * scale, y: cy + (wy + rp.y) * scale };
        });
        ctx.beginPath();
        projected.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.closePath();
        ctx.strokeStyle = rgba(palette.accent, (palette.dark ? 0.16 : 0.12) * depthFade);
        ctx.lineWidth = 1.6;
        ctx.stroke();
        continue;
      }

      const rotatedVerts = o.geom.verts.map((v) => rotatePoint(v, rx, ry, rz));
      const projVerts = rotatedVerts.map((v) => {
        const scale = fov / (fov + wz + v.z);
        return { x: cx + (wx + v.x) * scale, y: cy + (wy + v.y) * scale, z: wz + v.z };
      });

      const faceList = o.geom.faces.map((idxs) => {
        const v0 = rotatedVerts[idxs[0]];
        const v1 = rotatedVerts[idxs[1]];
        const v2 = rotatedVerts[idxs[2]];
        const e1 = { x: v1.x - v0.x, y: v1.y - v0.y, z: v1.z - v0.z };
        const e2 = { x: v2.x - v0.x, y: v2.y - v0.y, z: v2.z - v0.z };
        const nx = e1.y * e2.z - e1.z * e2.y;
        const ny = e1.z * e2.x - e1.x * e2.z;
        const nz = e1.x * e2.y - e1.y * e2.x;
        const len = Math.hypot(nx, ny, nz) || 1;
        const nnx = nx / len;
        const nny = ny / len;
        const nnz = nz / len;
        const avgZ = (projVerts[idxs[0]].z + projVerts[idxs[1]].z + projVerts[idxs[2]].z + projVerts[idxs[3]].z) / 4;
        const diff = Math.max(0, nnx * lightDir.x + nny * lightDir.y + nnz * lightDir.z);
        return { idxs, avgZ, nz: nnz, diff };
      });

      faceList.sort((a, b) => b.avgZ - a.avgZ);

      for (const f of faceList) {
        if (f.nz <= -0.05) continue;
        const pts = f.idxs.map((i) => projVerts[i]);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
        ctx.closePath();

        const baseColor = o.tint === "accent" ? palette.accent : palette.card;
        const fillAlpha =
          o.tint === "accent"
            ? (palette.dark ? 0.08 + f.diff * 0.09 : 0.065 + f.diff * 0.08) * depthFade
            : (palette.dark ? 0.06 + f.diff * 0.06 : 0.24 + f.diff * 0.22) * depthFade;
        const strokeAlpha = (palette.dark ? 0.16 : 0.22) * depthFade;

        ctx.fillStyle = rgba(baseColor, fillAlpha);
        ctx.fill();
        ctx.strokeStyle = rgba(o.tint === "accent" ? palette.accent : palette.border, strokeAlpha);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  };

  const loop = (tsMs) => {
    if (!active) return;
    if (!document.hidden && !reducedMotion) {
      smoothPx += (targetPx - smoothPx) * 0.06;
      smoothPy += (targetPy - smoothPy) * 0.06;
      renderFrame(tsMs * 0.001);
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
    if (reducedMotion) renderFrame(0);
  };

  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onPointerLeave);
  reduceQuery?.addEventListener?.("change", onMotionChange);

  resize();
  if (reducedMotion) {
    renderFrame(0);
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
      const tiltX = (-ny * 10.5).toFixed(2);
      const tiltY = (nx * 12.5).toFixed(2);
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
