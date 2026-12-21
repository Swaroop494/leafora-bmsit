/** Deterministic PRNG so the landscape is identical on every load. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(a: number, b: number, v: number) {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
}

/**
 * Ground height in world units. The lake sits at y = 0 in a bowl centred on z = -24; the near
 * meadow slopes up toward the camera and hills rise on both sides and behind.
 */
export function groundHeight(x: number, z: number): number {
  const wobble = Math.sin(x * 0.31 + z * 0.17) * 0.07 + Math.sin(x * 0.13 - z * 0.41) * 0.06;
  const e = Math.hypot(x / 19, (z + 24) / 14) + wobble;
  const bank = smoothstep(0.86, 1.3, e);
  const near = smoothstep(-13, 5, z) * 0.75;
  const side = smoothstep(9, 40, Math.abs(x + Math.sin(z * 0.07) * 4)) * 8;
  const far = smoothstep(-34, -74, z) * (5 + Math.sin(x * 0.09 + 1.2) * 2.4);
  const roll = (Math.sin(x * 0.21 + 0.6) * Math.cos(z * 0.16) + 1) * 0.28;
  return -0.55 + bank * (0.62 + roll + side + far) + near * bank;
}
