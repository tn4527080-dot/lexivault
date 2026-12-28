/**
 * Animate UI + Motion Design Physics Engine (zero-dependency ES module).
 * Implements exact Animate UI motion tokens, damped harmonic oscillator spring ODE solver
 * outputting CSS linear() curves, Web Animations API dialog/popover/toast recipes,
 * View Transitions API directional page & circular theme-iris choreography, and
 * Disney follow-through staggering for study cards.
 */

export const EASE = {
  out: "cubic-bezier(0.23, 1, 0.32, 1)",
  soft: "cubic-bezier(0.215, 0.61, 0.355, 1)",
  drawer: "cubic-bezier(0.34, 1.2, 0.64, 1)",
  inOut: "cubic-bezier(0.77, 0, 0.175, 1)",
  away: "cubic-bezier(0.33, 0.17, 0.67, 0.5)",
  leave: "cubic-bezier(0, 0, 0.58, 1)",
  enter: "cubic-bezier(0.25, 0.1, 0.35, 1)",
  resize: "cubic-bezier(0.4, 0, 0.1, 1)",
};

export const SCALE = {
  press: 0.97,
  choice: 0.985,
  tooltip: 0.7,
  popover: 0.8,
  menu: 0.9,
  dialog: 0.84,
  toast: 0.96,
};

export const BLUR = {
  icon: "blur(2px)",
  surface: "blur(4px)",
  panel: "blur(6px)",
};

export const SPRING_SPECS = {
  press: { stiffness: 550, damping: 30, mass: 1 },
  pop: { stiffness: 400, damping: 29, mass: 1 },
  dialog: { stiffness: 150, damping: 25, mass: 1 },
  toast: { stiffness: 280, damping: 24, mass: 1 },
  selection: { stiffness: 300, damping: 30, mass: 1 },
  slide: { stiffness: 300, damping: 35, mass: 1 },
  entrance: { stiffness: 200, damping: 20, mass: 1 },
};

const springCache = new Map();

export function isReducedMotion() {
  return Boolean(
    typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Solve a damped harmonic oscillator x'' = -k*(x - 1) - c*v from x(0)=0, v(0)=0
 * and return { durationMs, easing: "linear(...)" } for CSS / WAAPI springs.
 */
export function solveSpringLinear(stiffness = 300, damping = 30, mass = 1) {
  const key = `${stiffness}:${damping}:${mass}`;
  if (springCache.has(key)) return springCache.get(key);

  const k = Math.max(10, Number(stiffness) || 300);
  const c = Math.max(1, Number(damping) || 30);
  const m = Math.max(0.1, Number(mass) || 1);
  const dt = 1 / 120;
  const maxTime = 1.2;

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
    if (t > 0.08 && Math.abs(1 - x) < 0.002 && Math.abs(v) < 0.005) {
      break;
    }
  }
  raw[raw.length - 1] = 1;

  const targetPoints = 24;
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
    durationMs: Math.max(120, Math.round(t * 1000)),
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
  return { durationMs: 360, easing: EASE.out };
}

export function initMotionTokens() {
  if (typeof document === "undefined") return;
  const rootStyle = document.documentElement.style;
  for (const [name, spec] of Object.entries(SPRING_SPECS)) {
    const solved = canUseLinearEasing()
      ? solveSpringLinear(spec.stiffness, spec.damping, spec.mass)
      : { durationMs: name === "press" ? 180 : 380, easing: EASE.out };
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

/* ==================== MODAL (Animate UI modal.md recipe) ==================== */
export function animateDialogOpen(backdropEl, cardEl) {
  if (!backdropEl || !cardEl) return;
  cancelAnimations(backdropEl);
  cancelAnimations(cardEl);

  const reduce = isReducedMotion();
  const targetBg =
    getComputedStyle(document.documentElement)
      .getPropertyValue("--modal-backdrop-bg")
      .trim() || "rgba(12, 18, 28, 0.50)";

  // Animate backdrop backgroundColor & backdropFilter directly (not opacity!)
  runAnim(
    backdropEl,
    [
      { backgroundColor: "rgba(10, 16, 28, 0)", backdropFilter: "blur(0px)" },
      { backgroundColor: targetBg, backdropFilter: "blur(8px)" },
    ],
    { duration: reduce ? 160 : 380, easing: EASE.soft }
  );

  if (reduce) {
    runAnim(cardEl, [{ opacity: 0 }, { opacity: 1 }], {
      duration: 160,
      easing: EASE.out,
    });
    return;
  }

  const sp = getSpringTiming("dialog");
  runAnim(
    cardEl,
    [
      {
        opacity: 0.01,
        filter: BLUR.surface,
        transform: `perspective(650px) rotateX(-16deg) scale(${SCALE.dialog})`,
      },
      {
        opacity: 1,
        filter: "blur(0px)",
        transform: "perspective(650px) rotateX(0deg) scale(1)",
      },
    ],
    { duration: sp.durationMs, easing: sp.easing }
  );
  // Crisp leading opacity fade ahead of spring tilt (per Animate UI modal.md)
  runAnim(cardEl, [{ opacity: 0 }, { opacity: 1 }], {
    duration: 240,
    easing: EASE.soft,
    composite: "replace",
  });
}

export function animateDialogClose(backdropEl, cardEl) {
  if (!backdropEl || !cardEl) return Promise.resolve();
  cancelAnimations(backdropEl);
  cancelAnimations(cardEl);

  const reduce = isReducedMotion();
  const startBg =
    getComputedStyle(backdropEl).backgroundColor || "rgba(12, 18, 28, 0.50)";

  const backAnim = runAnim(
    backdropEl,
    [
      { backgroundColor: startBg, backdropFilter: "blur(8px)" },
      { backgroundColor: "rgba(10, 16, 28, 0)", backdropFilter: "blur(0px)" },
    ],
    { duration: reduce ? 120 : 210, easing: EASE.soft }
  );

  const cardAnim = reduce
    ? runAnim(cardEl, [{ opacity: 1 }, { opacity: 0 }], {
        duration: 120,
        easing: EASE.out,
      })
    : runAnim(
        cardEl,
        [
          {
            opacity: 1,
            filter: "blur(0px)",
            transform: "perspective(650px) rotateX(0deg) scale(1)",
          },
          {
            opacity: 0,
            filter: BLUR.surface,
            transform: "perspective(650px) rotateX(-12deg) scale(0.88)",
          },
        ],
        { duration: 200, easing: EASE.away }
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

/* ==================== POPOVER (Trigger-anchored spring.pop) ==================== */
export function animatePopoverOpen(popoverEl) {
  if (!popoverEl) return;
  cancelAnimations(popoverEl);
  popoverEl.hidden = false;
  popoverEl.style.transformOrigin = "top right";

  if (isReducedMotion()) {
    runAnim(popoverEl, [{ opacity: 0 }, { opacity: 1 }], {
      duration: 120,
      easing: EASE.out,
    });
    return;
  }

  const sp = getSpringTiming("pop");
  runAnim(
    popoverEl,
    [
      {
        opacity: 0,
        filter: BLUR.surface,
        transform: `translate3d(0, -6px, 0) scale(${SCALE.popover})`,
      },
      {
        opacity: 1,
        filter: "blur(0px)",
        transform: "translate3d(0, 0, 0) scale(1)",
      },
    ],
    { duration: sp.durationMs, easing: sp.easing }
  );
}

export function animatePopoverClose(popoverEl) {
  if (!popoverEl || popoverEl.hidden) return Promise.resolve();
  cancelAnimations(popoverEl);

  const anim = isReducedMotion()
    ? runAnim(popoverEl, [{ opacity: 1 }, { opacity: 0 }], {
        duration: 100,
        easing: EASE.out,
      })
    : runAnim(
        popoverEl,
        [
          {
            opacity: 1,
            filter: "blur(0px)",
            transform: "translate3d(0, 0, 0) scale(1)",
          },
          {
            opacity: 0,
            filter: BLUR.icon,
            transform: `translate3d(0, -4px, 0) scale(${SCALE.menu})`,
          },
        ],
        { duration: 150, easing: EASE.out }
      );

  if (!anim) {
    popoverEl.hidden = true;
    return Promise.resolve();
  }
  return anim.finished.then(
    () => {
      popoverEl.hidden = true;
      cancelAnimations(popoverEl);
    },
    () => {
      popoverEl.hidden = true;
    }
  );
}

/* ==================== TOAST (Animate UI toast.md recipe) ==================== */
export function animateToastEnter(toastEl) {
  if (!toastEl) return;
  if (isReducedMotion()) {
    runAnim(toastEl, [{ opacity: 0 }, { opacity: 1 }], {
      duration: 150,
      easing: EASE.out,
    });
    return;
  }
  const sp = getSpringTiming("toast");
  runAnim(
    toastEl,
    [
      {
        opacity: 0,
        filter: BLUR.surface,
        transform: `translate3d(0, 18px, 0) scale(${SCALE.toast})`,
      },
      {
        opacity: 1,
        filter: "blur(0px)",
        transform: "translate3d(0, 0, 0) scale(1)",
      },
    ],
    { duration: sp.durationMs, easing: sp.easing }
  );
}

export function animateToastExit(toastEl) {
  if (!toastEl) return Promise.resolve();
  cancelAnimations(toastEl);
  const anim = isReducedMotion()
    ? runAnim(toastEl, [{ opacity: 1 }, { opacity: 0 }], {
        duration: 120,
        easing: EASE.out,
      })
    : runAnim(
        toastEl,
        [
          {
            opacity: 1,
            filter: "blur(0px)",
            transform: "translate3d(0, 0, 0) scale(1)",
          },
          {
            opacity: 0,
            filter: BLUR.icon,
            transform: "translate3d(0, 10px, 0) scale(0.95)",
          },
        ],
        { duration: 200, easing: EASE.away }
      );
  if (!anim) return Promise.resolve();
  return anim.finished.then(
    () => {},
    () => {}
  );
}

/* ==================== PAGE VIEW TRANSITIONS (Animate UI route.md) ==================== */
let pageTransitionActive = false;

export function runPageTransition({ direction = "forward", updateDom, nextViewEl }) {
  const canVt =
    typeof document !== "undefined" &&
    typeof document.startViewTransition === "function" &&
    !isReducedMotion() &&
    !pageTransitionActive;

  if (!canVt) {
    updateDom();
    if (nextViewEl && !isReducedMotion()) {
      const dx = direction === "back" ? -28 : direction === "forward" ? 28 : 0;
      const dy = direction === "zoom" ? 18 : 0;
      const startScale = direction === "zoom" ? 0.955 : 0.982;
      runAnim(
        nextViewEl,
        [
          {
            opacity: 0,
            filter: BLUR.panel,
            transform: `perspective(1200px) translate3d(${dx}px, ${dy}px, -24px) scale(${startScale})`,
          },
          {
            opacity: 1,
            filter: "blur(0px)",
            transform: "perspective(1200px) translate3d(0, 0, 0) scale(1)",
          },
        ],
        { duration: 380, easing: EASE.out }
      );
    }
    return;
  }

  pageTransitionActive = true;
  document.documentElement.dataset.pageTransition = direction;

  let vt;
  try {
    vt = document.startViewTransition(() => {
      updateDom();
    });
  } catch {
    delete document.documentElement.dataset.pageTransition;
    pageTransitionActive = false;
    updateDom();
    return;
  }

  vt.finished.finally(() => {
    delete document.documentElement.dataset.pageTransition;
    pageTransitionActive = false;
  });
}

/* ==================== CIRCULAR THEME IRIS TRANSITION ==================== */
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
    vt = document.startViewTransition(() => {
      applyThemeFn();
    });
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
        {
          duration: 560,
          easing: EASE.resize,
          pseudoElement: "::view-transition-new(root)",
        }
      );
    })
    .catch(() => {});

  vt.finished.finally(() => {
    delete document.documentElement.dataset.themeTransition;
  });
}

/* ==================== CARD FOLLOW-THROUGH CHOREOGRAPHY ==================== */
export function animateCardFollowThrough(cardRootEl) {
  if (!cardRootEl || isReducedMotion()) return;
  const parts = cardRootEl.querySelectorAll(
    ".card-front .card-badge-row, .card-front .headword, .card-front .ipa, .card-front .audio-controls, .card-front .flip-hint, .typing-card > *"
  );
  let idx = 0;
  for (const el of parts) {
    if (idx > 5) break;
    runAnim(
      el,
      [
        { opacity: 0.01, filter: "blur(3px)", transform: "translate3d(0, 10px, 0)" },
        { opacity: 1, filter: "blur(0px)", transform: "translate3d(0, 0, 0)" },
      ],
      {
        duration: 320,
        delay: 45 + idx * 28,
        easing: EASE.out,
        fill: "backwards",
      }
    );
    idx += 1;
  }
}
