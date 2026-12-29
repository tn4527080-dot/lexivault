/**
 * Zero-leak lifecycle wrapper around crystal meniscus dashersw/liquid-glass-js.
 * Provides iOS 26 optical presets, global enable/disable toggle, live parameter sliders,
 * and an authentic sunlit-landscape Liquid Glass mockup preview for the Settings hub.
 */

const MAX_ACTIVE_CONTAINERS = 4;

export const DEFAULT_GLASS_PARAMS = Object.freeze({
  enabled: true,
  preset: "crystal",
  edgeIntensity: 0.028,
  rimIntensity: 0.085,
  baseIntensity: 0.015,
  edgeDistance: 0.14,
  rimDistance: 0.65,
  baseDistance: 0.1,
  cornerBoost: 0.028,
  rippleEffect: 0.08,
  blurRadius: 3.2,
  tintOpacity: 0.08,
  bevelWidth: 0.24,
  chromaticAberration: 0.14,
  specularIntensity: 1.0,
  saturation: 1.38,
  warp: false,
});

export const GLASS_PRESETS = Object.freeze({
  crystal: {
    id: "crystal",
    label: "Pha lê",
    params: {
      preset: "crystal",
      bevelWidth: 0.24,
      blurRadius: 3.2,
      tintOpacity: 0.08,
      edgeIntensity: 0.028,
      rimIntensity: 0.085,
      chromaticAberration: 0.14,
      specularIntensity: 1.0,
      saturation: 1.38,
      cornerBoost: 0.028,
      rippleEffect: 0.08,
      warp: false,
    },
  },
  frosted: {
    id: "frosted",
    label: "Mờ sữa",
    params: {
      preset: "frosted",
      bevelWidth: 0.18,
      blurRadius: 8.6,
      tintOpacity: 0.22,
      edgeIntensity: 0.016,
      rimIntensity: 0.055,
      chromaticAberration: 0.05,
      specularIntensity: 0.72,
      saturation: 1.15,
      cornerBoost: 0.018,
      rippleEffect: 0.04,
      warp: false,
    },
  },
  thick: {
    id: "thick",
    label: "Kính dày",
    params: {
      preset: "thick",
      bevelWidth: 0.34,
      blurRadius: 2.2,
      tintOpacity: 0.04,
      edgeIntensity: 0.042,
      rimIntensity: 0.115,
      chromaticAberration: 0.28,
      specularIntensity: 1.25,
      saturation: 1.52,
      cornerBoost: 0.036,
      rippleEffect: 0.12,
      warp: true,
    },
  },
  minimal: {
    id: "minimal",
    label: "Tối giản",
    params: {
      preset: "minimal",
      bevelWidth: 0.12,
      blurRadius: 4.5,
      tintOpacity: 0.12,
      edgeIntensity: 0.008,
      rimIntensity: 0.032,
      chromaticAberration: 0.02,
      specularIntensity: 0.5,
      saturation: 1.08,
      cornerBoost: 0.01,
      rippleEffect: 0.02,
      warp: false,
    },
  },
});

const ROLE_PRESETS = {
  nav: { type: "pill", tintOpacity: 0.08 },
  lens: { type: "pill", tintOpacity: 0.18 },
  toolbar: { type: "rounded", tintOpacity: 0.12 },
  popover: { type: "rounded", tintOpacity: 0.18 },
  modal: { type: "rounded", tintOpacity: 0.22 },
  toast: { type: "pill", tintOpacity: 0.16 },
  card: { type: "rounded", tintOpacity: 0.12 },
};

const instances = new WeakMap();
const activeElements = new Set();

export function isLiquidGlassAvailable() {
  return (
    typeof window !== "undefined" &&
    typeof window.Container === "function" &&
    typeof window.Button === "function"
  );
}

function pruneDisconnected() {
  for (const el of activeElements) {
    if (!el.isConnected) {
      const inst = instances.get(el);
      if (inst) {
        try {
          inst.destroy();
        } catch {
          // Ignore teardown errors.
        }
        instances.delete(el);
      }
      activeElements.delete(el);
    }
  }
}

export function getGlassParams() {
  const cur = (typeof window !== "undefined" && window.glassControls) || {};
  return { ...DEFAULT_GLASS_PARAMS, ...cur };
}

export function setGlassEnabled(enabled) {
  const isOn = Boolean(enabled);
  if (typeof document !== "undefined") {
    document.documentElement.classList.toggle("no-liquid-glass", !isOn);
  }
  return updateGlassParams({ enabled: isOn });
}

export function updateGlassParams(partial = {}) {
  if (typeof window === "undefined") return getGlassParams();
  const next = {
    ...DEFAULT_GLASS_PARAMS,
    ...(window.glassControls || {}),
    ...partial,
  };
  window.glassControls = next;
  if (typeof document !== "undefined") {
    document.documentElement.classList.toggle("no-liquid-glass", next.enabled === false);
  }
  if (typeof window.Container?.updateAllUniforms === "function") {
    window.Container.updateAllUniforms();
  }
  return getGlassParams();
}

export function randomizeGlassParams() {
  const next = {
    preset: "custom",
    bevelWidth: Number((0.12 + Math.random() * 0.24).toFixed(2)),
    edgeIntensity: Number((0.01 + Math.random() * 0.036).toFixed(3)),
    rimIntensity: Number((0.04 + Math.random() * 0.095).toFixed(3)),
    baseIntensity: Number((0.008 + Math.random() * 0.02).toFixed(3)),
    cornerBoost: Number((0.012 + Math.random() * 0.036).toFixed(3)),
    rippleEffect: Number((0.02 + Math.random() * 0.16).toFixed(2)),
    blurRadius: Number((1.4 + Math.random() * 8.2).toFixed(1)),
    tintOpacity: Number((0.02 + Math.random() * 0.28).toFixed(2)),
    chromaticAberration: Number((0.04 + Math.random() * 0.28).toFixed(2)),
    specularIntensity: Number((0.65 + Math.random() * 0.75).toFixed(2)),
    saturation: Number((1.05 + Math.random() * 0.55).toFixed(2)),
    warp: Math.random() < 0.3,
  };
  return updateGlassParams(next);
}

export function refreshGlassSnapshot() {
  if (typeof window !== "undefined" && typeof window.Container?.refreshSnapshot === "function") {
    window.Container.refreshSnapshot();
  }
}

export function applyLiquidGlass(el, preset = "card", overrides = {}) {
  if (!el || !el.isConnected) return null;
  pruneDisconnected();

  el.classList.add("lg-surface");
  const existing = instances.get(el);
  if (existing) {
    try {
      existing.updateSizeFromDOM();
    } catch {
      // Ignore refresh errors.
    }
    return existing;
  }

  if (preset === "lens" || preset === "toast") {
    return null;
  }

  if (!isLiquidGlassAvailable()) return null;
  if (activeElements.size >= MAX_ACTIVE_CONTAINERS) return null;

  const base = ROLE_PRESETS[preset] || ROLE_PRESETS.card;
  try {
    const inst = new window.Container({
      targetElement: el,
      type: overrides.type || base.type,
      tintOpacity: overrides.tintOpacity ?? base.tintOpacity,
      borderRadius: overrides.borderRadius ?? 22,
    });
    instances.set(el, inst);
    activeElements.add(el);
    return inst;
  } catch {
    return null;
  }
}

export function destroyGlass(el) {
  if (!el) return;
  const inst = instances.get(el);
  if (inst) {
    try {
      inst.destroy();
    } catch {
      // Ignore teardown errors.
    }
    instances.delete(el);
  }
  activeElements.delete(el);
  el.classList.remove("lg-active", "lg-webgl-active");
}

export function destroyGlassTree(rootEl) {
  if (rootEl) {
    destroyGlass(rootEl);
    for (const el of [...activeElements]) {
      if (!el.isConnected || rootEl.contains(el)) {
        destroyGlass(el);
      }
    }
  } else {
    pruneDisconnected();
  }
}

export function refreshAllGlass() {
  pruneDisconnected();
  refreshGlassSnapshot();
  for (const el of activeElements) {
    const inst = instances.get(el);
    if (inst) {
      try {
        inst.updateSizeFromDOM();
      } catch {
        // Ignore refresh errors.
      }
    }
  }
}

export function getActiveGlassCount() {
  pruneDisconnected();
  return activeElements.size;
}

/**
 * Paints a vivid sunlit sky, cumulus clouds, rolling green hills & winding river
 * directly onto a canvas so the preview pill refracts rich colors just like iOS 26.
 */
function paintLandscapeBackdrop(canvas, width, height) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Azure sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, height * 0.62);
  sky.addColorStop(0, "#4c95d1");
  sky.addColorStop(0.55, "#83bce4");
  sky.addColorStop(1, "#cfe4f2");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // Soft puffy cumulus clouds along horizon (separate path per puff to avoid winding cutouts)
  const drawCloud = (cx, cy, r, alpha = 0.92) => {
    ctx.save();
    ctx.fillStyle = `rgba(176, 198, 222, ${alpha * 0.32})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.55, r * 1.45, r * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(248, 251, 255, ${alpha})`;
    const puffs = [
      [cx, cy, r],
      [cx - r * 0.78, cy + r * 0.25, r * 0.68],
      [cx + r * 0.8, cy + r * 0.22, r * 0.72],
      [cx + r * 0.32, cy - r * 0.34, r * 0.62],
      [cx - r * 0.36, cy - r * 0.22, r * 0.56],
    ];
    for (const [px, py, pr] of puffs) {
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };
  drawCloud(width * 0.22, height * 0.30, height * 0.13, 0.76);
  drawCloud(width * 0.42, height * 0.20, height * 0.17, 0.88);
  drawCloud(width * 0.67, height * 0.24, height * 0.15, 0.84);
  drawCloud(width * 0.88, height * 0.30, height * 0.13, 0.76);
  drawCloud(width * 0.06, height * 0.34, height * 0.11, 0.72);

  // Far horizon mist strip & river water base
  const water = ctx.createLinearGradient(0, height * 0.52, 0, height);
  water.addColorStop(0, "#cfe6f6");
  water.addColorStop(0.28, "#7eb0d0");
  water.addColorStop(0.68, "#2e5c78");
  water.addColorStop(1, "#132c3d");
  ctx.fillStyle = water;
  ctx.fillRect(0, height * 0.50, width, height * 0.52);

  // Winding sunlit sky reflection down center of river
  ctx.save();
  const riverPath = new Path2D();
  riverPath.moveTo(width * 0.44, height * 0.50);
  riverPath.bezierCurveTo(width * 0.54, height * 0.58, width * 0.30, height * 0.72, width * 0.22, height);
  riverPath.lineTo(width * 0.66, height);
  riverPath.bezierCurveTo(width * 0.58, height * 0.74, width * 0.58, height * 0.58, width * 0.53, height * 0.50);
  riverPath.closePath();
  const refl = ctx.createLinearGradient(0, height * 0.50, 0, height);
  refl.addColorStop(0, "rgba(232, 245, 255, 0.92)");
  refl.addColorStop(0.32, "rgba(170, 210, 236, 0.72)");
  refl.addColorStop(0.7, "rgba(62, 108, 138, 0.5)");
  refl.addColorStop(1, "rgba(18, 42, 60, 0.35)");
  ctx.fillStyle = refl;
  ctx.fill(riverPath);
  ctx.restore();

  // Left rolling lush green meadow bank
  const leftHill = ctx.createLinearGradient(0, height * 0.44, width * 0.48, height);
  leftHill.addColorStop(0, "#75a838");
  leftHill.addColorStop(0.42, "#4f8322");
  leftHill.addColorStop(1, "#264611");
  ctx.fillStyle = leftHill;
  ctx.beginPath();
  ctx.moveTo(0, height * 0.46);
  ctx.bezierCurveTo(width * 0.16, height * 0.43, width * 0.28, height * 0.52, width * 0.46, height * 0.57);
  ctx.bezierCurveTo(width * 0.54, height * 0.60, width * 0.40, height * 0.72, width * 0.24, height * 0.78);
  ctx.bezierCurveTo(width * 0.28, height * 0.88, width * 0.34, height * 0.94, width * 0.30, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();

  // Right rolling lush green meadow bank
  const rightHill = ctx.createLinearGradient(width, height * 0.42, width * 0.56, height);
  rightHill.addColorStop(0, "#6fa233");
  rightHill.addColorStop(0.44, "#47781d");
  rightHill.addColorStop(1, "#1e3a0c");
  ctx.fillStyle = rightHill;
  ctx.beginPath();
  ctx.moveTo(width, height * 0.45);
  ctx.bezierCurveTo(width * 0.80, height * 0.42, width * 0.66, height * 0.50, width * 0.53, height * 0.54);
  ctx.bezierCurveTo(width * 0.48, height * 0.57, width * 0.66, height * 0.68, width * 0.76, height * 0.74);
  ctx.bezierCurveTo(width * 0.66, height * 0.82, width * 0.60, height * 0.92, width * 0.62, height);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();

  // Sunlit highlights & tiny wildflower speckles on meadows
  const hlLeft = ctx.createRadialGradient(width * 0.14, height * 0.52, 4, width * 0.14, height * 0.52, width * 0.28);
  hlLeft.addColorStop(0, "rgba(182, 224, 92, 0.48)");
  hlLeft.addColorStop(1, "rgba(182, 224, 92, 0)");
  ctx.fillStyle = hlLeft;
  ctx.fillRect(0, height * 0.38, width * 0.55, height * 0.5);

  const hlRight = ctx.createRadialGradient(width * 0.84, height * 0.50, 4, width * 0.84, height * 0.50, width * 0.26);
  hlRight.addColorStop(0, "rgba(166, 212, 82, 0.44)");
  hlRight.addColorStop(1, "rgba(166, 212, 82, 0)");
  ctx.fillStyle = hlRight;
  ctx.fillRect(width * 0.45, height * 0.38, width * 0.55, height * 0.5);

  for (let i = 0; i < 42; i++) {
    const onLeft = i % 2 === 0;
    const fx = onLeft ? Math.random() * width * 0.24 : width - Math.random() * width * 0.24;
    const fy = height * (0.58 + Math.random() * 0.36);
    ctx.fillStyle = i % 3 === 0 ? "rgba(255, 224, 232, 0.72)" : "rgba(255, 250, 220, 0.62)";
    ctx.beginPath();
    ctx.arc(fx, fy, 1.3 + Math.random() * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Mounts an authentic crystal-meniscus Liquid Glass pill preview over a sunlit
 * landscape canvas, complete with 4 interactive tabs & smoked-glass active lens.
 */
export function createCrystalMockupPreview(hostEl) {
  if (!hostEl) return { destroy() {}, refresh() {} };

  const stage = document.createElement("div");
  stage.className = "lg-mockup-stage";

  const bgCanvas = document.createElement("canvas");
  bgCanvas.className = "lg-mockup-bg";
  bgCanvas.setAttribute("aria-hidden", "true");
  paintLandscapeBackdrop(bgCanvas, 760, 260);
  stage.appendChild(bgCanvas);

  const pill = document.createElement("div");
  pill.className = "lg-mockup-pill";
  pill.setAttribute("role", "tablist");
  pill.setAttribute("aria-label", "Xem trước kính lỏng");

  const items = [
    {
      id: "decks",
      label: "Bộ từ",
      svg: `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3.2 3 10.6h2.2V20h5.2v-5.6h3.2V20h5.2v-9.4H21L12 3.2z"/></svg>`,
    },
    {
      id: "import",
      label: "Nhập",
      svg: `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="3.5" y="3.5" width="7.2" height="7.2" rx="2"/><rect x="13.3" y="3.5" width="7.2" height="7.2" rx="2"/><rect x="3.5" y="13.3" width="7.2" height="7.2" rx="2"/><rect x="13.3" y="13.3" width="7.2" height="7.2" rx="2"/></svg>`,
    },
    {
      id: "stats",
      label: "Thống kê",
      svg: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><path d="M8.5 15.5a5 5 0 0 1 0-7M15.5 8.5a5 5 0 0 1 0 7M5.5 18.5a9.2 9.2 0 0 1 0-13M18.5 5.5a9.2 9.2 0 0 1 0 13"/></svg>`,
    },
    {
      id: "arcade",
      label: "Giải trí",
      svg: `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="4"/><line x1="6.5" y1="12" x2="10.5" y2="12"/><line x1="8.5" y1="10" x2="8.5" y2="14"/><circle cx="15" cy="13.2" r="1" fill="currentColor" stroke="none"/><circle cx="17.8" cy="10.8" r="1" fill="currentColor" stroke="none"/></svg>`,
    },
  ];

  pill.innerHTML = items
    .map(
      (it, idx) => `
      <button type="button" class="lg-mockup-item ${idx === 0 ? "is-active" : ""}" data-mock-tab="${it.id}" role="tab" aria-selected="${idx === 0 ? "true" : "false"}">
        ${it.svg}
        <span>${it.label}</span>
      </button>`
    )
    .join("");

  pill.querySelectorAll("[data-mock-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      pill.querySelectorAll("[data-mock-tab]").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-selected", String(active));
      });
    });
  });

  stage.appendChild(pill);
  hostEl.innerHTML = "";
  hostEl.appendChild(stage);

  let container = null;
  if (isLiquidGlassAvailable()) {
    try {
      container = new window.Container({
        targetElement: pill,
        type: "pill",
        borderRadius: 48,
        tintOpacity: getGlassParams().tintOpacity,
        customSourceCanvas: bgCanvas,
        sourceContainer: stage,
      });
    } catch {
      container = null;
    }
  }

  const refresh = () => {
    if (container && !container.destroyed) {
      container.updateSizeFromDOM();
      container.updateSourceCanvas(bgCanvas);
    }
  };
  requestAnimationFrame(() => refresh());
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => refresh()) : null;
  ro?.observe(stage);

  return {
    container,
    refresh,
    destroy() {
      ro?.disconnect();
      try {
        container?.destroy();
      } catch {
        // Ignore cleanup errors.
      }
      stage.remove();
    },
  };
}
