import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { scrollStore } from "@/lib/scroll-store";
import { generateFalling, generateGround, generateTree } from "./tree-geometry";

const LEAF_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPixel;
  uniform float uScroll;
  attribute float aSeed;
  attribute float aSize;
  attribute float aMix;
  varying float vMix;
  varying float vSeed;
  void main() {
    vec3 p = position;
    float sway = sin(uTime * 0.9 + aSeed * 6.2831 + p.y * 0.7);
    p.x += sway * 0.05 * (0.3 + p.y * 0.18);
    p.z += cos(uTime * 0.7 + aSeed * 6.2831) * 0.05;
    p.y += sin(uTime * 1.3 + aSeed * 12.0) * 0.015;
    // Scrolling "shakes" the canopy loose.
    vec3 out_dir = normalize(p - vec3(0.0, 3.2, 0.0));
    p += out_dir * uScroll * (0.4 + aSeed * 1.4);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = aSize * uPixel * (46.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
    vMix = aMix;
    vSeed = aSeed;
  }
`;

const LEAF_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying float vMix;
  varying float vSeed;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.05, d);
    vec3 lime = vec3(0.78, 0.95, 0.38);
    vec3 moss = vec3(0.35, 0.62, 0.34);
    vec3 persimmon = vec3(1.0, 0.45, 0.2);
    vec3 base = mix(moss, lime, 0.4 + 0.6 * sin(uTime * 0.6 + vSeed * 20.0) * 0.5 + 0.3);
    vec3 col = mix(base, persimmon, step(0.5, vMix));
    gl_FragColor = vec4(col, a * 0.85 * uOpacity);
  }
`;

const GROUND_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPixel;
  attribute float aSeed;
  varying float vWave;
  varying float vDist;
  void main() {
    float dist = length(position.xz);
    vWave = smoothstep(0.55, 1.0, sin(dist * 1.4 - uTime * 1.1) * 0.5 + 0.5);
    vDist = dist;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = (1.2 + vWave * 2.6 + aSeed * 0.8) * uPixel * (24.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

const GROUND_FRAG = /* glsl */ `
  uniform float uOpacity;
  varying float vWave;
  varying float vDist;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.1, d);
    float fade = smoothstep(9.2, 2.0, vDist);
    vec3 col = mix(vec3(0.42, 0.62, 0.55), vec3(1.0, 0.5, 0.25), vWave);
    gl_FragColor = vec4(col, a * fade * (0.25 + vWave * 0.65) * uOpacity);
  }
`;

const FALL_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPixel;
  attribute float aSeed;
  void main() {
    vec3 p = position;
    float speed = 0.18 + aSeed * 0.28;
    p.y = mod(p.y - uTime * speed, 6.0);
    p.x += sin(uTime * 0.8 + aSeed * 20.0 + p.y) * 0.35;
    p.z += cos(uTime * 0.6 + aSeed * 14.0 + p.y) * 0.35;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = (1.6 + aSeed * 2.2) * uPixel * (30.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

const FALL_FRAG = /* glsl */ `
  uniform float uOpacity;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(1.0, 0.55, 0.28, a * 0.8 * uOpacity);
  }
`;

function Tree({ reduced }: { reduced: boolean }) {
  const group = useRef<THREE.Group>(null);
  const { size, viewport } = useThree();
  const data = useMemo(() => generateTree(), []);
  const ground = useMemo(() => generateGround(), []);
  const falling = useMemo(() => generateFalling(), []);

  const pixel = Math.min(typeof window === "undefined" ? 1 : window.devicePixelRatio, 1.75);
  const leafUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixel: { value: pixel },
      uScroll: { value: 0 },
      uOpacity: { value: 1 },
    }),
    [pixel],
  );
  const groundUniforms = useMemo(
    () => ({ uTime: { value: 0 }, uPixel: { value: pixel }, uOpacity: { value: 1 } }),
    [pixel],
  );
  const fallUniforms = useMemo(
    () => ({ uTime: { value: 0 }, uPixel: { value: pixel }, uOpacity: { value: 1 } }),
    [pixel],
  );

  const lineGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(data.branchPositions, 3));
    g.setAttribute("color", new THREE.BufferAttribute(data.branchColors, 3));
    return g;
  }, [data]);

  const leafGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(data.leafPositions, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(data.leafSeeds, 1));
    g.setAttribute("aSize", new THREE.BufferAttribute(data.leafSizes, 1));
    g.setAttribute("aMix", new THREE.BufferAttribute(data.leafMix, 1));
    return g;
  }, [data]);

  const groundGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(ground.positions, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(ground.seeds, 1));
    return g;
  }, [ground]);

  const fallGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(falling.positions, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(falling.seeds, 1));
    return g;
  }, [falling]);

  const spin = useRef(0);
  const smooth = useRef({ x: 0, y: 0, scroll: 0 });

  useFrame((state, delta) => {
    const g = group.current;
    if (!g) return;
    const t = reduced ? 0 : state.clock.elapsedTime;
    const dt = Math.min(delta, 0.05);

    const heroH = Math.max(size.height, 1);
    const targetScroll = Math.min(Math.max(scrollStore.y / heroH, 0), 1.4);
    const s = smooth.current;
    s.x += (scrollStore.pointer.x - s.x) * Math.min(dt * 2.4, 1);
    s.y += (scrollStore.pointer.y - s.y) * Math.min(dt * 2.4, 1);
    s.scroll += (targetScroll - s.scroll) * Math.min(dt * 3, 1);

    if (!reduced) spin.current += dt * 0.09;
    g.rotation.y = spin.current + s.x * 0.35 + s.scroll * 1.1;
    g.rotation.x = s.y * 0.05;

    const wide = size.width / size.height > 1.05;
    const targetX = wide ? viewport.width * 0.2 : 0;
    const targetY = wide ? -2.2 : -1.2;
    g.position.x += (targetX - g.position.x) * Math.min(dt * 3, 1);
    g.position.y += (targetY - s.scroll * 1.6 - g.position.y) * Math.min(dt * 3, 1);
    const scale = wide ? 1 : 0.78;
    g.scale.setScalar(scale);

    const fade = 1 - Math.min(Math.max(s.scroll - 0.45, 0) / 0.8, 1);
    leafUniforms.uTime.value = t;
    leafUniforms.uScroll.value = s.scroll * 0.9;
    leafUniforms.uOpacity.value = fade;
    groundUniforms.uTime.value = t;
    groundUniforms.uOpacity.value = fade;
    fallUniforms.uTime.value = t;
    fallUniforms.uOpacity.value = fade;

    const cam = state.camera;
    cam.position.x += (s.x * 0.6 - cam.position.x) * Math.min(dt * 2, 1);
    cam.position.y += (1.6 - s.y * 0.4 - cam.position.y) * Math.min(dt * 2, 1);
    cam.lookAt(0, 1.2, 0);
  });

  return (
    <group ref={group}>
      <lineSegments geometry={lineGeo}>
        <lineBasicMaterial
          vertexColors
          transparent
          opacity={0.7}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </lineSegments>
      <points geometry={leafGeo} frustumCulled={false}>
        <shaderMaterial
          vertexShader={LEAF_VERT}
          fragmentShader={LEAF_FRAG}
          uniforms={leafUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      <points geometry={groundGeo} frustumCulled={false}>
        <shaderMaterial
          vertexShader={GROUND_VERT}
          fragmentShader={GROUND_FRAG}
          uniforms={groundUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      <points geometry={fallGeo} frustumCulled={false}>
        <shaderMaterial
          vertexShader={FALL_VERT}
          fragmentShader={FALL_FRAG}
          uniforms={fallUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Canvas that only runs its render loop while it is on screen. */
export default function HeroScene() {
  const wrap = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(true);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setActive(!!entry?.isIntersecting), {
      threshold: 0,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={wrap} className="absolute inset-0">
      <SceneBoundary>
        <Canvas
          frameloop={active ? "always" : "never"}
          camera={{ position: [0, 1.6, 9], fov: 42, near: 0.1, far: 60 }}
          dpr={[1, 1.75]}
          gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        >
          <Tree reduced={reduced} />
        </Canvas>
      </SceneBoundary>
    </div>
  );
}
