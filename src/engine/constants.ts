/**
 * Central gameplay tuning table.
 *
 * All spatial values are resolution independent: the player orbits at a
 * normalized radius of 1.0 and every other distance is expressed as a
 * multiple of that. The renderer maps normalized units to pixels, so the
 * simulation behaves identically on every screen size.
 */

export const SIDES = 6;
/** Angular width of one arena side: 60 degrees. */
export const SIDE_ANGLE = (Math.PI * 2) / SIDES;

/** Orbit radius of the player triangle (normalized). */
export const PLAYER_RADIUS = 1.0;
/** Walls are born here, just outside the visible arena. */
export const SPAWN_RADIUS = 2.3;
/** Walls are recycled below this radius (they have long passed the player). */
export const DESPAWN_RADIUS = 0.16;

/** How fast the player can travel around the arena, radians / second. */
export const PLAYER_ANGULAR_SPEED = 4.2;
/** Visual length of the player triangle, normalized. */
export const PLAYER_SIZE = 0.17;

/**
 * Collision forgiveness: solid sides are trimmed by this much on both edges
 * when testing for a hit. It widens every gap by ~2 * 3.4 degrees which keeps
 * near misses from feeling arbitrary.
 */
export const COLLISION_FORGIVENESS = 0.06;

/** Fixed simulation step. Deterministic and independent of frame rate. */
export const SIM_STEP = 1 / 240;
/** Never simulate more than this much time in one frame (prevents huge catch-ups). */
export const MAX_FRAME_TIME = 0.25;

// ---------------------------------------------------------------------------
// Difficulty curve
// ---------------------------------------------------------------------------

/** Inward wall speed (normalized units / second). */
export const SPEED_START = 0.55;
export const SPEED_RATE = 0.01;
export const SPEED_MAX = 1.1;

/** Distance between consecutive walls at spawn time (normalized units). */
export const SPACING_START = 0.62;
export const SPACING_RATE = 0.003;
export const SPACING_MIN = 0.45;

/** Arena spin (radians / second). */
export const SPIN_START = 0.16;
export const SPIN_RATE = 0.016;
export const SPIN_MAX = 0.85;

/** A run is split into phases; each phase changes theme and rotation feel. */
export const PHASE_DURATION = 13;

/** Seconds of survival after which the difficulty curve is fully saturated. */
export const DIFFICULTY_RAMP = 52;

/** Rotating the whole arena is reserved for phase 2 and beyond. */
export const ROTATION_FIRST_PHASE = 1;
/** Average number of walls between two arena rotation events. */
export const ROTATION_EVERY_WALLS = 9;
/** Duration of a single arena rotation event. */
export const ROTATION_DURATION = 1.2;

