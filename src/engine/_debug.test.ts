import { describe, expect, it } from 'vitest';
import { PLAYER_ANGULAR_SPEED, PLAYER_RADIUS, SIDE_ANGLE } from './constants';
import { GameSim, type Wall } from './game';
import { clamp, normalizeAngle, shortestAngle } from './math';

/**
 * Scratch diagnostic: reports how long the reference bot survives on each seed,
 * so regressions in the difficulty curve or fairness window are obvious at a
 * glance. Kept alongside `fairness.test.ts`, which asserts the hard guarantee.
 */
function playRun(seed: number, maxSeconds: number): number {
  const sim = new GameSim(seed);
  const dt = 1 / 240;
  let prevArena = sim.arenaAngle;

  while (sim.alive && sim.time < maxSeconds) {
    let nearest: Wall | null = null;
    for (const w of sim.walls) {
      if (w.r > PLAYER_RADIUS && (!nearest || w.r < nearest.r)) nearest = w;
    }

    const arenaRate = shortestAngle(prevArena, sim.arenaAngle) / dt;
    if (nearest) {
      const rel = normalizeAngle(sim.playerAngle - sim.arenaAngle);
      const diff = shortestAngle(rel, (nearest.target + 0.5) * SIDE_ANGLE);
      const wantRelRate = clamp(diff * 9, -PLAYER_ANGULAR_SPEED, PLAYER_ANGULAR_SPEED);
      const need = wantRelRate + arenaRate;
      sim.inputDir = need > 0.3 ? 1 : need < -0.3 ? -1 : 0;
    } else {
      sim.inputDir = 0;
    }

    prevArena = sim.arenaAngle;
    sim.update(dt);
  }

  return sim.time;
}

describe('debug', () => {
  it('reports the reference bot survival time per seed', () => {
    const samples: number[] = [];
    for (let seed = 1; seed <= 24; seed++) samples.push(playRun(seed, 200));

    const worst = Math.min(...samples);
    const best = Math.max(...samples);
    // eslint-disable-next-line no-console
    console.log(`\nreference bot survival: worst=${worst.toFixed(1)}s best=${best.toFixed(1)}s`);
    expect(worst).toBeGreaterThan(60);
  });
});
