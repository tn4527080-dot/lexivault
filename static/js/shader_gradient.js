/**
 * @shadergradient/react v2.4.25 background orchestrator for LexiVault.
 * - Dynamically mounts official <ShaderGradientCanvas> + <ShaderGradient> via importmap.
 * - Syncs curated 3-color palettes with all 6 LexiVault themes & custom presets.
 * - Automatically disables fallback shader3d.js once mounted (only 1 background WebGL canvas runs).
 * - If offline/unavailable, enables local shader3d.js with the exact same 3-color palette.
 */

import { setShader3DEnabled, setShaderCustomColors, refreshShaderTheme } from "./shader3d.js";
import { refreshGlassSnapshot } from "./glass.js";

export const THEME_GRADIENT_PALETTES = Object.freeze({
  fjord: { color1: "#9cc6f0", color2: "#e8d7c5", color3: "#cfe1f7", brightness: 1.25 },
  forest: { color1: "#98cbb2", color2: "#e3dbc5", color3: "#c5e2d2", brightness: 1.25 },
  midnight: { color1: "#1a5d9e", color2: "#5b419e", color3: "#1b8eb8", brightness: 1.1 },
  oxford: { color1: "#dfb7b0", color2: "#f0dfd0", color3: "#d49da6", brightness: 1.22 },
  sakura: { color1: "#f0b6ca", color2: "#f5e1d4", color3: "#dcc4eb", brightness: 1.26 },
  obsidian: { color1: "#6b471f", color2: "#2c2836", color3: "#b87a2e", brightness: 1.08 },
});

export const SHADER_GRADIENT_PRESETS = Object.freeze({
  auto: { id: "auto", label: "Theo nền", color1: "", color2: "", color3: "", type: "waterPlane" },
  aurora: { id: "aurora", label: "Cực quang", color1: "#38bdf8", color2: "#6366f1", color3: "#2dd4bf", type: "waterPlane" },
  sunset: { id: "sunset", label: "Hoàng hôn", color1: "#ff8c5a", color2: "#e8b89b", color3: "#b89ae6", type: "waterPlane" },
  emerald: { id: "emerald", label: "Ngọc lục", color1: "#34d399", color2: "#a7f3d0", color3: "#3b82f6", type: "plane" },
  rose: { id: "rose", label: "Hoa đào", color1: "#f472b6", color2: "#fde2e4", color3: "#a78bfa", type: "waterPlane" },
  obsidianGold: { id: "obsidianGold", label: "Vàng đen", color1: "#d99232", color2: "#2b2530", color3: "#7c5c38", type: "sphere" },
});

export const DEFAULT_SHADER_GRADIENT_CONFIG = Object.freeze({
  preset: "auto",
  type: "waterPlane", // "waterPlane" | "plane" | "sphere"
  color1: "",
  color2: "",
  color3: "",
  uSpeed: 0.28,
  uStrength: 2.6,
  uDensity: 1.3,
  uFrequency: 4.5,
  cDistance: 3.4,
  cPolarAngle: 115,
});

let state = {
  config: { ...DEFAULT_SHADER_GRADIENT_CONFIG },
  enabled: true,
  paused: false,
  mounted: false,
  failed: false,
  loading: false,
  root: null,
  react: null,
  sgModule: null,
  snapshotTimer: null,
};

function isDarkTheme() {
  const theme = document.documentElement.dataset.theme || "fjord";
  return theme === "midnight" || theme === "obsidian";
}

function safeHex(val, fallback) {
  return /^#[0-9a-f]{6}$/i.test(String(val || "").trim()) ? String(val).trim() : fallback;
}

export function resolveThemeGradientConfig(themeId, rawConfig = state.config) {
  const cfg = { ...DEFAULT_SHADER_GRADIENT_CONFIG, ...(rawConfig || {}) };
  const themePal = THEME_GRADIENT_PALETTES[themeId] || THEME_GRADIENT_PALETTES.fjord;
  const presetObj = SHADER_GRADIENT_PRESETS[cfg.preset] || SHADER_GRADIENT_PRESETS.auto;
  const usePresetColors = presetObj.id !== "auto" && presetObj.color1;

  const color1 = safeHex(cfg.color1, usePresetColors ? presetObj.color1 : themePal.color1);
  const color2 = safeHex(cfg.color2, usePresetColors ? presetObj.color2 : themePal.color2);
  const color3 = safeHex(cfg.color3, usePresetColors ? presetObj.color3 : themePal.color3);
  const type = ["waterPlane", "plane", "sphere"].includes(cfg.type) ? cfg.type : "waterPlane";
  const dark = themeId === "midnight" || themeId === "obsidian";

  return {
    ...cfg,
    type,
    color1,
    color2,
    color3,
    brightness: dark ? 1.08 : 1.22,
    uSpeed: Math.max(0.05, Math.min(1.0, Number(cfg.uSpeed) || 0.28)),
    uStrength: Math.max(0.4, Math.min(5.0, Number(cfg.uStrength) || 2.6)),
    uDensity: Math.max(0.5, Math.min(3.0, Number(cfg.uDensity) || 1.3)),
    uFrequency: Math.max(1.0, Math.min(8.0, Number(cfg.uFrequency) || 4.5)),
  };
}

function applyCssGradientVars(resolved) {
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty("--sg-c1", resolved.color1);
  rootStyle.setProperty("--sg-c2", resolved.color2);
  rootStyle.setProperty("--sg-c3", resolved.color3);
}

function scheduleGlassSnapshot() {
  clearTimeout(state.snapshotTimer);
  state.snapshotTimer = setTimeout(() => {
    refreshGlassSnapshot();
  }, 380);
}

function syncFallbackShader(resolved) {
  setShaderCustomColors(resolved.color1, resolved.color2, resolved.color3);
  if (!state.mounted) {
    setShader3DEnabled(state.enabled && !state.paused);
    refreshShaderTheme();
  } else {
    setShader3DEnabled(false);
  }
}

function renderReactTree() {
  if (!state.root || !state.react || !state.sgModule) return;
  const React = state.react;
  const { ShaderGradientCanvas, ShaderGradient } = state.sgModule;
  const themeId = document.documentElement.dataset.theme || "fjord";
  const resolved = resolveThemeGradientConfig(themeId, state.config);
  applyCssGradientVars(resolved);

  const reduced = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const shouldShow = state.enabled && !state.failed;
  document.documentElement.classList.toggle("has-shader-gradient", shouldShow && state.mounted);

  if (!shouldShow) {
    state.root.render(null);
    return;
  }

  class SgErrorBoundary extends React.Component {
    constructor(props) {
      super(props);
      this.state = { hasError: false };
    }
    static getDerivedStateFromError() {
      return { hasError: true };
    }
    componentDidCatch() {
      state.failed = true;
      state.mounted = false;
      document.documentElement.classList.remove("has-shader-gradient");
      syncFallbackShader(resolved);
    }
    render() {
      return this.state.hasError ? null : this.props.children;
    }
  }

  const animateMode = !state.paused && !document.hidden && !reduced ? "on" : "off";
  state.root.render(
    React.createElement(
      SgErrorBoundary,
      null,
      React.createElement(
        ShaderGradientCanvas,
        {
          style: {
            position: "fixed",
            inset: 0,
            width: "100%",
            height: "100%",
            pointerEvents: "none",
          },
          pixelDensity: 1,
          fov: 45,
          gl: { preserveDrawingBuffer: true, powerPreference: "low-power" },
        },
        React.createElement(ShaderGradient, {
          control: "props",
          animate: animateMode,
          type: resolved.type,
          color1: resolved.color1,
          color2: resolved.color2,
          color3: resolved.color3,
          uSpeed: resolved.uSpeed,
          uStrength: resolved.uStrength,
          uDensity: resolved.uDensity,
          uFrequency: resolved.uFrequency,
          cDistance: resolved.cDistance,
          cPolarAngle: resolved.cPolarAngle,
          lightType: "3d",
          brightness: resolved.brightness,
          grain: "off",
        })
      )
    )
  );
  scheduleGlassSnapshot();
}

export async function initShaderGradient(options = {}) {
  state.enabled = options.enabled !== false;
  if (options.config) {
    state.config = { ...DEFAULT_SHADER_GRADIENT_CONFIG, ...options.config };
  }
  const themeId = document.documentElement.dataset.theme || "fjord";
  const resolved = resolveThemeGradientConfig(themeId, state.config);
  applyCssGradientVars(resolved);
  setShaderCustomColors(resolved.color1, resolved.color2, resolved.color3);

  const host = document.getElementById("shaderGradientRoot");
  if (!host || state.loading || state.mounted) {
    if (state.mounted) renderReactTree();
    return;
  }

  if (!state.enabled) {
    setShader3DEnabled(false);
    document.documentElement.classList.remove("has-shader-gradient");
    return;
  }

  state.loading = true;
  try {
    const [ReactMod, ReactDomClient, sgMod] = await Promise.all([
      import("react"),
      import("react-dom/client"),
      import("@shadergradient/react"),
    ]);
    const React = ReactMod.default || ReactMod;
    const createRoot = ReactDomClient.createRoot || ReactDomClient.default?.createRoot;
    if (!createRoot || !sgMod?.ShaderGradientCanvas || !sgMod?.ShaderGradient) {
      throw new Error("shadergradient_exports_missing");
    }
    state.react = React;
    state.sgModule = sgMod;
    state.root = createRoot(host);
    state.mounted = true;
    state.failed = false;

    // Disable local fallback shader so strictly ONE background WebGL shader runs
    setShader3DEnabled(false);
    document.documentElement.classList.add("has-shader-gradient");
    renderReactTree();

    document.addEventListener("visibilitychange", () => {
      if (state.mounted) renderReactTree();
    });
  } catch {
    state.failed = true;
    state.mounted = false;
    document.documentElement.classList.remove("has-shader-gradient");
    syncFallbackShader(resolved);
    scheduleGlassSnapshot();
  } finally {
    state.loading = false;
  }
}

export function updateShaderGradientConfig(partial = {}) {
  state.config = { ...state.config, ...partial };
  const resolved = resolveThemeGradientConfig(document.documentElement.dataset.theme || "fjord", state.config);
  applyCssGradientVars(resolved);
  setShaderCustomColors(resolved.color1, resolved.color2, resolved.color3);
  if (state.mounted) {
    renderReactTree();
  } else {
    refreshShaderTheme();
    scheduleGlassSnapshot();
  }
  return getShaderGradientConfig();
}

export function refreshShaderGradientTheme() {
  const resolved = resolveThemeGradientConfig(document.documentElement.dataset.theme || "fjord", state.config);
  applyCssGradientVars(resolved);
  setShaderCustomColors(resolved.color1, resolved.color2, resolved.color3);
  if (state.mounted) {
    renderReactTree();
  } else {
    refreshShaderTheme();
    scheduleGlassSnapshot();
  }
}

export function setShaderGradientEnabled(enabled) {
  state.enabled = Boolean(enabled);
  if (state.mounted) {
    renderReactTree();
    document.documentElement.classList.toggle("has-shader-gradient", state.enabled && !state.failed);
    setShader3DEnabled(false);
  } else if (state.enabled && !state.failed) {
    initShaderGradient({ enabled: true, config: state.config });
  } else {
    setShader3DEnabled(state.enabled);
  }
  scheduleGlassSnapshot();
  return state.enabled;
}

export function setShaderGradientPaused(paused) {
  state.paused = Boolean(paused);
  if (state.mounted) {
    renderReactTree();
  } else {
    setShader3DEnabled(state.enabled && !state.paused);
  }
}

export function getShaderGradientConfig() {
  return { ...state.config };
}

export function getShaderGradientStats() {
  const resolved = resolveThemeGradientConfig(document.documentElement.dataset.theme || "fjord", state.config);
  return {
    mounted: state.mounted,
    failed: state.failed,
    enabled: state.enabled,
    paused: state.paused,
    dark: isDarkTheme(),
    preset: state.config.preset,
    type: resolved.type,
    colors: [resolved.color1, resolved.color2, resolved.color3],
  };
}
