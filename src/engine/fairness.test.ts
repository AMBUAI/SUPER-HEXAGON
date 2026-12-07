/**
 * End-to-end fairness guard.
 *
 * `patterns.test.ts` proves the generator only emits reachable gaps *given* a
 * window. This test closes the loop: it drives the real `GameSim` with a bot
 * that follows the gap the generator designated reachable for each wall
 * (`wall.target`), steering along the short arc and matching the arena's own
 * motion so it is never dragged off the gap. Any bug in how the simulation
 * derives that window from arena spin / rotation events shows up as an early,
 * unfair death.
 */

import { describe, expect, it } from 'vitest';
import { PLAYER_ANGULAR_SPEED, PLAYER_RADIUS, SIDE_ANGLE } from './constants';
import { GameSim, type Wall } from './game';
import { clamp, normalizeAngle, shortestAngle } from './math';

/**
 * Simulates one run in which the player always steers toward the designated
 * reachable gap of the nearest inbound wall, and returns how long it survived.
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

    // Observed arena angular velocity, used to hold the gap once reached.
    const arenaRate = shortestAngle(prevArena, sim.arenaAngle) / dt;

    if (nearest) {
      const rel = normalizeAngle(sim.playerAngle - sim.arenaAngle);
      const aim = (nearest.target + 0.5) * SIDE_ANGLE;
      const diff = shortestAngle(rel, aim);
      // Desired relative rate closes the gap; relative rate is
      // `input * PLAYER_ANGULAR_SPEED - arenaRate`, so solve for the input.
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

describe('integrated fairness', () => {
  it('a perfect player survives the reachable window for a long time', () => {
    const maxSeconds = 180;
    let worst = Infinity;
    for (let seed = 1; seed <= 24; seed++) {
      const survived = playRun(seed, maxSeconds);
      worst = Math.min(worst, survived);
    }
    // The bot is not a true oracle, so leave generous headroom: if the window
    // math were broken a run would end in the first seconds, not after a
    // sustained 2+ minutes of rotating arena.
    expect(worst).toBeGreaterThan(120);
  });
});
