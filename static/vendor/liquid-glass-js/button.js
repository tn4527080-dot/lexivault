/**
 * Hardened dashersw/liquid-glass-js Button (MIT License) for LexiVault.
 * Supports nested WebGL refraction sampling its parent Container's live canvas output.
 * Optimized to re-render on demand (init, parent render, resize, parameter change, hover/click)
 * rather than spinning an unbounded idle 60fps loop.
 */

(function (global) {
  "use strict";

  class Button extends global.Container {
    constructor(options = {}) {
      const text = options.text !== undefined ? String(options.text) : "Button";
      const fontSize = parseInt(options.size, 10) || 16;
      const onClick = options.onClick || null;
      const type = options.type || "pill"; // "rounded" | "circle" | "pill"
      const warp = options.warp !== undefined ? Boolean(options.warp) : false;
      const tintOpacity = options.tintOpacity !== undefined ? options.tintOpacity : 0.22;

      super({
        borderRadius: fontSize,
        type,
        tintOpacity,
        warp,
      });

      this.text = text;
      this.fontSize = fontSize;
      this.onClick = onClick;
      this.type = type;
      this.warp = warp;
      this.parent = null;
      this.isNestedGlass = false;

      this.element.classList.add("glass-button");
      if (this.type === "circle") this.element.classList.add("glass-button-circle");
      this.createTextElement();
      this.setupClickHandler();
      this.setSizeFromText();
    }

    static measureText(text, fontSize) {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      ctx.font = `600 ${fontSize}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
      return ctx.measureText(text);
    }

    setSizeFromText() {
      let width;
      let height;
      if (this.type === "circle") {
        const size = Math.max(38, Math.round(this.fontSize * 2.4));
        width = size;
        height = size;
        this.borderRadius = size * 0.5;
        this.element.style.width = `${width}px`;
        this.element.style.height = `${height}px`;
      } else if (this.type === "pill") {
        const metrics = Button.measureText(this.text, this.fontSize);
        width = Math.max(82, Math.ceil(metrics.width + this.fontSize * 2.2));
        height = Math.max(38, Math.ceil(this.fontSize + this.fontSize * 1.45));
        this.borderRadius = height * 0.5;
        this.element.style.width = `${width}px`;
        this.element.style.height = `${height}px`;
      } else {
        const metrics = Button.measureText(this.text, this.fontSize);
        width = Math.max(82, Math.ceil(metrics.width + this.fontSize * 2.2));
        height = Math.max(40, Math.ceil(this.fontSize + this.fontSize * 1.55));
        this.borderRadius = Math.min(height * 0.4, Math.max(12, this.fontSize));
        this.element.style.minWidth = `${width}px`;
        this.element.style.minHeight = `${height}px`;
      }

      this.width = width;
      this.height = height;
      this.element.style.borderRadius = `${this.borderRadius}px`;
      if (this.canvas) {
        this.canvas.width = width;
        this.canvas.height = height;
        this.canvas.style.width = `${width}px`;
        this.canvas.style.height = `${height}px`;
        this.canvas.style.borderRadius = `${this.borderRadius}px`;
        if (this.gl_refs?.gl && this.gl_refs?.program) {
          const gl = this.gl_refs.gl;
          gl.useProgram(this.gl_refs.program);
          gl.viewport(0, 0, width, height);
          if (this.gl_refs.resolutionLoc) gl.uniform2f(this.gl_refs.resolutionLoc, width, height);
          if (this.gl_refs.borderRadiusLoc) gl.uniform1f(this.gl_refs.borderRadiusLoc, this.borderRadius);
        }
      }
    }

    createTextElement() {
      this.textElement = document.createElement("span");
      this.textElement.className = "glass-button-text";
      this.textElement.textContent = this.text;
      this.textElement.style.fontSize = `${this.fontSize}px`;
      this.element.appendChild(this.textElement);
    }

    setupClickHandler() {
      if (!this.element) return;
      this.element.addEventListener("pointerenter", () => {
        if (this.render) this.render();
      });
      this.element.addEventListener("click", (e) => {
        e.preventDefault();
        if (this.render) this.render();
        if (typeof this.onClick === "function") this.onClick(this.text);
      });
    }

    setupAsNestedGlass() {
      if (this.parent && !this.isNestedGlass) {
        this.isNestedGlass = true;
        this.initNestedGlass();
      }
    }

    initWebGL() {
      if (this.parent && this.isNestedGlass) {
        this.initNestedGlass();
      } else {
        super.initWebGL();
      }
    }

    initNestedGlass() {
      if (this.destroyed || !this.parent || !this.gl) return;
      if (!this.parent.webglInitialized) {
        setTimeout(() => this.initNestedGlass(), 80);
        return;
      }
      this.setupDynamicNestedShader();
      this.webglInitialized = Boolean(this.gl_refs?.program);
    }

    setupDynamicNestedShader() {
      const gl = this.gl;
      const parentCanvas = this.parent.canvas;
      if (!gl || !parentCanvas || parentCanvas.width < 2 || parentCanvas.height < 2) return;

      // Clear prior program/texture if upgrading from standalone glass
      if (this.gl_refs?.texture) gl.deleteTexture(this.gl_refs.texture);
      if (this.gl_refs?.program) gl.deleteProgram(this.gl_refs.program);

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
        uniform float u_blurRadius;
        uniform float u_borderRadius;
        uniform vec2 u_buttonPosition;
        uniform vec2 u_containerPosition;
        uniform vec2 u_containerSize;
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
        varying vec2 v_texcoord;

        float roundedRectDistance(vec2 coord, vec2 size, float radius) {
          vec2 center = size * 0.5;
          vec2 pixelCoord = coord * size;
          vec2 toCorner = abs(pixelCoord - center) - (center - radius);
          return length(max(toCorner, 0.0)) + min(max(toCorner.x, toCorner.y), 0.0) - radius;
        }

        float circleDistance(vec2 coord, vec2 size, float radius) {
          return length(coord * size - size * 0.5) - radius;
        }

        bool isPill(vec2 size, float radius) {
          return abs(radius - size.y * 0.5) < 2.5 && size.x > size.y + 4.0;
        }

        bool isCircle(vec2 size, float radius) {
          float minDim = min(size.x, size.y);
          return abs(radius - minDim * 0.5) < 1.5 && abs(size.x - size.y) < 4.0;
        }

        float pillDistance(vec2 coord, vec2 size, float radius) {
          vec2 center = size * 0.5;
          vec2 p = coord * size;
          vec2 s = vec2(radius, center.y);
          vec2 e = vec2(max(radius, size.x - radius), center.y);
          vec2 axis = e - s;
          float lenSq = dot(axis, axis);
          if (lenSq > 0.0001) {
            float t = clamp(dot(p - s, axis) / lenSq, 0.0, 1.0);
            return length(p - (s + t * axis)) - radius;
          }
          return length(p - center) - radius;
        }

        void main() {
          vec2 coord = v_texcoord;
          vec2 safeRes = max(u_resolution, vec2(1.0));
          vec2 safeCont = max(u_containerSize, vec2(1.0));

          vec2 containerTopLeft = u_containerPosition - safeCont * 0.5;
          vec2 buttonTopLeft = u_buttonPosition - safeRes * 0.5;
          vec2 containerPixel = (buttonTopLeft - containerTopLeft) + coord * safeRes;
          vec2 baseUv = containerPixel / safeCont;

          float distFromEdgeShape;
          vec2 shapeNormal;
          if (isPill(safeRes, u_borderRadius)) {
            distFromEdgeShape = -pillDistance(coord, safeRes, u_borderRadius);
            vec2 dir = coord - vec2(0.5);
            shapeNormal = length(dir) > 0.0001 ? normalize(dir) : vec2(0.0, 1.0);
          } else if (isCircle(safeRes, u_borderRadius)) {
            distFromEdgeShape = -circleDistance(coord, safeRes, u_borderRadius);
            vec2 dir = coord - vec2(0.5);
            shapeNormal = length(dir) > 0.0001 ? normalize(dir) : vec2(0.0, 1.0);
          } else {
            distFromEdgeShape = -roundedRectDistance(coord, safeRes, u_borderRadius);
            vec2 dir = coord - vec2(0.5);
            shapeNormal = length(dir) > 0.0001 ? normalize(dir) : vec2(0.0, 1.0);
          }
          distFromEdgeShape = max(distFromEdgeShape, 0.0);

          float minSide = min(safeRes.x, safeRes.y);
          float distFromEdge = distFromEdgeShape / minSide;
          float baseI = 1.0 - exp(-distFromEdgeShape * u_baseDistance);
          float edgeI = exp(-distFromEdgeShape * u_edgeDistance);
          float rimI = exp(-distFromEdgeShape * u_rimDistance);

          float totalI = (u_warp > 0.5 ? baseI * u_baseIntensity : 0.0) + edgeI * u_edgeIntensity + rimI * u_rimIntensity;
          vec2 perp = vec2(-shapeNormal.y, shapeNormal.x);
          float ripple = sin(distFromEdge * 30.0) * u_rippleEffect * rimI * 0.14;
          vec2 texUv = clamp(baseUv + shapeNormal * (totalI + u_cornerBoost * rimI) + perp * ripple, 0.002, 0.998);

          vec4 color = vec4(0.0);
          vec2 texel = 1.0 / safeCont;
          float sigma = max(0.6, u_blurRadius * 0.36);
          float totalW = 0.0;
          for (float i = -2.0; i <= 2.0; i += 1.0) {
            for (float j = -2.0; j <= 2.0; j += 1.0) {
              float w = exp(-(i * i + j * j) / 4.5);
              color += texture2D(u_image, clamp(texUv + vec2(i, j) * texel * sigma, 0.002, 0.998)) * w;
              totalW += w;
            }
          }
          color /= max(totalW, 0.0001);

          vec3 tintGrad = mix(vec3(1.0), vec3(0.74, 0.78, 0.85), coord.y);
          vec3 mixed = mix(color.rgb, tintGrad, clamp(u_tintOpacity * 0.72, 0.0, 0.85));
          mixed *= mix(1.08, 0.92, coord.y);
          mixed += vec3(rimI * 0.24);

          float maskDist;
          if (isPill(safeRes, u_borderRadius)) maskDist = pillDistance(coord, safeRes, u_borderRadius);
          else if (isCircle(safeRes, u_borderRadius)) maskDist = circleDistance(coord, safeRes, u_borderRadius);
          else maskDist = roundedRectDistance(coord, safeRes, u_borderRadius);
          float mask = 1.0 - smoothstep(-1.0, 1.0, maskDist);

          gl_FragColor = vec4(mixed * mask, mask);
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

      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        parentCanvas.width,
        parentCanvas.height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      const refs = {
        gl,
        program,
        texture,
        positionBuffer,
        texcoordBuffer,
        positionLoc,
        texcoordLoc,
        resolutionLoc: gl.getUniformLocation(program, "u_resolution"),
        textureSizeLoc: gl.getUniformLocation(program, "u_textureSize"),
        blurRadiusLoc: gl.getUniformLocation(program, "u_blurRadius"),
        borderRadiusLoc: gl.getUniformLocation(program, "u_borderRadius"),
        buttonPositionLoc: gl.getUniformLocation(program, "u_buttonPosition"),
        containerPositionLoc: gl.getUniformLocation(program, "u_containerPosition"),
        containerSizeLoc: gl.getUniformLocation(program, "u_containerSize"),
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
        imageLoc: gl.getUniformLocation(program, "u_image"),
      };
      this.gl_refs = refs;

      gl.viewport(0, 0, Math.max(1, this.canvas.width), Math.max(1, this.canvas.height));
      gl.clearColor(0, 0, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      gl.enableVertexAttribArray(positionLoc);
      gl.vertexAttribPointer(positionLoc, 2, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, texcoordBuffer);
      gl.enableVertexAttribArray(texcoordLoc);
      gl.vertexAttribPointer(texcoordLoc, 2, gl.FLOAT, false, 0, 0);

      const gc = global.glassControls || {};
      gl.uniform2f(refs.resolutionLoc, Math.max(1, this.canvas.width), Math.max(1, this.canvas.height));
      gl.uniform2f(refs.textureSizeLoc, parentCanvas.width, parentCanvas.height);
      gl.uniform1f(refs.blurRadiusLoc, gc.blurRadius || 5.0);
      gl.uniform1f(refs.borderRadiusLoc, this.borderRadius);
      gl.uniform1f(refs.warpLoc, this.warp ? 1.0 : 0.0);
      gl.uniform1f(refs.edgeIntensityLoc, gc.edgeIntensity || 0.012);
      gl.uniform1f(refs.rimIntensityLoc, gc.rimIntensity || 0.055);
      gl.uniform1f(refs.baseIntensityLoc, gc.baseIntensity || 0.01);
      gl.uniform1f(refs.edgeDistanceLoc, gc.edgeDistance || 0.15);
      gl.uniform1f(refs.rimDistanceLoc, gc.rimDistance || 0.8);
      gl.uniform1f(refs.baseDistanceLoc, gc.baseDistance || 0.1);
      gl.uniform1f(refs.cornerBoostLoc, gc.cornerBoost || 0.022);
      gl.uniform1f(refs.rippleEffectLoc, gc.rippleEffect || 0.1);
      gl.uniform1f(refs.tintOpacityLoc, this.tintOpacity);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(refs.imageLoc, 0);

      this.render = () => {
        if (this.destroyed || !this.gl_refs?.gl || !this.parent?.canvas) return;
        const pCanvas = this.parent.canvas;
        if (pCanvas.width < 2 || pCanvas.height < 2) return;
        try {
          gl.useProgram(refs.program);
          gl.bindTexture(gl.TEXTURE_2D, refs.texture);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pCanvas);
          gl.uniform2f(refs.textureSizeLoc, pCanvas.width, pCanvas.height);
          gl.uniform2f(refs.containerSizeLoc, Math.max(1, this.parent.width), Math.max(1, this.parent.height));
          const bPos = this.getPosition();
          const cPos = this.parent.getPosition();
          gl.uniform2f(refs.buttonPositionLoc, bPos.x, bPos.y);
          gl.uniform2f(refs.containerPositionLoc, cPos.x, cPos.y);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        } catch {
          // Ignore transient upload errors during resize/teardown.
        }
      };

      this.render();
    }
  }

  global.Button = Button;
})(window);
