/**
 * Canvas renderer.
 *
 * Everything is procedurally drawn (no textures) and all glow is produced by
 * layered strokes rather than `shadowBlur`, which is dramatically cheaper on
 * mobile GPUs while looking almost identical.
 */

import { PLAYER_RADIUS, PLAYER_SIZE, SIDE_ANGLE, SIDES, SPAWN_RADIUS } from './constants';
import { clamp, TAU } from './math';
import type { GameSim } from './game';

export interface Theme {
  name: string;
  bg: string;
  glow: string;
  arena: string;
  wall: string;
  player: string;
  accent: string;
}

export const THEMES: Theme[] = [
  { name: 'cyan', bg: '#05070d', glow: '#0b2f3d', arena: '#2b4a5c', wall: '#31e0ff', player: '#ff6ad5', accent: '#8ff6ff' },
  { name: 'magenta', bg: '#0a0510', glow: '#3a0b33', arena: '#57235a', wall: '#ff5ac8', player: '#4de2ff', accent: '#ffa8ea' },
  { name: 'acid', bg: '#050a06', glow: '#123a17', arena: '#2d5a34', wall: '#8dff4d', player: '#ffe94d', accent: '#d6ffa8' },
  { name: 'amber', bg: '#0d0700', glow: '#3d2408', arena: '#5c4426', wall: '#ffb03a', player: '#fff3d6', accent: '#ffd89a' },
  { name: 'crimson', bg: '#0d0305', glow: '#3d0713', arena: '#5c2430', wall: '#ff3b5c', player: '#ffffff', accent: '#ff9db0' },
  { name: 'violet', bg: '#06040f', glow: '#241257', arena: '#3d2b7a', wall: '#9a6bff', player: '#5cffd6', accent: '#c9b3ff' },
];

/** Each phase of a run maps to a different palette. */
export function themeForPhase(phase: number): Theme {
  const index = ((phase % THEMES.length) + THEMES.length) % THEMES.length;
  return THEMES[index];
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private dpr = 1;
  /** Pixels per normalized unit. */
  private unit = 100;
  private cx = 0;
  private cy = 0;

  private particles: Particle[] = [];
  private shake = 0;
  private flash = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.resize();
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(1, rect.width || window.innerWidth);
    const cssH = Math.max(1, rect.height || window.innerHeight);
    // Cap DPR: on high density phones a 3x buffer costs a lot for little gain.
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = cssW;
    this.height = cssH;
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);

    this.cx = cssW / 2;
    this.cy = cssH / 2;
    this.unit = Math.min(cssW, cssH) / 2 / 2.2;
  }

  /** Arena radius in pixels for normalized radius 1. */
  get arenaRadius(): number {
    return this.unit * PLAYER_RADIUS;
  }

  clearEffects(): void {
    this.particles.length = 0;
    this.shake = 0;
    this.flash = 0;
  }

  triggerDeath(angle: number): void {
    this.shake = 22;
    this.flash = 1;
    const px = this.cx + Math.cos(angle) * this.unit * PLAYER_RADIUS;
    const py = this.cy + Math.sin(angle) * this.unit * PLAYER_RADIUS;
    for (let i = 0; i < 46; i++) {
      const a = angle + (Math.random() - 0.5) * 2.6;
      const speed = 90 + Math.random() * 460;
      this.particles.push({
        x: px,
        y: py,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.7,
        size: 1.4 + Math.random() * 2.8,
      });
    }
  }

  render(sim: GameSim, dt: number, theme: Theme): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Screen shake decays exponentially; a short "hit stop" freezes the frame
    // index so the death moment reads clearly.
    this.shake = Math.max(0, this.shake - dt * 90);
    this.flash = Math.max(0, this.flash - dt * 3.4);

    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    ctx.translate(shakeX, shakeY);

    this.drawBackground(theme, sim);
    this.drawArena(theme, sim);
    this.drawWalls(theme, sim);
    if (sim.alive) this.drawPlayer(theme, sim);
    this.drawParticles(dt, theme);
    this.drawFlash(theme);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private drawBackground(theme: Theme, sim: GameSim): void {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = theme.bg;
    ctx.fillRect(-40, -40, this.width + 80, this.height + 80);

    // Soft radial bloom behind the arena.
    const radius = Math.max(this.width, this.height) * 0.62;
    const grad = ctx.createRadialGradient(this.cx, this.cy, 0, this.cx, this.cy, radius);
    grad.addColorStop(0, theme.glow);
    grad.addColorStop(0.55, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = grad;
    ctx.fillRect(-40, -40, this.width + 80, this.height + 80);
    ctx.globalAlpha = 1;

    // Background hexagon tunnel: rotates with the arena for a disorienting,
    // parallax-heavy sense of motion.
    const rot = sim.arenaAngle * 0.85;
    const breathe = 0.5 + 0.5 * Math.sin(sim.time * 1.6);
    ctx.lineWidth = 1;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const r = (0.72 + i * 0.38) * this.unit;
      const alpha = 0.16 * (1 - i / 7) * (0.65 + 0.35 * breathe);
      ctx.strokeStyle = theme.arena;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      this.traceHexagon(r, rot + i * 0.06);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawArena(theme: Theme, sim: GameSim): void {
    const ctx = this.ctx;
    const r = this.unit * PLAYER_RADIUS;

    // Filled core so the center reads as "inside".
    ctx.beginPath();
    this.traceHexagon(r * 0.985, sim.arenaAngle);
    const core = ctx.createRadialGradient(this.cx, this.cy, 0, this.cx, this.cy, r);
    core.addColorStop(0, 'rgba(0,0,0,0.92)');
    core.addColorStop(0.75, 'rgba(0,0,0,0.55)');
    core.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = core;
    ctx.fill();

    // Six radial spokes make the arena's orientation legible.
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = theme.accent;
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 1;
    for (let i = 0; i < SIDES; i++) {
      const a = sim.arenaAngle + i * SIDE_ANGLE;
      ctx.beginPath();
      ctx.moveTo(this.cx + Math.cos(a) * r * 0.2, this.cy + Math.sin(a) * r * 0.2);
      ctx.lineTo(this.cx + Math.cos(a) * r * 2.3, this.cy + Math.sin(a) * r * 2.3);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // Arena rim.
    const path = new Path2D();
    this.traceHexagonInto(path, r, sim.arenaAngle);
    this.glowStroke(path, theme.arena, Math.max(1.4, this.unit * 0.014), 1.1);
  }

  private drawWalls(theme: Theme, sim: GameSim): void {
    const lineWidth = Math.max(2.4, this.unit * 0.032);

    for (const wall of sim.walls) {
      if (wall.r <= 0) continue;
      const r = wall.r * this.unit;
      if (r > Math.max(this.width, this.height)) continue;

      // Walls that already passed the player fade out.
      const passed = wall.r < PLAYER_RADIUS;
      const alpha = passed ? clamp((wall.r - 0.16) / (PLAYER_RADIUS - 0.16), 0, 1) * 0.5 : 1;
      if (alpha <= 0.01) continue;

      // Fade in as the wall enters the screen for a softer entrance.
      const entrance = clamp((SPAWN_RADIUS - wall.r) / 0.3, 0, 1);

      const path = new Path2D();
      let hasSegment = false;
      for (let i = 0; i < SIDES; i++) {
        if (!wall.sides[i]) continue;
        hasSegment = true;
        const a0 = sim.arenaAngle + i * SIDE_ANGLE;
        const a1 = a0 + SIDE_ANGLE;
        path.moveTo(this.cx + Math.cos(a0) * r, this.cy + Math.sin(a0) * r);
        path.lineTo(this.cx + Math.cos(a1) * r, this.cy + Math.sin(a1) * r);
      }
      if (hasSegment) {
        this.glowStroke(path, theme.wall, lineWidth, alpha * (0.35 + 0.65 * entrance));
      }
    }
  }

  private drawPlayer(theme: Theme, sim: GameSim): void {
    const ctx = this.ctx;
    const a = sim.playerAngle;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const base = this.unit * PLAYER_RADIUS;
    const size = this.unit * PLAYER_SIZE;

    const px = this.cx + cos * base;
    const py = this.cy + sin * base;

    // Local frame: `dir` points outward, `perp` is the tangent.
    const ox = px + cos * size * 1.0;
    const oy = py + sin * size * 1.0;
    const bx = px - cos * size * 0.6;
    const by = py - sin * size * 0.6;
    const perpX = -sin * size * 0.66;
    const perpY = cos * size * 0.66;

    const path = new Path2D();
    path.moveTo(ox, oy);
    path.lineTo(bx + perpX, by + perpY);
    path.lineTo(bx - perpX, by - perpY);
    path.closePath();

    // Soft halo behind the triangle.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const halo = ctx.createRadialGradient(px, py, 0, px, py, size * 3.1);
    const near = sim.nearMissFlash;
    halo.addColorStop(0, theme.player);
    halo.addColorStop(0.4, near > 0 ? theme.accent : theme.player);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.22 + near * 0.4;
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(px, py, size * 3.1, 0, TAU);
    ctx.fill();
    ctx.restore();

    this.glowStroke(path, theme.player, Math.max(2, this.unit * 0.02), 1);
  }

  private drawParticles(dt: number, theme: Theme): void {
    if (!this.particles.length) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = theme.player;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      const drag = Math.pow(0.9, dt * 60);
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      const t = 1 - p.life / p.maxLife;
      ctx.globalAlpha = t * 0.9;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + t * 0.6), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawFlash(theme: Theme): void {
    if (this.flash <= 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = this.flash * 0.35;
    ctx.fillStyle = theme.wall;
    ctx.fillRect(-40, -40, this.width + 80, this.height + 80);
    ctx.restore();
  }

  // -- helpers --------------------------------------------------------------

  private traceHexagon(radius: number, rotation: number): void {
    this.traceHexagonInto(null, radius, rotation);
  }

  private traceHexagonInto(path: Path2D | null, radius: number, rotation: number): void {
    const ctx = this.ctx;
    if (path) ctx.beginPath();
    for (let i = 0; i < SIDES; i++) {
      const a = rotation + i * SIDE_ANGLE + Math.PI / 2;
      const x = this.cx + Math.cos(a) * radius;
      const y = this.cy + Math.sin(a) * radius;
      if (i === 0) {
        if (path) path.moveTo(x, y);
        else ctx.moveTo(x, y);
      } else if (path) {
        path.lineTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    if (path) path.closePath();
    else ctx.closePath();
  }

  private glowStroke(path: Path2D, color: string, lineWidth: number, intensity: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.globalCompositeOperation = 'lighter';
    const passes: Array<[number, number]> = [
      [lineWidth * 6.5, 0.045],
      [lineWidth * 3.4, 0.09],
      [lineWidth * 1.9, 0.18],
    ];
    ctx.strokeStyle = color;
    for (const [w, a] of passes) {
      ctx.lineWidth = w;
      ctx.globalAlpha = a * intensity;
      ctx.stroke(path);
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = intensity;
    ctx.lineWidth = lineWidth;
    ctx.stroke(path);

    // Bright inner core for a crisp, readable edge.
    ctx.globalAlpha = intensity * 0.75;
    ctx.lineWidth = Math.max(0.8, lineWidth * 0.4);
    ctx.strokeStyle = '#ffffff';
    ctx.stroke(path);

    ctx.restore();
  }
}
