/**
 * 120 FPS Compositor-Only Motion Engine (Animate UI + Disney Timing Principles).
 * - Animates ONLY transform and opacity (zero filter: blur, zero layout properties).
 * - 120Hz damped harmonic oscillator spring ODE solver -> CSS linear() curves.
 * - Snappy, playful pixel-tactile durations (120ms-280ms) with strict reduced-motion fallback.
 */

export const EASE = {
  out: "cubic-bezier(0.16, 1, 0.3, 1)",
  soft: "cubic-bezier(0.22, 1, 0.36, 1)",
  pop: "cubic-bezier(0.34, 1.56, 0.64, 1)",
  inOut: "cubic-bezier(0.65, 0, 0.35, 1)",
  away: "cubic-bezier(0.7, 0, 0.84, 0)",
  resize: "cubic-bezier(0.4, 0, 0.1, 1)",
};

export const SCALE = {
  press: 0.96,
  choice: 0.98,
  popover: 0.88,
  dialog: 0.9,
  toast: 0.95,
};

export const SPRING_SPECS = {
  press: { stiffness: 620, damping: 32, mass: 1 },
  pop: { stiffness: 460, damping: 26, mass: 1 },
  mascot: { stiffness: 420, damping: 20, mass: 1 },
  dialog: { stiffness: 320, damping: 28, mass: 1 },
  toast: { stiffness: 360, damping: 26, mass: 1 },
  selection: { stiffness: 420, damping: 32, mass: 1 },
};

const springCache = new Map();

export function isReducedMotion() {
  return Boolean(
    typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Solve damped harmonic oscillator at 120Hz step -> CSS linear(...) curve.
 */
export function solveSpringLinear(stiffness = 380, damping = 28, mass = 1) {
  const key = `${stiffness}:${damping}:${mass}`;
  if (springCache.has(key)) return springCache.get(key);

  const k = Math.max(10, Number(stiffness) || 380);
  const c = Math.max(1, Number(damping) || 28);
  const m = Math.max(0.1, Number(mass) || 1);
  const dt = 1 / 120;
  const maxTime = 0.9;

  let x = 0;
  let v = 0;
  let t = 0;
  const raw = [0];

  while (t < maxTime) {
    const accel = (-k * (x - 1) - c * v) / m;
    v += accel * dt;
    x += v * dt;
    t += dt;
    raw.push(x);
    if (t > 0.06 && Math.abs(1 - x) < 0.002 && Math.abs(v) < 0.006) {
      break;
    }
  }
  raw[raw.length - 1] = 1;

  const targetPoints = 22;
  const sampled = [];
  for (let i = 0; i < targetPoints; i++) {
    const idx = Math.min(
      raw.length - 1,
      Math.round((i / (targetPoints - 1)) * (raw.length - 1))
    );
    sampled.push(Number(raw[idx].toFixed(4)));
  }
  sampled[0] = 0;
  sampled[sampled.length - 1] = 1;

  const result = {
    durationMs: Math.max(110, Math.round(t * 1000)),
    easing: `linear(${sampled.join(", ")})`,
  };
  springCache.set(key, result);
  return result;
}

function canUseLinearEasing() {
  return (
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("animation-timing-function", "linear(0, 1)")
  );
}

function getSpringTiming(specName) {
  const spec = SPRING_SPECS[specName] || SPRING_SPECS.pop;
  if (canUseLinearEasing()) {
    return solveSpringLinear(spec.stiffness, spec.damping, spec.mass);
  }
  return { durationMs: 240, easing: EASE.pop };
}

export function initMotionTokens() {
  if (typeof document === "undefined") return;
  const rootStyle = document.documentElement.style;
  for (const [name, spec] of Object.entries(SPRING_SPECS)) {
    const solved = canUseLinearEasing()
      ? solveSpringLinear(spec.stiffness, spec.damping, spec.mass)
      : { durationMs: name === "press" ? 140 : 260, easing: EASE.pop };
    rootStyle.setProperty(`--spring-${name}`, solved.easing);
    rootStyle.setProperty(`--dur-spring-${name}`, `${solved.durationMs}ms`);
  }
}

function cancelAnimations(el) {
  if (!el || typeof el.getAnimations !== "function") return;
  for (const anim of el.getAnimations()) {
    try {
      anim.cancel();
    } catch {
      // Ignore canceled animations.
    }
  }
}

function runAnim(el, keyframes, options) {
  if (!el || typeof el.animate !== "function") return null;
  try {
    return el.animate(keyframes, { fill: "both", ...options });
  } catch {
    return null;
  }
}

export function animateDialogOpen(backdropEl, cardEl) {
  if (!backdropEl || !cardEl) return;
  cancelAnimations(backdropEl);
  cancelAnimations(cardEl);

  const reduce = isReducedMotion();
  runAnim(backdropEl, [{ opacity: 0 }, { opacity: 1 }], {
    duration: reduce ? 100 : 180,
    easing: EASE.out,
  });

  if (reduce) {
    runAnim(cardEl, [{ opacity: 0 }, { opacity: 1 }], { duration: 100, easing: EASE.out });
    return;
  }

  const sp = getSpringTiming("dialog");
  runAnim(
    cardEl,
    [
      { opacity: 0, transform: `translate3d(0, 14px, 0) scale(${SCALE.dialog})` },
      { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
    ],
    { duration: sp.durationMs, easing: sp.easing }
  );
}

export function animateDialogClose(backdropEl, cardEl) {
  if (!backdropEl || !cardEl) return Promise.resolve();
  cancelAnimations(backdropEl);
  cancelAnimations(cardEl);

  const reduce = isReducedMotion();
  const backAnim = runAnim(backdropEl, [{ opacity: 1 }, { opacity: 0 }], {
    duration: reduce ? 90 : 140,
    easing: EASE.away,
  });
  const cardAnim = reduce
    ? runAnim(cardEl, [{ opacity: 1 }, { opacity: 0 }], { duration: 90, easing: EASE.away })
    : runAnim(
        cardEl,
        [
          { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
          { opacity: 0, transform: "translate3d(0, 10px, 0) scale(0.93)" },
        ],
        { duration: 140, easing: EASE.away }
      );

  const waitFor = cardAnim || backAnim;
  if (!waitFor) return Promise.resolve();
  return waitFor.finished.then(
    () => {
      cancelAnimations(backdropEl);
      cancelAnimations(cardEl);
    },
    () => {}
  );
}

export function animateToastEnter(toastEl) {
  if (!toastEl) return;
  if (isReducedMotion()) {
    runAnim(toastEl, [{ opacity: 0 }, { opacity: 1 }], { duration: 110, easing: EASE.out });
    return;
  }
  const sp = getSpringTiming("toast");
  runAnim(
    toastEl,
    [
      { opacity: 0, transform: `translate3d(0, 16px, 0) scale(${SCALE.toast})` },
      { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
    ],
    { duration: sp.durationMs, easing: sp.easing }
  );
}

export function animateToastExit(toastEl) {
  if (!toastEl) return Promise.resolve();
  cancelAnimations(toastEl);
  const anim = isReducedMotion()
    ? runAnim(toastEl, [{ opacity: 1 }, { opacity: 0 }], { duration: 100, easing: EASE.away })
    : runAnim(
        toastEl,
        [
          { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
          { opacity: 0, transform: "translate3d(0, 8px, 0) scale(0.95)" },
        ],
        { duration: 140, easing: EASE.away }
      );
  if (!anim) return Promise.resolve();
  return anim.finished.then(() => {}, () => {});
}

export function animateMascotHop(el) {
  if (!el || isReducedMotion()) return;
  runAnim(
    el,
    [
      { transform: "translate3d(0, 0, 0) scale(1, 1)" },
      { transform: "translate3d(0, 3px, 0) scale(1.1, 0.88)", offset: 0.18 },
      { transform: "translate3d(0, -12px, 0) scale(0.94, 1.09) rotate(-4deg)", offset: 0.52 },
      { transform: "translate3d(0, 2px, 0) scale(1.04, 0.96) rotate(2deg)", offset: 0.8 },
      { transform: "translate3d(0, 0, 0) scale(1, 1) rotate(0deg)" },
    ],
    { duration: 360, easing: EASE.out, fill: "none" }
  );
}

export function runPageTransition({ direction = "forward", updateDom, nextViewEl }) {
  updateDom();
  if (!nextViewEl || isReducedMotion()) return;
  cancelAnimations(nextViewEl);
  const dx = direction === "back" ? -20 : direction === "forward" ? 20 : 0;
  const dy = direction === "zoom" ? 12 : 0;
  runAnim(
    nextViewEl,
    [
      { opacity: 0.01, transform: `translate3d(${dx}px, ${dy}px, 0)` },
      { opacity: 1, transform: "translate3d(0, 0, 0)" },
    ],
    { duration: 210, easing: EASE.out, fill: "none" }
  );
}

export function runThemeIrisTransition(originX, originY, applyThemeFn) {
  const canVt =
    typeof document !== "undefined" &&
    typeof document.startViewTransition === "function" &&
    !isReducedMotion();
  if (!canVt) {
    applyThemeFn();
    return;
  }
  const x = Number.isFinite(originX) ? originX : window.innerWidth / 2;
  const y = Number.isFinite(originY) ? originY : 40;
  const maxR = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );
  document.documentElement.dataset.themeTransition = "iris";
  let vt;
  try {
    vt = document.startViewTransition(() => applyThemeFn());
  } catch {
    delete document.documentElement.dataset.themeTransition;
    applyThemeFn();
    return;
  }
  vt.ready
    .then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${maxR.toFixed(1)}px at ${x}px ${y}px)`,
          ],
        },
        { duration: 360, easing: EASE.out, pseudoElement: "::view-transition-new(root)" }
      );
    })
    .catch(() => {});
  vt.finished.finally(() => {
    delete document.documentElement.dataset.themeTransition;
  });
}

export function animateCardFollowThrough(cardRootEl) {
  if (!cardRootEl || isReducedMotion()) return;
  const parts = cardRootEl.querySelectorAll(
    ".card-front .card-badge-row, .card-front .headword, .card-front .ipa, .card-front .audio-controls, .card-front .flip-hint, .typing-card > *"
  );
  let idx = 0;
  for (const el of parts) {
    if (idx > 4) break;
    runAnim(
      el,
      [
        { opacity: 0.01, transform: "translate3d(0, 8px, 0)" },
        { opacity: 1, transform: "translate3d(0, 0, 0)" },
      ],
      {
        duration: 190,
        delay: 24 + idx * 18,
        easing: EASE.out,
        fill: "backwards",
      }
    );
    idx += 1;
  }
}
