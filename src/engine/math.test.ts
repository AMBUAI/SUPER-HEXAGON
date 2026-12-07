import { describe, expect, it } from 'vitest';
import { clamp, lerp, normalizeAngle, shortestAngle, TAU } from './math';

describe('math helpers', () => {
  it('clamps values into range', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(clamp(0.5, 0, 1)).toBe(0.5);
  });

  it('lerps linearly', () => {
    expect(lerp(0, 10, 0)).toBe(0);
    expect(lerp(0, 10, 0.5)).toBe(5);
    expect(lerp(0, 10, 1)).toBe(10);
  });

  it('normalizes angles into [0, TAU)', () => {
    expect(normalizeAngle(0)).toBeCloseTo(0, 10);
    expect(normalizeAngle(TAU)).toBeCloseTo(0, 10);
    expect(normalizeAngle(-Math.PI / 2)).toBeCloseTo((3 * Math.PI) / 2, 10);
    expect(normalizeAngle(TAU * 3.25)).toBeCloseTo(TAU * 0.25, 10);
  });

  it('always returns a non-negative normalized angle', () => {
    for (let i = -50; i <= 50; i++) {
      const result = normalizeAngle(i * 0.7);
      expect(result).toBeGreaterThanOrEqual(0);
      expect(result).toBeLessThan(TAU);
    }
  });

  it('shortestAngle never exceeds half a turn', () => {
    for (let i = -20; i <= 20; i++) {
      const delta = shortestAngle(0.3, i * 0.9);
      expect(Math.abs(delta)).toBeLessThanOrEqual(Math.PI + 1e-9);
    }
  });

  it('shortestAngle wraps across the seam', () => {
    // From 350 degrees to 10 degrees is a +20 degree move, not -340.
    expect(shortestAngle((350 * Math.PI) / 180, (10 * Math.PI) / 180)).toBeCloseTo(
      (20 * Math.PI) / 180,
      10,
    );
    expect(shortestAngle((10 * Math.PI) / 180, (350 * Math.PI) / 180)).toBeCloseTo(
      (-20 * Math.PI) / 180,
      10,
    );
  });
});
