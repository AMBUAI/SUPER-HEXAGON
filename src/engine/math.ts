/**
 * Small angle/number helpers used across the simulation and the renderer.
 * Everything here is pure so it can be unit tested in isolation.
 */

export const TAU = Math.PI * 2;

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Wrap any angle into the [0, TAU) range. */
export function normalizeAngle(angle: number): number {
  const wrapped = angle % TAU;
  return wrapped < 0 ? wrapped + TAU : wrapped;
}

/** Signed shortest rotation (in radians) that takes `from` to `to`. */
export function shortestAngle(from: number, to: number): number {
  const delta = normalizeAngle(to - from);
  return delta > Math.PI ? delta - TAU : delta;
}

export function easeOutCubic(t: number): number {
  const c = 1 - t;
  return 1 - c * c * c;
}

export function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}
