/**
 * Lightweight procedural Web Audio API sound-effects synthesizer for Arcade mini-games.
 * Zero external audio assets; respects global LexiVault volume & local SFX toggle.
 */

import { getAudioVolume } from "./audio.js";

let audioCtx = null;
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
  const level = Math.max(0, Math.min(1, getAudioVolume())) * 0.32 * scale;
  g.gain.setValueAtTime(level, ctx.currentTime);
  g.connect(ctx.destination);
  return g;
}

function createNoiseBuffer(ctx, durationSec = 0.25) {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buf = ctx.createBuffer(1, length, sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

export function playLaserSfx() {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.72);

    // Primary descending plasma sweep
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.11);
    oscGain.gain.setValueAtTime(0.45, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(oscGain);
    oscGain.connect(master);
    osc.start(now);
    osc.stop(now + 0.13);

    // Crisp harmonic ping
    const ping = ctx.createOscillator();
    const pingGain = ctx.createGain();
    ping.type = "triangle";
    ping.frequency.setValueAtTime(1480, now);
    ping.frequency.exponentialRampToValueAtTime(760, now + 0.085);
    pingGain.gain.setValueAtTime(0.32, now);
    pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    ping.connect(pingGain);
    pingGain.connect(master);
    ping.start(now);
    ping.stop(now + 0.095);
  } catch {
    // Ignore audio errors in restricted contexts.
  }
}

export function playExplosionSfx(isFreeze = false) {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, isFreeze ? 0.78 : 0.85);

    if (isFreeze) {
      const notes = [1174.66, 1567.98, 2093.0];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.032);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.04, now + 0.28);
        g.gain.setValueAtTime(0.001, now + i * 0.032);
        g.gain.linearRampToValueAtTime(0.32 - i * 0.06, now + i * 0.032 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.28 + i * 0.025);
        osc.connect(g);
        g.connect(master);
        osc.start(now + i * 0.032);
        osc.stop(now + 0.34 + i * 0.025);
      });
      return;
    }

    // Filtered noise burst for rock crumble
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 0.2);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.18);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.55, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(master);
    src.start(now);
    src.stop(now + 0.2);

    // Sub punch
    const punch = ctx.createOscillator();
    const pGain = ctx.createGain();
    punch.type = "sine";
    punch.frequency.setValueAtTime(140, now);
    punch.frequency.exponentialRampToValueAtTime(42, now + 0.18);
    pGain.gain.setValueAtTime(0.75, now);
    pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    punch.connect(pGain);
    pGain.connect(master);
    punch.start(now);
    punch.stop(now + 0.2);
  } catch {
    // Ignore audio errors.
  }
}

export function playShieldHitSfx() {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.9);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.22);
    g.gain.setValueAtTime(0.8, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.24);
  } catch {
    // Ignore audio errors.
  }
}

export function playCardFlipSfx() {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.65);
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 0.07);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(920, now + 0.065);
    filter.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.55, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(now);
    src.stop(now + 0.072);
  } catch {
    // Ignore audio errors.
  }
}

export function playMatchSfx(combo = 1) {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.72);
    const step = Math.max(0, Math.min(6, (Number(combo) || 1) - 1));
    const transpose = Math.pow(2, step / 12);
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((base, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(base * transpose, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.4, t + 0.015);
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
    const master = createMasterGain(ctx, 0.65);
    [240, 190].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + i * 0.085;
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.85, t + 0.075);
      g.gain.setValueAtTime(0.42, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.09);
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
    const master = createMasterGain(ctx, 0.52);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    const startFreq = isPlace ? 520 : 360;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(isPlace ? 280 : 185, now + 0.045);
    g.gain.setValueAtTime(0.48, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.052);
  } catch {
    // Ignore audio errors.
  }
}

export function playVictorySfx() {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const master = createMasterGain(ctx, 0.78);
    const notes = [523.25, 659.25, 783.99, 1174.66];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + i * 0.085;
      osc.type = i === 3 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.36, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.46);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.5);
    });
  } catch {
    // Ignore audio errors.
  }
}
