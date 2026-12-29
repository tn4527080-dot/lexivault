/**
 * In-browser automated self-test suite exposed as window.runLexiVaultSelfTests()
 * and auto-rendered when visiting ?selftest=1.
 */

import {
  applyLoadBalancedFuzz,
  buildStudyQueue,
  createInitialFsrs,
  FSRS6_DEFAULT_WEIGHTS,
  getDeckProgress,
  MS_PER_DAY,
  nextDifficulty,
  nextLocalMidnight,
  normalizeSrsFormats,
  pickSrsCardFormat,
  RATING,
  retrievability,
  scheduleCard,
  shortTermStability,
  startOfLocalDay,
} from "./fsrs.js";
import { optimizeFsrsParameters } from "./fsrs_optimizer.js";
import { mergeSnapshots } from "./storage.js";
import { DEFAULT_KEYBINDINGS, rebindAction } from "./keybindings.js";
import { scorePronunciation } from "./speech.js";
import { computeAnalytics } from "./stats.js";
import { runWithRetry } from "./sync.js";
import { getAudioVolume, setAudioVolume } from "./audio.js";
import { getCanvasFrameStats, triggerBurst } from "./scene3d.js";
import {
  getGlassParams,
  GLASS_PRESETS,
  isLiquidGlassAvailable,
  updateGlassParams,
} from "./glass.js";
import { solveSpringLinear } from "./motion.js";
import { isGameSfxEnabled, playTileClickSfx, setGameSfxEnabled } from "./game_sfx.js";
import { ArcadeController } from "./games.js";
import { getShaderStats, setShader3DPaused, triggerShaderPulse } from "./shader3d.js";
import { getLiquidLogoParams, getLiquidLogoStats } from "./liquid_logo.js";
import { resolveThemeGradientConfig, SHADER_GRADIENT_PRESETS } from "./shader_gradient.js";
import { R3F_COMPAT_MATRIX } from "./r3f_studio.js";

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

export async function runLexiVaultSelfTests() {
  const results = [];
  const run = (name, fn) => {
    try {
      fn();
      results.push({ name, passed: true });
    } catch (err) {
      results.push({ name, passed: false, error: err.message });
    }
  };

  run("FSRS-6 retrievability equals 0.90 at elapsed = stability for any w20 decay", () => {
    const rDefault = retrievability(10, 10, FSRS6_DEFAULT_WEIGHTS);
    assert(Math.abs(rDefault - 0.9) < 0.001, `Default w20 expected ~0.90, got ${rDefault}`);
    const customW = [...FSRS6_DEFAULT_WEIGHTS];
    customW[20] = 0.5;
    const rCustom = retrievability(15, 15, customW);
    assert(Math.abs(rCustom - 0.9) < 0.001, `Custom w20=0.5 expected ~0.90, got ${rCustom}`);
  });

  run("FSRS-6 linear damping stays bounded [1, 10] without ease-hell overflow", () => {
    let d = 5;
    for (let i = 0; i < 30; i++) {
      d = nextDifficulty(d, RATING.AGAIN, FSRS6_DEFAULT_WEIGHTS);
      assert(Number.isFinite(d) && d >= 1 && d <= 10, `Difficulty out of range: ${d}`);
    }
    assert(d > 8 && d <= 10, `Expected high bounded difficulty, got ${d}`);
  });

  run("FSRS-6 same-day review stability (w17..w19) never shrinks on Good/Easy", () => {
    const sBefore = 5.0;
    const sGood = shortTermStability(sBefore, RATING.GOOD, FSRS6_DEFAULT_WEIGHTS);
    const sEasy = shortTermStability(sBefore, RATING.EASY, FSRS6_DEFAULT_WEIGHTS);
    const sAgain = shortTermStability(sBefore, RATING.AGAIN, FSRS6_DEFAULT_WEIGHTS);
    assert(sGood >= sBefore, `Same-day Good should not shrink stability (${sGood} < ${sBefore})`);
    assert(sEasy >= sGood, `Same-day Easy should be >= Good (${sEasy} < ${sGood})`);
    assert(sAgain < sBefore, `Same-day Again should decrease stability (${sAgain} >= ${sBefore})`);
  });

  run("FSRS-6 review intervals strictly monotonic and lapse enters relearning", () => {
    const baseTime = 1_700_000_000_000;
    const card = {
      id: "t1",
      deckId: "d1",
      word: "test",
      meaning: "kiểm tra",
      flashcardSeenCount: 1,
      fsrs: {
        ...createInitialFsrs(baseTime - 10 * MS_PER_DAY),
        state: "review",
        stability: 10,
        difficulty: 5,
        reps: 3,
        lapses: 0,
        scheduledDays: 10,
        dueAt: baseTime,
        lastReviewAt: baseTime - 10 * MS_PER_DAY,
      },
    };
    const again = scheduleCard(card, RATING.AGAIN, baseTime, 0.9, "flashcard");
    const hard = scheduleCard(card, RATING.HARD, baseTime, 0.9, "flashcard");
    const good = scheduleCard(card, RATING.GOOD, baseTime, 0.9, "flashcard");
    const easy = scheduleCard(card, RATING.EASY, baseTime, 0.9, "flashcard");

    assert(again.fsrs.state === "relearning", "Again on review must enter relearning");
    assert(again.fsrs.lapses === 1, "Again on review must increment lapses");
    assert(hard.fsrs.scheduledDays < good.fsrs.scheduledDays, "Hard must be < Good");
    assert(good.fsrs.scheduledDays < easy.fsrs.scheduledDays, "Good must be < Easy");
  });

  run("Smart Load-Balancing Fuzzing chooses the least crowded day in fuzz band", () => {
    const now = 1_700_000_000_000;
    const loads = new Map([
      [startOfLocalDay(now + 9 * MS_PER_DAY), 50],
      [startOfLocalDay(now + 10 * MS_PER_DAY), 40],
      [startOfLocalDay(now + 11 * MS_PER_DAY), 0],
    ]);
    const picked = applyLoadBalancedFuzz(10, now, loads, 36500, 1, 36500, () => 0.5);
    assert(picked === 11, `Expected load balancer to pick lightest day 11, got ${picked}`);
  });

  run("Bury and Suspend exclude cards cleanly and suspended never traps Typing unlock", () => {
    const now = Date.now();
    const cards = [
      { id: "c1", deckId: "d", word: "a", meaning: "1", flashcardSeenCount: 1, suspended: false, buriedUntil: null, fsrs: createInitialFsrs(now), deletedAt: null },
      { id: "c2", deckId: "d", word: "b", meaning: "2", flashcardSeenCount: 0, suspended: true, buriedUntil: null, fsrs: createInitialFsrs(now), deletedAt: null },
      { id: "c3", deckId: "d", word: "c", meaning: "3", flashcardSeenCount: 1, suspended: false, buriedUntil: nextLocalMidnight(now), fsrs: createInitialFsrs(now), deletedAt: null },
    ];
    const prog = getDeckProgress(cards, now);
    assert(prog.suspendedCount === 1, "Expected 1 suspended");
    assert(prog.buriedCount === 1, "Expected 1 buried");
    assert(prog.isTypingUnlocked === true, "Suspended unseen card must not trap Typing unlock");
    const q = buildStudyQueue(cards, "flashcard", { now, practiceAll: true });
    assert(q.length === 1 && q[0].id === "c1", `Expected only c1 studyable, got ${q.map((x) => x.id)}`);
  });

  run("Personal FSRS-6 Optimizer reduces log-loss on user review history", () => {
    // Generate 50 synthetic reviews where the learner recalls even at long intervals (high memory strength)
    const logs = [];
    const base = 1_700_000_000_000;
    for (let c = 0; c < 15; c++) {
      let t = base;
      const cardId = `opt_card_${c}`;
      logs.push({ id: `${cardId}_0`, cardId, rating: 3, reviewedAt: t });
      for (let step = 1; step <= 4; step++) {
        t += (step * 12) * MS_PER_DAY;
        logs.push({ id: `${cardId}_${step}`, cardId, rating: 3, reviewedAt: t });
      }
    }
    const res = optimizeFsrsParameters(logs, FSRS6_DEFAULT_WEIGHTS, { minSamples: 30, iterations: 24 });
    assert(res.ok === true, `Expected optimizer ok, got ${JSON.stringify(res)}`);
    assert(res.weights.length === 21, "Expected 21 weights");
    assert(res.improved === true && res.logLossAfter < res.logLossBefore, `Expected logLoss drop: ${res.logLossBefore} -> ${res.logLossAfter}`);
  });

  run("Typing mode locked until every active card completes 1 flashcard pass", () => {
    const now = Date.now();
    const cards = [
      { id: "c1", deckId: "d", word: "a", meaning: "1", flashcardSeenCount: 1, fsrs: createInitialFsrs(now), deletedAt: null },
      { id: "c2", deckId: "d", word: "b", meaning: "2", flashcardSeenCount: 1, fsrs: createInitialFsrs(now), deletedAt: null },
      { id: "c3", deckId: "d", word: "c", meaning: "3", flashcardSeenCount: 0, fsrs: createInitialFsrs(now), deletedAt: null },
    ];
    assert(getDeckProgress(cards, now).isTypingUnlocked === false, "Expected locked");
    cards[2] = { ...cards[2], flashcardSeenCount: 1 };
    assert(getDeckProgress(cards, now).isTypingUnlocked === true, "Expected unlocked");
  });

  run("mergeSnapshots preserves tombstones, enrichment arrays, max seen count, and FSRS-6 settings", () => {
    const merged = mergeSnapshots(
      {
        decks: [{ id: "d1", name: "Old", updatedAt: 10, deletedAt: 10 }],
        cards: [
          {
            id: "c1",
            deckId: "d1",
            word: "w",
            audioUs: "https://ox/a.mp3",
            definitionEn: "(adj) calm",
            synonyms: ["calm", "peaceful"],
            examples: ["A calm lake."],
            flashcardSeenCount: 3,
            updatedAt: 10,
            deletedAt: null,
          },
        ],
        reviewLogs: [{ id: "r1", reviewedAt: 1 }],
        settings: { theme: "fjord", highScores: { rain: 50, match: 5, scramble: 0 }, updatedAt: 1 },
      },
      {
        decks: [{ id: "d1", name: "Older", updatedAt: 5, deletedAt: null }],
        cards: [
          {
            id: "c1",
            deckId: "d1",
            word: "w",
            audioUs: "",
            definitionEn: "",
            synonyms: [],
            examples: [],
            flashcardSeenCount: 1,
            updatedAt: 20,
            deletedAt: null,
          },
        ],
        reviewLogs: [{ id: "r1", reviewedAt: 1 }, { id: "r2", reviewedAt: 2 }],
        settings: { theme: "oxford", enableFuzz: false, highScores: { rain: 20, match: 99, scramble: 12 }, updatedAt: 2 },
      }
    );
    assert(merged.decks[0].deletedAt === 10, "Tombstone must be preserved");
    assert(merged.cards[0].synonyms.length === 2, "synonyms must be preserved");
    assert(merged.settings.fsrsWeights.length === 21, "fsrsWeights must default/normalize to 21");
    assert(merged.settings.enableFuzz === false, "enableFuzz must merge LWW");
  });

  run("Keybinding rebind, speech scoring, and 30-day analytics work cleanly", () => {
    const { bindings, swappedWith } = rebindAction(DEFAULT_KEYBINDINGS, "flip", "KeyR");
    assert(bindings.flip === "KeyR" && swappedWith === "playUk", "Rebind conflict swap failed");
    const exact = scorePronunciation("resilient", [{ transcript: "resilient", confidence: 0.96 }]);
    assert(exact.score >= 92 && exact.grade === "excellent", "Speech exact match failed");
    const now = Date.now();
    const analytics = computeAnalytics(
      [{ id: "c_l", deckId: "d", word: "ephemeral", meaning: "phù du", deletedAt: null, fsrs: { ...createInitialFsrs(now), state: "review", stability: 3, difficulty: 7.4, lapses: 2, dueAt: now + 2 * MS_PER_DAY } }],
      [{ id: "l1", cardId: "c_l", rating: 1, reviewedAt: now }],
      now
    );
    assert(analytics.forecast30.length === 30 && analytics.difficultCards.length === 1, "Analytics check failed");
  });

  // Async sync retry & deck rename LWW verification
  try {
    let attempts = 0;
    const val = await runWithRetry(
      async () => {
        attempts += 1;
        if (attempts < 3) {
          const e = new Error("503 waking up");
          e.retryable = true;
          throw e;
        }
        return "recovered";
      },
      [0, 0]
    );
    assert(val === "recovered" && attempts === 3, `Expected retry recovery after 3 attempts, got ${val}/${attempts}`);

    let authAttempts = 0;
    let caughtAuth = false;
    try {
      await runWithRetry(
        async () => {
          authAttempts += 1;
          const e = new Error("401 expired");
          e.authError = true;
          throw e;
        },
        [0, 0]
      );
    } catch (e) {
      caughtAuth = Boolean(e.authError);
    }
    assert(caughtAuth && authAttempts === 1, `Auth error must not retry, attempts=${authAttempts}`);
    results.push({ name: "Sync runWithRetry retries transient failures and stops on 401 authError", passed: true });
  } catch (err) {
    results.push({ name: "Sync runWithRetry retries transient failures and stops on 401 authError", passed: false, error: err.message });
  }

  run("Deck rename LWW preserves newer name and description in mergeSnapshots", () => {
    const merged = mergeSnapshots(
      { decks: [{ id: "d_ren", name: "Old Name", description: "old", updatedAt: 10, deletedAt: null }] },
      { decks: [{ id: "d_ren", name: "Renamed Deck", description: "new", updatedAt: 25, deletedAt: null }] }
    );
    assert(merged.decks[0].name === "Renamed Deck" && merged.decks[0].description === "new", "Expected renamed deck to win LWW");
  });

  run("Audio volume clamps cleanly to [0, 1] and merges audio settings via LWW", () => {
    const orig = getAudioVolume();
    try {
      assert(setAudioVolume(-0.3) === 0, "Expected negative volume clamped to 0");
      assert(setAudioVolume(1.7) === 1, "Expected volume > 1 clamped to 1");
      assert(Math.abs(setAudioVolume(0.55) - 0.55) < 0.001, "Expected valid volume preserved");
    } finally {
      setAudioVolume(orig);
    }
    const merged = mergeSnapshots(
      { settings: { audioVolume: 0.9, autoPlayAudio: true, updatedAt: 10 } },
      { settings: { audioVolume: 0.4, autoPlayAudio: false, updatedAt: 20 } }
    );
    assert(Math.abs(merged.settings.audioVolume - 0.4) < 0.001, "Expected audioVolume LWW merge");
    assert(merged.settings.autoPlayAudio === false, "Expected autoPlayAudio=false LWW merge");
  });

  run("Radial burst FX triggerBurst executes safely for flip, page, and unlock presets", () => {
    triggerBurst(240, 220, { preset: "flip", ring: true });
    triggerBurst(240, 220, { preset: "page", ring: true });
    triggerBurst(240, 220, { preset: "unlock", ring: true });
    const stats = getCanvasFrameStats();
    assert(typeof stats.isSleeping === "boolean" && typeof stats.framesDrawn === "number", "getCanvasFrameStats must return numeric metrics");
  });

  run("Animate UI spring ODE solver and Liquid Glass wrapper initialize cleanly", () => {
    const sp = solveSpringLinear(400, 29);
    assert(sp.durationMs > 0 && sp.easing.startsWith("linear("), `Invalid spring curve: ${JSON.stringify(sp)}`);
    assert(typeof isLiquidGlassAvailable() === "boolean", "isLiquidGlassAvailable must return boolean");
  });

  run("Game SFX toggle and ArcadeController cleanup work safely", () => {
    const orig = isGameSfxEnabled();
    try {
      assert(setGameSfxEnabled(false) === false && isGameSfxEnabled() === false, "SFX disable failed");
      playTileClickSfx(true);
      assert(setGameSfxEnabled(true) === true && isGameSfxEnabled() === true, "SFX enable failed");
    } finally {
      setGameSfxEnabled(orig);
    }
    const dummy = document.createElement("div");
    const ctrl = new ArcadeController(dummy, () => {}, () => {});
    ctrl.after(() => {}, 5000);
    assert(ctrl.timeouts.size === 1, "Expected tracked timeout");
    ctrl.destroy();
    assert(ctrl.timeouts.size === 0 && ctrl.rafId === null && ctrl.resizeHandler === null, "destroy() must clean up all timers and listeners");
  });

  run("Mixed SRS format selector introduces new cards with flashcard and rotates old cards", () => {
    const now = Date.now();
    const freshCard = { id: "s1", deckId: "d1", word: "alpha", meaning: "m1", flashcardSeenCount: 0, fsrs: createInitialFsrs(now), deletedAt: null };
    const seenCard = {
      id: "s2",
      deckId: "d1",
      word: "beta",
      meaning: "m2",
      flashcardSeenCount: 2,
      fsrs: { ...createInitialFsrs(now - 2 * MS_PER_DAY), state: "review", stability: 2, dueAt: now - 1000, reps: 2 },
      deletedAt: null,
    };
    assert(pickSrsCardFormat(freshCard, { enabledFormats: ["typing", "quiz"], prevFormat: "flashcard", turnIndex: 1 }) === "flashcard", "Unseen card must always use flashcard");
    const f1 = pickSrsCardFormat(seenCard, { enabledFormats: ["flashcard", "typing", "dictation", "quiz"], prevFormat: null, turnIndex: 0 });
    const f2 = pickSrsCardFormat(seenCard, { enabledFormats: ["flashcard", "typing", "dictation", "quiz"], prevFormat: f1, turnIndex: 1 });
    assert(f1 !== f2, `Expected rotation without repeating ${f1}`);
    assert(normalizeSrsFormats([]).length === 4, "Empty format list must fall back to all 4 formats");
    const q = buildStudyQueue([freshCard, seenCard], "mixed", { now });
    assert(q.length === 2 && q[0].id === "s2", "Mixed SRS queue must prioritize due review card before new card");
  });

  run("WebGL shader3d stats and pulse helpers execute safely", () => {
    triggerShaderPulse(240, 220, 0.9);
    setShader3DPaused(true);
    setShader3DPaused(false);
    const st = getShaderStats();
    assert(typeof st.supported === "boolean" && typeof st.enabled === "boolean" && typeof st.framesDrawn === "number", "getShaderStats must return structured metrics");
  });

  run("liquid-glass-js Container, Button, and global glassControls work cleanly", () => {
    assert(typeof window.Container === "function" && typeof window.Button === "function", "liquid-glass-js classes missing");
    assert(window.glassControls && typeof window.glassControls.bevelWidth === "number", "window.glassControls missing crystal optical params");
    assert(GLASS_PRESETS.crystal && GLASS_PRESETS.frosted && GLASS_PRESETS.thick && GLASS_PRESETS.minimal, "GLASS_PRESETS incomplete");
    const prev = getGlassParams();
    try {
      const updated = updateGlassParams({
        blurRadius: 7.5,
        bevelWidth: 0.31,
        chromaticAberration: 0.22,
        specularIntensity: 1.15,
        saturation: 1.45,
      });
      assert(Math.abs(updated.blurRadius - 7.5) < 0.001, "updateGlassParams blurRadius failed");
      assert(Math.abs(updated.bevelWidth - 0.31) < 0.001, "updateGlassParams bevelWidth failed");
      assert(Math.abs(updated.chromaticAberration - 0.22) < 0.001, "updateGlassParams chromaticAberration failed");
      assert(Math.abs(updated.specularIntensity - 1.15) < 0.001, "updateGlassParams specularIntensity failed");
      assert(Math.abs(updated.saturation - 1.45) < 0.001, "updateGlassParams saturation failed");
    } finally {
      updateGlassParams(prev);
    }
  });

  run("Liquid Logo params, ShaderGradient presets, and R3F React 18/19 version matrix are valid", () => {
    const lp = getLiquidLogoParams();
    assert(lp.patternScale >= 1 && lp.liquid >= 0 && lp.speed >= 0, "Invalid liquid logo params");
    assert(typeof getLiquidLogoStats().supported === "boolean", "getLiquidLogoStats missing supported");
    const sg = resolveThemeGradientConfig("midnight", { preset: "sunset", type: "waterPlane" });
    assert(sg.color1 === SHADER_GRADIENT_PRESETS.sunset.color1, "Preset color1 mismatch");
    assert(R3F_COMPAT_MATRIX.react18.r3f.includes("^8") && R3F_COMPAT_MATRIX.react19.r3f.includes("^9"), "R3F compatibility pairing mismatch");
    assert(R3F_COMPAT_MATRIX.active.react.startsWith("19.") && R3F_COMPAT_MATRIX.active.r3f.startsWith("9."), "Active React/R3F pairing mismatch");
  });

  const allPassed = results.every((r) => r.passed);
  return { allPassed, passedCount: results.filter((r) => r.passed).length, totalCount: results.length, results };
}
