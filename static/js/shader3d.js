/**
 * Lightweight, theme-reactive WebGL1 3D volumetric silk & caustic shader background.
 * - Single fullscreen triangle (3 vertices, 1 draw call/frame).
 * - Internal render target scaled to 0.55x CSS viewport, strictly capped at 960x540.
 * - Adaptive pacing: ~30fps calm ambient drift, 60fps boost for 1.1s on pointer/pulse.
 * - Zero theme CSS reads inside the rAF loop; auto-pauses when hidden or during Arcade games.
 * - Falls back cleanly to CSS #studioBackdrop if disabled or WebGL is unavailable.
 */

const MAX_W = 960;
const MAX_H = 540;
const RENDER_SCALE = 0.55;
const AMBIENT_FRAME_MS = 33;
const BOOST_DURATION_MS = 1100;

const VERT_SRC = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;

uniform vec2 uRes;
uniform float uTime;
uniform vec2 uPointer;
uniform vec4 uRipple;
uniform vec3 uBase;
uniform vec3 uGlow1;
uniform vec3 uGlow2;
uniform vec3 uAccent;
uniform vec3 uSparkle;
uniform float uDark;

float waveField(vec2 p, float t) {
  vec2 q = p;
  q.x += 0.44 * sin(p.y * 1.45 + t * 0.24) + 0.16 * cos(p.x * 0.9 - t * 0.18);
  q.y += 0.40 * cos(p.x * 1.32 - t * 0.21) + 0.14 * sin(p.y * 1.15 + t * 0.15);

  float w1 = sin(q.x * 2.05 + q.y * 1.18 + t * 0.36);
  float w2 = cos(q.y * 2.35 - q.x * 1.24 - t * 0.29);
  float w3 = sin((q.x + q.y) * 1.85 + 0.55 * sin(q.x * 1.7 - t * 0.22));
  return (w1 * 0.44 + w2 * 0.36 + w3 * 0.20) * 0.5 + 0.5;
}

float heightAt(vec2 uv, float t, vec2 ripCenter, float ripAge, float ripStr) {
  float h = waveField(uv, t) * 0.22;
  if (ripStr > 0.001 && ripAge >= 0.0 && ripAge < 2.2) {
    float d = length(uv - ripCenter);
    float env = exp(-ripAge * 1.9) * exp(-abs(d - ripAge * 1.45) * 4.4);
    h += sin((d - ripAge * 1.45) * 17.0) * env * 0.055 * ripStr;
  }
  return h;
}

void main() {
  vec2 st = gl_FragCoord.xy / max(uRes, vec2(1.0));
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = (st - 0.5) * 2.0;
  p.x *= aspect;

  // Perspective plane tilt steered gently by damped pointer coordinates
  vec2 tilt = uPointer * 0.14;
  float z = 1.32 + (p.y - tilt.y * 0.5) * 0.40;
  z = max(0.75, z);
  vec2 uv = vec2((p.x - tilt.x) / z, (p.y + 0.12 - tilt.y * 0.65) / z) * 1.42;

  vec2 ripP = (uRipple.xy - 0.5) * 2.0;
  ripP.x *= aspect;
  vec2 ripUv = vec2((ripP.x - tilt.x) / z, (ripP.y + 0.12 - tilt.y * 0.65) / z) * 1.42;

  float eps = 0.028;
  float h = heightAt(uv, uTime, ripUv, uRipple.z, uRipple.w);
  float hx = heightAt(uv + vec2(eps, 0.0), uTime, ripUv, uRipple.z, uRipple.w);
  float hy = heightAt(uv + vec2(0.0, eps), uTime, ripUv, uRipple.z, uRipple.w);

  vec3 N = normalize(vec3(h - hx, h - hy, 0.095));
  vec3 L = normalize(vec3(-0.38 + tilt.x * 1.8, 0.62 - tilt.y * 1.2, 0.86));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 H = normalize(L + V);

  float diff = clamp(dot(N, L), 0.0, 1.0);
  float spec = pow(max(dot(N, H), 0.0), 22.0);
  float fres = pow(1.0 - max(N.z, 0.0), 2.8);

  float ribbon = clamp(h * 4.4, 0.0, 1.0);
  float band = 0.5 + 0.5 * sin(ribbon * 6.28318 + uTime * 0.18);
  vec3 silkTint = mix(uGlow1, uGlow2, smoothstep(0.15, 0.88, ribbon));
  silkTint = mix(silkTint, uAccent, band * 0.22);

  // Subtle corner framing vignette
  float vig = smoothstep(1.95, 0.35, length((st - 0.5) * vec2(1.18, 1.08)));

  vec3 col;
  if (uDark > 0.5) {
    // Rich volumetric dark aurora ribbons preserving crisp contrast under glass cards
    vec3 deep = uBase * 0.84;
    col = mix(deep, silkTint * 0.62, ribbon * 0.52 * (0.5 + 0.5 * diff));
    col += uAccent * fres * 0.30;
    col += mix(uSparkle, vec3(1.0), 0.32) * spec * 0.44;
    col = mix(uBase * 0.68, col, 0.42 + 0.58 * vig);
  } else {
    // Luminous pearlescent porcelain silk calibrated for >= 4.5:1 dark ink readability
    vec3 tintSoft = mix(uBase, silkTint, 0.34);
    col = mix(uBase, tintSoft, smoothstep(0.08, 0.92, ribbon) * (0.45 + 0.55 * diff));
    col = mix(col, mix(uBase, uAccent, 0.14), fres * 0.28);
    col += mix(vec3(1.0), uSparkle, 0.22) * spec * 0.24;
    col = mix(mix(uBase, uGlow1, 0.12), col, 0.68 + 0.32 * vig);
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function parseCssRgb01(raw, fallback = [0.22, 0.52, 0.82]) {
  const s = String(raw || "").trim();
  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [
      parseInt(h.slice(0, 2), 16) / 255,
      parseInt(h.slice(2, 4), 16) / 255,
      parseInt(h.slice(4, 6), 16) / 255,
    ];
  }
  const rgb = s.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (rgb) {
    return [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255];
  }
  return fallback;
}

function isDarkTheme() {
  const cs = getComputedStyle(document.documentElement).colorScheme || "";
  if (cs.includes("dark")) return true;
  const theme = document.documentElement.dataset.theme || "";
  return theme === "midnight" || theme === "obsidian";
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

let state = {
  initialized: false,
  supported: false,
  enabled: true,
  paused: false,
  contextLost: false,
  canvas: null,
  gl: null,
  program: null,
  buffer: null,
  uniforms: null,
  rafId: 0,
  lastRenderTs: 0,
  lastFrameTs: 0,
  elapsedSec: 0,
  boostUntil: 0,
  framesDrawn: 0,
  width: 0,
  height: 0,
  targetPointer: [0, 0],
  pointer: [0, 0],
  ripple: [0.5, 0.5, 10, 0],
  palette: {
    base: [0.93, 0.95, 0.97],
    glow1: [0.74, 0.83, 0.93],
    glow2: [0.90, 0.85, 0.78],
    accent: [0.10, 0.34, 0.58],
    sparkle: [0.76, 0.58, 0.31],
    dark: 0,
  },
  customColors: null,
  reducedMotion: false,
  cleanup: null,
};

function syncRootClass() {
  if (typeof document === "undefined") return;
  const active = state.supported && state.enabled && !state.contextLost;
  document.documentElement.classList.toggle("has-webgl-shader", active);
}

function readThemePalette() {
  const cs = getComputedStyle(document.documentElement);
  const dark = isDarkTheme();
  const c = state.customColors;
  state.palette = {
    base: parseCssRgb01(cs.getPropertyValue("--bg-canvas"), dark ? [0.05, 0.08, 0.13] : [0.93, 0.95, 0.97]),
    glow1: c ? c[0] : parseCssRgb01(cs.getPropertyValue("--studio-glow-1"), dark ? [0.13, 0.34, 0.54] : [0.74, 0.83, 0.93]),
    glow2: c ? c[1] : parseCssRgb01(cs.getPropertyValue("--studio-glow-2"), dark ? [0.42, 0.32, 0.20] : [0.90, 0.85, 0.78]),
    accent: c ? c[2] : parseCssRgb01(cs.getPropertyValue("--accent"), dark ? [0.22, 0.74, 0.97] : [0.10, 0.34, 0.58]),
    sparkle: parseCssRgb01(cs.getPropertyValue("--sparkle-color"), dark ? [0.91, 0.79, 0.54] : [0.76, 0.58, 0.31]),
    dark: dark ? 1 : 0,
  };
}

export function setShaderCustomColors(c1Hex, c2Hex, c3Hex) {
  if (!c1Hex || !c2Hex || !c3Hex) {
    state.customColors = null;
  } else {
    state.customColors = [
      parseCssRgb01(c1Hex, [0.45, 0.65, 0.92]),
      parseCssRgb01(c2Hex, [0.90, 0.82, 0.74]),
      parseCssRgb01(c3Hex, [0.22, 0.58, 0.88]),
    ];
  }
  readThemePalette();
  uploadThemeUniforms();
}

function uploadThemeUniforms() {
  const { gl, uniforms, palette } = state;
  if (!gl || !uniforms || state.contextLost) return;
  gl.uniform3fv(uniforms.uBase, palette.base);
  gl.uniform3fv(uniforms.uGlow1, palette.glow1);
  gl.uniform3fv(uniforms.uGlow2, palette.glow2);
  gl.uniform3fv(uniforms.uAccent, palette.accent);
  gl.uniform3fv(uniforms.uSparkle, palette.sparkle);
  gl.uniform1f(uniforms.uDark, palette.dark);
}

function resizeCanvas() {
  const { canvas, gl, uniforms } = state;
  if (!canvas || !gl || state.contextLost) return;
  const vw = Math.max(320, window.innerWidth || 1280);
  const vh = Math.max(240, window.innerHeight || 720);
  let w = Math.round(vw * RENDER_SCALE);
  let h = Math.round(vh * RENDER_SCALE);
  if (w > MAX_W) {
    const s = MAX_W / w;
    w = MAX_W;
    h = Math.round(h * s);
  }
  if (h > MAX_H) {
    const s = MAX_H / h;
    h = MAX_H;
    w = Math.round(w * s);
  }
  w = Math.max(160, w);
  h = Math.max(120, h);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  state.width = w;
  state.height = h;
  gl.viewport(0, 0, w, h);
  if (uniforms?.uRes) {
    gl.uniform2f(uniforms.uRes, w, h);
  }
}

function drawOnce(nowMs) {
  const { gl, program, uniforms } = state;
  if (!gl || !program || !uniforms || state.contextLost) return;
  const dt = state.lastFrameTs > 0 ? Math.min(0.08, (nowMs - state.lastFrameTs) * 0.001) : 0.016;
  state.lastFrameTs = nowMs;

  if (!state.reducedMotion) {
    state.elapsedSec += dt;
    state.ripple[2] += dt;
  }
  // Smooth spring-like damping toward pointer
  const follow = Math.min(1, dt * 4.5);
  state.pointer[0] += (state.targetPointer[0] - state.pointer[0]) * follow;
  state.pointer[1] += (state.targetPointer[1] - state.pointer[1]) * follow;

  gl.useProgram(program);
  gl.uniform1f(uniforms.uTime, state.elapsedSec);
  gl.uniform2f(uniforms.uPointer, state.pointer[0], state.pointer[1]);
  gl.uniform4f(
    uniforms.uRipple,
    state.ripple[0],
    state.ripple[1],
    state.ripple[2],
    state.ripple[3]
  );
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  state.framesDrawn += 1;
  state.lastRenderTs = nowMs;
}

function shouldRunLoop() {
  return (
    state.supported &&
    state.enabled &&
    !state.paused &&
    !state.contextLost &&
    !state.reducedMotion &&
    typeof document !== "undefined" &&
    !document.hidden
  );
}

function stopLoop() {
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = 0;
  }
}

function loop(nowMs) {
  if (!shouldRunLoop()) {
    state.rafId = 0;
    return;
  }
  const boostActive = nowMs < state.boostUntil;
  const minInterval = boostActive ? 0 : AMBIENT_FRAME_MS;
  if (nowMs - state.lastRenderTs >= minInterval) {
    drawOnce(nowMs);
  }
  state.rafId = requestAnimationFrame(loop);
}

function ensureRunning() {
  if (!state.supported || !state.enabled || state.contextLost) return;
  if (state.reducedMotion) {
    if (!state.paused && !document.hidden) {
      drawOnce(performance.now());
    }
    return;
  }
  if (shouldRunLoop() && !state.rafId) {
    state.lastFrameTs = performance.now();
    state.rafId = requestAnimationFrame(loop);
  }
}

function buildProgram(gl) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, "aPos");
  gl.useProgram(prog);
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  state.buffer = buf;
  state.uniforms = {
    uRes: gl.getUniformLocation(prog, "uRes"),
    uTime: gl.getUniformLocation(prog, "uTime"),
    uPointer: gl.getUniformLocation(prog, "uPointer"),
    uRipple: gl.getUniformLocation(prog, "uRipple"),
    uBase: gl.getUniformLocation(prog, "uBase"),
    uGlow1: gl.getUniformLocation(prog, "uGlow1"),
    uGlow2: gl.getUniformLocation(prog, "uGlow2"),
    uAccent: gl.getUniformLocation(prog, "uAccent"),
    uSparkle: gl.getUniformLocation(prog, "uSparkle"),
    uDark: gl.getUniformLocation(prog, "uDark"),
  };
  return prog;
}

export function initShader3D(options = {}) {
  state.enabled = options.enabled !== false;
  if (state.initialized) {
    syncRootClass();
    if (state.enabled && !state.paused) ensureRunning();
    else stopLoop();
    return state.cleanup;
  }
  state.initialized = true;

  const canvas = document.getElementById("shader3dCanvas");
  if (!canvas || typeof canvas.getContext !== "function") {
    state.supported = false;
    syncRootClass();
    return () => {};
  }

  let gl = null;
  try {
    gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: "low-power",
    });
  } catch {
    gl = null;
  }

  if (!gl) {
    state.supported = false;
    syncRootClass();
    return () => {};
  }

  const prog = buildProgram(gl);
  if (!prog) {
    state.supported = false;
    syncRootClass();
    return () => {};
  }

  state.canvas = canvas;
  state.gl = gl;
  state.program = prog;
  state.supported = true;
  state.reducedMotion = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

  readThemePalette();
  resizeCanvas();
  uploadThemeUniforms();
  syncRootClass();

  if (state.enabled && !state.paused) {
    drawOnce(performance.now());
    ensureRunning();
  }

  const onResize = () => {
    resizeCanvas();
    if (state.enabled && !state.paused && !state.contextLost) {
      drawOnce(performance.now());
    }
  };

  const onPointerMove = (e) => {
    if (!state.enabled || state.paused || state.reducedMotion) return;
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    state.targetPointer[0] = (e.clientX / vw) * 2 - 1;
    state.targetPointer[1] = -((e.clientY / vh) * 2 - 1);
    state.boostUntil = performance.now() + BOOST_DURATION_MS;
    ensureRunning();
  };

  const onVisibility = () => {
    if (document.hidden) {
      stopLoop();
    } else if (state.enabled && !state.paused) {
      state.lastFrameTs = performance.now();
      ensureRunning();
    }
  };

  const reduceQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const onMotionChange = (e) => {
    state.reducedMotion = Boolean(e.matches);
    if (state.reducedMotion) {
      stopLoop();
      if (state.enabled && !state.paused) drawOnce(performance.now());
    } else {
      ensureRunning();
    }
  };

  const onContextLost = (e) => {
    e.preventDefault();
    state.contextLost = true;
    stopLoop();
    syncRootClass();
  };

  const onContextRestored = () => {
    state.contextLost = false;
    const rebuilt = buildProgram(gl);
    if (rebuilt) {
      state.program = rebuilt;
      readThemePalette();
      resizeCanvas();
      uploadThemeUniforms();
      syncRootClass();
      if (state.enabled && !state.paused) {
        drawOnce(performance.now());
        ensureRunning();
      }
    }
  };

  window.addEventListener("resize", onResize, { passive: true });
  document.addEventListener("pointermove", onPointerMove, { passive: true });
  document.addEventListener("visibilitychange", onVisibility);
  reduceQuery?.addEventListener?.("change", onMotionChange);
  canvas.addEventListener("webglcontextlost", onContextLost, false);
  canvas.addEventListener("webglcontextrestored", onContextRestored, false);

  state.cleanup = () => {
    stopLoop();
    window.removeEventListener("resize", onResize);
    document.removeEventListener("pointermove", onPointerMove);
    document.removeEventListener("visibilitychange", onVisibility);
    reduceQuery?.removeEventListener?.("change", onMotionChange);
    canvas.removeEventListener("webglcontextlost", onContextLost, false);
    canvas.removeEventListener("webglcontextrestored", onContextRestored, false);
    document.documentElement.classList.remove("has-webgl-shader");
    state.initialized = false;
  };
  return state.cleanup;
}

export function setShader3DEnabled(enabled) {
  state.enabled = Boolean(enabled);
  syncRootClass();
  if (state.enabled && !state.paused && state.supported && !state.contextLost) {
    readThemePalette();
    uploadThemeUniforms();
    drawOnce(performance.now());
    ensureRunning();
  } else {
    stopLoop();
  }
  return state.enabled;
}

export function setShader3DPaused(paused) {
  state.paused = Boolean(paused);
  if (state.paused) {
    stopLoop();
  } else if (state.enabled && state.supported && !state.contextLost) {
    state.lastFrameTs = performance.now();
    ensureRunning();
  }
}

export function refreshShaderTheme() {
  if (!state.supported || state.contextLost) return;
  readThemePalette();
  uploadThemeUniforms();
  if (state.enabled && !state.paused) {
    state.boostUntil = performance.now() + 550;
    drawOnce(performance.now());
    ensureRunning();
  }
}

export function triggerShaderPulse(clientX, clientY, strength = 1.0) {
  if (!state.supported || !state.enabled || state.paused || state.reducedMotion || state.contextLost) return;
  const vw = window.innerWidth || 1;
  const vh = window.innerHeight || 1;
  const nx = Number.isFinite(clientX) ? Math.max(0, Math.min(1, clientX / vw)) : 0.5;
  const ny = Number.isFinite(clientY) ? Math.max(0, Math.min(1, 1 - clientY / vh)) : 0.52;
  state.ripple = [nx, ny, 0, Math.max(0.3, Math.min(1.6, Number(strength) || 1.0))];
  state.boostUntil = performance.now() + BOOST_DURATION_MS;
  ensureRunning();
}

export function getShaderStats() {
  return {
    supported: state.supported,
    enabled: state.enabled,
    paused: state.paused,
    running: state.rafId !== 0,
    contextLost: state.contextLost,
    width: state.width,
    height: state.height,
    framesDrawn: state.framesDrawn,
  };
}
