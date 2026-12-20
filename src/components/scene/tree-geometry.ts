import * as THREE from "three";

/** Deterministic PRNG so the tree is identical on every load. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface TreeData {
  /** Line-segment endpoints, xyz pairs. */
  branchPositions: Float32Array;
  branchColors: Float32Array;
  /** Leaf cloud points. */
  leafPositions: Float32Array;
  leafSeeds: Float32Array;
  leafSizes: Float32Array;
  /** 0 = lime, 1 = persimmon */
  leafMix: Float32Array;
}

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const LIFT = new THREE.Vector3(0, 0.12, 0);
const TRUNK = new THREE.Color("#b8643a");
const TWIG = new THREE.Color("#d8f08a");

/**
 * Recursive, slightly curved branching structure. Branches become line segments,
 * terminal twigs spawn clusters of leaf points.
 */
export function generateTree(seed = 7): TreeData {
  const rand = mulberry32(seed);
  const gauss = () => (rand() + rand() + rand() + rand() - 2) / 2;

  const bPos: number[] = [];
  const bCol: number[] = [];
  const lPos: number[] = [];
  const lSeed: number[] = [];
  const lSize: number[] = [];
  const lMix: number[] = [];

  const MAX_DEPTH = 6;
  const tmp = new THREE.Color();

  const grow = (origin: THREE.Vector3, dir: THREE.Vector3, length: number, depth: number) => {
    const steps = depth < 2 ? 7 : 4;
    const curl = new THREE.Vector3(gauss(), gauss() * 0.4, gauss()).multiplyScalar(0.16);
    const strands = depth === 0 ? 5 : depth === 1 ? 2 : 1;
    const end = origin.clone();

    for (let s = 0; s < strands; s++) {
      const offset =
        s === 0
          ? new THREE.Vector3()
          : new THREE.Vector3(gauss(), 0, gauss()).multiplyScalar(0.05 * (3 - depth));
      const p = origin.clone().add(offset);
      const d = dir.clone();
      for (let i = 0; i < steps; i++) {
        const next = p.clone().add(d.clone().multiplyScalar(length / steps));
        const t0 = (depth + i / steps) / MAX_DEPTH;
        const t1 = (depth + (i + 1) / steps) / MAX_DEPTH;
        tmp.copy(TRUNK).lerp(TWIG, Math.pow(t0, 1.2));
        bPos.push(p.x, p.y, p.z);
        bCol.push(tmp.r, tmp.g, tmp.b);
        tmp.copy(TRUNK).lerp(TWIG, Math.pow(t1, 1.2));
        bPos.push(next.x, next.y, next.z);
        bCol.push(tmp.r, tmp.g, tmp.b);
        p.copy(next);
        d.add(curl.clone().multiplyScalar(1 / steps)).normalize();
        if (s === 0) end.copy(p);
      }
    }

    if (depth >= MAX_DEPTH) {
      const count = 22 + Math.floor(rand() * 16);
      for (let i = 0; i < count; i++) {
        lPos.push(end.x + gauss() * 0.55, end.y + gauss() * 0.45, end.z + gauss() * 0.55);
        lSeed.push(rand());
        lSize.push(0.6 + rand() * 1.1);
        lMix.push(rand() < 0.16 ? 1 : rand() * 0.25);
      }
      return;
    }

    const children = depth === 0 ? 4 : depth < 3 ? 3 : 2 + (rand() < 0.45 ? 1 : 0);
    for (let c = 0; c < children; c++) {
      const spread = depth === 0 ? 0.5 : 0.62 + rand() * 0.25;
      const yaw = (c / children) * Math.PI * 2 + rand() * 1.2;
      // Axis perpendicular to dir, spun around dir by `yaw`, then tilt away from dir.
      const ref = Math.abs(dir.y) > 0.95 ? X_AXIS : Y_AXIS;
      const axis = new THREE.Vector3().crossVectors(dir, ref).normalize().applyAxisAngle(dir, yaw);
      const child = dir
        .clone()
        .applyAxisAngle(axis, spread * (0.7 + rand() * 0.6))
        .add(LIFT)
        .normalize();
      grow(end, child, length * (0.68 + rand() * 0.1), depth + 1);
    }
  };

  grow(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 1.75, 0);

  return {
    branchPositions: new Float32Array(bPos),
    branchColors: new Float32Array(bCol),
    leafPositions: new Float32Array(lPos),
    leafSeeds: new Float32Array(lSeed),
    leafSizes: new Float32Array(lSize),
    leafMix: new Float32Array(lMix),
  };
}

/** Concentric rings of dots on the ground plane: a nod to the campus map. */
export function generateGround(): { positions: Float32Array; seeds: Float32Array } {
  const rand = mulberry32(21);
  const pos: number[] = [];
  const seeds: number[] = [];
  for (let ring = 1; ring <= 22; ring++) {
    const r = ring * 0.42;
    const n = Math.floor(ring * 9);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ring * 0.37;
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      seeds.push(rand());
    }
  }
  return { positions: new Float32Array(pos), seeds: new Float32Array(seeds) };
}

/** Sparse drifting particles for falling leaves. */
export function generateFalling(count = 70): { positions: Float32Array; seeds: Float32Array } {
  const rand = mulberry32(99);
  const pos = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const r = 0.8 + rand() * 3.2;
    const a = rand() * Math.PI * 2;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = rand() * 6;
    pos[i * 3 + 2] = Math.sin(a) * r;
    seeds[i] = rand();
  }
  return { positions: pos, seeds };
}
