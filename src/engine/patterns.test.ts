import { describe, expect, it } from 'vitest';
import { SIDES } from './constants';
import { safeIndices, WallGenerator } from './patterns';
import { mulberry32 } from './rng';

const mod = (n: number, m: number) => ((n % m) + m) % m;

describe('wall generation', () => {
  it('never emits a fully solid wall', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const gen = new WallGenerator(mulberry32(seed));
      for (let i = 0; i < 60; i++) {
        const plan = gen.next({ difficulty: (i / 60) * 1.4, minDelta: -2, maxDelta: 2 });
        expect(plan.sides).toHaveLength(SIDES);
        expect(plan.sides.some((s) => !s)).toBe(true);
        expect(plan.sides.every((s) => typeof s === 'boolean')).toBe(true);
      }
    }
  });

  it('always leaves a gap that is inside the reachable window', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const gen = new WallGenerator(mulberry32(seed));
      for (let i = 0; i < 80; i++) {
        const jitter = mulberry32(seed * 977 + i);
        const halfSpan = 0.4 + jitter() * 3.2;
        const center = (jitter() - 0.5) * 3;
        const minDelta = center - halfSpan;
        const maxDelta = center + halfSpan;

        const prevSafe = [...gen.previousSafe];
        const plan = gen.next({ difficulty: (i / 80) * 1.4, minDelta, maxDelta });
        const newSafe = safeIndices(plan.sides);

        // The chosen offset stays inside the window the player can cover.
        expect(plan.delta).toBeGreaterThanOrEqual(Math.floor(minDelta));
        expect(plan.delta).toBeLessThanOrEqual(Math.ceil(maxDelta));

        // And that offset really points at a gap, reachable from a side that
        // was already safe on the previous wall.
        const reachable = prevSafe.some((anchor) => newSafe.includes(mod(anchor + plan.delta, SIDES)));
        expect(reachable).toBe(true);
      }
    }
  });

  it('falls back gracefully when the reachable window is degenerate', () => {
    const gen = new WallGenerator(mulberry32(11));
    for (let i = 0; i < 100; i++) {
      const prevSafe = [...gen.previousSafe];
      const plan = gen.next({ difficulty: 1.2, minDelta: 0.2, maxDelta: 0.3 });
      const newSafe = safeIndices(plan.sides);
      expect(plan.sides.some((s) => !s)).toBe(true);
      expect(prevSafe.some((a) => newSafe.includes(mod(a + plan.delta, SIDES)))).toBe(true);
    }
  });

  it('keeps spacing multipliers sane so traps stay survivable', () => {
    const gen = new WallGenerator(mulberry32(99));
    for (let i = 0; i < 400; i++) {
      const plan = gen.next({ difficulty: 1.2, minDelta: -1, maxDelta: 1 });
      expect(plan.nextSpacingScale).toBeGreaterThan(0.4);
      expect(plan.nextSpacingScale).toBeLessThanOrEqual(1.5);
    }
  });

  it('widens the gaps early and tightens them later', () => {
    const countGaps = (difficulty: number) => {
      const gen = new WallGenerator(mulberry32(4242));
      let total = 0;
      const samples = 500;
      for (let i = 0; i < samples; i++) {
        total += gen.next({ difficulty, minDelta: -3, maxDelta: 3 }).sides.filter((s) => !s).length;
      }
      return total / samples;
    };

    const easy = countGaps(0.02);
    const hard = countGaps(1.3);
    expect(easy).toBeGreaterThan(hard);
    expect(easy).toBeGreaterThan(2.5);
    expect(hard).toBeLessThan(2.2);
  });

  it('is deterministic for a given seed and parameter sequence', () => {
    const run = () => {
      const gen = new WallGenerator(mulberry32(7));
      const out: Array<[boolean[], number]> = [];
      for (let i = 0; i < 40; i++) {
        const plan = gen.next({ difficulty: 0.5, minDelta: -1.5, maxDelta: 1.5 });
        out.push([plan.sides, plan.delta]);
      }
      return JSON.stringify(out);
    };
    expect(run()).toBe(run());
  });
});
