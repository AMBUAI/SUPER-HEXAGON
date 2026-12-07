/**
 * Deterministic game simulation.
 *
 * The simulation has no knowledge of the DOM, canvas or audio: it only owns
 * angles, radii and wall state. That keeps it unit-testable and makes the
 * fairness guarantees in `patterns.ts` verifiable in tests.
 */

import {
  COLLISION_FORGIVENESS,
  DESPAWN_RADIUS,
  DIFFICULTY_RAMP,
  MAX_FRAME_TIME,
  PHASE_DURATION,
  PLAYER_ANGULAR_SPEED,
  PLAYER_RADIUS,
  ROTATION_DURATION,
  ROTATION_EVERY_WALLS,
  ROTATION_FIRST_PHASE,
  SIDE_ANGLE,
  SIDES,
  SIM_STEP,
  SPACING_MIN,
  SPACING_RATE,
  SPACING_START,
  SPEED_MAX,
  SPEED_RATE,
  SPEED_START,
  SPIN_MAX,
  SPIN_RATE,
  SPIN_START,
  SPAWN_RADIUS,
} from './constants';
import { clamp, easeInOutQuad, lerp, normalizeAngle, shortestAngle } from './math';
import { WallGenerator, type WallKind, type WallPlan } from './patterns';
import { mulberry32, randInt, type Rng } from './rng';

/**
 * Widest offset, in 60-degree side-steps, the generator is allowed to place a
 * gap at. Anything beyond half a turn (3 sides) is still reachable but only by
 * travelling the long way round, which is not what a player ever does. Capping
 * just below the half turn keeps every gap reachable along the short arc.
 */
const SHORT_ROUTE_LIMIT = 2.8;

export interface Wall {
  /** Current distance from the arena center (normalized). */
  r: number;
  /** `true` = solid/lethal segment. */
  sides: boolean[];
  /** The gap side the player is expected to pass through. */
  target: number;
  /** Collision for this wall has already been evaluated. */
  checked: boolean;
  kind: WallKind;
  dbg?: { min: number; max: number; center: number; halfSpan: number; dtNext: number; delta: number };
}

export interface GameEvents {
  onDeath?: (info: { angle: number; radius: number }) => void;
  onNearMiss?: (info: { angle: number; severity: number }) => void;
  onWallSpawn?: (wall: Wall) => void;
}

/** Angular distance (radians) from `rel` to the closest solid segment. */
export function angularDistanceToSolid(rel: number, sides: boolean[]): number {
  const r = normalizeAngle(rel);
  let best = Infinity;
  for (let i = 0; i < SIDES; i++) {
    if (!sides[i]) continue;
    const start = i * SIDE_ANGLE;
    const end = start + SIDE_ANGLE;
    let d: number;
    if (r >= start && r <= end) {
      d = 0;
    } else {
      d = Math.min(Math.abs(shortestAngle(r, start)), Math.abs(shortestAngle(r, end)));
    }
    if (d < best) best = d;
  }
  return best;
}

/** True when the player at absolute `angle` overlaps a solid segment of `wall`. */
export function wallHitsPlayer(wall: Wall, playerAngle: number, arenaAngle: number): boolean {
  const rel = normalizeAngle(playerAngle - arenaAngle);
  const idx = Math.floor(rel / SIDE_ANGLE) % SIDES;
  if (!wall.sides[idx]) return false;
  const within = rel - idx * SIDE_ANGLE;
  // Trimmed edges make near misses forgiving instead of arbitrary.
  return within >= COLLISION_FORGIVENESS && within <= SIDE_ANGLE - COLLISION_FORGIVENESS;
}

export class GameSim {
  readonly seed: number;

  time = 0;
  alive = true;
  inputDir = 0;
  /** Menu/attract mode: animates the arena without spawning lethal walls. */
  demo = false;

  playerAngle = 0;
  arenaAngle = 0;
  walls: Wall[] = [];

  phase = 0;
  wallCount = 0;

  /** Statistics used by the renderer for effects. */
  nearMissFlash = 0;
  deathAngle = 0;
  deathRadius = PLAYER_RADIUS;

  private readonly rng: Rng;
  private readonly generator: WallGenerator;
  private accumulator = 0;
  private spinAngle = 0;
  private spinDir = 1;
  /** Sim time (seconds) the pending rotation starts; far in the past = none. */
  private rotStart = -1e9;
  private rotFrom = 0;
  private rotTo = 0;
  /** Arena offset once every scheduled rotation has finished. */
  private rotEnd = 0;
  private wallsSinceRotation = 0;
  private planPhase = 0;
  private distance = 0;
  private nextSpawnDistance = 0;
  private pendingPlan: WallPlan;
  private pendingScale = 1;
  private pendingWindow = { min: -6, max: 6, center: 0, halfSpan: 6, dtNext: 0, delta: 0 };

  constructor(seed = (Math.random() * 0xffffffff) >>> 0, private readonly events: GameEvents = {}) {
    this.seed = seed >>> 0;
    this.rng = mulberry32(this.seed);
    this.generator = new WallGenerator(this.rng);
    // The run opens with a wide, half-open wall: difficulty 0 carves a 3-side
    // gap and the player has more than a full turn worth of time to reach it.
    this.pendingPlan = this.generator.next({ difficulty: 0, minDelta: -6, maxDelta: 6 });
    this.pendingScale = 1;
    this.nextSpawnDistance = this.spacing;
  }

  // -- difficulty curve -----------------------------------------------------

  /** 0 at the start, ~1.4 once the curve is fully saturated. */
  get difficulty(): number {
    return clamp(this.time / DIFFICULTY_RAMP, 0, 1.4);
  }

  get speed(): number {
    return clamp(SPEED_START + this.time * SPEED_RATE, SPEED_START, SPEED_MAX);
  }

  get spacing(): number {
    return Math.max(SPACING_MIN, SPACING_START - this.time * SPACING_RATE);
  }

  get spinMagnitude(): number {
    return Math.min(SPIN_MAX, SPIN_START + this.time * SPIN_RATE);
  }

  /** Signed arena spin in radians / second. */
  get spin(): number {
    return this.spinMagnitude * this.spinDir;
  }

  // -- main loop ------------------------------------------------------------

  update(realDt: number): void {
    if (!this.alive) return;
    this.accumulator += Math.min(realDt, MAX_FRAME_TIME);
    // Guard against huge catch-ups after a stall.
    if (this.accumulator > 0.5) this.accumulator = 0.5;
    while (this.accumulator >= SIM_STEP && this.alive) {
      this.step(SIM_STEP);
      this.accumulator -= SIM_STEP;
    }
  }

  private step(dt: number): void {
    this.time += dt;

    if (this.demo) {
      // Attract mode: keep the arena alive, never spawn anything lethal.
      this.updatePhase();
      this.updateArena(dt);
      this.playerAngle += 0.38 * dt;
      return;
    }

    const prevPlayerAngle = this.playerAngle;
    const prevArenaAngle = this.arenaAngle;

    // Player rotation is speed limited and direction driven.
    if (this.inputDir !== 0) {
      this.playerAngle += this.inputDir * PLAYER_ANGULAR_SPEED * dt;
    }

    this.updatePhase();
    this.updateArena(dt);
    this.updateWalls(dt, prevPlayerAngle, prevArenaAngle);

    this.nearMissFlash = Math.max(0, this.nearMissFlash - dt * 4);
  }

  private updatePhase(): void {
    this.phase = Math.floor(this.time / PHASE_DURATION);
  }

  private updateArena(dt: number): void {
    this.spinAngle += this.spin * dt;
    this.arenaAngle = this.spinAngle + this.rotOffsetAt(this.time);
  }

  /**
   * Arena rotation offset at an arbitrary time. It is flat before a scheduled
   * rotation starts and after it ends, so querying it for a future window never
   * jumps and always matches what `updateArena` will actually apply.
   */
  private rotOffsetAt(t: number): number {
    const k = clamp((t - this.rotStart) / ROTATION_DURATION, 0, 1);
    return lerp(this.rotFrom, this.rotTo, easeInOutQuad(k));
  }

  private updateWalls(dt: number, prevPlayerAngle: number, prevArenaAngle: number): void {
    const travel = this.speed * dt;
    this.distance += travel;

    const playerDelta = shortestAngle(prevPlayerAngle, this.playerAngle);
    const arenaDelta = this.arenaAngle - prevArenaAngle;

    for (let i = this.walls.length - 1; i >= 0; i--) {
      const wall = this.walls[i];
      const prevR = wall.r;
      wall.r -= travel;

      if (!wall.checked && wall.r <= PLAYER_RADIUS) {
        wall.checked = true;
        // Interpolate to the exact moment the wall crossed the player orbit.
        const span = prevR - wall.r;
        const frac = span > 1e-9 ? clamp((prevR - PLAYER_RADIUS) / span, 0, 1) : 1;
        const angleAtCross = prevPlayerAngle + playerDelta * frac;
        const arenaAtCross = prevArenaAngle + arenaDelta * frac;

        if (wallHitsPlayer(wall, angleAtCross, arenaAtCross)) {
          this.alive = false;
          this.deathAngle = angleAtCross;
          this.deathRadius = PLAYER_RADIUS;
          this.events.onDeath?.({ angle: angleAtCross, radius: PLAYER_RADIUS });
          return;
        }

        const rel = normalizeAngle(angleAtCross - arenaAtCross);
        const clearance = angularDistanceToSolid(rel, wall.sides);
        if (clearance < 0.13) {
          this.nearMissFlash = 1;
          this.events.onNearMiss?.({ angle: angleAtCross, severity: 1 - clearance / 0.13 });
        }
      }

      if (wall.r <= DESPAWN_RADIUS) this.walls.splice(i, 1);
    }

    if (this.distance >= this.nextSpawnDistance) this.spawnWall();
  }

  private spawnWall(): void {
    const plan = this.pendingPlan;
    const wall: Wall = {
      r: SPAWN_RADIUS,
      sides: plan.sides.slice(),
      target: plan.target,
      checked: false,
      kind: plan.kind,
      dbg: this.pendingWindow,
    };
    this.walls.push(wall);
    this.wallCount++;
    this.events.onWallSpawn?.(wall);

    this.planNextInterval();
  }

  /**
   * Decides the interval and the wall that will follow the one we just spawned.
   *
   * The reachable window is derived from real physics: the player's top rotation
   * speed sets its width, while the arena's continuous spin plus any rotation
   * event shifts its centre. The generator can then only place the next gap
   * somewhere the player can actually reach in time.
   */
  private planNextInterval(): void {
    const speed = this.speed;
    const baseSpacing = this.spacing;

    // Spin direction only ever changes between walls, so it is constant for the
    // whole interval the reachable window describes.
    if (this.phase !== this.planPhase) {
      this.planPhase = this.phase;
      this.spinDir = this.rng() < 0.5 ? -1 : 1;
    }

    let scale = this.pendingScale;
    // Guarantee at least ~1.15 side-steps of travel even for the tightest trap,
    // which keeps a full integer of choice inside the reachable window.
    const minScale = (SIDE_ANGLE * 1.15 * speed) / (PLAYER_ANGULAR_SPEED * baseSpacing);
    scale = Math.max(scale, minScale);

    const dtNext = (baseSpacing * scale) / speed;

    // The reachable window describes the player travelling from THIS wall's gap
    // to the NEXT wall's gap. That only happens once the current wall reaches
    // the player orbit, i.e. `travelLead` seconds from now - not immediately.
    const travelLead = (SPAWN_RADIUS - PLAYER_RADIUS) / speed;

    // Rotation events are timed to begin exactly when the wall we are planning
    // for reaches the player, so their swing lands wholly inside the transit
    // window below and can be accounted for precisely.
    this.maybeStartRotation(travelLead);
    const arenaSwing = this.spin * dtNext + this.rotationSwing(travelLead, dtNext);
    const halfSpan = (PLAYER_ANGULAR_SPEED * dtNext) / SIDE_ANGLE;
    const center = -arenaSwing / SIDE_ANGLE;

    // Clamp the window to the "short way round" band. The player reaches for the
    // next gap along the shortest arc, so a delta outside +/- half a turn would
    // have to be taken the long way round - reachable on paper, but contrary to
    // what the player (and any honest reference bot) actually does. Keeping the
    // window inside the band makes the intuitive move the reachable one.
    const minDelta = Math.max(center - halfSpan, -SHORT_ROUTE_LIMIT);
    const maxDelta = Math.min(center + halfSpan, SHORT_ROUTE_LIMIT);

    const plan = this.generator.next({
      difficulty: this.difficulty,
      minDelta,
      maxDelta,
    });

    this.pendingPlan = plan;
    this.pendingScale = plan.nextSpacingScale;
    this.pendingWindow = { min: center - halfSpan, max: center + halfSpan, center, halfSpan, dtNext, delta: plan.delta };
    this.nextSpawnDistance = this.distance + baseSpacing * scale;
  }

  /**
   * Optionally schedules a rotation event that starts `lead` seconds from now,
   * i.e. right when the wall we just spawned reaches the player. The event is
   * only started if any previous rotation will have finished by then, which
   * keeps a single rotation from straddling two transit windows.
   */
  private maybeStartRotation(lead: number): void {
    if (this.phase < ROTATION_FIRST_PHASE) return;

    const start = this.time + lead;
    if (this.rotStart + ROTATION_DURATION > start) return;

    this.wallsSinceRotation++;
    const target = ROTATION_EVERY_WALLS + randInt(this.rng, -3, 3);
    if (this.wallsSinceRotation < target) return;

    this.wallsSinceRotation = 0;
    const dir = this.rng() < 0.5 ? -1 : 1;
    const magnitude = this.rng() < 0.62 ? SIDE_ANGLE : SIDE_ANGLE * 2;
    this.rotFrom = this.rotEnd;
    this.rotTo = this.rotEnd + dir * magnitude;
    this.rotEnd = this.rotTo;
    this.rotStart = start;
  }

  /**
   * Signed angular swing the arena will apply between `lead` and `lead + dt`
   * seconds from now. Because both endpoints are read from the same rotation
   * timeline that `updateArena` plays back, this can never disagree with what
   * the player will actually experience.
   */
  private rotationSwing(lead: number, dt: number): number {
    return this.rotOffsetAt(this.time + lead + dt) - this.rotOffsetAt(this.time + lead);
  }
}
