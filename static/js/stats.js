/**
 * Learning Analytics: 30-day FSRS-7 dual-stability due forecast, True Retention,
 * maturity breakdown, average S_long/S_short/difficulty, suspended/buried tracking, and Leech detector.
 */

import { createInitialFsrs, isCardBuried, isCardSuspended, MS_PER_DAY } from "./fsrs.js";

function startOfLocalDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function computeAnalytics(cards, reviewLogs, now = Date.now()) {
  const nonDeleted = (cards || []).filter((c) => !c.deletedAt);
  const suspendedCount = nonDeleted.filter((c) => isCardSuspended(c)).length;
  const activeCards = nonDeleted.filter((c) => !isCardSuspended(c));
  const buriedCount = activeCards.filter((c) => isCardBuried(c, now)).length;
  const logs = Array.isArray(reviewLogs) ? reviewLogs : [];

  let newCount = 0;
  let learningCount = 0;
  let youngReviewCount = 0;
  let masteredCount = 0;
  let stabSum = 0;
  let stabCount = 0;
  let shortStabSum = 0;
  let shortStabCount = 0;
  let diffSum = 0;
  let diffCount = 0;

  const todayStart = startOfLocalDay(now);
  const forecastBuckets = Array.from({ length: 30 }, (_, dayOffset) => {
    const dayStart = todayStart + dayOffset * MS_PER_DAY;
    const dt = new Date(dayStart);
    const shortDate = `${dt.getDate()}/${dt.getMonth() + 1}`;
    return {
      dayOffset,
      label: dayOffset === 0 ? "Hôm nay" : dayOffset === 1 ? "Ngày mai" : `+${dayOffset} ngày`,
      shortDate,
      dueCount: 0,
    };
  });

  for (const card of activeCards) {
    const f = card.fsrs || createInitialFsrs(now);
    if ((f.stability || 0) > 0) {
      stabSum += f.stability;
      stabCount += 1;
      shortStabSum += f.shortTermStability > 0 ? f.shortTermStability : 0.8 * f.stability;
      shortStabCount += 1;
    }
    if ((f.difficulty || 0) > 0) {
      diffSum += f.difficulty;
      diffCount += 1;
    }

    if (f.state === "new") {
      newCount += 1;
      continue;
    }
    if (f.state === "learning" || f.state === "relearning") {
      learningCount += 1;
    } else if (f.state === "review") {
      if ((f.stability || 0) >= 21) masteredCount += 1;
      else youngReviewCount += 1;
    }

    const dueTs = isCardBuried(card, now) ? Math.max(f.dueAt || now, card.buriedUntil) : f.dueAt || now;
    const dueDayStart = startOfLocalDay(dueTs);
    if (dueDayStart <= todayStart) {
      forecastBuckets[0].dueCount += 1;
    } else {
      const offset = Math.round((dueDayStart - todayStart) / MS_PER_DAY);
      if (offset >= 1 && offset < 30) {
        forecastBuckets[offset].dueCount += 1;
      }
    }
  }

  let recalled = 0;
  const againCountByCard = new Map();
  for (const log of logs) {
    if ((log.rating || 0) >= 2) {
      recalled += 1;
    } else if (log.rating === 1 && log.cardId) {
      againCountByCard.set(log.cardId, (againCountByCard.get(log.cardId) || 0) + 1);
    }
  }
  const trueRetention = logs.length > 0 ? Math.round((recalled / logs.length) * 100) : 100;

  const difficultCards = [];
  for (const card of activeCards) {
    const f = card.fsrs || {};
    const lapses = f.lapses || 0;
    const againCount = againCountByCard.get(card.id) || 0;
    const difficulty = Number(f.difficulty || 0);
    if (lapses >= 1 || againCount >= 1 || difficulty >= 6.8) {
      const score = lapses * 3 + againCount * 2 + difficulty;
      difficultCards.push({
        card,
        lapses,
        againCount,
        difficulty: Number(difficulty.toFixed(1)),
        score,
      });
    }
  }
  difficultCards.sort((a, b) => b.score - a.score);

  const forecastTotal30 = forecastBuckets.reduce((sum, b) => sum + b.dueCount, 0);

  return {
    totalCards: activeCards.length,
    suspendedCount,
    buriedCount,
    newCount,
    learningCount,
    youngReviewCount,
    masteredCount,
    avgStability: stabCount > 0 ? Number((stabSum / stabCount).toFixed(1)) : 0,
    avgShortStability: shortStabCount > 0 ? Number((shortStabSum / shortStabCount).toFixed(1)) : 0,
    avgDifficulty: diffCount > 0 ? Number((diffSum / diffCount).toFixed(1)) : 0,
    trueRetention,
    totalReviews: logs.length,
    forecast30: forecastBuckets,
    forecastTotal30,
    difficultCards,
  };
}
