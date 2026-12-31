/**
 * Personal FSRS-7 (34-Parameter Dual-Stability) Optimizer (in-browser, zero deps).
 * Minimizes recency-weighted, L2-regularized binary cross-entropy log-loss over
 * the exact dual-trace [S_long, S_short, D] recurrence using central finite-difference
 * Adam (beta1 = 0.70, beta2 = 0.98) clamped by FSRS7ParameterClipper bounds & monotonicity.
 */

import {
  FSRS7_BOUNDS,
  FSRS7_DEFAULT_WEIGHTS,
  FSRS7_L2_SIGMA,
  initDualState,
  MS_PER_DAY,
  normalizeWeights,
  RATING,
  retrievability,
  stepDualState,
} from "./fsrs.js";

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export function extractTrainingSequences(reviewLogs) {
  const byCard = new Map();
  let minTs = Infinity;
  let maxTs = 0;

  for (const log of reviewLogs || []) {
    if (!log || !log.cardId || !log.reviewedAt) continue;
    const rating = Number(log.rating);
    const ts = Number(log.reviewedAt);
    if (rating < 1 || rating > 4 || !Number.isFinite(ts)) continue;
    if (ts < minTs) minTs = ts;
    if (ts > maxTs) maxTs = ts;
    if (!byCard.has(log.cardId)) byCard.set(log.cardId, []);
    byCard.get(log.cardId).push({ rating, reviewedAt: ts });
  }

  const span = Math.max(1, maxTs - minTs);
  const sequences = [];
  let sampleCount = 0;

  for (const logs of byCard.values()) {
    logs.sort((a, b) => a.reviewedAt - b.reviewedAt);
    if (logs.length < 2) continue;
    const seq = [];
    for (let i = 0; i < logs.length; i++) {
      const deltaDays =
        i === 0 ? 0 : Math.max(0, (logs[i].reviewedAt - logs[i - 1].reviewedAt) / MS_PER_DAY);
      const recency = 0.65 + 0.35 * ((logs[i].reviewedAt - minTs) / span);
      seq.push({ rating: logs[i].rating, deltaDays, recency });
      if (i > 0) sampleCount += 1;
    }
    sequences.push(seq);
  }

  return { sequences, sampleCount };
}

export function evaluateWeights(sequences, rawWeights = FSRS7_DEFAULT_WEIGHTS, useRecency = false) {
  const w = normalizeWeights(rawWeights);
  let totalLoss = 0;
  let totalWeight = 0;
  let sampleCount = 0;
  const binPred = new Array(10).fill(0);
  const binTrue = new Array(10).fill(0);
  const binCount = new Array(10).fill(0);

  for (const seq of sequences) {
    if (!seq.length) continue;
    let state = initDualState(seq[0].rating, w);

    for (let i = 1; i < seq.length; i++) {
      const { rating, deltaDays, recency = 1 } = seq[i];
      const p = clamp(retrievability(deltaDays, state, w), 1e-6, 1 - 1e-6);
      const y = rating === RATING.AGAIN ? 0 : 1;
      const sampleW = useRecency ? recency : 1.0;
      totalLoss += sampleW * -(y * Math.log(p) + (1 - y) * Math.log(1 - p));
      totalWeight += sampleW;
      sampleCount += 1;

      const bin = Math.min(9, Math.floor(p * 10));
      binPred[bin] += p;
      binTrue[bin] += y;
      binCount[bin] += 1;

      state = stepDualState(state, deltaDays, rating, w);
    }
  }

  if (sampleCount === 0 || totalWeight <= 0) {
    return { logLoss: 0, rmse: 0, sampleCount: 0 };
  }

  let sqErrWeighted = 0;
  for (let b = 0; b < 10; b++) {
    if (!binCount[b]) continue;
    const diff = binPred[b] / binCount[b] - binTrue[b] / binCount[b];
    sqErrWeighted += binCount[b] * diff * diff;
  }

  return {
    logLoss: totalLoss / totalWeight,
    rmse: Math.sqrt(sqErrWeighted / sampleCount),
    sampleCount,
  };
}

function regularizedObjective(sequences, w, regLambda, useRecency) {
  const { logLoss } = evaluateWeights(sequences, w, useRecency);
  let reg = 0;
  for (let k = 0; k < 34; k++) {
    const sigma = FSRS7_L2_SIGMA[k];
    const diff = (w[k] - FSRS7_DEFAULT_WEIGHTS[k]) / sigma;
    reg += diff * diff;
  }
  return logLoss + regLambda * reg;
}

export function optimizeFsrsParameters(
  reviewLogs,
  currentWeights = FSRS7_DEFAULT_WEIGHTS,
  options = {}
) {
  const minSamples = options.minSamples ?? 30;
  const iterations = options.iterations ?? 26;
  const useRecency = options.useRecency !== false;
  const startW = normalizeWeights(currentWeights);
  const { sequences, sampleCount } = extractTrainingSequences(reviewLogs);
  const before = evaluateWeights(sequences, startW, false);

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

  // Scaled L2 prior mirroring PENALTY_W_L2 = 0.3333 / sampleCount
  const regLambda = 0.006 / Math.sqrt(sampleCount);
  let w = [...startW];
  let bestW = [...startW];
  let bestObj = regularizedObjective(sequences, w, regLambda, useRecency);
  let bestEval = before;

  const m = new Array(34).fill(0);
  const v = new Array(34).fill(0);
  const beta1 = 0.7;
  const beta2 = 0.98;
  const epsAdam = 1e-8;

  for (let iter = 1; iter <= iterations; iter++) {
    const lr = 0.042 * (1 - (iter - 1) / (iterations * 1.15));
    const grad = new Array(34).fill(0);

    for (let k = 0; k < 34; k++) {
      const [lo, hi] = FSRS7_BOUNDS[k];
      const h = Math.min(1e-3, (hi - lo) * 0.008);
      const orig = w[k];
      const wPlus = clamp(orig + h, lo, hi);
      const wMinus = clamp(orig - h, lo, hi);
      const span = wPlus - wMinus;
      if (span <= 0) continue;

      w[k] = wPlus;
      const fPlus = regularizedObjective(sequences, w, regLambda, useRecency);
      w[k] = wMinus;
      const fMinus = regularizedObjective(sequences, w, regLambda, useRecency);
      w[k] = orig;
      grad[k] = (fPlus - fMinus) / span;
    }

    for (let k = 0; k < 34; k++) {
      const [lo, hi] = FSRS7_BOUNDS[k];
      m[k] = beta1 * m[k] + (1 - beta1) * grad[k];
      v[k] = beta2 * v[k] + (1 - beta2) * grad[k] * grad[k];
      const mHat = m[k] / (1 - Math.pow(beta1, iter));
      const vHat = v[k] / (1 - Math.pow(beta2, iter));
      const step = (lr * mHat) / (Math.sqrt(vHat) + epsAdam);
      w[k] = clamp(w[k] - step, lo, hi);
    }
    w = normalizeWeights(w);

    const curObj = regularizedObjective(sequences, w, regLambda, useRecency);
    if (curObj < bestObj) {
      bestObj = curObj;
      bestW = [...w];
      bestEval = evaluateWeights(sequences, bestW, false);
    }
  }

  const improved = bestEval.logLoss < before.logLoss - 1e-5;
  const chosen = normalizeWeights(improved ? bestW : startW).map((x) => Number(x.toFixed(4)));
  const finalEval = improved ? evaluateWeights(sequences, chosen, false) : before;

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
