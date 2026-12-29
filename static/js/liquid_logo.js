/**
 * WebGL2 Liquid Metal / Chrome Brand Logo — ported from paper-design/liquid-logo.
 * - Uses official #version 300 es liquidFragSource & parameter specs.
 * - Fast cached Poisson SDF bevel solver (128x128, 90 iterations -> <15ms, runs once).
 * - Automatically pauses when offscreen (IntersectionObserver), hidden, or reduced motion.
 * - Gracefully keeps crisp static SVG visible when WebGL2 is unavailable.
 */

export const LIQUID_LOGO_PARAM_SPECS = Object.freeze({
  patternScale: { min: 1, max: 10, step: 0.1, default: 2, label: "Tỉ lệ vân" },
  refraction: { min: 0, max: 0.06, step: 0.001, default: 0.015, label: "Tán sắc" },
  edge: { min: 0, max: 1, step: 0.01, default: 0.4, label: "Viền nổi" },
  patternBlur: { min: 0, max: 0.05, step: 0.001, default: 0.005, label: "Độ mềm" },
  liquid: { min: 0, max: 1, step: 0.01, default: 0.07, label: "Gợn lỏng" },
  speed: { min: 0, max: 1, step: 0.01, default: 0.3, label: "Tốc độ" },
});

export const DEFAULT_LIQUID_LOGO_PARAMS = Object.freeze(
  Object.fromEntries(
    Object.entries(LIQUID_LOGO_PARAM_SPECS).map(([k, v]) => [k, v.default])
  )
);

// Bold solid-silhouette LexiVault LV crest designed for thick liquid-metal beveling
export const LEXIVAULT_LIQUID_MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256"><path fill="#000000" d="M 38 54 A 14 14 0 0 1 52 40 H 78 A 14 14 0 0 1 92 54 V 162 H 204 A 14 14 0 0 1 218 176 V 202 A 14 14 0 0 1 204 216 H 56 A 18 18 0 0 1 38 198 Z"/><path fill="#000000" d="M 108 82 L 136 54 L 166 84 L 196 54 L 224 82 L 166 140 Z"/></svg>`;

const VERT_SRC = `#version 300 es
precision mediump float;

in vec2 a_position;
out vec2 vUv;

void main() {
    vUv = 0.5 * (a_position + 1.0);
    gl_Position = vec4(a_position, 0.0, 1.0);
}`;

// Official paper-design/liquid-logo fragment shader (#version 300 es)
const FRAG_SRC = `#version 300 es
precision mediump float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D u_image_texture;
uniform float u_time;
uniform float u_ratio;
uniform float u_img_ratio;
uniform float u_patternScale;
uniform float u_refraction;
uniform float u_edge;
uniform float u_patternBlur;
uniform float u_liquid;

#define TWO_PI 6.28318530718
#define PI 3.14159265358979323846

vec3 mod289(vec3 x) { return x - floor(x * (1. / 289.)) * 289.; }
vec2 mod289(vec2 x) { return x - floor(x * (1. / 289.)) * 289.; }
vec3 permute(vec3 x) { return mod289(((x*34.)+1.)*x); }
float snoise(vec2 v) {
    const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
    vec2 i = floor(v + dot(v, C.yy));
    vec2 x0 = v - i + dot(i, C.xx);
    vec2 i1;
    i1 = (x0.x > x0.y) ? vec2(1., 0.) : vec2(0., 1.);
    vec4 x12 = x0.xyxy + C.xxzz;
    x12.xy -= i1;
    i = mod289(i);
    vec3 p = permute(permute(i.y + vec3(0., i1.y, 1.)) + i.x + vec3(0., i1.x, 1.));
    vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.);
    m = m*m;
    m = m*m;
    vec3 x = 2. * fract(p * C.www) - 1.;
    vec3 h = abs(x) - 0.5;
    vec3 ox = floor(x + 0.5);
    vec3 a0 = x - ox;
    m *= 1.79284291400159 - 0.85373472095314 * (a0*a0 + h*h);
    vec3 g;
    g.x = a0.x * x0.x + h.x * x0.y;
    g.yz = a0.yz * x12.xz + h.yz * x12.yw;
    return 130. * dot(m, g);
}

vec2 get_img_uv() {
    vec2 img_uv = vUv;
    img_uv -= .5;
    if (u_ratio > u_img_ratio) {
        img_uv.x = img_uv.x * u_ratio / u_img_ratio;
    } else {
        img_uv.y = img_uv.y * u_img_ratio / u_ratio;
    }
    img_uv += .5;
    img_uv.y = 1. - img_uv.y;
    return img_uv;
}

vec2 rotate(vec2 uv, float th) {
    return mat2(cos(th), sin(th), -sin(th), cos(th)) * uv;
}

float get_color_channel(float c1, float c2, float stripe_p, vec3 w, float extra_blur, float b) {
    float ch = c2;
    float border = 0.;
    float blur = u_patternBlur + extra_blur;

    ch = mix(ch, c1, smoothstep(.0, blur, stripe_p));
    border = w[0];
    ch = mix(ch, c2, smoothstep(border - blur, border + blur, stripe_p));
    b = smoothstep(.2, .8, b);
    border = w[0] + .4 * (1. - b) * w[1];
    ch = mix(ch, c1, smoothstep(border - blur, border + blur, stripe_p));
    border = w[0] + .5 * (1. - b) * w[1];
    ch = mix(ch, c2, smoothstep(border - blur, border + blur, stripe_p));
    border = w[0] + w[1];
    ch = mix(ch, c1, smoothstep(border - blur, border + blur, stripe_p));
    float gradient_t = (stripe_p - w[0] - w[1]) / max(w[2], 0.001);
    float gradient = mix(c1, c2, smoothstep(0., 1., gradient_t));
    ch = mix(ch, gradient, smoothstep(border - blur, border + blur, stripe_p));
    return ch;
}

float get_img_frame_alpha(vec2 uv, float img_frame_width) {
    float img_frame_alpha = smoothstep(0., img_frame_width, uv.x) * smoothstep(1., 1. - img_frame_width, uv.x);
    img_frame_alpha *= smoothstep(0., img_frame_width, uv.y) * smoothstep(1., 1. - img_frame_width, uv.y);
    return img_frame_alpha;
}

void main() {
    vec2 uv = vUv;
    uv.y = 1. - uv.y;
    uv.x *= u_ratio;

    float diagonal = uv.x - uv.y;
    float t = .001 * u_time;

    vec2 img_uv = get_img_uv();
    vec4 img = texture(u_image_texture, img_uv);

    vec3 color1 = vec3(.98, 0.98, 1.);
    vec3 color2 = vec3(.1, .1, .1 + .1 * smoothstep(.7, 1.3, uv.x + uv.y));
    float edge = img.r;

    vec2 grad_uv = uv - .5;
    float dist = length(grad_uv + vec2(0., .2 * diagonal));
    grad_uv = rotate(grad_uv, (.25 - .2 * diagonal) * PI);

    float bulge = pow(1.8 * dist, 1.2);
    bulge = 1. - bulge;
    bulge *= pow(max(uv.y, 0.0001), .3);

    float cycle_width = max(u_patternScale, 0.5);
    float thin_strip_1_ratio = .12 / cycle_width * (1. - .4 * bulge);
    float thin_strip_2_ratio = .07 / cycle_width * (1. + .4 * bulge);
    float wide_strip_ratio = (1. - thin_strip_1_ratio - thin_strip_2_ratio);

    float thin_strip_1_width = cycle_width * thin_strip_1_ratio;
    float thin_strip_2_width = cycle_width * thin_strip_2_ratio;

    float opacity = 1. - smoothstep(.9 - .5 * u_edge, 1. - .5 * u_edge, edge);
    opacity *= get_img_frame_alpha(img_uv, 0.01);

    float noise = snoise(uv - t);
    edge += (1. - edge) * u_liquid * noise;

    float refr = clamp(1. - bulge, 0., 1.);
    float dir = grad_uv.x + diagonal;
    dir -= 2. * noise * diagonal * (smoothstep(0., 1., edge) * smoothstep(1., 0., edge));

    bulge *= clamp(pow(max(uv.y, 0.0001), .1), .3, 1.);
    dir *= (.1 + (1.1 - edge) * bulge);
    dir *= smoothstep(1., .7, edge);
    dir += .18 * (smoothstep(.1, .2, uv.y) * smoothstep(.4, .2, uv.y));
    dir += .03 * (smoothstep(.1, .2, 1. - uv.y) * smoothstep(.4, .2, 1. - uv.y));
    dir *= (.5 + .5 * pow(uv.y, 2.));
    dir *= cycle_width;
    dir -= t;

    float refr_r = refr + .03 * bulge * noise;
    float refr_b = 1.3 * refr;
    refr_r += 5. * (smoothstep(-.1, .2, uv.y) * smoothstep(.5, .1, uv.y)) * (smoothstep(.4, .6, bulge) * smoothstep(1., .4, bulge));
    refr_r -= diagonal;
    refr_b += (smoothstep(0., .4, uv.y) * smoothstep(.8, .1, uv.y)) * (smoothstep(.4, .6, bulge) * smoothstep(.8, .4, bulge));
    refr_b -= .2 * edge;
    refr_r *= u_refraction;
    refr_b *= u_refraction;

    vec3 w = vec3(thin_strip_1_width, thin_strip_2_width, wide_strip_ratio);
    w[1] -= .02 * smoothstep(.0, 1., edge + bulge);
    float r = get_color_channel(color1.r, color2.r, mod(dir + refr_r, 1.), w, 0.02 + .03 * u_refraction * bulge, bulge);
    float g = get_color_channel(color1.g, color2.g, mod(dir, 1.), w, 0.01 / max(0.05, 1. - diagonal), bulge);
    float b = get_color_channel(color1.b, color2.b, mod(dir - refr_b, 1.), w, .01, bulge);

    vec3 color = vec3(r, g, b) * opacity;
    fragColor = vec4(color, opacity);
}`;

let cachedMaskPromise = null;
let globalParams = { ...DEFAULT_LIQUID_LOGO_PARAMS };
let globalPaused = false;
const activeControllers = new Set();

function clampParams(partial = {}) {
  const out = { ...globalParams };
  for (const [k, spec] of Object.entries(LIQUID_LOGO_PARAM_SPECS)) {
    if (partial[k] !== undefined) {
      const n = Number(partial[k]);
      if (Number.isFinite(n)) {
        out[k] = Math.max(spec.min, Math.min(spec.max, n));
      }
    }
  }
  return out;
}

/**
 * Port of parseLogoImage() Poisson solver (Δu = -C) running at 128x128 x 90 iters (<15ms).
 */
function buildBrandBevelImageData() {
  if (cachedMaskPromise) return cachedMaskPromise;
  cachedMaskPromise = new Promise((resolve, reject) => {
    const SIZE = 128;
    const ITERS = 90;
    const shapeCanvas = document.createElement("canvas");
    shapeCanvas.width = SIZE;
    shapeCanvas.height = SIZE;
    const sCtx = shapeCanvas.getContext("2d");
    if (!sCtx) {
      reject(new Error("2d_ctx_unavailable"));
      return;
    }

    const img = new Image();
    img.onload = () => {
      sCtx.clearRect(0, 0, SIZE, SIZE);
      sCtx.drawImage(img, 0, 0, SIZE, SIZE);
      const src = sCtx.getImageData(0, 0, SIZE, SIZE).data;
      const total = SIZE * SIZE;
      const shapeMask = new Uint8Array(total);
      for (let i = 0; i < total; i++) {
        const px = i * 4;
        const r = src[px];
        const g = src[px + 1];
        const b = src[px + 2];
        const a = src[px + 3];
        shapeMask[i] = (r === 255 && g === 255 && b === 255 && a === 255) || a < 32 ? 0 : 1;
      }

      const boundary = new Uint8Array(total);
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const idx = y * SIZE + x;
          if (!shapeMask[idx]) continue;
          let isB = false;
          for (let ny = y - 1; ny <= y + 1 && !isB; ny++) {
            for (let nx = x - 1; nx <= x + 1 && !isB; nx++) {
              if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE || !shapeMask[ny * SIZE + nx]) {
                isB = true;
              }
            }
          }
          boundary[idx] = isB ? 1 : 0;
        }
      }

      let u = new Float32Array(total);
      let nextU = new Float32Array(total);
      const C = 0.01;
      for (let iter = 0; iter < ITERS; iter++) {
        for (let y = 1; y < SIZE - 1; y++) {
          const row = y * SIZE;
          for (let x = 1; x < SIZE - 1; x++) {
            const idx = row + x;
            if (!shapeMask[idx] || boundary[idx]) {
              nextU[idx] = 0;
              continue;
            }
            nextU[idx] = (C + u[idx + 1] + u[idx - 1] + u[idx + SIZE] + u[idx - SIZE]) * 0.25;
          }
        }
        const tmp = u;
        u = nextU;
        nextU = tmp;
      }

      let maxVal = 0.0001;
      for (let i = 0; i < total; i++) {
        if (u[i] > maxVal) maxVal = u[i];
      }

      const out = sCtx.createImageData(SIZE, SIZE);
      for (let i = 0; i < total; i++) {
        const px = i * 4;
        if (!shapeMask[i]) {
          out.data[px] = 255;
          out.data[px + 1] = 255;
          out.data[px + 2] = 255;
          out.data[px + 3] = 255;
        } else {
          const remapped = Math.pow(u[i] / maxVal, 1.85);
          const gray = Math.round(255 * (1 - remapped));
          out.data[px] = gray;
          out.data[px + 1] = gray;
          out.data[px + 2] = gray;
          out.data[px + 3] = 255;
        }
      }
      resolve(out);
    };
    img.onerror = () => reject(new Error("svg_decode_error"));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(LEXIVAULT_LIQUID_MARK_SVG)}`;
  });
  return cachedMaskPromise;
}

function compileShader(gl, src, type) {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

export async function mountLiquidLogoCanvas(canvasEl, options = {}) {
  if (!canvasEl || typeof canvasEl.getContext !== "function") return null;
  const maxSide = Number(options.resolution) || 256;
  const gl = canvasEl.getContext("webgl2", {
    antialias: true,
    alpha: true,
    premultipliedAlpha: true,
    powerPreference: "low-power",
  });
  if (!gl) return null;

  let imageData;
  try {
    imageData = await buildBrandBevelImageData();
  } catch {
    return null;
  }

  const vs = compileShader(gl, VERT_SRC, gl.VERTEX_SHADER);
  const fs = compileShader(gl, FRAG_SRC, gl.FRAGMENT_SHADER);
  if (!vs || !fs) return null;
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  gl.useProgram(program);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, "a_position");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const uniforms = {
    u_image_texture: gl.getUniformLocation(program, "u_image_texture"),
    u_time: gl.getUniformLocation(program, "u_time"),
    u_ratio: gl.getUniformLocation(program, "u_ratio"),
    u_img_ratio: gl.getUniformLocation(program, "u_img_ratio"),
    u_patternScale: gl.getUniformLocation(program, "u_patternScale"),
    u_refraction: gl.getUniformLocation(program, "u_refraction"),
    u_edge: gl.getUniformLocation(program, "u_edge"),
    u_patternBlur: gl.getUniformLocation(program, "u_patternBlur"),
    u_liquid: gl.getUniformLocation(program, "u_liquid"),
  };

  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    imageData.width,
    imageData.height,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    imageData.data
  );

  canvasEl.width = maxSide;
  canvasEl.height = maxSide;
  gl.viewport(0, 0, maxSide, maxSide);
  gl.uniform1i(uniforms.u_image_texture, 0);
  gl.uniform1f(uniforms.u_ratio, 1.0);
  gl.uniform1f(uniforms.u_img_ratio, imageData.width / imageData.height);

  let localParams = clampParams(options.params || globalParams);
  let destroyed = false;
  let paused = false;
  let visible = true;
  let rafId = 0;
  let totalTime = 1400; // Start on an appealing iridescent stripe phase
  let lastTs = 0;
  let framesDrawn = 0;
  const reduceQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let reducedMotion = Boolean(reduceQuery?.matches);

  const pushUniforms = () => {
    gl.useProgram(program);
    gl.uniform1f(uniforms.u_patternScale, localParams.patternScale);
    gl.uniform1f(uniforms.u_refraction, localParams.refraction);
    gl.uniform1f(uniforms.u_edge, localParams.edge);
    gl.uniform1f(uniforms.u_patternBlur, localParams.patternBlur);
    gl.uniform1f(uniforms.u_liquid, localParams.liquid);
  };

  const drawFrame = () => {
    if (destroyed) return;
    gl.useProgram(program);
    gl.uniform1f(uniforms.u_time, totalTime);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    framesDrawn += 1;
  };

  const shouldAnimate = () =>
    !destroyed && !paused && !globalPaused && visible && !document.hidden && !reducedMotion;

  const stop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const loop = (ts) => {
    if (!shouldAnimate()) {
      rafId = 0;
      return;
    }
    const dt = lastTs > 0 ? Math.min(60, ts - lastTs) : 16;
    lastTs = ts;
    totalTime += dt * localParams.speed;
    drawFrame();
    rafId = requestAnimationFrame(loop);
  };

  const start = () => {
    if (shouldAnimate() && !rafId) {
      lastTs = performance.now();
      rafId = requestAnimationFrame(loop);
    }
  };

  pushUniforms();
  drawFrame();
  start();

  const io =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver((entries) => {
          visible = entries.some((e) => e.isIntersecting);
          if (visible) start();
          else stop();
        })
      : null;
  io?.observe(canvasEl);

  const onVisibility = () => {
    if (document.hidden) stop();
    else start();
  };
  const onMotion = (e) => {
    reducedMotion = Boolean(e.matches);
    if (reducedMotion) {
      stop();
      drawFrame();
    } else {
      start();
    }
  };
  const onContextLost = (e) => {
    e.preventDefault();
    stop();
  };

  document.addEventListener("visibilitychange", onVisibility);
  reduceQuery?.addEventListener?.("change", onMotion);
  canvasEl.addEventListener("webglcontextlost", onContextLost, false);

  const controller = {
    updateParams(partial) {
      localParams = clampParams({ ...localParams, ...partial });
      pushUniforms();
      drawFrame();
    },
    setPaused(next) {
      paused = Boolean(next);
      if (paused) stop();
      else start();
    },
    getStats() {
      return {
        running: rafId !== 0,
        framesDrawn,
        resolution: maxSide,
        paused: paused || globalPaused,
      };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stop();
      io?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      reduceQuery?.removeEventListener?.("change", onMotion);
      canvasEl.removeEventListener("webglcontextlost", onContextLost, false);
      activeControllers.delete(controller);
      try {
        gl.deleteTexture(texture);
        gl.deleteBuffer(buf);
        gl.deleteProgram(program);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      } catch {
        // Ignore teardown errors.
      }
    },
  };

  activeControllers.add(controller);
  return controller;
}

let brandController = null;
let brandSupported = false;

export async function initBrandLiquidLogo(initialParams = null) {
  if (initialParams) {
    globalParams = clampParams(initialParams);
  }
  const canvas = document.getElementById("brandLiquidLogoCanvas");
  const mark = canvas?.closest(".brand-mark");
  if (!canvas || !mark) return null;
  if (brandController) {
    brandController.updateParams(globalParams);
    return brandController;
  }
  brandController = await mountLiquidLogoCanvas(canvas, {
    resolution: 192,
    params: globalParams,
  });
  if (brandController) {
    brandSupported = true;
    mark.classList.add("is-liquid-ready");
  }
  return brandController;
}

export function getLiquidLogoParams() {
  return { ...globalParams };
}

export function updateLiquidLogoParams(partial = {}) {
  globalParams = clampParams(partial);
  for (const ctrl of activeControllers) {
    ctrl.updateParams(globalParams);
  }
  return getLiquidLogoParams();
}

export function setLiquidLogoPaused(paused) {
  globalPaused = Boolean(paused);
  for (const ctrl of activeControllers) {
    ctrl.setPaused(globalPaused);
  }
}

export function getLiquidLogoStats() {
  return {
    supported: brandSupported,
    activeCount: activeControllers.size,
    running: brandController ? brandController.getStats().running : false,
    framesDrawn: brandController ? brandController.getStats().framesDrawn : 0,
    params: getLiquidLogoParams(),
  };
}
