/**
 * Cute & Crystal-Clear Web Audio API Sound Effects Synthesizer for Torisfl (UI + Cat Arcade).
 * Zero external audio assets; respects global audio volume, UI SFX toggle & per-game SFX toggle.
 * Includes formant-synthesized realistic cute cat "Meow~" vocalizations (4 variants),
 * mascot pentatonic chimes, tactile wooden/marimba button clicks, crisp card flips & FSRS ratings.
 */

import { getAudioVolume } from "./audio.js";

let audioCtx = null;
let compressor = null;
let sfxEnabled = true;
let uiSfxEnabled = true;
let meowVariantCursor = 0;

export function isGameSfxEnabled() {
  return sfxEnabled;
}

export function setGameSfxEnabled(enabled) {
  sfxEnabled = Boolean(enabled);
  return sfxEnabled;
}

export function isUiSfxEnabled() {
  return uiSfxEnabled;
}

export function setUiSfxEnabled(enabled) {
  uiSfxEnabled = Boolean(enabled);
  return uiSfxEnabled;
}

function getContext(channel = "game") {
  if (channel === "ui" ? !uiSfxEnabled : !sfxEnabled) return null;
  const vol = getAudioVolume();
  if (vol <= 0) return null;
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!audioCtx) {
      audioCtx = new Ctor();
      if (typeof audioCtx.createDynamicsCompressor === "function") {
        compressor = audioCtx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-16, audioCtx.currentTime);
        compressor.knee.setValueAtTime(18, audioCtx.currentTime);
        compressor.ratio.setValueAtTime(4, audioCtx.currentTime);
        compressor.attack.setValueAtTime(0.004, audioCtx.currentTime);
        compressor.release.setValueAtTime(0.14, audioCtx.currentTime);
        compressor.connect(audioCtx.destination);
      }
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function createMasterGain(ctx, scale = 1) {
  const g = ctx.createGain();
  const level = Math.max(0, Math.min(1, getAudioVolume())) * 0.52 * scale;
  g.gain.setValueAtTime(level, ctx.currentTime);
  g.connect(compressor || ctx.destination);
  return g;
}

/**
 * Cute synthesized cat meow/chirp vocalization ("happy" | "excited" | "oops").
 */
export function playCuteMeowSfx(mood = "happy") {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, mood === "excited" ? 0.85 : 0.72);
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = "triangle";
    osc2.type = "sine";
    filter.type = "bandpass";
    filter.Q.setValueAtTime(2.6, now);

    if (mood === "oops") {
      // Soft descending "nyoo..."
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(480, now + 0.09);
      osc.frequency.exponentialRampToValueAtTime(310, now + 0.24);
      osc2.frequency.setValueAtTime(1280, now);
      osc2.frequency.exponentialRampToValueAtTime(620, now + 0.24);
      filter.frequency.setValueAtTime(1350, now);
      filter.frequency.exponentialRampToValueAtTime(720, now + 0.24);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.55, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc2.start(now);
      osc.stop(now + 0.27);
      osc2.stop(now + 0.27);
      return;
    }

    // Happy / excited rising "Mrrp-nya~!"
    const lift = mood === "excited" ? 1.16 : 1.0;
    osc.frequency.setValueAtTime(580 * lift, now);
    osc.frequency.exponentialRampToValueAtTime(980 * lift, now + 0.085);
    osc.frequency.exponentialRampToValueAtTime(760 * lift, now + 0.21);

    osc2.frequency.setValueAtTime(1160 * lift, now);
    osc2.frequency.exponentialRampToValueAtTime(1960 * lift, now + 0.085);
    osc2.frequency.exponentialRampToValueAtTime(1520 * lift, now + 0.21);

    filter.frequency.setValueAtTime(1200 * lift, now);
    filter.frequency.exponentialRampToValueAtTime(2200 * lift, now + 0.085);
    filter.frequency.exponentialRampToValueAtTime(1450 * lift, now + 0.21);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.62, now + 0.028);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.24);
    osc2.stop(now + 0.24);
  } catch {
    // Ignore audio errors.
  }
}

/**
 * Bubbly water droplet plop + bright bell ping for catching golden fish!
 */
export function playSplashPlopSfx() {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.92);

    // Classic cute rising water "bloop!"
    const plop = ctx.createOscillator();
    const pGain = ctx.createGain();
    plop.type = "sine";
    plop.frequency.setValueAtTime(260, now);
    plop.frequency.exponentialRampToValueAtTime(760, now + 0.085);
    pGain.gain.setValueAtTime(0.001, now);
    pGain.gain.linearRampToValueAtTime(0.65, now + 0.015);
    pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    plop.connect(pGain);
    pGain.connect(master);
    plop.start(now);
    plop.stop(now + 0.12);

    // Sparkly golden bell ping right after
    const bell = ctx.createOscillator();
    const bGain = ctx.createGain();
    bell.type = "triangle";
    bell.frequency.setValueAtTime(1174.66, now + 0.045);
    bell.frequency.exponentialRampToValueAtTime(1567.98, now + 0.18);
    bGain.gain.setValueAtTime(0.001, now + 0.045);
    bGain.gain.linearRampToValueAtTime(0.45, now + 0.06);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    bell.connect(bGain);
    bGain.connect(master);
    bell.start(now + 0.045);
    bell.stop(now + 0.26);
  } catch {
    // Ignore audio errors.
  }
}

/**
 * Bouncy cute paw-hook launch sound for Yarn Ball game.
 */
export function playPawShootSfx() {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.8);

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(1120, now + 0.09);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.55, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.12);
  } catch {
    // Ignore audio errors.
  }
}

/**
 * Bright cute marimba/chime yarn burst (or icy sparkle chime when freeze ball).
 */
export function playYarnPopSfx(isFreeze = false) {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.88);
    const notes = isFreeze ? [1046.5, 1318.5, 1567.98, 2093.0] : [587.33, 880.0, 1174.66];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + i * 0.032;
      osc.type = isFreeze ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.42 - i * 0.06, t + 0.014);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  } catch {
    // Ignore audio errors.
  }
}

// Backwards-compatible aliases
export const playLaserSfx = playPawShootSfx;
export const playExplosionSfx = playYarnPopSfx;

export function playShieldHitSfx() {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.9);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(98, now + 0.2);
    g.gain.setValueAtTime(0.65, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.24);
    playCuteMeowSfx("oops");
  } catch {
    // Ignore audio errors.
  }
}

export function playCardFlipSfx() {
  playTileClickSfx(true);
}

export function playMatchSfx(combo = 1) {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.88);
    const step = Math.max(0, Math.min(7, (Number(combo) || 1) - 1));
    const transpose = Math.pow(2, step / 12);
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((base, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i % 2 === 0 ? "triangle" : "sine";
      const t = now + i * 0.048;
      osc.frequency.setValueAtTime(base * transpose, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.42, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  } catch {
    // Ignore audio errors.
  }
}

export function playMismatchSfx() {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.78);
    [290, 220].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + i * 0.085;
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.82, t + 0.075);
      g.gain.setValueAtTime(0.46, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.1);
    });
  } catch {
    // Ignore audio errors.
  }
}

export function playTileClickSfx(isPlace = true) {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.72);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    const startFreq = isPlace ? 640 : 420;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(isPlace ? 880 : 240, now + 0.05);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.52, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.065);
  } catch {
    // Ignore audio errors.
  }
}

export function playVictorySfx() {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.9);
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + i * 0.075;
      osc.type = i >= 3 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.42, t + 0.016);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.48);
    });
    setTimeout(() => playCuteMeowSfx("excited"), 340);
  } catch {
    // Ignore audio errors.
  }
}

// ==================== TACTILE UI & CAT MEOW SOUND EFFECTS ====================

/**
 * Formant-synthesized adorable cat "Meow~" with 4 natural pitch/expression variations!
 * Triggered when clicking the Hero Cat, Tori.education Footer Cat, or cat avatars.
 */
export function playCatMeowSfx(variantOverride = null) {
  const ctx = getContext("ui");
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const idx =
      typeof variantOverride === "number"
        ? ((variantOverride % 4) + 4) % 4
        : meowVariantCursor++ % 4;

    // 4 cute cat expressions: [f0Start, f0Peak, f0End, dur, f1Start, f1Peak, f1End, f2Peak]
    const PRESETS = [
      [510, 820, 560, 0.34, 640, 1080, 740, 2250], // 0: Sweet friendly "Mee-oww~"
      [590, 960, 730, 0.25, 720, 1220, 820, 2480], // 1: Playful chirp "Mrrp-nya!"
      [440, 690, 470, 0.38, 560, 940, 660, 1980],  // 2: Cozy warm "Meoow~"
      [620, 1040, 710, 0.30, 760, 1280, 860, 2600], // 3: Cheerful kitten "Mii-ao~!"
    ];
    const [f0s, f0p, f0e, dur, f1s, f1p, f1e, f2p] = PRESETS[idx];
    const master = createMasterGain(ctx, 0.86);

    // Vocal-fold oscillator pair (sawtooth for rich harmonics + warm triangle fundamental)
    const glottis = ctx.createOscillator();
    const bodyOsc = ctx.createOscillator();
    glottis.type = "sawtooth";
    bodyOsc.type = "triangle";

    const peakT = now + dur * 0.36;
    const endT = now + dur;

    glottis.frequency.setValueAtTime(f0s, now);
    glottis.frequency.exponentialRampToValueAtTime(f0p, peakT);
    glottis.frequency.exponentialRampToValueAtTime(f0e, endT);

    bodyOsc.frequency.setValueAtTime(f0s, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(f0p, peakT);
    bodyOsc.frequency.exponentialRampToValueAtTime(f0e, endT);

    // Natural slight feline vocal vibrato
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    vib.type = "sine";
    vib.frequency.setValueAtTime(idx === 1 ? 18 : 6.8, now);
    vibGain.gain.setValueAtTime(idx === 1 ? 16 : 9, now);
    vib.connect(vibGain);
    vibGain.connect(glottis.frequency);
    vibGain.connect(bodyOsc.frequency);

    // Two parallel vocal-tract vowel formant filters ("ee" -> "aa" -> "oo" meow contour!)
    const f1 = ctx.createBiquadFilter();
    f1.type = "bandpass";
    f1.Q.setValueAtTime(3.6, now);
    f1.frequency.setValueAtTime(f1s, now);
    f1.frequency.exponentialRampToValueAtTime(f1p, peakT);
    f1.frequency.exponentialRampToValueAtTime(f1e, endT);

    const f2 = ctx.createBiquadFilter();
    f2.type = "bandpass";
    f2.Q.setValueAtTime(4.8, now);
    f2.frequency.setValueAtTime(f2p * 0.85, now);
    f2.frequency.exponentialRampToValueAtTime(f2p, peakT);
    f2.frequency.exponentialRampToValueAtTime(f2p * 0.68, endT);

    const f1Gain = ctx.createGain();
    const f2Gain = ctx.createGain();
    f1Gain.gain.setValueAtTime(0.68, now);
    f2Gain.gain.setValueAtTime(0.38, now);

    // Smooth feline amplitude envelope
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.62, now + 0.038);
    env.gain.setValueAtTime(0.56, now + dur * 0.62);
    env.gain.exponentialRampToValueAtTime(0.001, endT + 0.03);

    const glottisMix = ctx.createGain();
    glottisMix.gain.setValueAtTime(0.45, now);
    const bodyMix = ctx.createGain();
    bodyMix.gain.setValueAtTime(0.55, now);

    glottis.connect(glottisMix);
    bodyOsc.connect(bodyMix);
    glottisMix.connect(f1);
    glottisMix.connect(f2);
    bodyMix.connect(f1);
    bodyMix.connect(f2);
    f1.connect(f1Gain);
    f2.connect(f2Gain);
    f1Gain.connect(env);
    f2Gain.connect(env);
    env.connect(master);

    glottis.start(now);
    bodyOsc.start(now);
    vib.start(now);
    glottis.stop(endT + 0.05);
    bodyOsc.stop(endT + 0.05);
    vib.stop(endT + 0.05);
  } catch {
    // Ignore audio errors.
  }
}

/**
 * Playful pentatonic chime + tiny happy cat chirp for the 5 circular cat mascot icons!
 */
export function playMascotIconSfx(kind = "srs") {
  const ctx = getContext("ui");
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.72);
    const PITCH_MAP = {
      srs: 523.25,     // C5
      decks: 587.33,   // D5
      import: 659.25,  // E5
      stats: 783.99,   // G5
      arcade: 880.0,   // A5
    };
    const root = PITCH_MAP[kind] || 659.25;

    // Bubbly 2-note chime
    [root, root * 1.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + i * 0.042;
      osc.type = i === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.03, t + 0.14);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.42 - i * 0.08, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.2);
    });

    // Tiny soft kitty chirp accent
    const chirp = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const cg = ctx.createGain();
    chirp.type = "triangle";
    filt.type = "bandpass";
    filt.Q.setValueAtTime(2.5, now + 0.03);
    filt.frequency.setValueAtTime(1450, now + 0.03);
    filt.frequency.exponentialRampToValueAtTime(2100, now + 0.13);
    chirp.frequency.setValueAtTime(640, now + 0.03);
    chirp.frequency.exponentialRampToValueAtTime(980, now + 0.11);
    chirp.frequency.exponentialRampToValueAtTime(810, now + 0.16);
    cg.gain.setValueAtTime(0.001, now + 0.03);
    cg.gain.linearRampToValueAtTime(0.24, now + 0.055);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    chirp.connect(filt);
    filt.connect(cg);
    cg.connect(master);
    chirp.start(now + 0.03);
    chirp.stop(now + 0.18);
  } catch {
    // Ignore audio errors.
  }
}

/**
 * Refined tactile wooden-marimba button tap ("default" | "primary" | "danger" | "close").
 */
export function playUiButtonSfx(kind = "default") {
  const ctx = getContext("ui");
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, kind === "primary" ? 0.56 : 0.44);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();

    if (kind === "primary") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(560, now);
      osc.frequency.exponentialRampToValueAtTime(860, now + 0.055);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.48, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    } else if (kind === "danger") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(310, now);
      osc.frequency.exponentialRampToValueAtTime(195, now + 0.07);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.45, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    } else if (kind === "close") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(350, now + 0.055);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.36, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    } else {
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(720, now + 0.042);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.4, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    }
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.095);
  } catch {
    // Ignore audio errors.
  }
}

/**
 * Airy crisp tab / navigation switch chime.
 */
export function playUiTabSfx() {
  const ctx = getContext("ui");
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.48);
    [493.88, 659.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + i * 0.028;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.34 - i * 0.06, t + 0.007);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.095);
    });
  } catch {
    // Ignore audio errors.
  }
}

/**
 * Tactile toggle switch click (rising for ON, soft drop for OFF).
 */
export function playUiToggleSfx(checked = true) {
  const ctx = getContext("ui");
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.46);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(checked ? 520 : 620, now);
    osc.frequency.exponentialRampToValueAtTime(checked ? 840 : 410, now + 0.055);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.42, now + 0.007);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.08);
  } catch {
    // Ignore audio errors.
  }
}

/**
 * Soft warm modal open/close marimba chime.
 */
export function playUiModalSfx(isOpen = true) {
  const ctx = getContext("ui");
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.42);
    const notes = isOpen ? [440, 587.33] : [523.25, 392.0];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + i * 0.036;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.32, t + 0.009);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  } catch {
    // Ignore audio errors.
  }
}

/**
 * Crisp tactile flashcard flip swish + warm chime.
 */
export function playUiCardFlipSfx(toBack = true) {
  const ctx = getContext("ui");
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.52);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(toBack ? 420 : 580, now);
    osc.frequency.exponentialRampToValueAtTime(toBack ? 740 : 410, now + 0.075);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.42, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.11);
  } catch {
    // Ignore audio errors.
  }
}

/**
 * Gentle musical feedback when rating a card (1=Again, 2=Hard, 3=Good, 4=Easy).
 */
export function playUiRatingSfx(rating = 3) {
  const ctx = getContext("ui");
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.54);
    const seq =
      rating === 1
        ? [370, 311]
        : rating === 2
          ? [440, 493.88]
          : rating === 4
            ? [523.25, 659.25, 783.99]
            : [523.25, 659.25];
    seq.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + i * 0.045;
      osc.type = rating === 4 && i === 2 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.36, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  } catch {
    // Ignore audio errors.
  }
}
