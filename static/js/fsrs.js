/**
 * FSRS-6 (21-parameter) Spaced Repetition Scheduler — Anki 25.x Parity.
 * Features:
 * - Official 21 FSRS-6 parameters including trainable forgetting curve decay (w[20])
 * - Exponential initial difficulty + linear-damped next difficulty (no ease hell)
 * - Short-term same-day stability updates (w[17]..w[19])
 * - Smart Load-Balancing Fuzzing (spreads upcoming reviews evenly across low-load days)
 * - Customizable learning/relearning steps & max interval
 * - Card Bury (skip until tomorrow) and Suspend (exclude until unsuspended)
 */

export const FSRS6_DEFAULT_WEIGHTS = Object.freeze([
  0.212, 1.2931, 2.3065, 8.2956,
  6.4133, 0.8334, 3.0194, 0.001,
  1.8722, 0.1666, 0.796, 1.4835,
  0.0614, 0.2629, 1.6483, 0.6014,
  1.8729, 0.5425, 0.0912, 0.0658,
  0.1542,
]);

export const DEFAULT_WEIGHTS = FSRS6_DEFAULT_WEIGHTS;

export const FSRS6_BOUNDS = Object.freeze([
  [0.01, 100.0], // w0: S0(Again)
  [0.01, 100.0], // w1: S0(Hard)
  [0.01, 100.0], // w2: S0(Good)
  [0.01, 100.0], // w3: S0(Easy)
  [1.0, 10.0],   // w4: D0 baseline
  [0.01, 4.0],   // w5: D0 rating slope
  [0.01, 6.0],   // w6: D step size
  [0.001, 0.75], // w7: D mean reversion
  [0.0, 4.5],    // w8: recall stability factor
  [0.0, 0.8],    // w9: stability decay exponent
  [0.01, 3.5],   // w10: retrievability gain
  [0.01, 5.0],   // w11: forget stability scale
  [0.001, 0.25], // w12: forget difficulty exp
  [0.001, 0.9],  // w13: forget stability exp
  [0.0, 4.0],    // w14: forget retrievability exp
  [0.01, 1.0],   // w15: hard penalty
  [1.0, 6.0],    // w16: easy bonus
  [0.0, 2.0],    // w17: same-day rating slope
  [0.0, 2.0],    // w18: same-day offset
  [0.0, 0.8],    // w19: same-day stability damper
  [0.1, 0.8],    // w20: trainable power-law decay
]);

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

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export function normalizeWeights(weights) {
  if (!Array.isArray(weights) || weights.length !== 21) {
    return [...FSRS6_DEFAULT_WEIGHTS];
  }
  return weights.map((val, idx) => {
    const n = Number(val);
    const [lo, hi] = FSRS6_BOUNDS[idx];
    if (!Number.isFinite(n)) return FSRS6_DEFAULT_WEIGHTS[idx];
    return clamp(n, lo, hi);
  });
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

export function getDecayAndFactor(weights = FSRS6_DEFAULT_WEIGHTS) {
  const w = Array.isArray(weights) && weights.length === 21 ? weights : FSRS6_DEFAULT_WEIGHTS;
  const w20 = clamp(Number(w[20]) || FSRS6_DEFAULT_WEIGHTS[20], 0.1, 0.8);
  const decay = -w20;
  const factor = Math.pow(0.9, 1 / decay) - 1;
  return { decay, factor, w20 };
}

export function createInitialFsrs(now = Date.now()) {
  return {
    state: "new",
    stability: 0,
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

export function retrievability(elapsedDays, stability, weights = FSRS6_DEFAULT_WEIGHTS) {
  if (!stability || stability <= 0) return 0;
  const { decay, factor } = getDecayAndFactor(weights);
  const elapsed = Math.max(0, elapsedDays);
  return Math.pow(1 + factor * (elapsed / stability), decay);
}

export function nextIntervalDays(
  stability,
  desiredRetention = 0.9,
  weights = FSRS6_DEFAULT_WEIGHTS,
  maxInterval = 36500
) {
  const safeS = Math.max(0.1, stability || 0.1);
  const r = clamp(desiredRetention, 0.7, 0.98);
  const { decay, factor } = getDecayAndFactor(weights);
  const raw = (safeS / factor) * (Math.pow(r, 1 / decay) - 1);
  return clamp(Math.round(raw), 1, Math.max(1, Math.round(maxInterval || 36500)));
}

export function initStability(rating, w = FSRS6_DEFAULT_WEIGHTS) {
  return clamp(w[rating - 1], 0.1, 36500);
}

export function initDifficulty(rating, w = FSRS6_DEFAULT_WEIGHTS) {
  return clamp(w[4] - Math.exp(w[5] * (rating - 1)) + 1, 1, 10);
}

export function nextDifficulty(d, rating, w = FSRS6_DEFAULT_WEIGHTS) {
  const deltaD = -w[6] * (rating - 3);
  const damped = d + deltaD * ((10 - d) / 9);
  const d0Easy = initDifficulty(RATING.EASY, w);
  const reverted = w[7] * d0Easy + (1 - w[7]) * damped;
  return clamp(reverted, 1, 10);
}

export function shortTermStability(s, rating, w = FSRS6_DEFAULT_WEIGHTS) {
  const safeS = Math.max(0.1, s || 0.1);
  let inc = Math.exp(w[17] * (rating - 3 + w[18])) * Math.pow(safeS, -w[19]);
  if (rating >= RATING.GOOD) {
    inc = Math.max(1, inc);
  }
  return clamp(safeS * inc, 0.1, 36500);
}

export function nextRecallStability(d, s, r, rating, w = FSRS6_DEFAULT_WEIGHTS) {
  const safeS = Math.max(0.1, s || 0.1);
  const hardPenalty = rating === RATING.HARD ? w[15] : 1;
  const easyBonus = rating === RATING.EASY ? w[16] : 1;
  const growth =
    Math.exp(w[8]) *
    (11 - d) *
    Math.pow(safeS, -w[9]) *
    (Math.exp((1 - r) * w[10]) - 1) *
    hardPenalty *
    easyBonus;
  return clamp(safeS * (1 + growth), 0.1, 36500);
}

export function nextForgetStability(d, s, r, w = FSRS6_DEFAULT_WEIGHTS) {
  const safeS = Math.max(0.1, s || 0.1);
  const nextS =
    w[11] *
    Math.pow(d, -w[12]) *
    (Math.pow(safeS + 1, w[13]) - 1) *
    Math.exp((1 - r) * w[14]);
  return clamp(Math.min(safeS, nextS), 0.1, 36500);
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

export function getFuzzRange(intervalDays, maxInterval = 36500) {
  const ivl = Math.max(1, Math.round(intervalDays));
  const cap = Math.max(1, Math.round(maxInterval || 36500));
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
 * Chooses the day within Anki's fuzz band that currently has the fewest due cards,
 * flattening workload spikes across the 30-day calendar.
 */
export function applyLoadBalancedFuzz(
  intervalDays,
  now = Date.now(),
  dueCountsByDay = null,
  maxInterval = 36500,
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
    // Slight preference for days close to target interval while breaking ties randomly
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
  const maxInterval = Math.max(1, Math.round(opts.maxInterval || 36500));
  const enableFuzz = Boolean(opts.enableFuzz);
  const dueCountsByDay = opts.dueCountsByDay || null;
  const rng = opts.rng || Math.random;

  const prev = { ...createInitialFsrs(now), ...(card.fsrs || {}) };
  const f = { ...prev };
  const r = clamp(desiredRetention, 0.7, 0.98);
  const elapsedDays =
    prev.lastReviewAt != null ? Math.max(0, (now - prev.lastReviewAt) / MS_PER_DAY) : 0;
  const isSameDay = prev.lastReviewAt != null && elapsedDays < 1;

  f.elapsedDays = elapsedDays;
  f.lastReviewAt = now;
  f.reps = (prev.reps || 0) + 1;

  const hardStepMin =
    learningSteps.length >= 2
      ? Math.round((learningSteps[0] + learningSteps[1]) / 2)
      : Math.max(2, Math.round(learningSteps[0] * 1.5));

  if (prev.state === "new") {
    f.difficulty = initDifficulty(rating, w);
    f.stability = initStability(rating, w);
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
        let days = nextIntervalDays(f.stability, r, w, maxInterval);
        if (enableFuzz) days = applyLoadBalancedFuzz(days, now, dueCountsByDay, maxInterval, 1, maxInterval, rng);
        f.scheduledDays = days;
        f.dueAt = now + days * MS_PER_DAY;
      }
    } else {
      f.state = "review";
      f.stepIndex = 0;
      let days = Math.max(4, nextIntervalDays(f.stability, r, w, maxInterval));
      days = Math.min(days, maxInterval);
      if (enableFuzz) days = applyLoadBalancedFuzz(days, now, dueCountsByDay, maxInterval, 4, maxInterval, rng);
      f.scheduledDays = days;
      f.dueAt = now + days * MS_PER_DAY;
    }
  } else if (prev.state === "learning") {
    const dBase = prev.difficulty || initDifficulty(RATING.GOOD, w);
    const sBase = Math.max(0.1, prev.stability || initStability(RATING.GOOD, w));
    f.difficulty = nextDifficulty(dBase, rating, w);
    const updatedS = isSameDay
      ? shortTermStability(sBase, rating, w)
      : rating === RATING.AGAIN
        ? nextForgetStability(dBase, sBase, retrievability(elapsedDays, sBase, w), w)
        : nextRecallStability(dBase, sBase, retrievability(elapsedDays, sBase, w), rating, w);
    f.stability = updatedS;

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
        let days = nextIntervalDays(f.stability, r, w, maxInterval);
        if (enableFuzz) days = applyLoadBalancedFuzz(days, now, dueCountsByDay, maxInterval, 1, maxInterval, rng);
        f.scheduledDays = days;
        f.dueAt = now + days * MS_PER_DAY;
      }
    } else {
      f.state = "review";
      f.stepIndex = 0;
      let days = Math.max(4, nextIntervalDays(f.stability, r, w, maxInterval));
      days = Math.min(days, maxInterval);
      if (enableFuzz) days = applyLoadBalancedFuzz(days, now, dueCountsByDay, maxInterval, 4, maxInterval, rng);
      f.scheduledDays = days;
      f.dueAt = now + days * MS_PER_DAY;
    }
  } else if (prev.state === "relearning") {
    const dBase = prev.difficulty || initDifficulty(RATING.GOOD, w);
    const sBase = Math.max(0.1, prev.stability || initStability(RATING.AGAIN, w));
    f.difficulty = nextDifficulty(dBase, rating, w);
    f.stability = isSameDay
      ? shortTermStability(sBase, rating, w)
      : rating === RATING.AGAIN
        ? nextForgetStability(dBase, sBase, retrievability(elapsedDays, sBase, w), w)
        : nextRecallStability(dBase, sBase, retrievability(elapsedDays, sBase, w), rating, w);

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
        let days = nextIntervalDays(f.stability, r, w, maxInterval);
        if (enableFuzz) days = applyLoadBalancedFuzz(days, now, dueCountsByDay, maxInterval, 1, maxInterval, rng);
        f.scheduledDays = days;
        f.dueAt = now + days * MS_PER_DAY;
      }
    } else {
      const goodDays = nextIntervalDays(f.stability, r, w, maxInterval);
      f.state = "review";
      f.stepIndex = 0;
      let days = Math.min(maxInterval, Math.max(goodDays + 1, nextIntervalDays(f.stability * 1.25, r, w, maxInterval)));
      if (enableFuzz) days = applyLoadBalancedFuzz(days, now, dueCountsByDay, maxInterval, Math.min(maxInterval, goodDays + 1), maxInterval, rng);
      f.scheduledDays = days;
      f.dueAt = now + days * MS_PER_DAY;
    }
  } else {
    // Review state: exact FSRS-6 (same-day short-term or long-term recall/forget)
    const dBase = prev.difficulty || initDifficulty(RATING.GOOD, w);
    const sBase = Math.max(0.1, prev.stability || initStability(RATING.GOOD, w));
    const ret = retrievability(elapsedDays, sBase, w);
    f.difficulty = nextDifficulty(dBase, rating, w);

    if (rating === RATING.AGAIN) {
      f.lapses = (prev.lapses || 0) + 1;
      f.stability = isSameDay
        ? shortTermStability(sBase, RATING.AGAIN, w)
        : nextForgetStability(dBase, sBase, ret, w);
      f.state = "relearning";
      f.stepIndex = 0;
      f.scheduledDays = 0;
      f.dueAt = now + relearningSteps[0] * MS_PER_MIN;
    } else {
      const sHard = isSameDay
        ? shortTermStability(sBase, RATING.HARD, w)
        : nextRecallStability(dBase, sBase, ret, RATING.HARD, w);
      const sGood = isSameDay
        ? shortTermStability(sBase, RATING.GOOD, w)
        : nextRecallStability(dBase, sBase, ret, RATING.GOOD, w);
      const sEasy = isSameDay
        ? shortTermStability(sBase, RATING.EASY, w)
        : nextRecallStability(dBase, sBase, ret, RATING.EASY, w);

      const rawHard = nextIntervalDays(sHard, r, w, maxInterval);
      const rawGood = Math.min(maxInterval, Math.max(rawHard + 1, nextIntervalDays(sGood, r, w, maxInterval)));
      const rawEasy = Math.min(maxInterval, Math.max(rawGood + 1, nextIntervalDays(sEasy, r, w, maxInterval)));

      f.state = "review";
      f.stepIndex = 0;
      if (rating === RATING.HARD) {
        f.stability = sHard;
        f.scheduledDays = enableFuzz
          ? applyLoadBalancedFuzz(rawHard, now, dueCountsByDay, maxInterval, 1, Math.max(1, rawGood - 1), rng)
          : rawHard;
      } else if (rating === RATING.GOOD) {
        f.stability = sGood;
        f.scheduledDays = enableFuzz
          ? applyLoadBalancedFuzz(rawGood, now, dueCountsByDay, maxInterval, Math.min(maxInterval, rawHard + 1), Math.max(rawGood, rawEasy - 1), rng)
          : rawGood;
      } else {
        f.stability = sEasy;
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

export function getDeckProgress(cards, now = Date.now(), weights = FSRS6_DEFAULT_WEIGHTS) {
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
  let diffSum = 0;
  let diffCount = 0;

  for (const card of active) {
    if ((card.flashcardSeenCount || 0) >= 1) seenOnce += 1;
    const f = card.fsrs || createInitialFsrs(now);
    if ((f.stability || 0) > 0) {
      stabSum += f.stability;
      stabCount += 1;
    }
    if ((f.difficulty || 0) > 0) {
      diffSum += f.difficulty;
      diffCount += 1;
    }
    if (f.state === "review") {
      if ((f.stability || 0) >= 21) masteredCount += 1;
      const elapsed = f.lastReviewAt != null ? Math.max(0, (now - f.lastReviewAt) / MS_PER_DAY) : 0;
      retSum += retrievability(elapsed, f.stability, weights);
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
          : retrievability(fa.lastReviewAt ? (now - fa.lastReviewAt) / MS_PER_DAY : 0, fa.stability, weights);
      const rb =
        fb.state === "new"
          ? -1
          : retrievability(fb.lastReviewAt ? (now - fb.lastReviewAt) / MS_PER_DAY : 0, fb.stability, weights);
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
