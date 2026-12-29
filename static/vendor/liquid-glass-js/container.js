/**
 * Crystal Meniscus dashersw/liquid-glass-js Container (MIT License) for LexiVault.
 * Features:
 * - Optical quarter-ellipse dome meniscus refraction matching iOS 26 crystal glass
 * - RGB chromatic dispersion along curved shoulders, dark inner absorption trough,
 *   sunlit top-left specular crescent rim, narrow bottom caustic bounce & hairline
 * - Adaptive 13-tap Gaussian blur + luma-preserving saturation boost
 * - Optional customSourceCanvas & sourceContainer for exact local preview refraction
 * - Lightweight throttled live sync (~180ms, 384x216) with pause/visibility guards
 * - Full destroy() cleanup releasing WebGL contexts cleanly
 */

(function (global) {
  "use strict";

  const DEFAULT_CONTROLS = {
    enabled: true,
    preset: "crystal",
    edgeIntensity: 0.028,
    rimIntensity: 0.085,
    baseIntensity: 0.015,
    edgeDistance: 0.14,
    rimDistance: 0.65,
    baseDistance: 0.1,
    cornerBoost: 0.028,
    rippleEffect: 0.08,
    blurRadius: 3.2,
    tintOpacity: 0.08,
    bevelWidth: 0.24,
    chromaticAberration: 0.14,
    specularIntensity: 1.0,
    saturation: 1.38,
    warp: false,
  };

  global.glassControls = Object.assign({}, DEFAULT_CONTROLS, global.glassControls || {});

  function parseCssColor(raw, fallback) {
    const s = String(raw || "").trim();
    if (/^#[0-9a-f]{3,6}$/i.test(s) || /^rgba?\(/i.test(s)) return s;
    return fallback;
  }

  class Container {
    static instances = [];
    static pageSnapshot = null;
    static snapshotWidth = 0;
    static snapshotHeight = 0;
    static viewportWidth = 1280;
    static viewportHeight = 720;
    static liveSyncTimer = 0;
    static liveSyncPaused = false;
    static liveSyncIntervalMs = 180;

    constructor(options = {}) {
      this.width = 0;
      this.height = 0;
      this.borderRadius = options.borderRadius !== undefined ? options.borderRadius : 24;
      this.type = options.type || "rounded"; // "rounded" | "circle" | "pill"
      this.tintOpacity = options.tintOpacity !== undefined ? options.tintOpacity : global.glassControls.tintOpacity;
      this.warp = options.warp !== undefined ? Boolean(options.warp) : undefined;
      this.customSourceCanvas = options.customSourceCanvas || null;
      this.sourceContainer = options.sourceContainer || null;
      this.attached = Boolean(options.targetElement);
      this.destroyed = false;

      this.canvas = null;
      this.element = options.targetElement || null;
      this.gl = null;
      this.gl_refs = {};
      this.webglInitialized = false;
      this.children = [];
      this.parent = null;
      this._onScroll = null;
      this._onResize = null;
      this._rafSize = 0;
      this._contextLostHandler = null;

      Container.instances.push(this);
      this.init();
      Container.startLiveSync();
    }

    static capturePageSnapshot(opts = {}) {
      const vw = Math.max(320, global.innerWidth || 1280);
      const vh = Math.max(240, global.innerHeight || 720);
      const maxW = opts.fast ? 384 : 768;
      const maxH = opts.fast ? 216 : 480;
      const scale = Math.min(1, maxW / vw, maxH / vh);
      const sw = Math.max(160, Math.round(vw * scale));
      const sh = Math.max(120, Math.round(vh * scale));

      let snap = Container.pageSnapshot;
      if (!snap || snap.width !== sw || snap.height !== sh) {
        snap = document.createElement("canvas");
        snap.width = sw;
        snap.height = sh;
        Container.pageSnapshot = snap;
      }
      Container.snapshotWidth = sw;
      Container.snapshotHeight = sh;
      Container.viewportWidth = vw;
      Container.viewportHeight = vh;

      const ctx = snap.getContext("2d");
      if (!ctx) return snap;

      const cs = getComputedStyle(document.documentElement);
      const bg = parseCssColor(cs.getPropertyValue("--bg-canvas"), "#edf2f7");
      const g1 = parseCssColor(cs.getPropertyValue("--sg-c1") || cs.getPropertyValue("--studio-glow-1"), "#bcd4ee");
      const g2 = parseCssColor(cs.getPropertyValue("--sg-c2") || cs.getPropertyValue("--studio-glow-2"), "#e5d8c8");
      const g3 = parseCssColor(cs.getPropertyValue("--sg-c3") || cs.getPropertyValue("--accent"), "#1a5694");

      ctx.clearRect(0, 0, sw, sh);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, sw, sh);

      // Composite live background WebGL shader canvas safely (same-origin, zero CORS taint)
      let drewShader = false;
      const candidates = [
        document.querySelector("#shaderGradientRoot canvas"),
        document.documentElement.classList.contains("has-webgl-shader")
          ? document.getElementById("shader3dCanvas")
          : null,
      ];
      for (const c of candidates) {
        if (c && c.width > 0 && c.height > 0) {
          try {
            ctx.drawImage(c, 0, 0, sw, sh);
            drewShader = true;
            break;
          } catch {
            // Fall through to gradient domes.
          }
        }
      }

      if (!drewShader) {
        const d1 = ctx.createRadialGradient(sw * 0.2, sh * 0.18, 10, sw * 0.2, sh * 0.18, sw * 0.62);
        d1.addColorStop(0, g1);
        d1.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = d1;
        ctx.globalAlpha = 0.78;
        ctx.fillRect(0, 0, sw, sh);

        const d2 = ctx.createRadialGradient(sw * 0.82, sh * 0.8, 10, sw * 0.82, sh * 0.8, sw * 0.58);
        d2.addColorStop(0, g2);
        d2.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = d2;
        ctx.globalAlpha = 0.72;
        ctx.fillRect(0, 0, sw, sh);

        const d3 = ctx.createRadialGradient(sw * 0.52, sh * 0.12, 10, sw * 0.52, sh * 0.12, sw * 0.48);
        d3.addColorStop(0, g3);
        d3.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = d3;
        ctx.globalAlpha = 0.34;
        ctx.fillRect(0, 0, sw, sh);
        ctx.globalAlpha = 1;
      }

      return snap;
    }

    static refreshSnapshot(opts = {}) {
      if (global.glassControls?.enabled === false) return;
      const snap = Container.capturePageSnapshot(opts);
      for (const inst of Container.instances) {
        if (inst.destroyed || inst.isNestedGlass || !inst.gl_refs?.gl || !inst.gl_refs?.texture) continue;
        const src = inst.customSourceCanvas || snap;
        if (!src || src.width < 2 || src.height < 2) continue;
        const gl = inst.gl_refs.gl;
        try {
          gl.useProgram(inst.gl_refs.program);
          gl.bindTexture(gl.TEXTURE_2D, inst.gl_refs.texture);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
          if (inst.gl_refs.textureSizeLoc) {
            gl.uniform2f(inst.gl_refs.textureSizeLoc, src.width, src.height);
          }
          inst.syncViewportUniform();
          inst.render();
        } catch {
          // Ignore lost context.
        }
      }
    }

    static hasActiveLiveTarget() {
      if (Container.liveSyncPaused || document.hidden || global.glassControls?.enabled === false) {
        return false;
      }
      const shaderEl =
        document.querySelector("#shaderGradientRoot canvas") ||
        (document.documentElement.classList.contains("has-webgl-shader")
          ? document.getElementById("shader3dCanvas")
          : null);
      if (!shaderEl || shaderEl.width < 2 || shaderEl.height < 2) return false;
      return Container.instances.some(
        (inst) => !inst.destroyed && !inst.isNestedGlass && !inst.customSourceCanvas && inst.webglInitialized
      );
    }

    static startLiveSync() {
      if (Container.liveSyncTimer) return;
      Container.liveSyncTimer = global.setInterval(() => {
        if (!Container.hasActiveLiveTarget()) return;
        Container.refreshSnapshot({ fast: true });
      }, Container.liveSyncIntervalMs);
    }

    static setLiveSyncPaused(paused) {
      Container.liveSyncPaused = Boolean(paused);
      if (!paused) {
        Container.refreshSnapshot({ fast: true });
      }
    }

    static updateAllUniforms() {
      const gc = global.glassControls || DEFAULT_CONTROLS;
      for (const inst of Container.instances) {
        if (inst.destroyed || !inst.gl_refs?.gl || !inst.gl_refs?.program) continue;
        const gl = inst.gl_refs.gl;
        try {
          gl.useProgram(inst.gl_refs.program);
          const refs = inst.gl_refs;
          if (refs.blurRadiusLoc) gl.uniform1f(refs.blurRadiusLoc, gc.blurRadius);
          if (refs.edgeIntensityLoc) gl.uniform1f(refs.edgeIntensityLoc, gc.edgeIntensity);
          if (refs.rimIntensityLoc) gl.uniform1f(refs.rimIntensityLoc, gc.rimIntensity);
          if (refs.baseIntensityLoc) gl.uniform1f(refs.baseIntensityLoc, gc.baseIntensity);
          if (refs.edgeDistanceLoc) gl.uniform1f(refs.edgeDistanceLoc, gc.edgeDistance);
          if (refs.rimDistanceLoc) gl.uniform1f(refs.rimDistanceLoc, gc.rimDistance);
          if (refs.baseDistanceLoc) gl.uniform1f(refs.baseDistanceLoc, gc.baseDistance);
          if (refs.cornerBoostLoc) gl.uniform1f(refs.cornerBoostLoc, gc.cornerBoost);
          if (refs.rippleEffectLoc) gl.uniform1f(refs.rippleEffectLoc, gc.rippleEffect);
          if (refs.bevelWidthLoc) gl.uniform1f(refs.bevelWidthLoc, gc.bevelWidth);
          if (refs.chromaticAberrationLoc) gl.uniform1f(refs.chromaticAberrationLoc, gc.chromaticAberration);
          if (refs.specularIntensityLoc) gl.uniform1f(refs.specularIntensityLoc, gc.specularIntensity);
          if (refs.saturationLoc) gl.uniform1f(refs.saturationLoc, gc.saturation);
          if (refs.warpLoc) gl.uniform1f(refs.warpLoc, (inst.warp !== undefined ? inst.warp : gc.warp) ? 1.0 : 0.0);
          if (refs.tintOpacityLoc) {
            gl.uniform1f(refs.tintOpacityLoc, gc.tintOpacity !== undefined ? gc.tintOpacity : inst.tintOpacity);
          }
          if (inst.render) inst.render();
        } catch {
          // Ignore context errors.
        }
      }
    }

    addChild(child) {
      this.children.push(child);
      child.parent = this;
      if (child.element && this.element) {
        this.element.appendChild(child.element);
      }
      if (typeof global.Button === "function" && child instanceof global.Button) {
        child.setupAsNestedGlass();
      }
      this.updateSizeFromDOM();
      return child;
    }

    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx > -1) {
        this.children.splice(idx, 1);
        child.parent = null;
        if (child.element && this.element?.contains(child.element)) {
          this.element.removeChild(child.element);
        }
        this.updateSizeFromDOM();
      }
    }

    syncViewportUniform() {
      if (!this.gl_refs?.gl || !this.gl_refs?.viewportSizeLoc) return;
      const gl = this.gl_refs.gl;
      if (this.sourceContainer) {
        const sr = this.sourceContainer.getBoundingClientRect();
        gl.uniform2f(
          this.gl_refs.viewportSizeLoc,
          Math.max(1, sr.width || this.customSourceCanvas?.width || 640),
          Math.max(1, sr.height || this.customSourceCanvas?.height || 240)
        );
      } else {
        gl.uniform2f(
          this.gl_refs.viewportSizeLoc,
          Container.viewportWidth,
          Container.viewportHeight
        );
      }
    }

    updateSourceCanvas(sourceCanvas) {
      if (this.destroyed || !sourceCanvas) return;
      this.customSourceCanvas = sourceCanvas;
      if (!this.gl_refs?.gl || !this.gl_refs?.texture) return;
      const gl = this.gl_refs.gl;
      try {
        gl.useProgram(this.gl_refs.program);
        gl.bindTexture(gl.TEXTURE_2D, this.gl_refs.texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
        if (this.gl_refs.textureSizeLoc) {
          gl.uniform2f(this.gl_refs.textureSizeLoc, sourceCanvas.width, sourceCanvas.height);
        }
        this.syncViewportUniform();
        if (this.render) this.render();
      } catch {
        // Ignore lost context.
      }
    }

    updateSizeFromDOM() {
      if (this.destroyed || !this.element || !this.canvas) return;
      if (this._rafSize) cancelAnimationFrame(this._rafSize);
      this._rafSize = requestAnimationFrame(() => {
        this._rafSize = 0;
        if (this.destroyed || !this.element || !this.canvas) return;
        const rect = this.element.getBoundingClientRect();
        let newWidth = Math.ceil(rect.width);
        let newHeight = Math.ceil(rect.height);
        if (newWidth < 4 || newHeight < 4) return;

        if (this.attached) {
          const cs = getComputedStyle(this.element);
          const parsedR = parseFloat(cs.borderTopLeftRadius);
          if (Number.isFinite(parsedR)) {
            this.borderRadius = Math.min(parsedR, Math.min(newWidth, newHeight) * 0.5);
          } else if (this.type === "pill") {
            this.borderRadius = newHeight * 0.5;
          }
        } else if (this.type === "circle") {
          const size = Math.max(newWidth, newHeight);
          newWidth = size;
          newHeight = size;
          this.borderRadius = size * 0.5;
          this.element.style.width = `${size}px`;
          this.element.style.height = `${size}px`;
          this.element.style.borderRadius = `${this.borderRadius}px`;
        } else if (this.type === "pill") {
          this.borderRadius = newHeight * 0.5;
          this.element.style.borderRadius = `${this.borderRadius}px`;
        }

        const dpr = this.customSourceCanvas ? Math.min(global.devicePixelRatio || 1, 2) : 1;
        const bufW = Math.max(2, Math.round(newWidth * dpr));
        const bufH = Math.max(2, Math.round(newHeight * dpr));

        if (newWidth !== this.width || newHeight !== this.height || this.canvas.width !== bufW || this.canvas.height !== bufH) {
          this.width = newWidth;
          this.height = newHeight;
          this.canvas.width = bufW;
          this.canvas.height = bufH;
          if (!this.attached) {
            this.canvas.style.width = `${newWidth}px`;
            this.canvas.style.height = `${newHeight}px`;
            this.canvas.style.borderRadius = `${this.borderRadius}px`;
          }

          if (this.gl_refs?.gl && this.gl_refs?.program) {
            const gl = this.gl_refs.gl;
            gl.useProgram(this.gl_refs.program);
            gl.viewport(0, 0, bufW, bufH);
            if (this.gl_refs.resolutionLoc) gl.uniform2f(this.gl_refs.resolutionLoc, newWidth, newHeight);
            if (this.gl_refs.borderRadiusLoc) gl.uniform1f(this.gl_refs.borderRadiusLoc, this.borderRadius);
            this.syncViewportUniform();
            if (this.render) this.render();
          }

          for (const child of this.children) {
            if (child.isNestedGlass && child.gl_refs?.gl && child.gl_refs?.texture) {
              const cgl = child.gl_refs.gl;
              cgl.useProgram(child.gl_refs.program);
              cgl.bindTexture(cgl.TEXTURE_2D, child.gl_refs.texture);
              cgl.texImage2D(cgl.TEXTURE_2D, 0, cgl.RGBA, newWidth, newHeight, 0, cgl.RGBA, cgl.UNSIGNED_BYTE, null);
              if (child.gl_refs.textureSizeLoc) cgl.uniform2f(child.gl_refs.textureSizeLoc, newWidth, newHeight);
              if (child.gl_refs.containerSizeLoc) cgl.uniform2f(child.gl_refs.containerSizeLoc, newWidth, newHeight);
              if (child.render) child.render();
            }
          }
        } else if (this.render && this.webglInitialized) {
          this.syncViewportUniform();
          this.render();
        }
      });
    }

    init() {
      this.createElement();
      this.setupCanvas();
      this.updateSizeFromDOM();
      if (!this.customSourceCanvas && !Container.pageSnapshot) {
        Container.capturePageSnapshot();
      }
      this.initWebGL();
    }

    createElement() {
      if (!this.attached) {
        this.element = document.createElement("div");
        this.element.className = "glass-container";
        if (this.type === "circle") this.element.classList.add("glass-container-circle");
        else if (this.type === "pill") this.element.classList.add("glass-container-pill");
        this.element.style.borderRadius = `${this.borderRadius}px`;
      } else {
        this.element.classList.add("lg-webgl-host");
        const pos = getComputedStyle(this.element).position;
        if (pos === "static") {
          this.element.style.position = "relative";
        }
      }

      this.canvas = document.createElement("canvas");
      this.canvas.className = "lg-webgl-canvas";
      this.canvas.setAttribute("aria-hidden", "true");
      if (!this.attached) {
        this.canvas.style.borderRadius = `${this.borderRadius}px`;
      }
      this.element.insertBefore(this.canvas, this.element.firstChild);
    }

    setupCanvas() {
      try {
        this.gl = this.canvas.getContext("webgl", {
          alpha: true,
          premultipliedAlpha: true,
          antialias: true,
          depth: false,
          stencil: false,
          preserveDrawingBuffer: true,
          powerPreference: "low-power",
        });
      } catch {
        this.gl = null;
      }
      if (!this.gl) return;

      this._contextLostHandler = (e) => {
        e.preventDefault();
        this.webglInitialized = false;
      };
      this.canvas.addEventListener("webglcontextlost", this._contextLostHandler, false);
    }

    getPosition() {
      if (!this.canvas) return { x: 0, y: 0 };
      const rect = this.canvas.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      if (this.sourceContainer) {
        const sr = this.sourceContainer.getBoundingClientRect();
        return { x: cx - sr.left, y: cy - sr.top };
      }
      return { x: cx, y: cy };
    }

    initWebGL() {
      if (this.destroyed || !this.gl) return;
      const src = this.customSourceCanvas || Container.pageSnapshot || Container.capturePageSnapshot();
      this.setupShader(src);
      this.webglInitialized = Boolean(this.gl_refs?.program);
      if (this.webglInitialized && this.element) {
        this.element.classList.add("lg-webgl-active");
      }
    }

    setupShader(snapshotCanvas) {
      const gl = this.gl;
      if (!gl || !snapshotCanvas) return;

      const vsSource = `
        attribute vec2 a_position;
        attribute vec2 a_texcoord;
        varying vec2 v_texcoord;
        void main() {
          gl_Position = vec4(a_position, 0.0, 1.0);
          v_texcoord = a_texcoord;
        }
      `;

      const fsSource = `
        precision mediump float;
        uniform sampler2D u_image;
        uniform vec2 u_resolution;
        uniform vec2 u_textureSize;
        uniform vec2 u_viewportSize;
        uniform float u_blurRadius;
        uniform float u_borderRadius;
        uniform vec2 u_containerPosition;
        uniform float u_warp;
        uniform float u_edgeIntensity;
        uniform float u_rimIntensity;
        uniform float u_baseIntensity;
        uniform float u_edgeDistance;
        uniform float u_rimDistance;
        uniform float u_baseDistance;
        uniform float u_cornerBoost;
        uniform float u_rippleEffect;
        uniform float u_tintOpacity;
        uniform float u_bevelWidth;
        uniform float u_chromaticAberration;
        uniform float u_specularIntensity;
        uniform float u_saturation;
        varying vec2 v_texcoord;

        float roundedRectDistance(vec2 coord, vec2 size, float radius) {
          vec2 center = size * 0.5;
          vec2 pixelCoord = coord * size;
          vec2 toCorner = abs(pixelCoord - center) - (center - radius);
          float outsideCorner = length(max(toCorner, 0.0));
          float insideCorner = min(max(toCorner.x, toCorner.y), 0.0);
          return outsideCorner + insideCorner - radius;
        }

        float circleDistance(vec2 coord, vec2 size, float radius) {
          vec2 pixelCoord = coord * size;
          return length(pixelCoord - size * 0.5) - radius;
        }

        bool isPill(vec2 size, float radius) {
          return abs(radius - size.y * 0.5) < 3.0 && size.x > size.y + 4.0;
        }

        bool isCircle(vec2 size, float radius) {
          float minDim = min(size.x, size.y);
          return abs(radius - minDim * 0.5) < 2.0 && abs(size.x - size.y) < 4.0;
        }

        float pillDistance(vec2 coord, vec2 size, float radius) {
          vec2 center = size * 0.5;
          vec2 pixelCoord = coord * size;
          vec2 capsuleStart = vec2(radius, center.y);
          vec2 capsuleEnd = vec2(max(radius, size.x - radius), center.y);
          vec2 axis = capsuleEnd - capsuleStart;
          float lenSq = dot(axis, axis);
          if (lenSq > 0.0001) {
            float t = clamp(dot(pixelCoord - capsuleStart, axis) / lenSq, 0.0, 1.0);
            return length(pixelCoord - (capsuleStart + t * axis)) - radius;
          }
          return length(pixelCoord - center) - radius;
        }

        vec2 computeOutwardNormal(vec2 coord, vec2 size, float radius) {
          vec2 p = coord * size;
          if (isPill(size, radius)) {
            vec2 cStart = vec2(radius, size.y * 0.5);
            vec2 cEnd = vec2(max(radius, size.x - radius), size.y * 0.5);
            vec2 axis = cEnd - cStart;
            float lenSq = dot(axis, axis);
            vec2 dir = lenSq > 0.0001
              ? p - (cStart + clamp(dot(p - cStart, axis) / lenSq, 0.0, 1.0) * axis)
              : p - size * 0.5;
            return length(dir) > 0.0001 ? normalize(dir) : vec2(0.0, -1.0);
          }
          if (isCircle(size, radius)) {
            vec2 dir = p - size * 0.5;
            return length(dir) > 0.0001 ? normalize(dir) : vec2(0.0, -1.0);
          }
          float eps = 1.0;
          float dx = roundedRectDistance((p + vec2(eps, 0.0)) / size, size, radius)
                   - roundedRectDistance((p - vec2(eps, 0.0)) / size, size, radius);
          float dy = roundedRectDistance((p + vec2(0.0, eps)) / size, size, radius)
                   - roundedRectDistance((p - vec2(0.0, eps)) / size, size, radius);
          vec2 g = vec2(dx, dy);
          return length(g) > 0.0001 ? normalize(g) : vec2(0.0, -1.0);
        }

        vec3 sampleBlur13(vec2 uv, vec2 texel, float sigma) {
          vec2 s1 = texel * sigma;
          vec2 s2 = s1 * 1.9;
          vec2 sd = s1 * 1.32;
          vec3 acc = texture2D(u_image, clamp(uv, 0.002, 0.998)).rgb * 0.22;
          acc += texture2D(u_image, clamp(uv + vec2( s1.x,  0.0), 0.002, 0.998)).rgb * 0.095;
          acc += texture2D(u_image, clamp(uv + vec2(-s1.x,  0.0), 0.002, 0.998)).rgb * 0.095;
          acc += texture2D(u_image, clamp(uv + vec2( 0.0,  s1.y), 0.002, 0.998)).rgb * 0.095;
          acc += texture2D(u_image, clamp(uv + vec2( 0.0, -s1.y), 0.002, 0.998)).rgb * 0.095;
          acc += texture2D(u_image, clamp(uv + vec2( sd.x,  sd.y), 0.002, 0.998)).rgb * 0.06;
          acc += texture2D(u_image, clamp(uv + vec2(-sd.x,  sd.y), 0.002, 0.998)).rgb * 0.06;
          acc += texture2D(u_image, clamp(uv + vec2( sd.x, -sd.y), 0.002, 0.998)).rgb * 0.06;
          acc += texture2D(u_image, clamp(uv + vec2(-sd.x, -sd.y), 0.002, 0.998)).rgb * 0.06;
          acc += texture2D(u_image, clamp(uv + vec2( s2.x,  0.0), 0.002, 0.998)).rgb * 0.04;
          acc += texture2D(u_image, clamp(uv + vec2(-s2.x,  0.0), 0.002, 0.998)).rgb * 0.04;
          acc += texture2D(u_image, clamp(uv + vec2( 0.0,  s2.y), 0.002, 0.998)).rgb * 0.04;
          acc += texture2D(u_image, clamp(uv + vec2( 0.0, -s2.y), 0.002, 0.998)).rgb * 0.04;
          return acc;
        }

        void main() {
          vec2 coord = v_texcoord;
          vec2 safeRes = max(u_resolution, vec2(1.0));
          vec2 safeVp = max(u_viewportSize, vec2(1.0));
          vec2 texel = 1.0 / max(u_textureSize, vec2(1.0));

          float signedDist;
          if (isPill(safeRes, u_borderRadius)) {
            signedDist = pillDistance(coord, safeRes, u_borderRadius);
          } else if (isCircle(safeRes, u_borderRadius)) {
            signedDist = circleDistance(coord, safeRes, u_borderRadius);
          } else {
            signedDist = roundedRectDistance(coord, safeRes, u_borderRadius);
          }
          float distIn = max(-signedDist, 0.0);
          vec2 shapeNormal = computeOutwardNormal(coord, safeRes, u_borderRadius);
          vec2 perp = vec2(-shapeNormal.y, shapeNormal.x);

          float minSide = min(safeRes.x, safeRes.y);
          float bevelPx = max(5.0, minSide * clamp(u_bevelWidth, 0.05, 0.48));
          float t = clamp(distIn / bevelPx, 0.0, 1.0);

          // Quarter-ellipse dome meniscus profile (steep optical curve near rim)
          float invT = 1.0 - t;
          float domeH = sqrt(max(0.0, 1.0 - invT * invT));
          float domeSlope = clamp(invT / max(domeH, 0.16), 0.0, 3.8);
          float meniscusCurve = pow(invT, 1.75) * (0.48 + 0.52 * (domeSlope / 3.8));

          float baseExp = 1.0 - exp(-distIn * u_baseDistance);
          float edgeExp = exp(-distIn * u_edgeDistance);
          float rimExp = exp(-distIn * u_rimDistance);

          float baseComponent = u_warp > 0.5 ? baseExp * u_baseIntensity : 0.0;
          float cornerProx = max(min(coord.x, 1.0 - coord.x), min(coord.y, 1.0 - coord.y));
          float cornerBoost = exp(-cornerProx * minSide * 0.28) * u_cornerBoost;
          float ripple = sin((distIn / minSide) * 26.0) * u_rippleEffect * rimExp * 0.08;

          float lensPull = meniscusCurve * (u_rimIntensity * 1.15 + u_edgeIntensity * 1.65)
            + edgeExp * u_edgeIntensity * 0.55
            + baseComponent
            + cornerBoost;

          vec2 pagePixel = u_containerPosition + (coord - 0.5) * safeRes;
          vec2 baseUv = pagePixel / safeVp;
          // Aspect-corrected outward bend pulls exterior horizon/landscape around curved rim
          vec2 refractVec = shapeNormal * lensPull * (safeVp.y / max(safeVp.x, safeVp.y)) + perp * ripple;
          vec2 refractVecScaled = vec2(refractVec.x * (safeVp.y / safeVp.x), refractVec.y);
          vec2 uvG = clamp(baseUv + refractVecScaled, 0.002, 0.998);

          // Chromatic dispersion (prismatic RGB separation inside thick meniscus bevel)
          float dispStrength = u_chromaticAberration * (meniscusCurve * 0.085 + rimExp * 0.018);
          vec2 dispOffset = vec2(shapeNormal.x * (safeVp.y / safeVp.x), shapeNormal.y) * dispStrength;
          vec2 uvR = clamp(uvG + dispOffset, 0.002, 0.998);
          vec2 uvB = clamp(uvG - dispOffset, 0.002, 0.998);

          // Adaptive Gaussian blur: slightly sharper through curved edge magnification, soft frost inside
          float sigma = max(0.35, u_blurRadius * (0.48 + 0.34 * t));
          vec3 colG = sampleBlur13(uvG, texel, sigma);
          float colR = mix(colG.r, texture2D(u_image, uvR).r, clamp(0.45 + 0.55 * invT, 0.0, 1.0));
          float colB = mix(colG.b, texture2D(u_image, uvB).b, clamp(0.45 + 0.55 * invT, 0.0, 1.0));
          vec3 glassRgb = vec3(colR, colG.g, colB);

          // Subtle internal-reflection prism tint at far curved shoulders
          float prismMask = smoothstep(0.0, 0.25, meniscusCurve) * invT * u_chromaticAberration * 0.32;
          glassRgb += vec3(0.18, 0.04, -0.14) * clamp(shapeNormal.x, 0.0, 1.0) * prismMask;
          glassRgb += vec3(-0.14, 0.06, 0.20) * clamp(-shapeNormal.x, 0.0, 1.0) * prismMask;

          // Vivid luma-preserving saturation boost so colors stay crystal-clear
          float luma = dot(glassRgb, vec3(0.2126, 0.7152, 0.0722));
          glassRgb = clamp(mix(vec3(luma), glassRgb, clamp(u_saturation, 0.5, 2.2)), 0.0, 1.0);

          // Dark inner glass-wall absorption trough (creates thick 3D crystal lip)
          float troughBand = smoothstep(0.03, 0.20, t) * (1.0 - smoothstep(0.36, 0.88, t));
          float wallBias = 0.48 + 0.52 * clamp(shapeNormal.y * 0.65 + abs(shapeNormal.x) * 0.72 + 0.22, 0.0, 1.0);
          glassRgb *= 1.0 - troughBand * wallBias * 0.39 * clamp(u_specularIntensity, 0.0, 1.8);

          // Subtle airy cool tint (kept low so refraction dominates)
          vec3 verticalTint = mix(vec3(1.0), vec3(0.84, 0.90, 0.96), coord.y);
          glassRgb = mix(glassRgb, verticalTint, clamp(u_tintOpacity * 0.62, 0.0, 0.65));

          // Sunlit top-left crescent specular rim + soft upper glass dome sheen
          vec2 sunDir = normalize(vec2(-0.52, -0.85));
          float sunDot = clamp(dot(shapeNormal, sunDir), 0.0, 1.0);
          float specScale = clamp(u_specularIntensity, 0.0, 2.0);

          float topRidge = exp(-distIn * 1.15) * clamp(-shapeNormal.y * 0.9 + 0.1, 0.0, 1.0) * 0.62;
          float topLeftCrescent = exp(-distIn * 0.45) * pow(sunDot, 1.7) * 0.52;
          float upperDomeSheen = (1.0 - smoothstep(0.0, 0.58, coord.y)) * (0.09 + 0.10 * invT);
          glassRgb += vec3(0.98, 0.995, 1.0) * (topRidge + topLeftCrescent + upperDomeSheen) * specScale;

          // Narrow bottom caustic bounce rim & lower-right specular catch
          float causticBand = exp(-pow((distIn - max(2.2, bevelPx * 0.18)) / max(1.8, bevelPx * 0.14), 2.0));
          float bottomArc = pow(clamp(shapeNormal.y, 0.0, 1.0), 1.45);
          float rightEdgeCatch = exp(-distIn * 0.72) * pow(clamp(dot(shapeNormal, normalize(vec2(0.82, 0.57))), 0.0, 1.0), 2.4);
          float leftEdgeCatch = exp(-distIn * 0.85) * pow(clamp(dot(shapeNormal, normalize(vec2(-0.88, -0.47))), 0.0, 1.0), 2.8);
          glassRgb += vec3(0.93, 0.98, 1.0) * (causticBand * bottomArc * 0.46 + rightEdgeCatch * 0.42 + leftEdgeCatch * 0.36) * specScale;

          // Crisp outer crystal hairline
          float outerHairline = (1.0 - smoothstep(0.0, 1.9, distIn)) * (0.38 + 0.42 * sunDot + 0.24 * bottomArc);
          glassRgb = mix(glassRgb, vec3(1.0), clamp(outerHairline * 0.82 * specScale, 0.0, 0.9));

          float mask = 1.0 - smoothstep(-1.0, 1.0, signedDist);
          glassRgb = clamp(glassRgb, 0.0, 1.0);
          gl_FragColor = vec4(glassRgb * mask, mask);
        }
      `;

      const program = this.createProgram(gl, vsSource, fsSource);
      if (!program) return;
      gl.useProgram(program);

      const positionBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

      const texcoordBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, texcoordBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 0]), gl.STATIC_DRAW);

      const positionLoc = gl.getAttribLocation(program, "a_position");
      const texcoordLoc = gl.getAttribLocation(program, "a_texcoord");
      const refs = {
        gl,
        program,
        positionBuffer,
        texcoordBuffer,
        positionLoc,
        texcoordLoc,
        resolutionLoc: gl.getUniformLocation(program, "u_resolution"),
        textureSizeLoc: gl.getUniformLocation(program, "u_textureSize"),
        viewportSizeLoc: gl.getUniformLocation(program, "u_viewportSize"),
        blurRadiusLoc: gl.getUniformLocation(program, "u_blurRadius"),
        borderRadiusLoc: gl.getUniformLocation(program, "u_borderRadius"),
        containerPositionLoc: gl.getUniformLocation(program, "u_containerPosition"),
        warpLoc: gl.getUniformLocation(program, "u_warp"),
        edgeIntensityLoc: gl.getUniformLocation(program, "u_edgeIntensity"),
        rimIntensityLoc: gl.getUniformLocation(program, "u_rimIntensity"),
        baseIntensityLoc: gl.getUniformLocation(program, "u_baseIntensity"),
        edgeDistanceLoc: gl.getUniformLocation(program, "u_edgeDistance"),
        rimDistanceLoc: gl.getUniformLocation(program, "u_rimDistance"),
        baseDistanceLoc: gl.getUniformLocation(program, "u_baseDistance"),
        cornerBoostLoc: gl.getUniformLocation(program, "u_cornerBoost"),
        rippleEffectLoc: gl.getUniformLocation(program, "u_rippleEffect"),
        tintOpacityLoc: gl.getUniformLocation(program, "u_tintOpacity"),
        bevelWidthLoc: gl.getUniformLocation(program, "u_bevelWidth"),
        chromaticAberrationLoc: gl.getUniformLocation(program, "u_chromaticAberration"),
        specularIntensityLoc: gl.getUniformLocation(program, "u_specularIntensity"),
        saturationLoc: gl.getUniformLocation(program, "u_saturation"),
        imageLoc: gl.getUniformLocation(program, "u_image"),
        texture: null,
      };

      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, snapshotCanvas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      refs.texture = texture;
      this.gl_refs = refs;

      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      gl.enableVertexAttribArray(positionLoc);
      gl.vertexAttribPointer(positionLoc, 2, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, texcoordBuffer);
      gl.enableVertexAttribArray(texcoordLoc);
      gl.vertexAttribPointer(texcoordLoc, 2, gl.FLOAT, false, 0, 0);

      const gc = global.glassControls || DEFAULT_CONTROLS;
      const cssW = Math.max(1, this.width || this.canvas.width);
      const cssH = Math.max(1, this.height || this.canvas.height);
      gl.viewport(0, 0, Math.max(1, this.canvas.width), Math.max(1, this.canvas.height));
      gl.clearColor(0, 0, 0, 0);
      gl.uniform2f(refs.resolutionLoc, cssW, cssH);
      gl.uniform2f(refs.textureSizeLoc, snapshotCanvas.width, snapshotCanvas.height);
      this.syncViewportUniform();
      gl.uniform1f(refs.blurRadiusLoc, gc.blurRadius);
      gl.uniform1f(refs.borderRadiusLoc, this.borderRadius);
      gl.uniform1f(refs.warpLoc, (this.warp !== undefined ? this.warp : gc.warp) ? 1.0 : 0.0);
      gl.uniform1f(refs.edgeIntensityLoc, gc.edgeIntensity);
      gl.uniform1f(refs.rimIntensityLoc, gc.rimIntensity);
      gl.uniform1f(refs.baseIntensityLoc, gc.baseIntensity);
      gl.uniform1f(refs.edgeDistanceLoc, gc.edgeDistance);
      gl.uniform1f(refs.rimDistanceLoc, gc.rimDistance);
      gl.uniform1f(refs.baseDistanceLoc, gc.baseDistance);
      gl.uniform1f(refs.cornerBoostLoc, gc.cornerBoost);
      gl.uniform1f(refs.rippleEffectLoc, gc.rippleEffect);
      gl.uniform1f(refs.tintOpacityLoc, gc.tintOpacity !== undefined ? gc.tintOpacity : this.tintOpacity);
      gl.uniform1f(refs.bevelWidthLoc, gc.bevelWidth);
      gl.uniform1f(refs.chromaticAberrationLoc, gc.chromaticAberration);
      gl.uniform1f(refs.specularIntensityLoc, gc.specularIntensity);
      gl.uniform1f(refs.saturationLoc, gc.saturation);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(refs.imageLoc, 0);

      this.startRenderLoop();
    }

    startRenderLoop() {
      const render = () => {
        if (this.destroyed || !this.gl_refs?.gl || !this.gl_refs?.program) return;
        const gl = this.gl_refs.gl;
        if (this.canvas.width < 2 || this.canvas.height < 2) return;
        gl.useProgram(this.gl_refs.program);
        gl.clear(gl.COLOR_BUFFER_BIT);
        const pos = this.getPosition();
        gl.uniform2f(this.gl_refs.containerPositionLoc, pos.x, pos.y);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        for (const child of this.children) {
          if (child && child.isNestedGlass && typeof child.render === "function") {
            child.render();
          }
        }
      };

      this.render = render;
      render();

      this._onScroll = () => render();
      this._onResize = () => {
        Container.viewportWidth = Math.max(320, global.innerWidth || 1280);
        Container.viewportHeight = Math.max(240, global.innerHeight || 720);
        this.syncViewportUniform();
        this.updateSizeFromDOM();
      };
      global.addEventListener("scroll", this._onScroll, { passive: true });
      global.addEventListener("resize", this._onResize, { passive: true });
    }

    createProgram(gl, vsSource, fsSource) {
      const vs = this.compileShader(gl, gl.VERTEX_SHADER, vsSource);
      const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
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
      return program;
    }

    compileShader(gl, type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    }

    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      if (this._rafSize) cancelAnimationFrame(this._rafSize);
      if (this._onScroll) global.removeEventListener("scroll", this._onScroll);
      if (this._onResize) global.removeEventListener("resize", this._onResize);

      for (const child of [...this.children]) {
        if (child && typeof child.destroy === "function") child.destroy();
      }
      this.children = [];

      if (this.canvas && this._contextLostHandler) {
        this.canvas.removeEventListener("webglcontextlost", this._contextLostHandler, false);
      }

      if (this.gl_refs?.gl) {
        const gl = this.gl_refs.gl;
        try {
          if (this.gl_refs.texture) gl.deleteTexture(this.gl_refs.texture);
          if (this.gl_refs.positionBuffer) gl.deleteBuffer(this.gl_refs.positionBuffer);
          if (this.gl_refs.texcoordBuffer) gl.deleteBuffer(this.gl_refs.texcoordBuffer);
          if (this.gl_refs.program) gl.deleteProgram(this.gl_refs.program);
          gl.getExtension("WEBGL_lose_context")?.loseContext();
        } catch {
          // Ignore teardown errors.
        }
      }

      this.canvas?.remove();
      if (this.attached && this.element) {
        this.element.classList.remove("lg-webgl-host", "lg-webgl-active");
      } else if (this.element) {
        this.element.remove();
      }
      this.gl = null;
      this.gl_refs = {};
      this.render = null;

      const idx = Container.instances.indexOf(this);
      if (idx > -1) Container.instances.splice(idx, 1);

      if (Container.instances.length === 0 && Container.liveSyncTimer) {
        global.clearInterval(Container.liveSyncTimer);
        Container.liveSyncTimer = 0;
      }
    }
  }

  global.Container = Container;
})(window);
