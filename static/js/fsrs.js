/**
 * Official FSRS-7 (34-Parameter Dual-Stability) Spaced Repetition Scheduler.
 * Ported directly from open-spaced-repetition/srs-benchmark (models/fsrs_v7.py
 * & models/fsrs_v7_interval_penalty.py — matching fsrs-rs dual-trace model).
 *
 * Key upgrades over FSRS-6:
 * - 34 official parameters (w0..w33) with box clamps & monotonicity constraints
 * - Dual-stability 3-component memory state: (S_long, S_short, D)
 * - 11-parameter blended dual-trace forgetting curve (short-term r1 + D-scaled long-term r2)
 * - Native fractional-day & intraday dynamics without ad-hoc same-day discontinuity
 * - Surprise-weighted lapse difficulty update & fixed 1%/99% mean reversion
 * - Log-space Newton-Raphson iterative interval root-finder + Smart Load-Balancing Fuzzing
 * - Seamless auto-migration for legacy FSRS-4.5/FSRS-6 (19/21-param) weights & cards
 */

export const FSRS_VERSION = 7;

export const FSRS7_DEFAULT_WEIGHTS = Object.freeze([
  // Initial S_long (Again, Hard, Good, Easy): w0..w3
  0.1104, 2.2395, 3.9221, 11.7841,
  // Difficulty (D0 baseline, D0 slope, delta_d step): w4..w6
  6.1686, 0.6457, 3.6807,
  // Long-term Stability transition block (start = 7): w7..w14
  1.9795, 0.0, 1.3826, 0.7024, 0.5999, 0.8146, 0.6398, 1.0,
  // Short-term Stability transition block (start = 15): w15..w22
  1.3207, 0.6707, 3.8668, 0.4416, 0.0934, 1.8631, 0.6162, 1.0869,
  // 11-Parameter Dual-Trace Forgetting Curve: w23..w33
  0.1567, 0.0801, 0.2421, 0.9464, 0.1433, 0.7145, 0.0, 0.5667, 0.3734, 0.5333, 0.3048,
]);

export const DEFAULT_WEIGHTS = FSRS7_DEFAULT_WEIGHTS;

const CLIP_LO = [
  0.0001, 0.0001, 0.0001, 0.0001,
  1.0, 0.001, 0.1,
  0.0, 0.0, 0.3, 0.01, 0.1, 0.0, 0.0, 1.0,
  0.0, 0.0, 0.5, 0.001, 0.001, 0.0, 0.0, 1.0,
  0.01, 0.01, 0.2, 0.5, 0.01, 0.1, 0.0, 0.1, 0.0, 0.0, 0.0,
];

const CLIP_HI = [
  50.0, 100.0, 100.0, 100.0,
  10.0, 4.0, 4.0,
  4.0, 1.2, 3.0, 1.5, 1.0, 3.5, 1.0, 7.0,
  4.0, 2.0, 6.0, 1.5, 1.0, 5.0, 1.0, 7.0,
  0.25, 0.95, 0.85, 0.99, 1.0, 1.0, 0.9, 1.1, 1.0, 0.6, 0.6,
];

export const FSRS7_BOUNDS = Object.freeze(
  CLIP_LO.map((lo, idx) => Object.freeze([lo, CLIP_HI[idx]]))
);

// Official L2 prior standard deviations (PARAMS_STDDEV from fsrs-rs training.rs)
export const FSRS7_L2_SIGMA = Object.freeze([
  9999.0, 9999.0, 9999.0, 9999.0,
  0.523, 0.2528, 0.4329,
  0.2966, 0.2139, 0.2889, 0.1862, 0.175, 0.3812, 0.3013, 0.9104,
  0.3234, 0.2448, 0.3273, 0.1842, 0.1735, 0.4608, 0.311, 0.864,
  0.0418, 0.2596, 0.0798, 0.0682, 0.1282, 0.1397, 0.1407, 0.1489, 0.2, 0.15, 0.15,
]);

export const S_MIN = 0.0001;
export const S_MAX = 36500.0;
export const D_MIN = 1.0;
export const D_MAX = 10.0;
const MIN_T_DAYS = 1.0 / 86400.0;

export const MS_PER_MIN = 60_000;
export const MS_PER_DAY = 86_400_000;
export const LEARN_AHEAD_MS = 20 * MS_PER_MIN;
export const LEARNING_STEPS_MIN = [1, 10];
export const RELEARNING_STEPS_MIN = [10];

export const RATING = Object.freeze({
  AGAIN: 1,
  HARD: 2,
  GOOD: 3,
  EASY: 4,
});

export const SRS_REVIEW_FORMATS = Object.freeze([
  "flashcard",
  "typing",
  "dictation",
  "quiz",
]);

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export function normalizeSrsFormats(formats) {
  if (!Array.isArray(formats)) return [...SRS_REVIEW_FORMATS];
  const seen = new Set();
  const out = [];
  for (const f of formats) {
    if (SRS_REVIEW_FORMATS.includes(f) && !seen.has(f)) {
      seen.add(f);
      out.push(f);
    }
  }
  return out.length ? out : [...SRS_REVIEW_FORMATS];
}

export function pickSrsCardFormat(card, options = {}) {
  const { enabledFormats, prevFormat = null, turnIndex = 0 } = options;
  if (!card || (card.flashcardSeenCount || 0) < 1) {
    return "flashcard";
  }
  const pool = normalizeSrsFormats(enabledFormats);
  if (pool.length === 1) return pool[0];

  const ordered = ["typing", "dictation", "quiz", "flashcard"].filter((f) =>
    pool.includes(f)
  );
  const candidates =
    ordered.length >= 2 && prevFormat
      ? ordered.filter((f) => f !== prevFormat)
      : ordered;
  const idx = Math.abs(Math.floor(turnIndex + (card.fsrs?.reps || 0))) % candidates.length;
  return candidates[idx];
}

/**
 * Clamp all 34 weights to official FSRS7ParameterClipper bounds and enforce
 * cross-parameter monotonicity: w0 <= w1 <= w2 <= w3 and w25 <= w26.
 * Legacy 19/21-weight arrays auto-upgrade seamlessly to FSRS-7 defaults.
 */
export function normalizeWeights(weights) {
  if (!Array.isArray(weights) || weights.length !== 34) {
    return [...FSRS7_DEFAULT_WEIGHTS];
  }
  const out = weights.map((val, idx) => {
    const n = Number(val);
    const [lo, hi] = FSRS7_BOUNDS[idx];
    if (!Number.isFinite(n)) return FSRS7_DEFAULT_WEIGHTS[idx];
    return clamp(n, lo, hi);
  });
  out[1] = Math.max(out[1], out[0]);
  out[2] = Math.max(out[2], out[1]);
  out[3] = Math.max(out[3], out[2]);
  out[26] = Math.max(out[26], out[25]);
  return out;
}

export function normalizeSteps(steps, fallback = LEARNING_STEPS_MIN) {
  if (!Array.isArray(steps) || !steps.length) return [...fallback];
  const clean = steps
    .map((x) => Number(x))
    .filter((n) => Number.isFinite(n) && n >= 0.5 && n <= 720);
  return clean.length ? clean : [...fallback];
}

export function parseStepsInput(text, fallback = LEARNING_STEPS_MIN) {
  const parts = String(text || "")
    .split(/[,\s;]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n >= 0.5 && n <= 720);
  return parts.length ? parts : [...fallback];
}

export function createInitialFsrs(now = Date.now()) {
  return {
    state: "new",
    stability: 0,
    shortTermStability: 0,
    difficulty: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    reps: 0,
    lapses: 0,
    stepIndex: 0,
    dueAt: now,
    lastReviewAt: null,
  };
}

export function initStability(rating, w = FSRS7_DEFAULT_WEIGHTS) {
  const idx = clamp(Math.round(rating) - 1, 0, 3);
  return clamp(w[idx], S_MIN, S_MAX);
}

export function initShortTermStability(rating, w = FSRS7_DEFAULT_WEIGHTS) {
  return clamp(0.8 * initStability(rating, w), S_MIN, S_MAX);
}

export function initDifficulty(rating, w = FSRS7_DEFAULT_WEIGHTS) {
  const r = clamp(Number(rating) || 3, 1, 4);
  return clamp(w[4] - Math.exp(w[5] * (r - 1)) + 1.0, D_MIN, D_MAX);
}

export function initDualState(rating, w = FSRS7_DEFAULT_WEIGHTS) {
  const stability = initStability(rating, w);
  const shortTermStability = clamp(0.8 * stability, S_MIN, S_MAX);
  const difficulty = initDifficulty(rating, w);
  return { stability, shortTermStability, difficulty };
}

export function resolveDualState(stateOrSLong, extra = {}) {
  if (stateOrSLong && typeof stateOrSLong === "object") {
    const sLong = Number(stateOrSLong.stability) || 0;
    if (sLong <= 0) return { sLong: 0, sShort: 0, d: 5.0 };
    const rawShort = Number(stateOrSLong.shortTermStability);
    const sShort = rawShort > 0 ? clamp(rawShort, S_MIN, S_MAX) : clamp(0.8 * sLong, S_MIN, S_MAX);
    const d = Number(stateOrSLong.difficulty) > 0 ? clamp(Number(stateOrSLong.difficulty), D_MIN, D_MAX) : 5.0;
    return { sLong: clamp(sLong, S_MIN, S_MAX), sShort, d };
  }
  const sLong = Number(stateOrSLong) || 0;
  if (sLong <= 0) return { sLong: 0, sShort: 0, d: 5.0 };
  const sShort =
    Number(extra.shortTermStability) > 0
      ? clamp(Number(extra.shortTermStability), S_MIN, S_MAX)
      : Number(extra.sShort) > 0
        ? clamp(Number(extra.sShort), S_MIN, S_MAX)
        : clamp(0.8 * sLong, S_MIN, S_MAX);
  const d =
    Number(extra.difficulty) > 0
      ? clamp(Number(extra.difficulty), D_MIN, D_MAX)
      : Number(extra.d) > 0
        ? clamp(Number(extra.d), D_MIN, D_MAX)
        : 5.0;
  return { sLong: clamp(sLong, S_MIN, S_MAX), sShort, d };
}

/**
 * Short-term recall component r1 driven by S_short (decay S-modulated via w[33]).
 */
export function shortComponentRecall(elapsedDays, sShort, rawWeights = FSRS7_DEFAULT_WEIGHTS) {
  const w = Array.isArray(rawWeights) && rawWeights.length === 34 ? rawWeights : FSRS7_DEFAULT_WEIGHTS;
  const ss = clamp(Number(sShort) || S_MIN, S_MIN, S_MAX);
  const t = Math.max(0, Number(elapsedDays) || 0);
  const decay1Mag = clamp(w[23] * Math.pow(ss, w[33] - 0.3), 0.01, 0.95);
  const decay1 = -decay1Mag;
  const expArg = Math.min(Math.log(Math.max(w[25], 1e-9)) / decay1, 60.0);
  const factor1 = Math.exp(expArg) - 1.0;
  return Math.pow((t / ss) * factor1 + 1.0, decay1);
}

function rawMixtureRAndDerivative(tDays, sLong, sShort, d, w) {
  const t = Math.max(0, tDays);
  const sl = clamp(sLong, S_MIN, S_MAX);
  const ss = clamp(sShort, S_MIN, S_MAX);
  const dd = clamp(d, D_MIN, D_MAX);

  // Short-term trace r1
  const decay1 = -clamp(w[23] * Math.pow(ss, w[33] - 0.3), 0.01, 0.95);
  const factor1 = Math.exp(Math.min(Math.log(Math.max(w[25], 1e-9)) / decay1, 60.0)) - 1.0;
  const a1 = factor1 / ss;
  const inner1 = Math.max(a1 * t + 1.0, 1e-9);
  const r1 = Math.pow(inner1, decay1);

  // Long-term trace r2 (difficulty acts on horizontal timescale via w[32])
  const decay2 = -clamp(w[24], 0.01, 0.95);
  const factor2 = Math.pow(Math.max(w[26], 1e-9), 1.0 / decay2) - 1.0;
  const dTimescale = Math.exp((dd - 5.0) * (w[32] - 0.3));
  const a2 = (factor2 * dTimescale) / sl;
  const inner2 = Math.max(a2 * t + 1.0, 1e-9);
  const r2 = Math.pow(inner2, decay2);

  // Mixture weights keyed to S_short, S_long, and D
  const weight1 = w[27] * Math.pow(ss, -w[29]);
  const weight2 = w[28] * Math.pow(sl, w[30]) * Math.exp((dd - 5.0) * (w[31] - 0.5));
  const wtSum = Math.max(weight1 + weight2, 1e-9);

  const rawR = clamp((weight1 * r1 + weight2 * r2) / wtSum, 0.0, 1.0);
  const dr1dt = decay1 * Math.pow(inner1, decay1 - 1.0) * a1;
  const dr2dt = decay2 * Math.pow(inner2, decay2 - 1.0) * a2;
  const dRdt = Math.min(0.0, (weight1 * dr1dt + weight2 * dr2dt) / wtSum);

  return { rawR, dRdt, r1, r2 };
}

/**
 * Dual-stability blended forgetting curve R(t, S_long, S_short, D).
 * Accepts either (elapsedDays, card.fsrs, weights) or
 * (elapsedDays, sLong, weights, { shortTermStability, difficulty }).
 */
export function retrievability(
  elapsedDays,
  stateOrSLong,
  rawWeights = FSRS7_DEFAULT_WEIGHTS,
  extra = {}
) {
  const { sLong, sShort, d } = resolveDualState(stateOrSLong, extra);
  if (sLong <= 0) return 0;
  const w = Array.isArray(rawWeights) && rawWeights.length === 34 ? rawWeights : FSRS7_DEFAULT_WEIGHTS;
  const { rawR } = rawMixtureRAndDerivative(elapsedDays, sLong, sShort, d, w);
  return clamp(rawR * (1.0 - 2e-5) + 1e-5, 0.0, 1.0);
}

/**
 * Unified stability transition block:
 * - startIdx = 7  for S_long (driven by mixed retrievability R)
 * - startIdx = 15 for S_short (driven by short-term component recall r1)
 * Post-lapse stability is D-independent per finished FSRS-7.
 */
export function nextStabilityBlock(lastS, lastD, r, rating, startIdx, rawWeights = FSRS7_DEFAULT_WEIGHTS) {
  const w = Array.isArray(rawWeights) && rawWeights.length === 34 ? rawWeights : FSRS7_DEFAULT_WEIGHTS;
  const s = clamp(Number(lastS) || S_MIN, S_MIN, S_MAX);
  const d = clamp(Number(lastD) || 5.0, D_MIN, D_MAX);
  const ret = clamp(Number(r) || 0, 0.0, 1.0);

  const hardPenalty = rating === RATING.HARD ? w[startIdx + 6] : 1.0;
  const easyBonus = rating === RATING.EASY ? w[startIdx + 7] : 1.0;

  const newSFail =
    w[startIdx + 3] *
    (Math.pow(s + 1.0, w[startIdx + 4]) - 1.0) *
    Math.exp((1.0 - ret) * w[startIdx + 5]);
  const pls = Math.min(s, newSFail);

  if (rating === RATING.AGAIN) {
    return clamp(pls, S_MIN, S_MAX);
  }

  const sinc =
    Math.exp(w[startIdx] - 1.5) *
      (11.0 - d) *
      Math.pow(s, -w[startIdx + 1]) *
      (Math.exp((1.0 - ret) * w[startIdx + 2]) - 1.0) *
      hardPenalty *
      easyBonus +
    1.0;
  return clamp(Math.max(pls, s * sinc), S_MIN, S_MAX);
}

/**
 * FSRS-7 surprise-weighted difficulty update:
 * - On a lapse (rating === 1), delta_d scales by (retention + 0.1)
 * - Linear damping prevents ease hell
 * - Fixed 1% / 99% mean reversion toward D0(Easy)
 */
export function nextDifficulty(lastD, rating, retention = 0.9, rawWeights = FSRS7_DEFAULT_WEIGHTS) {
  const w = Array.isArray(rawWeights) && rawWeights.length === 34 ? rawWeights : FSRS7_DEFAULT_WEIGHTS;
  const d = clamp(Number(lastD) || 5.0, D_MIN, D_MAX);
  const ret = clamp(Number(retention) || 0.9, 0.0, 1.0);

  let deltaD = -w[6] * (rating - 3);
  if (rating === RATING.AGAIN) {
    deltaD *= ret + 0.1;
  }
  const damped = d + deltaD * ((10.0 - d) / 9.0);
  const d0Easy = initDifficulty(RATING.EASY, w);
  const reverted = 0.01 * d0Easy + 0.99 * damped;
  return clamp(reverted, D_MIN, D_MAX);
}

/**
 * One exact dual-stability recurrence step: (S_long, S_short, D) -> next (S_long, S_short, D).
 */
export function stepDualState(prevFsrs, elapsedDays, rating, rawWeights = FSRS7_DEFAULT_WEIGHTS) {
  const w = Array.isArray(rawWeights) && rawWeights.length === 34 ? rawWeights : FSRS7_DEFAULT_WEIGHTS;
  const { sLong, sShort, d } = resolveDualState(prevFsrs);
  if (sLong <= 0) {
    return initDualState(rating, w);
  }
  const t = Math.max(0, Number(elapsedDays) || 0);
  const R = retrievability(t, { stability: sLong, shortTermStability: sShort, difficulty: d }, w);
  const r1 = shortComponentRecall(t, sShort, w);

  const nextSLong = nextStabilityBlock(sLong, d, R, rating, 7, w);
  let nextSShort = nextStabilityBlock(sShort, d, r1, rating, 15, w);
  if (rating === RATING.AGAIN) {
    nextSShort = Math.min(nextSShort, 0.8 * nextSLong);
  }
  const nextD = nextDifficulty(d, rating, R, w);

  return {
    stability: clamp(nextSLong, S_MIN, S_MAX),
    shortTermStability: clamp(nextSShort, S_MIN, S_MAX),
    difficulty: clamp(nextD, D_MIN, D_MAX),
    retrievability: R,
  };
}

/**
 * Exact iterative Newton-Raphson solver in log(t) space inverting the FSRS-7
 * dual-trace forgetting curve: solves R(t*, S_long, S_short, D) = desiredRetention.
 */
export function solveExactIntervalDays(
  stateOrSLong,
  desiredRetention = 0.9,
  rawWeights = FSRS7_DEFAULT_WEIGHTS,
  maxInterval = S_MAX,
  nNewton = 10,
  extra = {}
) {
  const w = Array.isArray(rawWeights) && rawWeights.length === 34 ? rawWeights : FSRS7_DEFAULT_WEIGHTS;
  const { sLong, sShort, d } = resolveDualState(stateOrSLong, extra);
  const cap = clamp(Number(maxInterval) || S_MAX, MIN_T_DAYS, S_MAX);
  if (sLong <= 0) return 1.0;

  const target = clamp(Number(desiredRetention) || 0.9, 0.7, 0.99);
  const loU = Math.log(MIN_T_DAYS);
  const hiU = Math.log(cap);

  if (rawMixtureRAndDerivative(MIN_T_DAYS, sLong, sShort, d, w).rawR <= target) {
    return MIN_T_DAYS;
  }
  if (rawMixtureRAndDerivative(cap, sLong, sShort, d, w).rawR >= target) {
    return cap;
  }

  let u = clamp(Math.log(Math.max(sLong, MIN_T_DAYS)), loU, hiU);
  for (let i = 0; i < nNewton; i++) {
    const t = clamp(Math.exp(u), MIN_T_DAYS, cap);
    const { rawR, dRdt } = rawMixtureRAndDerivative(t, sLong, sShort, d, w);
    const residual = rawR - target;
    if (Math.abs(residual) < 1e-8) break;
    const dfdu = Math.min(dRdt * t, -1e-12);
    u = clamp(u - residual / dfdu, loU, hiU);
  }
  return clamp(Math.exp(u), MIN_T_DAYS, cap);
}

export function nextIntervalDays(
  stateOrSLong,
  desiredRetention = 0.9,
  weights = FSRS7_DEFAULT_WEIGHTS,
  maxInterval = S_MAX,
  extra = {}
) {
  const cap = Math.max(1, Math.round(maxInterval || S_MAX));
  const exactDays = solveExactIntervalDays(stateOrSLong, desiredRetention, weights, cap, 10, extra);
  return clamp(Math.round(exactDays), 1, cap);
}

export function startOfLocalDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function nextLocalMidnight(now = Date.now()) {
  const d = new Date(now);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

export function isCardSuspended(card) {
  return Boolean(card && card.suspended);
}

export function isCardBuried(card, now = Date.now()) {
  return Boolean(card && card.buriedUntil && card.buriedUntil > now);
}

export function getFuzzRange(intervalDays, maxInterval = S_MAX) {
  const ivl = Math.max(1, Math.round(intervalDays));
  const cap = Math.max(1, Math.round(maxInterval || S_MAX));
  if (ivl < 2.5) return [Math.min(ivl, cap), Math.min(ivl, cap)];
  let delta;
  if (ivl < 7) delta = Math.max(1, Math.round(ivl * 0.15));
  else if (ivl < 20) delta = Math.max(1, Math.round(ivl * 0.10));
  else delta = Math.max(1, Math.round(ivl * 0.05));
  const minIvl = clamp(ivl - delta, 2, cap);
  const maxIvl = clamp(ivl + delta, minIvl, cap);
  return [minIvl, maxIvl];
}

export function buildDueCountsByDay(cards, now = Date.now()) {
  const map = new Map();
  for (const card of cards || []) {
    if (!card || card.deletedAt || card.suspended) continue;
    const f = card.fsrs;
    if (!f || f.state !== "review" || !f.dueAt) continue;
    const dayKey = startOfLocalDay(f.dueAt);
    if (dayKey >= startOfLocalDay(now)) {
      map.set(dayKey, (map.get(dayKey) || 0) + 1);
    }
  }
  return map;
}

/**
 * Smart Load-Balancing Fuzzing:
 * Chooses the day within Anki's fuzz band with the fewest due cards,
 * flattening workload spikes across the 30-day calendar.
 */
export function applyLoadBalancedFuzz(
  intervalDays,
  now = Date.now(),
  dueCountsByDay = null,
  maxInterval = S_MAX,
  minBound = 1,
  maxBound = Infinity,
  rng = Math.random
) {
  const [rawLo, rawHi] = getFuzzRange(intervalDays, maxInterval);
  const lo = Math.max(minBound, rawLo);
  const hi = Math.min(maxBound, rawHi);
  if (hi <= lo) return clamp(Math.round(intervalDays), minBound, Math.min(maxBound, maxInterval));

  if (dueCountsByDay && typeof dueCountsByDay.get === "function") {
    let bestLoad = Infinity;
    let bestDays = [];
    for (let d = lo; d <= hi; d++) {
      const dayKey = startOfLocalDay(now + d * MS_PER_DAY);
      const load = dueCountsByDay.get(dayKey) || 0;
      if (load < bestLoad) {
        bestLoad = load;
        bestDays = [d];
      } else if (load === bestLoad) {
        bestDays.push(d);
      }
    }
    if (bestDays.length === 1) return bestDays[0];
    bestDays.sort((a, b) => Math.abs(a - intervalDays) - Math.abs(b - intervalDays));
    const topPool = bestDays.slice(0, Math.min(3, bestDays.length));
    return topPool[Math.floor(rng() * topPool.length)];
  }

  return lo + Math.floor(rng() * (hi - lo + 1));
}

export function formatInterval(fsrs, now = Date.now()) {
  if (fsrs.state === "learning" || fsrs.state === "relearning") {
    const mins = Math.max(1, Math.round((fsrs.dueAt - now) / MS_PER_MIN));
    if (mins <= 1) return "<1 phút";
    if (mins < 60) return `${mins} phút`;
    const hours = Math.round(mins / 60);
    return `${hours} giờ`;
  }
  const days = Math.max(1, fsrs.scheduledDays || Math.round((fsrs.dueAt - now) / MS_PER_DAY));
  if (days < 30) return `${days} ngày`;
  if (days < 365) {
    const months = days / 30;
    return `${Number.isInteger(months) ? months : months.toFixed(1)} tháng`;
  }
  const years = days / 365;
  return `${Number.isInteger(years) ? years : years.toFixed(1)} năm`;
}

export function scheduleCard(
  card,
  rating,
  now = Date.now(),
  desiredRetention = 0.9,
  mode = "flashcard",
  opts = {}
) {
  const w = normalizeWeights(opts.weights);
  const learningSteps = normalizeSteps(opts.learningSteps, LEARNING_STEPS_MIN);
  const relearningSteps = normalizeSteps(opts.relearningSteps, RELEARNING_STEPS_MIN);
  const maxInterval = Math.max(1, Math.round(opts.maxInterval || S_MAX));
  const enableFuzz = Boolean(opts.enableFuzz);
  const dueCountsByDay = opts.dueCountsByDay || null;
  const rng = opts.rng || Math.random;

  const prev = { ...createInitialFsrs(now), ...(card.fsrs || {}) };
  if ((prev.stability || 0) > 0 && !(prev.shortTermStability > 0)) {
    prev.shortTermStability = clamp(0.8 * prev.stability, S_MIN, S_MAX);
  }
  const f = { ...prev };
  const r = clamp(desiredRetention, 0.7, 0.98);
  const elapsedDays =
    prev.lastReviewAt != null ? Math.max(0, (now - prev.lastReviewAt) / MS_PER_DAY) : 0;

  f.elapsedDays = elapsedDays;
  f.lastReviewAt = now;
  f.reps = (prev.reps || 0) + 1;

  const hardStepMin =
    learningSteps.length >= 2
      ? Math.round((learningSteps[0] + learningSteps[1]) / 2)
      : Math.max(2, Math.round(learningSteps[0] * 1.5));

  if (prev.state === "new") {
    const init = initDualState(rating, w);
    f.stability = init.stability;
    f.shortTermStability = init.shortTermStability;
    f.difficulty = init.difficulty;

    if (rating === RATING.AGAIN) {
      f.state = "learning";
      f.stepIndex = 0;
      f.scheduledDays = 0;
      f.dueAt = now + learningSteps[0] * MS_PER_MIN;
    } else if (rating === RATING.HARD) {
      f.state = "learning";
      f.stepIndex = 0;
      f.scheduledDays = 0;
      f.dueAt = now + hardStepMin * MS_PER_MIN;
    } else if (rating === RATING.GOOD) {
      if (learningSteps.length > 1) {
        f.state = "learning";
        f.stepIndex = 1;
        f.scheduledDays = 0;
        f.dueAt = now + learningSteps[1] * MS_PER_MIN;
      } else {
        f.state = "review";
        f.stepIndex = 0;
        let days = nextIntervalDays(f, r, w, maxInterval);
        if (enableFuzz) days = applyLoadBalancedFuzz(days, now, dueCountsByDay, maxInterval, 1, maxInterval, rng);
        f.scheduledDays = days;
        f.dueAt = now + days * MS_PER_DAY;
      }
    } else {
      f.state = "review";
      f.stepIndex = 0;
      let days = Math.max(4, nextIntervalDays(f, r, w, maxInterval));
      days = Math.min(days, maxInterval);
      if (enableFuzz) days = applyLoadBalancedFuzz(days, now, dueCountsByDay, maxInterval, 4, maxInterval, rng);
      f.scheduledDays = days;
      f.dueAt = now + days * MS_PER_DAY;
    }
  } else if (prev.state === "learning") {
    const nextSt = stepDualState(prev, elapsedDays, rating, w);
    f.stability = nextSt.stability;
    f.shortTermStability = nextSt.shortTermStability;
    f.difficulty = nextSt.difficulty;

    if (rating === RATING.AGAIN) {
      f.state = "learning";
      f.stepIndex = 0;
      f.scheduledDays = 0;
      f.dueAt = now + learningSteps[0] * MS_PER_MIN;
    } else if (rating === RATING.HARD) {
      const curIdx = Math.min(prev.stepIndex || 0, learningSteps.length - 1);
      const stepMin = curIdx === 0 ? hardStepMin : learningSteps[curIdx];
      f.state = "learning";
      f.stepIndex = curIdx;
      f.scheduledDays = 0;
      f.dueAt = now + stepMin * MS_PER_MIN;
    } else if (rating === RATING.GOOD) {
      const nextIdx = (prev.stepIndex || 0) + 1;
      if (nextIdx < learningSteps.length) {
        f.state = "learning";
        f.stepIndex = nextIdx;
        f.scheduledDays = 0;
        f.dueAt = now + learningSteps[nextIdx] * MS_PER_MIN;
      } else {
        f.state = "review";
        f.stepIndex = 0;
        let days = nextIntervalDays(f, r, w, maxInterval);
        if (enableFuzz) days = applyLoadBalancedFuzz(days, now, dueCountsByDay, maxInterval, 1, maxInterval, rng);
        f.scheduledDays = days;
        f.dueAt = now + days * MS_PER_DAY;
      }
    } else {
      f.state = "review";
      f.stepIndex = 0;
      let days = Math.max(4, nextIntervalDays(f, r, w, maxInterval));
      days = Math.min(days, maxInterval);
      if (enableFuzz) days = applyLoadBalancedFuzz(days, now, dueCountsByDay, maxInterval, 4, maxInterval, rng);
      f.scheduledDays = days;
      f.dueAt = now + days * MS_PER_DAY;
    }
  } else if (prev.state === "relearning") {
    const nextSt = stepDualState(prev, elapsedDays, rating, w);
    f.stability = nextSt.stability;
    f.shortTermStability = nextSt.shortTermStability;
    f.difficulty = nextSt.difficulty;

    if (rating === RATING.AGAIN) {
      f.state = "relearning";
      f.stepIndex = 0;
      f.scheduledDays = 0;
      f.dueAt = now + relearningSteps[0] * MS_PER_MIN;
    } else if (rating === RATING.HARD) {
      const stepMin = Math.max(relearningSteps[0], Math.round(relearningSteps[0] * 1.5));
      f.state = "relearning";
      f.stepIndex = prev.stepIndex || 0;
      f.scheduledDays = 0;
      f.dueAt = now + stepMin * MS_PER_MIN;
    } else if (rating === RATING.GOOD) {
      const nextIdx = (prev.stepIndex || 0) + 1;
      if (nextIdx < relearningSteps.length) {
        f.state = "relearning";
        f.stepIndex = nextIdx;
        f.scheduledDays = 0;
        f.dueAt = now + relearningSteps[nextIdx] * MS_PER_MIN;
      } else {
        f.state = "review";
        f.stepIndex = 0;
        let days = nextIntervalDays(f, r, w, maxInterval);
        if (enableFuzz) days = applyLoadBalancedFuzz(days, now, dueCountsByDay, maxInterval, 1, maxInterval, rng);
        f.scheduledDays = days;
        f.dueAt = now + days * MS_PER_DAY;
      }
    } else {
      const goodDays = nextIntervalDays(f, r, w, maxInterval);
      f.state = "review";
      f.stepIndex = 0;
      const boosted = { ...f, stability: clamp(f.stability * 1.25, S_MIN, S_MAX) };
      let days = Math.min(maxInterval, Math.max(goodDays + 1, nextIntervalDays(boosted, r, w, maxInterval)));
      if (enableFuzz) {
        days = applyLoadBalancedFuzz(days, now, dueCountsByDay, maxInterval, Math.min(maxInterval, goodDays + 1), maxInterval, rng);
      }
      f.scheduledDays = days;
      f.dueAt = now + days * MS_PER_DAY;
    }
  } else {
    // Review state: exact FSRS-7 dual-stability recurrence (native fractional delta_t)
    if (rating === RATING.AGAIN) {
      const lapseSt = stepDualState(prev, elapsedDays, RATING.AGAIN, w);
      f.lapses = (prev.lapses || 0) + 1;
      f.stability = lapseSt.stability;
      f.shortTermStability = lapseSt.shortTermStability;
      f.difficulty = lapseSt.difficulty;
      f.state = "relearning";
      f.stepIndex = 0;
      f.scheduledDays = 0;
      f.dueAt = now + relearningSteps[0] * MS_PER_MIN;
    } else {
      const stHard = stepDualState(prev, elapsedDays, RATING.HARD, w);
      const stGood = stepDualState(prev, elapsedDays, RATING.GOOD, w);
      const stEasy = stepDualState(prev, elapsedDays, RATING.EASY, w);

      const rawHard = nextIntervalDays(stHard, r, w, maxInterval);
      const rawGood = Math.min(maxInterval, Math.max(rawHard + 1, nextIntervalDays(stGood, r, w, maxInterval)));
      const rawEasy = Math.min(maxInterval, Math.max(rawGood + 1, nextIntervalDays(stEasy, r, w, maxInterval)));

      f.state = "review";
      f.stepIndex = 0;
      if (rating === RATING.HARD) {
        f.stability = stHard.stability;
        f.shortTermStability = stHard.shortTermStability;
        f.difficulty = stHard.difficulty;
        f.scheduledDays = enableFuzz
          ? applyLoadBalancedFuzz(rawHard, now, dueCountsByDay, maxInterval, 1, Math.max(1, rawGood - 1), rng)
          : rawHard;
      } else if (rating === RATING.GOOD) {
        f.stability = stGood.stability;
        f.shortTermStability = stGood.shortTermStability;
        f.difficulty = stGood.difficulty;
        f.scheduledDays = enableFuzz
          ? applyLoadBalancedFuzz(rawGood, now, dueCountsByDay, maxInterval, Math.min(maxInterval, rawHard + 1), Math.max(rawGood, rawEasy - 1), rng)
          : rawGood;
      } else {
        f.stability = stEasy.stability;
        f.shortTermStability = stEasy.shortTermStability;
        f.difficulty = stEasy.difficulty;
        f.scheduledDays = enableFuzz
          ? applyLoadBalancedFuzz(rawEasy, now, dueCountsByDay, maxInterval, Math.min(maxInterval, rawGood + 1), maxInterval, rng)
          : rawEasy;
      }
      f.dueAt = now + f.scheduledDays * MS_PER_DAY;
    }
  }

  const nextSeen =
    mode === "flashcard"
      ? (card.flashcardSeenCount || 0) + 1
      : card.flashcardSeenCount || 0;

  return {
    ...card,
    flashcardSeenCount: nextSeen,
    buriedUntil: null,
    fsrs: f,
    updatedAt: now,
  };
}

export function previewRatings(
  card,
  now = Date.now(),
  desiredRetention = 0.9,
  mode = "flashcard",
  opts = {}
) {
  const previewOpts = { ...opts, enableFuzz: false };
  const out = {};
  for (const rating of [RATING.AGAIN, RATING.HARD, RATING.GOOD, RATING.EASY]) {
    const nextCard = scheduleCard(card, rating, now, desiredRetention, mode, previewOpts);
    out[rating] = {
      card: nextCard,
      label: formatInterval(nextCard.fsrs, now),
    };
  }
  return out;
}

export function getDeckProgress(cards, now = Date.now(), weights = FSRS7_DEFAULT_WEIGHTS) {
  const nonDeleted = (cards || []).filter((c) => !c.deletedAt);
  const suspendedCount = nonDeleted.filter((c) => isCardSuspended(c)).length;
  const active = nonDeleted.filter((c) => !isCardSuspended(c));
  const buriedCount = active.filter((c) => isCardBuried(c, now)).length;
  const total = active.length;

  let seenOnce = 0;
  let newCount = 0;
  let learningCount = 0;
  let dueReviewCount = 0;
  let masteredCount = 0;
  let retSum = 0;
  let retCount = 0;
  let stabSum = 0;
  let stabCount = 0;
  let shortStabSum = 0;
  let shortStabCount = 0;
  let diffSum = 0;
  let diffCount = 0;

  for (const card of active) {
    if ((card.flashcardSeenCount || 0) >= 1) seenOnce += 1;
    const f = card.fsrs || createInitialFsrs(now);
    if ((f.stability || 0) > 0) {
      stabSum += f.stability;
      stabCount += 1;
      const ss = f.shortTermStability > 0 ? f.shortTermStability : 0.8 * f.stability;
      shortStabSum += ss;
      shortStabCount += 1;
    }
    if ((f.difficulty || 0) > 0) {
      diffSum += f.difficulty;
      diffCount += 1;
    }
    if (f.state === "review") {
      if ((f.stability || 0) >= 21) masteredCount += 1;
      const elapsed = f.lastReviewAt != null ? Math.max(0, (now - f.lastReviewAt) / MS_PER_DAY) : 0;
      retSum += retrievability(elapsed, f, weights);
      retCount += 1;
    }

    if (isCardBuried(card, now)) continue;
    if (f.state === "new") {
      newCount += 1;
    } else if (f.state === "learning" || f.state === "relearning") {
      if (f.dueAt <= now + LEARN_AHEAD_MS) learningCount += 1;
    } else if (f.state === "review") {
      if (f.dueAt <= now) dueReviewCount += 1;
    }
  }

  return {
    total,
    seenOnce,
    isTypingUnlocked: total > 0 && seenOnce === total,
    newCount,
    learningCount,
    dueReviewCount,
    dueTotal: newCount + learningCount + dueReviewCount,
    masteredCount,
    suspendedCount,
    buriedCount,
    avgRetrievability: retCount > 0 ? retSum / retCount : 0,
    avgStability: stabCount > 0 ? stabSum / stabCount : 0,
    avgShortStability: shortStabCount > 0 ? shortStabSum / shortStabCount : 0,
    avgDifficulty: diffCount > 0 ? diffSum / diffCount : 0,
  };
}

export function buildStudyQueue(cards, mode = "flashcard", options = {}) {
  const now = options.now ?? Date.now();
  const dailyNewLimit = options.dailyNewLimit ?? 30;
  const practiceAll = Boolean(options.practiceAll);
  const weights = normalizeWeights(options.weights);

  const active = (cards || []).filter((c) => !c.deletedAt && !isCardSuspended(c));
  const progress = getDeckProgress(cards, now, weights);

  if (mode === "typing" && !progress.isTypingUnlocked) {
    throw new Error(
      `Cần hoàn thành 1 lượt Flashcard của bộ từ này (${progress.seenOnce}/${progress.total}) trước khi mở khóa Điền từ Tiếng Anh.`
    );
  }

  const studyable = active.filter((c) => !isCardBuried(c, now));

  if (practiceAll) {
    return [...studyable].sort((a, b) => {
      const fa = a.fsrs || createInitialFsrs(now);
      const fb = b.fsrs || createInitialFsrs(now);
      const ra =
        fa.state === "new"
          ? -1
          : retrievability(fa.lastReviewAt ? (now - fa.lastReviewAt) / MS_PER_DAY : 0, fa, weights);
      const rb =
        fb.state === "new"
          ? -1
          : retrievability(fb.lastReviewAt ? (now - fb.lastReviewAt) / MS_PER_DAY : 0, fb, weights);
      if (Math.abs(ra - rb) > 0.001) return ra - rb;
      return (fa.stability || 0) - (fb.stability || 0);
    });
  }

  const learningDue = [];
  const reviewDue = [];
  const unseenFirstPass = [];
  const newDue = [];

  for (const card of studyable) {
    const f = card.fsrs || createInitialFsrs(now);
    const unseen = (card.flashcardSeenCount || 0) === 0;
    if (f.state === "learning" || f.state === "relearning") {
      if (f.dueAt <= now + LEARN_AHEAD_MS) learningDue.push(card);
    } else if (f.state === "review") {
      if (f.dueAt <= now) reviewDue.push(card);
    } else if (mode === "flashcard" && unseen) {
      unseenFirstPass.push(card);
    } else {
      newDue.push(card);
    }
  }

  learningDue.sort((a, b) => (a.fsrs?.dueAt || 0) - (b.fsrs?.dueAt || 0));
  reviewDue.sort((a, b) => (a.fsrs?.dueAt || 0) - (b.fsrs?.dueAt || 0));

  const selectedNew =
    mode === "flashcard" && !progress.isTypingUnlocked
      ? unseenFirstPass
      : [...unseenFirstPass, ...newDue].slice(0, dailyNewLimit);

  return [...learningDue, ...reviewDue, ...selectedNew];
}
