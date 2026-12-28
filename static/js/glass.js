/**
 * Zero-leak lifecycle wrapper around official liquid-glass.js SVG refraction engine.
 * Applies real optical rim bending & chromatic fringe in Chromium, with graceful
 * frosted-blur fallback in Safari/Firefox. Enforces GPU size guard (<= 780px per side)
 * and automatically destroys SVG <filter> nodes when elements leave the DOM.
 */

const PRESETS = {
  nav: { scale: -72, chroma: 5, border: 0.14, mapBlur: 10, blur: 6, saturate: 1.55, fallbackBlur: 18 },
  lens: { scale: -88, chroma: 6, border: 0.16, mapBlur: 8, blur: 4, saturate: 1.65, fallbackBlur: 14 },
  toolbar: { scale: -78, chroma: 5, border: 0.12, mapBlur: 10, blur: 6, saturate: 1.5, fallbackBlur: 16 },
  popover: { scale: -96, chroma: 6, border: 0.08, mapBlur: 12, blur: 8, saturate: 1.55, fallbackBlur: 18 },
  modal: { scale: -74, chroma: 5, border: 0.07, mapBlur: 14, blur: 10, saturate: 1.45, fallbackBlur: 20 },
  toast: { scale: -86, chroma: 6, border: 0.14, mapBlur: 8, blur: 7, saturate: 1.6, fallbackBlur: 16 },
  card: { scale: -58, chroma: 4, border: 0.09, mapBlur: 14, blur: 8, saturate: 1.45, fallbackBlur: 16 },
};

const MAX_REFRACT_SIDE = 780;
const MAX_ACTIVE_FILTERS = 6;
const instances = new WeakMap();
const activeElements = new Set();

export function isLiquidGlassAvailable() {
  return typeof window !== "undefined" && typeof window.liquidGlass === "function";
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

export function applyLiquidGlass(el, preset = "card", overrides = {}) {
  if (!el || !el.isConnected) return null;
  pruneDisconnected();

  el.classList.add("lg-surface");
  const existing = instances.get(el);
  if (existing) {
    try {
      existing.refresh();
    } catch {
      // Ignore refresh errors.
    }
    return existing;
  }

  if (!isLiquidGlassAvailable()) return null;

  // Hard cap simultaneous live SVG displacement filters so GPU framerate stays locked at 60fps
  if (activeElements.size >= MAX_ACTIVE_FILTERS) {
    return null;
  }

  const w = el.offsetWidth || 0;
  const h = el.offsetHeight || 0;
  // Per liquid-glass/SKILL.md: skip heavy SVG displacement filters on huge surfaces (> 780px)
  if (!w || !h || w > MAX_REFRACT_SIDE || h > MAX_REFRACT_SIDE) {
    return null;
  }

  const base = PRESETS[preset] || PRESETS.card;
  const opts = { ...base, ...overrides };
  try {
    const inst = window.liquidGlass(el, opts);
    if (inst) {
      instances.set(el, inst);
      activeElements.add(el);
      if (inst.supported) {
        el.classList.add("lg-active");
      }
      return inst;
    }
  } catch {
    // Keep CSS frosted fallback gracefully.
  }
  return null;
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
  el.classList.remove("lg-active");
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

export function applyGlassToSelector(rootEl, selector, preset = "card", overrides = {}) {
  const scope = rootEl || document;
  const nodes = scope.querySelectorAll(selector);
  for (const node of nodes) {
    if (node.offsetParent !== null || node.getClientRects().length > 0) {
      applyLiquidGlass(node, preset, overrides);
    }
  }
}

export function refreshAllGlass() {
  pruneDisconnected();
  for (const el of activeElements) {
    const inst = instances.get(el);
    if (inst) {
      try {
        inst.refresh();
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
