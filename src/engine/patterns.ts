/**
 * Procedural wall generation.
 *
 * A wall is a ring of `SIDES` segments. A segment is either solid (deadly) or
 * a gap (safe). Every wall always leaves at least one gap, and the generator
 * guarantees that at least one gap is reachable from the previous wall.
 *
 * Fairness model
 * --------------
 * While a wall is inbound the player's *relative* angle (player angle minus
 * arena angle) can change by any amount inside a window:
 *
 *     minDelta .. maxDelta     (measured in 60-degree side steps)
 *
 * That window already accounts for the player's top rotation speed, the arena's
 * continuous spin and any rotation event, so the caller computes it from real
 * physics. The generator then only ever places the new gap at `anchor + delta`
 * where `anchor` is the side the player is expected to be standing on and
 * `delta` sits inside the window.
 *
 * Crucially the anchor is *chained*: the gap we carve becomes the anchor for the
 * next wall. That turns one-step reachability into a real, composable path -
 * each gap is reachable from the gap before it - instead of a fresh random
 * starting point every wall (which would let the guarantee silently break).
 */

import { SIDES } from './constants';
import { type Rng, randInt } from './rng';

export type WallKind = 'single' | 'split' | 'tight';

export interface WallPlan {
  /** `sides[i] === true` means segment i is solid and lethal. */
  sides: boolean[];
  /** Spacing multiplier applied to the distance before the NEXT wall. */
  nextSpacingScale: number;
  /** Reachable side-step offset used for this wall (exposed for testing). */
  delta: number;
  /** The gap side the player is expected to pass through. */
  target: number;
  kind: WallKind;
}

export interface GenerateParams {
  /** 0 = easy opening, ~1.4 = maximum complexity. */
  difficulty: number;
  /** Lowest relative side-step offset the player can achieve. */
  minDelta: number;
  /** Highest relative side-step offset the player can achieve. */
  maxDelta: number;
}

/** Keep a little headroom so the player never has to use 100% of their speed. */
const WINDOW_MARGIN = 0.9;
/**
 * Absolute headroom, in 60-degree side-steps, subtracted from the reachable
 * window before a gap is chosen. The analytic window is reachable only by a
 * player who executes a perfect constant-rate move; real players (and the
 * reference bot used in tests) land a few degrees short. Reserving this margin
 * keeps every gap comfortably inside what can actually be performed.
 */
const REACH_SLACK = 0.75;

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export function safeIndices(sides: boolean[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < sides.length; i++) if (!sides[i]) out.push(i);
  return out;
}

/** Number of gaps carved out of the ring for a given difficulty. */
function chooseGapCount(rng: Rng, difficulty: number): number {
  const roll = rng();
  if (difficulty < 0.12) return 3;
  if (difficulty < 0.4) return roll < 0.72 ? 2 : 3;
  if (difficulty < 0.8) return roll < 0.62 ? 2 : 1;
  return roll < 0.5 ? 2 : 1;
}

export class WallGenerator {
  private prevSafe: number[];
  /** Side the player is expected to be on when the last emitted wall hits. */
  private chainSide: number;
  private lastWasTight = false;

  constructor(
    private readonly rng: Rng,
    initialSafe: number[] = [0, 1, 2, 3, 4, 5],
  ) {
    this.prevSafe = initialSafe.slice();
    // The player always starts at relative angle 0, i.e. on side 0.
    this.chainSide = initialSafe[0] ?? 0;
  }

  /** Safe side indices of the most recently emitted wall. */
  get previousSafe(): readonly number[] {
    return this.prevSafe;
  }

  next(params: GenerateParams): WallPlan {
    const { difficulty } = params;

    const center = (params.minDelta + params.maxDelta) / 2;
    const halfSpan = (params.maxDelta - params.minDelta) / 2;
    // Shrink the analytic window twice: proportionally, then by an absolute
    // margin. What is left is what a real player can comfortably perform.
    const span = Math.max(0, halfSpan * WINDOW_MARGIN - REACH_SLACK);

    const lo = Math.ceil(center - span - 1e-9);
    const hi = Math.floor(center + span + 1e-9);
    // The window is always wide enough for at least one integer, but stay safe.
    const delta = lo > hi ? Math.round(center) : randInt(this.rng, Math.max(lo, -9), Math.min(hi, 9));

    const anchor = this.chainSide;
    const target = mod(anchor + delta, SIDES);

    const gapCount = chooseGapCount(this.rng, difficulty);
    const sides = new Array<boolean>(SIDES).fill(true);
    let kind: WallKind = 'single';

    const splitOk = gapCount === 2 && difficulty > 0.35 && !this.lastWasTight && this.rng() < 0.3;
    if (splitOk) {
      // Two separate single-segment gaps, 180 degrees apart. The reachable one
      // is the one derived from `anchor + delta`.
      sides[target] = false;
      sides[mod(target + SIDES / 2, SIDES)] = false;
      kind = 'split';
    } else {
      // One contiguous gap run that contains the reachable target.
      const gapStart = mod(target - randInt(this.rng, 0, gapCount - 1), SIDES);
      for (let k = 0; k < gapCount; k++) sides[mod(gapStart + k, SIDES)] = false;
    }

    // Occasional tight pair: a second wall follows almost immediately. Only the
    // gap to the NEXT wall shrinks; the caller re-validates reachability.
    let nextSpacingScale: number;
    if (!this.lastWasTight && difficulty > 0.2 && gapCount <= 2 && this.rng() < 0.22) {
      nextSpacingScale = 0.52;
      this.lastWasTight = true;
    } else if (this.lastWasTight) {
      nextSpacingScale = 1.45; // breathing room right after a trap
      this.lastWasTight = false;
    } else {
      nextSpacingScale = 0.85 + this.rng() * 0.5;
    }

    this.prevSafe = safeIndices(sides);
    // The gap we just carved is where the player will be next, so it becomes
    // the anchor for the following wall. This is what makes the path composable.
    this.chainSide = target;
    return { sides, nextSpacingScale, delta, target, kind };
  }
}
