import type Lenis from "lenis";

/**
 * Tiny mutable store shared between the smooth-scroll driver and the WebGL scene.
 * Read inside requestAnimationFrame loops, so it deliberately avoids React state.
 */
export const scrollStore = {
  /** Absolute scroll offset in px (Lenis-smoothed). */
  y: 0,
  /** Scroll velocity in px/frame (Lenis-smoothed). */
  velocity: 0,
  /** Normalised pointer position, -1..1 on both axes. */
  pointer: { x: 0, y: 0 },
  lenis: null as Lenis | null,
};
