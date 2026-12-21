import { Canvas, useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import { Component, useEffect, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { scrollStore } from "@/lib/scroll-store";
import {
  BARK_FRAG,
  BLOSSOM_FRAG,
  BLOSSOM_VERT,
  CLOUD_BAKE_FRAG,
  FLOWER_FRAG,
  FLOWER_VERT,
  GRASS_FRAG,
  GRASS_VERT,
  GROUND_FRAG,
  GROUND_VERT,
  PETAL_FRAG,
  PETAL_VERT,
  QUAD_VERT,
  SKY,
  SKY_FRAG,
  SKY_VERT,
  WATER_FRAG,
  WATER_VERT,
} from "./meadow-shaders";
import { groundHeight, seeded } from "./meadow-terrain";
import { blossomTuft, flowerAtlas } from "./meadow-textures";

const FOV = 50;

/** Camera viewpoint per screen: [x, y, z, lookX, lookY]. Navigating glides between them. */
const VIEWS: [prefix: string, view: [number, number, number, number, number]][] = [
  ["/dashboard", [-2.6, 2.1, 4.6, -5, 5.2]],
  ["/capture", [-1.2, 1.9, 5, -2, 5.6]],
  ["/map", [0.6, 4.2, 5.2, 2, 3.2]],
  ["/roadmap", [-1.6, 2.6, 5, -8, 6.4]],
  ["/method", [2, 2.2, 5.2, 8, 6.4]],
  ["/trees", [-3.4, 1.8, 3.8, -9, 5]],
  ["/login", [0, 2, 4.2, 0, 4.2]],
  ["/admin", [0.6, 4.2, 5.2, 2, 3.2]],
];
const HOME: [number, number, number, number, number] = [0, 2, 6, 0, 5];

function viewFor(pathname: string) {
  return VIEWS.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? HOME;
}

interface SharedUniforms {
  uTime: { value: number };
  uGust: { value: number };
  uScale: { value: number };
}

function bakeClouds(gl: THREE.WebGLRenderer) {
  const target = new THREE.WebGLRenderTarget(2048, 1024, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  const material = new THREE.ShaderMaterial({
    vertexShader: QUAD_VERT,
    fragmentShader: CLOUD_BAKE_FRAG,
    depthTest: false,
    blending: THREE.NoBlending,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const previous = gl.getRenderTarget();
  gl.setRenderTarget(target);
  gl.render(scene, new THREE.Camera());
  gl.setRenderTarget(previous);
  quad.geometry.dispose();
  material.dispose();
  return target;
}

function buildGround() {
  const g = new THREE.PlaneGeometry(190, 100, 190, 120);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0, -42);
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) pos.setY(i, groundHeight(pos.getX(i), pos.getZ(i)));
  g.computeVertexNormals();
  return g;
}

/** Random spots in the near meadow, thinning out with distance, sorted far to near. */
function scatter(count: number, seed: number, zNear: number, zFar: number, falloff: number) {
  const rand = seeded(seed);
  const spots: { x: number; z: number; r: () => number }[] = [];
  while (spots.length < count) {
    const z = zNear - Math.pow(rand(), falloff) * (zNear - zFar);
    const half = 3 + (7 - z) * 0.95;
    const x = (rand() * 2 - 1) * half;
    if (groundHeight(x, z) < 0.07) continue;
    spots.push({ x, z, r: rand });
  }
  return spots.sort((a, b) => a.z - b.z);
}

function buildGrass(count: number) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  const blade = new Float32Array(count * 4);
  const seed = new Float32Array(count);
  scatter(count, 3, 5.2, -13, 1.5).forEach(({ x, z, r }, i) => {
    blade.set([x, groundHeight(x, z) - 0.02, z, 0.16 + r() * 0.3], i * 4);
    seed[i] = r();
  });
  g.setAttribute("aBlade", new THREE.InstancedBufferAttribute(blade, 4));
  g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 1));
  g.instanceCount = count;
  return g;
}

const TINTS: [number, number, number][] = [
  [1, 0.99, 0.98],
  [1, 0.93, 0.95],
  [1, 0.72, 0.81],
  [0.99, 0.55, 0.69],
  [0.96, 0.43, 0.6],
];

function buildFlowers(count: number) {
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 2);
  g.setIndex(quad.getIndex());
  g.setAttribute("position", quad.getAttribute("position"));
  g.setAttribute("uv", quad.getAttribute("uv"));
  const flower = new Float32Array(count * 4);
  const tint = new Float32Array(count * 3);
  const kind = new Float32Array(count * 2);
  scatter(count, 11, 4, -13, 1.05).forEach(({ x, z, r }, i) => {
    const size = (0.13 + r() * 0.11) * (z > 1.5 ? 0.86 : 1);
    flower.set([x, groundHeight(x, z) - size * 0.35, z, size], i * 4);
    // Neighbouring flowers share a colour, as they do in a real drift.
    const patch = Math.sin(x * 0.8 + z * 0.5) * 0.5 + 0.5;
    const pick = Math.min(TINTS.length - 1, Math.floor((patch * 0.5 + r() * 0.42) * TINTS.length));
    tint.set(TINTS[pick]!, i * 3);
    kind.set([Math.floor(r() * 4), r()], i * 2);
  });
  g.setAttribute("aFlower", new THREE.InstancedBufferAttribute(flower, 4));
  g.setAttribute("aTint", new THREE.InstancedBufferAttribute(tint, 3));
  g.setAttribute("aKind", new THREE.InstancedBufferAttribute(kind, 2));
  g.instanceCount = count;
  return g;
}

function buildPetals(count: number) {
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2, 2);
  g.setIndex(quad.getIndex());
  g.setAttribute("position", quad.getAttribute("position"));
  const rand = seeded(29);
  const petal = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    petal.set([rand() * 20 - 10, rand() * 7, 3.5 - rand() * 11, rand()], i * 4);
  }
  g.setAttribute("aPetal", new THREE.InstancedBufferAttribute(petal, 4));
  g.instanceCount = count;
  return g;
}

function limb(from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number) {
  const dir = to.clone().sub(from);
  const g = new THREE.CylinderGeometry(r1, r0, dir.length(), 7, 1, true);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()),
  );
  const mid = from.clone().add(to).multiplyScalar(0.5);
  g.translate(mid.x, mid.y, mid.z);
  return g;
}

interface BlossomCloud {
  pos: number[];
  size: number[];
  light: number[];
  seed: number[];
}

function blossomGeometry(c: BlossomCloud) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(c.pos, 3));
  g.setAttribute("aSize", new THREE.Float32BufferAttribute(c.size, 1));
  g.setAttribute("aLight", new THREE.Float32BufferAttribute(c.light, 1));
  g.setAttribute("aSeed", new THREE.Float32BufferAttribute(c.seed, 1));
  return g;
}

/** Pink trumpet trees (Tabebuia rosea) along the banks: [x, z, scale]. */
const TREES: [number, number, number][] = [
  [-14.5, -13, 1.25],
  [-23, -26, 1.5],
  [-10.5, -41, 1.2],
  [15.5, -14.5, 1.35],
  [22, -28, 1.35],
  [11, -42, 1.1],
  [-34, -36, 1.7],
  [35, -40, 1.7],
  [-3, -46, 1],
];

function buildTrees(density: number) {
  const rand = seeded(41);
  const cloud: BlossomCloud = { pos: [], size: [], light: [], seed: [] };
  const limbs: THREE.BufferGeometry[] = [];
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  for (const [tx, tz, s] of TREES) {
    const base = v(tx, groundHeight(tx, tz) - 0.1, tz);
    const lean = (rand() - 0.5) * 0.7;
    const fork = base.clone().add(v(lean * 0.5, 1.7, 0).multiplyScalar(s));
    limbs.push(limb(base, fork, 0.2 * s, 0.13 * s));
    const lobes = 9;
    for (let l = 0; l < lobes; l++) {
      const a = (l / lobes) * Math.PI * 2 + rand();
      const reach = l === 0 ? 0 : 0.8 + rand() * 0.9;
      const centre = fork
        .clone()
        .add(
          v(
            Math.cos(a) * reach,
            1.35 + (l === 0 ? 0.9 : rand() * 0.8),
            Math.sin(a) * reach,
          ).multiplyScalar(s),
        );
      limbs.push(limb(fork, centre, 0.085 * s, 0.02 * s));
      const radius = (0.75 + rand() * 0.35) * s;
      const n = Math.floor((tz < -30 ? 80 : 150) * density);
      for (let i = 0; i < n; i++) {
        const dir = v(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
        const r = radius * Math.cbrt(0.25 + rand() * 0.75);
        cloud.pos.push(
          centre.x + dir.x * r,
          centre.y + dir.y * r * 0.72,
          centre.z + dir.z * r * 0.9,
        );
        cloud.size.push((0.42 + rand() * 0.3) * s);
        cloud.light.push(0.46 + dir.y * 0.42 + dir.x * 0.16);
        cloud.seed.push(rand());
      }
    }
  }
  return { bark: mergeGeometries(limbs), blossoms: blossomGeometry(cloud) };
}

/** A drooping bough framing one top corner. Built pointing toward +x, mirrored for the right. */
function buildBough(seed: number, density: number) {
  const rand = seeded(seed);
  const cloud: BlossomCloud = { pos: [], size: [], light: [], seed: [] };
  const limbs: THREE.BufferGeometry[] = [];
  const twig = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    len: number,
    r: number,
    depth: number,
  ) => {
    let p = origin.clone();
    const d = dir.clone();
    const steps = 6;
    for (let i = 0; i < steps; i++) {
      const next = p.clone().addScaledVector(d, len / steps);
      limbs.push(limb(p, next, r * (1 - i / 8), r * (1 - (i + 1) / 8)));
      d.add(new THREE.Vector3((rand() - 0.5) * 0.3, -0.07 + (rand() - 0.5) * 0.3, 0)).normalize();
      if (depth < 2 && i > 0) {
        const side = new THREE.Vector3(d.x + (rand() - 0.5) * 0.9, d.y - 0.2 - rand() * 0.8, 0.1);
        twig(next, side.normalize(), len * (0.34 + rand() * 0.16), r * 0.5, depth + 1);
      }
      if (depth > 0 || i > 2) {
        const n = Math.ceil(5 * density);
        for (let k = 0; k < n; k++) {
          const ox = (rand() - 0.5) * 0.17;
          const oy = (rand() - 0.5) * 0.17;
          cloud.pos.push(next.x + ox, next.y + oy, next.z + (rand() - 0.5) * 0.16);
          cloud.size.push(0.065 + rand() * 0.06);
          cloud.light.push(0.7 + oy * 2.6 + rand() * 0.2);
          cloud.seed.push(rand());
        }
      }
      p = next;
    }
  };
  twig(new THREE.Vector3(-0.3, 0.12, 0), new THREE.Vector3(1, -0.2, 0).normalize(), 1.25, 0.018, 0);
  twig(
    new THREE.Vector3(-0.3, -0.25, 0),
    new THREE.Vector3(0.8, -0.5, 0).normalize(),
    0.75,
    0.013,
    1,
  );
  return { bark: mergeGeometries(limbs), blossoms: blossomGeometry(cloud) };
}

function Meadow({ pathname, reduced }: { pathname: string; reduced: boolean }) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const boughs = useRef<THREE.Group>(null);
  const time = useRef(reduced ? 8 : 0);
  const eased = useRef({ x: 0, y: 0, scroll: 0 });
  const view = useRef({ v: [...viewFor(pathname)] });
  // Fewer sprites on phones; chosen once so rotating a device doesn't rebuild everything.
  const density = useRef(size.width < 768 ? 0.5 : 1).current;

  const scene = useMemo(() => {
    const shared: SharedUniforms = {
      uTime: { value: 0 },
      uGust: { value: 0 },
      uScale: { value: 1 },
    };
    const clouds = bakeClouds(gl);
    const atlas = flowerAtlas();
    const tuft = blossomTuft();
    const material = (
      vertexShader: string,
      fragmentShader: string,
      uniforms: Record<string, THREE.IUniform> = {},
      extra: THREE.ShaderMaterialParameters = {},
    ) =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: { ...shared, ...uniforms },
        ...extra,
      });

    const trees = buildTrees(density);
    const left = buildBough(7, density);
    const right = buildBough(23, density);
    const geometries = {
      sky: new THREE.PlaneGeometry(SKY.width, SKY.height),
      ground: buildGround(),
      water: new THREE.PlaneGeometry(56, 36),
      grass: buildGrass(Math.floor(15000 * density)),
      flowers: buildFlowers(Math.floor(2300 * density)),
      petals: buildPetals(Math.floor(110 * density)),
      treeBark: trees.bark,
      treeBlossoms: trees.blossoms,
      leftBark: left.bark,
      leftBlossoms: left.blossoms,
      rightBark: right.bark,
      rightBlossoms: right.blossoms,
    };
    const materials = {
      sky: material(SKY_VERT, SKY_FRAG, { uClouds: { value: clouds.texture } }),
      ground: material(GROUND_VERT, GROUND_FRAG),
      water: material(WATER_VERT, WATER_FRAG, { uClouds: { value: clouds.texture } }),
      grass: material(GRASS_VERT, GRASS_FRAG, {}, { side: THREE.DoubleSide }),
      flowers: material(
        FLOWER_VERT,
        FLOWER_FRAG,
        { uMap: { value: atlas } },
        { transparent: true, depthWrite: false },
      ),
      blossoms: material(BLOSSOM_VERT, BLOSSOM_FRAG, { uMap: { value: tuft } }),
      bark: material(GROUND_VERT, BARK_FRAG),
      petals: material(
        PETAL_VERT,
        PETAL_FRAG,
        {},
        { transparent: true, depthWrite: false, side: THREE.DoubleSide },
      ),
    };
    const dispose = () => {
      clouds.dispose();
      atlas.dispose();
      tuft.dispose();
      Object.values(geometries).forEach((g) => g.dispose());
      Object.values(materials).forEach((m) => m.dispose());
    };
    return { shared, geometries, materials, dispose };
  }, [gl, density]);

  useEffect(() => () => scene.dispose(), [scene]);

  // Each screen has its own viewpoint in the same meadow; navigation glides the camera there.
  useEffect(() => {
    const target = viewFor(pathname);
    const v = view.current.v;
    const tween = gsap.to(v, {
      endArray: target,
      duration: reduced ? 0 : 1.8,
      ease: "power3.inOut",
      overwrite: true,
      onUpdate: invalidate,
    });
    invalidate();
    return () => {
      tween.kill();
    };
  }, [pathname, reduced, invalidate]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (!reduced) time.current += dt;
    const s = eased.current;
    const k = Math.min(dt * 2.2, 1);
    const vh = Math.max(window.innerHeight, 1);
    const fromEnd = document.documentElement.scrollHeight - vh - window.scrollY;
    // Lifts into the sky as the hero scrolls away, and settles back down at the footer.
    const lift = reduced ? 0 : Math.max(Math.min(window.scrollY / vh, fromEnd / vh, 1), 0);
    s.x += ((reduced ? 0 : scrollStore.pointer.x) - s.x) * k;
    s.y += ((reduced ? 0 : scrollStore.pointer.y) - s.y) * k;
    s.scroll += (lift - s.scroll) * Math.min(dt * 5, 1);

    const [px, py, pz, lx, ly] = view.current.v as [number, number, number, number, number];
    camera.position.set(px + s.x * 0.35, py - s.y * 0.12 + s.scroll * 1.5, pz - s.scroll * 1.2);
    // Portrait screens look a little lower so the meadow stays in frame.
    const portrait = size.width < size.height ? 3 : 0;
    camera.lookAt(lx + s.x * 1.6, ly - portrait - s.y * 0.8 + s.scroll * 9, -30);

    scene.shared.uTime.value = time.current;
    scene.shared.uGust.value = Math.sin(time.current * 0.37) * 0.35 + s.x * 0.3;
    scene.shared.uScale.value =
      (gl.domElement.height / 2) * (1 / Math.tan(THREE.MathUtils.degToRad(FOV / 2)));

    const b = boughs.current;
    if (b) {
      b.position.copy(camera.position);
      b.quaternion.copy(camera.quaternion);
      const halfH = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * 2.4;
      const halfW = halfH * camera.aspect;
      const sway = Math.sin(time.current * 0.7) * 0.012;
      const fit = Math.min(Math.max(camera.aspect / 1.6, 0.42), 1.1);
      const [l, r] = b.children as [THREE.Object3D, THREE.Object3D];
      l.position.set(-halfW - s.x * 0.05, halfH + 0.04 + s.scroll * 0.5, -2.4);
      l.rotation.z = sway;
      l.scale.setScalar(fit * 0.58);
      r.position.set(halfW - s.x * 0.05, halfH + 0.1 + s.scroll * 0.5, -2.4);
      r.rotation.z = -sway;
      r.scale.set(-fit * 0.7, fit * 0.7, fit * 0.7);
    }
  });

  const g = scene.geometries;
  const m = scene.materials;
  return (
    <>
      <mesh
        geometry={g.sky}
        material={m.sky}
        position={[0, SKY.bottom + SKY.height / 2, SKY.z]}
        frustumCulled={false}
      />
      <mesh geometry={g.ground} material={m.ground} />
      <mesh
        geometry={g.water}
        material={m.water}
        rotation-x={-Math.PI / 2}
        position={[0, 0, -24]}
      />
      <mesh geometry={g.treeBark} material={m.bark} />
      <points geometry={g.treeBlossoms} material={m.blossoms} />
      <mesh geometry={g.grass} material={m.grass} frustumCulled={false} />
      <mesh geometry={g.flowers} material={m.flowers} frustumCulled={false} renderOrder={1} />
      <group ref={boughs}>
        <group>
          <mesh geometry={g.leftBark} material={m.bark} frustumCulled={false} />
          <points geometry={g.leftBlossoms} material={m.blossoms} frustumCulled={false} />
        </group>
        <group>
          <mesh geometry={g.rightBark} material={m.bark} frustumCulled={false} />
          <points geometry={g.rightBlossoms} material={m.blossoms} frustumCulled={false} />
        </group>
      </group>
      <mesh geometry={g.petals} material={m.petals} frustumCulled={false} renderOrder={2} />
    </>
  );
}

/** Reports the first painted frame, so the page can fade from the CSS sky into the live one. */
function FirstFrame({ onReady }: { onReady: () => void }) {
  const frames = useRef(0);
  useFrame(() => {
    if (frames.current++ === 1) onReady();
  });
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    invalidate(3);
  }, [invalidate]);
  return null;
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

interface MeadowSceneProps {
  pathname: string;
  /** False while page content fully covers the scene, which stops the render loop. */
  active: boolean;
  reduced: boolean;
  onReady: () => void;
}

export default function MeadowScene({ pathname, active, reduced, onReady }: MeadowSceneProps) {
  return (
    <SceneBoundary>
      <Canvas
        flat
        frameloop={reduced ? "demand" : active ? "always" : "never"}
        camera={{ position: [0, 2, 6], fov: FOV, near: 0.1, far: 220 }}
        dpr={[1, 1.5]}
        gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
      >
        <Meadow pathname={pathname} reduced={reduced} />
        <FirstFrame onReady={onReady} />
      </Canvas>
    </SceneBoundary>
  );
}
