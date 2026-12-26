/**
 * Personal FSRS-6 Parameter Optimizer (in-browser, zero dependencies).
 * Minimizes L2-regularized binary cross-entropy log-loss over user review history
 * using central finite-difference Adam updates clamped to official FSRS-6 bounds.
 */

import {
  FSRS6_BOUNDS,
  FSRS6_DEFAULT_WEIGHTS,
  initDifficulty,
  initStability,
  MS_PER_DAY,
  nextDifficulty,
  nextForgetStability,
  nextRecallStability,
  normalizeWeights,
  RATING,
  retrievability,
  shortTermStability,
} from "./fsrs.js";

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export function extractTrainingSequences(reviewLogs) {
  const byCard = new Map();
  for (const log of reviewLogs || []) {
    if (!log || !log.cardId || !log.reviewedAt) continue;
    const rating = Number(log.rating);
    if (rating < 1 || rating > 4) continue;
    if (!byCard.has(log.cardId)) byCard.set(log.cardId, []);
    byCard.get(log.cardId).push({ rating, reviewedAt: Number(log.reviewedAt) });
  }

  const sequences = [];
  let sampleCount = 0;

  for (const logs of byCard.values()) {
    logs.sort((a, b) => a.reviewedAt - b.reviewedAt);
    if (logs.length < 2) continue;
    const seq = [];
    for (let i = 0; i < logs.length; i++) {
      const deltaDays =
        i === 0 ? 0 : Math.max(0, (logs[i].reviewedAt - logs[i - 1].reviewedAt) / MS_PER_DAY);
      seq.push({ rating: logs[i].rating, deltaDays });
      if (i > 0) sampleCount += 1;
    }
    sequences.push(seq);
  }

  return { sequences, sampleCount };
}

export function evaluateWeights(sequences, rawWeights = FSRS6_DEFAULT_WEIGHTS) {
  const w = normalizeWeights(rawWeights);
  let totalLoss = 0;
  let sampleCount = 0;
  const binPred = new Array(10).fill(0);
  const binTrue = new Array(10).fill(0);
  const binCount = new Array(10).fill(0);

  for (const seq of sequences) {
    if (!seq.length) continue;
    let s = initStability(seq[0].rating, w);
    let d = initDifficulty(seq[0].rating, w);

    for (let i = 1; i < seq.length; i++) {
      const { rating, deltaDays } = seq[i];
      const p = clamp(retrievability(deltaDays, s, w), 1e-6, 1 - 1e-6);
      const y = rating === RATING.AGAIN ? 0 : 1;
      totalLoss += -(y * Math.log(p) + (1 - y) * Math.log(1 - p));
      sampleCount += 1;

      const bin = Math.min(9, Math.floor(p * 10));
      binPred[bin] += p;
      binTrue[bin] += y;
      binCount[bin] += 1;

      d = nextDifficulty(d, rating, w);
      if (deltaDays < 1) {
        s = shortTermStability(s, rating, w);
      } else if (rating === RATING.AGAIN) {
        s = nextForgetStability(d, s, p, w);
      } else {
        s = nextRecallStability(d, s, p, rating, w);
      }
    }
  }

  if (sampleCount === 0) {
    return { logLoss: 0, rmse: 0, sampleCount: 0 };
  }

  let sqErrWeighted = 0;
  for (let b = 0; b < 10; b++) {
    if (!binCount[b]) continue;
    const diff = binPred[b] / binCount[b] - binTrue[b] / binCount[b];
    sqErrWeighted += binCount[b] * diff * diff;
  }

  return {
    logLoss: totalLoss / sampleCount,
    rmse: Math.sqrt(sqErrWeighted / sampleCount),
    sampleCount,
  };
}

function regularizedObjective(sequences, w, regLambda) {
  const { logLoss } = evaluateWeights(sequences, w);
  let reg = 0;
  for (let k = 0; k < 21; k++) {
    const scale = Math.max(0.25, Math.abs(FSRS6_DEFAULT_WEIGHTS[k]));
    const diff = (w[k] - FSRS6_DEFAULT_WEIGHTS[k]) / scale;
    reg += diff * diff;
  }
  return logLoss + regLambda * reg;
}

export function optimizeFsrsParameters(
  reviewLogs,
  currentWeights = FSRS6_DEFAULT_WEIGHTS,
  options = {}
) {
  const minSamples = options.minSamples ?? 30;
  const iterations = options.iterations ?? 32;
  const startW = normalizeWeights(currentWeights);
  const { sequences, sampleCount } = extractTrainingSequences(reviewLogs);
  const before = evaluateWeights(sequences, startW);

  if (sampleCount < minSamples) {
    return {
      ok: false,
      reason: "insufficient_data",
      sampleCount,
      minSamples,
      logLossBefore: Number(before.logLoss.toFixed(4)),
      rmseBefore: Number(before.rmse.toFixed(4)),
      weights: startW,
    };
  }

  const regLambda = 0.008 / Math.sqrt(sampleCount);
  const w = [...startW];
  let bestW = [...startW];
  let bestObj = regularizedObjective(sequences, w, regLambda);
  let bestEval = before;

  const m = new Array(21).fill(0);
  const v = new Array(21).fill(0);
  const beta1 = 0.9;
  const beta2 = 0.999;
  const epsAdam = 1e-8;

  for (let iter = 1; iter <= iterations; iter++) {
    const lr = 0.055 * (1 - (iter - 1) / (iterations * 1.15));
    const grad = new Array(21).fill(0);

    for (let k = 0; k < 21; k++) {
      const [lo, hi] = FSRS6_BOUNDS[k];
      const h = Math.min(1e-3, (hi - lo) * 0.01);
      const orig = w[k];
      const wPlus = clamp(orig + h, lo, hi);
      const wMinus = clamp(orig - h, lo, hi);
      const span = wPlus - wMinus;
      if (span <= 0) continue;

      w[k] = wPlus;
      const fPlus = regularizedObjective(sequences, w, regLambda);
      w[k] = wMinus;
      const fMinus = regularizedObjective(sequences, w, regLambda);
      w[k] = orig;
      grad[k] = (fPlus - fMinus) / span;
    }

    for (let k = 0; k < 21; k++) {
      const [lo, hi] = FSRS6_BOUNDS[k];
      m[k] = beta1 * m[k] + (1 - beta1) * grad[k];
      v[k] = beta2 * v[k] + (1 - beta2) * grad[k] * grad[k];
      const mHat = m[k] / (1 - Math.pow(beta1, iter));
      const vHat = v[k] / (1 - Math.pow(beta2, iter));
      const step = (lr * mHat) / (Math.sqrt(vHat) + epsAdam);
      w[k] = clamp(w[k] - step, lo, hi);
    }

    const curObj = regularizedObjective(sequences, w, regLambda);
    if (curObj < bestObj) {
      bestObj = curObj;
      bestW = [...w];
      bestEval = evaluateWeights(sequences, bestW);
    }
  }

  const improved = bestEval.logLoss < before.logLoss - 1e-5;
  const chosen = (improved ? bestW : startW).map((x) => Number(x.toFixed(4)));
  const finalEval = improved ? evaluateWeights(sequences, chosen) : before;

  return {
    ok: true,
    improved,
    sampleCount,
    weights: chosen,
    logLossBefore: Number(before.logLoss.toFixed(4)),
    logLossAfter: Number(finalEval.logLoss.toFixed(4)),
    rmseBefore: Number(before.rmse.toFixed(4)),
    rmseAfter: Number(finalEval.rmse.toFixed(4)),
  };
}
