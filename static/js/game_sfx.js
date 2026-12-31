/**
 * Cute & Crystal-Clear Web Audio API Sound Effects Synthesizer for Torisfl Cat Arcade.
 * Zero external audio assets; respects global audio volume & per-game SFX toggle.
 * Includes playful cat meow/chirp glides, bubbly water plops, bouncy yarn pops & cheerful chimes.
 */

import { getAudioVolume } from "./audio.js";

let audioCtx = null;
let compressor = null;
let sfxEnabled = true;

export function isGameSfxEnabled() {
  return sfxEnabled;
}

export function setGameSfxEnabled(enabled) {
  sfxEnabled = Boolean(enabled);
  return sfxEnabled;
}

function getContext() {
  if (!sfxEnabled) return null;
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
