/**
 * Interactive 360° Studio 3D Product Viewer built with React 19 + @react-three/fiber v9 + @react-three/drei v10.
 * Zero bundler required (loaded via pinned <script type="importmap">).
 * - Strict React/R3F major version pairing matrix exported as R3F_COMPAT_MATRIX.
 * - Procedural studio softbox <Environment resolution={256} frames={1}> + <Lightformer> (zero external .hdr files).
 * - Zero setState inside useFrame (direct ref mutation only).
 * - Clean mount/unmount so zero GPU resources are held outside Studio 3D.
 */

export const R3F_COMPAT_MATRIX = Object.freeze({
  react18: {
    react: "18.x",
    r3f: "@react-three/fiber@^8",
    drei: "@react-three/drei@^9",
    three: ">=0.158.0",
  },
  react19: {
    react: "19.x",
    r3f: "@react-three/fiber@^9",
    drei: "@react-three/drei@^10",
    three: ">=0.159.0",
  },
  active: {
    react: "19.1.0",
    r3f: "9.1.2",
    drei: "10.0.7",
    shaderGradient: "2.4.25",
    three: "0.170.0",
  },
});

const STUDIO_LIGHTS = {
  studio: {
    key: "#ffffff",
    keyIntensity: 2.2,
    fill: "#cfe3ff",
    rim: "#f4a636",
    rimIntensity: 1.5,
    soft1: "#ffffff",
    soft2: "#dbeafe",
    soft3: "#fef3c7",
    ambient: 0.48,
  },
  sunset: {
    key: "#ffd4b3",
    keyIntensity: 2.4,
    fill: "#c084fc",
    rim: "#fb923c",
    rimIntensity: 1.9,
    soft1: "#fed7aa",
    soft2: "#f9a8d4",
    soft3: "#a78bfa",
    ambient: 0.42,
  },
  cyber: {
    key: "#bae6fd",
    keyIntensity: 2.3,
    fill: "#818cf8",
    rim: "#38bdf8",
    rimIntensity: 2.2,
    soft1: "#7dd3fc",
    soft2: "#818cf8",
    soft3: "#2dd4bf",
    ambient: 0.36,
  },
};

function createStudioComponents(React, THREE, r3f, drei) {
  const h = React.createElement;
  const { Canvas, useFrame } = r3f;
  const { OrbitControls, Environment, Lightformer, ContactShadows, Float, RoundedBox } = drei;

  function useHoverScale(ref, targetScale) {
    useFrame((_, delta) => {
      if (!ref.current) return;
      const d = Math.min(0.05, delta);
      const cur = ref.current.scale.x;
      const next = cur + (targetScale - cur) * Math.min(1, d * 9);
      ref.current.scale.set(next, next, next);
    });
  }

  /* Product 1: Sculpted LexiVault 3D Glass Card with architectural L cradle + Gold V chevron */
  function LexiVaultCardModel({ reducedMotion }) {
    const groupRef = React.useRef(null);
    const ringRef = React.useRef(null);
    const [hovered, setHovered] = React.useState(false);

    useHoverScale(groupRef, hovered ? 1.045 : 1.0);
    useFrame((_, delta) => {
      if (ringRef.current && !reducedMotion) {
        ringRef.current.rotation.z += Math.min(0.05, delta) * 0.45;
      }
    });

    return h(
      "group",
      {
        ref: groupRef,
        onPointerOver: (e) => { e.stopPropagation(); setHovered(true); },
        onPointerOut: () => setHovered(false),
      },
      // Outer glass sleeve
      h(
        RoundedBox,
        { args: [2.28, 1.56, 0.16], radius: 0.14, smoothness: 4, castShadow: true, receiveShadow: true },
        h("meshPhysicalMaterial", {
          color: "#dbeafe",
          transparent: true,
          opacity: 0.42,
          roughness: 0.08,
          metalness: 0.05,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
          ior: 1.48,
          reflectivity: 0.9,
        })
      ),
      // Inner deep sapphire-navy core plate
      h(
        RoundedBox,
        { args: [2.02, 1.32, 0.09], radius: 0.1, smoothness: 4, castShadow: true },
        h("meshStandardMaterial", {
          color: "#123763",
          metalness: 0.52,
          roughness: 0.24,
        })
      ),
      // White architectural L cradle (vertical leg + horizontal leg)
      h(
        "mesh",
        { position: [-0.52, 0.02, 0.075], castShadow: true },
        h("boxGeometry", { args: [0.22, 0.88, 0.07] }),
        h("meshStandardMaterial", { color: "#f8fafc", metalness: 0.25, roughness: 0.22 })
      ),
      h(
        "mesh",
        { position: [-0.12, -0.32, 0.075], castShadow: true },
        h("boxGeometry", { args: [1.02, 0.2, 0.07] }),
        h("meshStandardMaterial", { color: "#f8fafc", metalness: 0.25, roughness: 0.22 })
      ),
      // Retention Gold flipped chevron V (2 crisp 45-degree arms)
      h(
        "mesh",
        { position: [0.18, 0.15, 0.085], rotation: [0, 0, Math.PI / 4], castShadow: true },
        h("boxGeometry", { args: [0.19, 0.52, 0.08] }),
        h("meshStandardMaterial", { color: "#f4a636", metalness: 0.88, roughness: 0.16 })
      ),
      h(
        "mesh",
        { position: [0.43, 0.15, 0.085], rotation: [0, 0, -Math.PI / 4], castShadow: true },
        h("boxGeometry", { args: [0.19, 0.52, 0.08] }),
        h("meshStandardMaterial", { color: "#f4a636", metalness: 0.88, roughness: 0.16 })
      ),
      // Back emblem stripe so 360° back view looks intentional & finished
      h(
        "mesh",
        { position: [0, 0, -0.072] },
        h("boxGeometry", { args: [1.45, 0.18, 0.03] }),
        h("meshStandardMaterial", { color: "#f4a636", metalness: 0.84, roughness: 0.2 })
      ),
      h(
        "mesh",
        { position: [0, 0.28, -0.072] },
        h("boxGeometry", { args: [0.9, 0.08, 0.03] }),
        h("meshStandardMaterial", { color: "#e2e8f0", metalness: 0.4, roughness: 0.25 })
      ),
      // Orbiting fine gold halo ring
      h(
        "mesh",
        { ref: ringRef, rotation: [Math.PI * 0.42, 0.28, 0] },
        h("torusGeometry", { args: [1.58, 0.018, 16, 84] }),
        h("meshStandardMaterial", { color: "#f4c36a", metalness: 0.92, roughness: 0.14 })
      )
    );
  }

  /* Product 2: FSRS-6 Orbital Memory Trophy */
  function FsrsTrophyModel({ reducedMotion }) {
    const groupRef = React.useRef(null);
    const r1 = React.useRef(null);
    const r2 = React.useRef(null);
    const r3 = React.useRef(null);
    const core = React.useRef(null);
    const [hovered, setHovered] = React.useState(false);

    useHoverScale(groupRef, hovered ? 1.05 : 1.0);
    useFrame((_, delta) => {
      if (reducedMotion) return;
      const d = Math.min(0.05, delta);
      if (r1.current) r1.current.rotation.y += d * 0.55;
      if (r2.current) r2.current.rotation.x += d * 0.42;
      if (r3.current) r3.current.rotation.z -= d * 0.35;
      if (core.current) core.current.rotation.y -= d * 0.5;
    });

    return h(
      "group",
      {
        ref: groupRef,
        onPointerOver: (e) => { e.stopPropagation(); setHovered(true); },
        onPointerOut: () => setHovered(false),
      },
      // Faceted sapphire-glass memory core
      h(
        "mesh",
        { ref: core, position: [0, 0.3, 0], castShadow: true },
        h("icosahedronGeometry", { args: [0.62, 0] }),
        h("meshPhysicalMaterial", {
          color: "#38bdf8",
          metalness: 0.18,
          roughness: 0.1,
          clearcoat: 1.0,
          transparent: true,
          opacity: 0.88,
        })
      ),
      // 3 orbital gold FSRS rings
      h(
        "mesh",
        { ref: r1, position: [0, 0.3, 0], rotation: [0.4, 0, 0.2], castShadow: true },
        h("torusGeometry", { args: [0.95, 0.032, 18, 72] }),
        h("meshStandardMaterial", { color: "#f4a636", metalness: 0.92, roughness: 0.16 })
      ),
      h(
        "mesh",
        { ref: r2, position: [0, 0.3, 0], rotation: [1.1, 0.5, 0], castShadow: true },
        h("torusGeometry", { args: [1.12, 0.025, 18, 72] }),
        h("meshStandardMaterial", { color: "#e2e8f0", metalness: 0.9, roughness: 0.18 })
      ),
      h(
        "mesh",
        { ref: r3, position: [0, 0.3, 0], rotation: [-0.6, 0.2, 0.8] },
        h("torusGeometry", { args: [1.28, 0.018, 16, 72] }),
        h("meshStandardMaterial", { color: "#f4c36a", metalness: 0.88, roughness: 0.2 })
      ),
      // Obsidian stepped plinth base
      h(
        "mesh",
        { position: [0, -0.78, 0], castShadow: true, receiveShadow: true },
        h("cylinderGeometry", { args: [0.58, 0.72, 0.34, 32] }),
        h("meshStandardMaterial", { color: "#1e293b", metalness: 0.65, roughness: 0.28 })
      ),
      h(
        "mesh",
        { position: [0, -0.58, 0], castShadow: true },
        h("cylinderGeometry", { args: [0.42, 0.52, 0.08, 32] }),
        h("meshStandardMaterial", { color: "#f4a636", metalness: 0.9, roughness: 0.18 })
      )
    );
  }

  /* Product 3: Refractive Liquid Glass Prism */
  function LiquidPrismModel({ reducedMotion }) {
    const groupRef = React.useRef(null);
    const innerRef = React.useRef(null);
    const outerRef = React.useRef(null);
    const [hovered, setHovered] = React.useState(false);

    useHoverScale(groupRef, hovered ? 1.05 : 1.0);
    useFrame((_, delta) => {
      if (reducedMotion) return;
      const d = Math.min(0.05, delta);
      if (innerRef.current) {
        innerRef.current.rotation.y += d * 0.7;
        innerRef.current.rotation.x += d * 0.35;
      }
      if (outerRef.current) {
        outerRef.current.rotation.y -= d * 0.22;
      }
    });

    return h(
      "group",
      {
        ref: groupRef,
        onPointerOver: (e) => { e.stopPropagation(); setHovered(true); },
        onPointerOut: () => setHovered(false),
      },
      h(
        "mesh",
        { ref: innerRef, castShadow: true },
        h("octahedronGeometry", { args: [0.56, 0] }),
        h("meshStandardMaterial", {
          color: "#f4a636",
          metalness: 0.92,
          roughness: 0.14,
          emissive: "#9a5b0c",
          emissiveIntensity: 0.22,
        })
      ),
      h(
        "mesh",
        { ref: outerRef, castShadow: true },
        h("icosahedronGeometry", { args: [1.06, 1] }),
        h("meshPhysicalMaterial", {
          color: "#e0f2fe",
          transparent: true,
          opacity: 0.38,
          roughness: 0.05,
          metalness: 0.08,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          ior: 1.52,
        })
      ),
      h(
        "mesh",
        { rotation: [Math.PI / 2, 0, 0] },
        h("torusGeometry", { args: [1.34, 0.02, 16, 80] }),
        h("meshStandardMaterial", { color: "#93c5fd", metalness: 0.88, roughness: 0.16 })
      )
    );
  }

  class StudioErrorBoundary extends React.Component {
    constructor(props) {
      super(props);
      this.state = { error: null };
    }
    static getDerivedStateFromError(error) {
      return { error };
    }
    render() {
      if (this.state.error) {
        console.error("Studio 3D ErrorBoundary:", this.state.error);
        return h(
          "div",
          { className: "r3f-fallback-msg" },
          `Không thể khởi tạo khung 3D WebGL: ${this.state.error?.message || "Lỗi không xác định"}`
        );
      }
      return this.props.children;
    }
  }

  function StudioApp({ model, lighting, autoRotate, reducedMotion }) {
    const rig = STUDIO_LIGHTS[lighting] || STUDIO_LIGHTS.studio;
    const product =
      model === "trophy"
        ? h(FsrsTrophyModel, { reducedMotion })
        : model === "prism"
          ? h(LiquidPrismModel, { reducedMotion })
          : h(LexiVaultCardModel, { reducedMotion });

    const stagedProduct = reducedMotion
      ? product
      : h(Float, { speed: 1.6, rotationIntensity: 0.25, floatIntensity: 0.38 }, product);

    return h(
      StudioErrorBoundary,
      null,
      h(
        Canvas,
        {
          camera: { position: [0, 0.75, 4.15], fov: 38 },
          dpr: [1, 1.5],
          shadows: true,
          gl: { antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: "high-performance" },
          onCreated: ({ gl }) => {
            if (gl?.domElement) gl.domElement.dataset.r3fReady = "1";
          },
          style: { width: "100%", height: "100%", display: "block" },
        },
        h("ambientLight", { intensity: rig.ambient }),
        h("directionalLight", {
          position: [4.5, 5.5, 4.5],
          intensity: rig.keyIntensity,
          color: rig.key,
          castShadow: true,
          "shadow-mapSize": [512, 512],
        }),
        h("pointLight", { position: [-4, 2, -2], intensity: rig.rimIntensity, color: rig.fill }),
        h("spotLight", {
          position: [0, 4.2, -4],
          intensity: rig.rimIntensity,
          color: rig.rim,
          angle: 0.55,
          penumbra: 0.8,
        }),
        h(
          React.Suspense,
          { fallback: null },
          h(
            Environment,
            { resolution: 256, frames: 1 },
            h(Lightformer, {
              form: "rect",
              intensity: 2.2,
              color: rig.soft1,
              position: [0, 5, 2],
              rotation: [Math.PI / 2, 0, 0],
              scale: [10, 4, 1],
            }),
            h(Lightformer, {
              form: "rect",
              intensity: 1.6,
              color: rig.soft2,
              position: [-6, 1, 2],
              rotation: [0, Math.PI / 2, 0],
              scale: [6, 6, 1],
            }),
            h(Lightformer, {
              form: "rect",
              intensity: 1.8,
              color: rig.soft3,
              position: [6, 2, -2],
              rotation: [0, -Math.PI / 2, 0],
              scale: [5, 5, 1],
            })
          ),
          stagedProduct,
          h(ContactShadows, {
            position: [0, -1.28, 0],
            opacity: 0.48,
            scale: 7.5,
            blur: 2.4,
            far: 4,
          })
        ),
        h(OrbitControls, {
          enablePan: false,
          enableDamping: true,
          dampingFactor: 0.07,
          minDistance: 2.3,
          maxDistance: 6.2,
          autoRotate: Boolean(autoRotate && !reducedMotion),
          autoRotateSpeed: 1.6,
        })
      )
    );
  }

  return StudioApp;
}

export async function mountR3FStudio(containerEl, initialState = {}) {
  if (!containerEl) return { update() {}, unmount() {} };
  containerEl.innerHTML = `<div class="r3f-loading-msg">Đang tải Studio 3D (React 19 + R3F 9)...</div>`;

  let root = null;
  let unmounted = false;
  let current = {
    model: initialState.model || "card",
    lighting: initialState.lighting || "studio",
    autoRotate: initialState.autoRotate !== false,
    reducedMotion: Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches),
  };

  try {
    const [ReactMod, ReactDomClient, THREE, r3f, drei] = await Promise.all([
      import("react"),
      import("react-dom/client"),
      import("three"),
      import("@react-three/fiber"),
      import("@react-three/drei"),
    ]);
    if (unmounted) return { update() {}, unmount() {} };

    const React = ReactMod.default || ReactMod;
    const createRoot = ReactDomClient.createRoot || ReactDomClient.default?.createRoot;
    const StudioApp = createStudioComponents(React, THREE, r3f, drei);
    containerEl.innerHTML = "";
    root = createRoot(containerEl);
    root.render(React.createElement(StudioApp, current));

    return {
      update(nextState = {}) {
        if (unmounted || !root) return;
        current = { ...current, ...nextState };
        root.render(React.createElement(StudioApp, current));
      },
      unmount() {
        unmounted = true;
        if (root) {
          try {
            root.unmount();
          } catch {
            // Ignore unmount errors.
          }
          root = null;
        }
        containerEl.innerHTML = "";
      },
    };
  } catch {
    if (!unmounted) {
      containerEl.innerHTML = `<div class="r3f-fallback-msg">Cần kết nối mạng để tải gói React Three Fiber (R3F 9).</div>`;
    }
    return { update() {}, unmount() {} };
  }
}
