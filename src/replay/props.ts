/**
 * Hats, and the phone someone takes a photo with, as small solid shapes.
 * Sizes are for a figure 1 tall, measured from the middle of the head, which is 0.103 across to each side.
 * x is to their right, y is ahead and z is up.
 */
import type { Hat } from '../hats';

/** Nine numbers a corner: where, which way it faces, and its colour. A colour below 0 is a shade of whatever colour was chosen, and below -2 it also spins. */
export const PROP_NUMBERS = 9;
type V = [number, number, number];
const shade = (k: number): V => [-k, -k, -k], whirl = (k: number): V => [-k - 2, -k - 2, -k - 2];
const WHITE: V = [0.95, 0.95, 0.95], INK: V = [0.06, 0.08, 0.16], GOLD: V = [1, 0.72, 0.1], ORANGE: V = [1, 0.42, 0.05];

/** The balls that a figure's parts are stretched from, one for each part. */
export function body(parts: number): { points: Float32Array<ArrayBuffer>; faces: Uint16Array<ArrayBuffer> } {
  const fine: number[] = [], joins: number[] = [], A = 10, B = 14;
  for (let k = 0; k < parts; k++) {
    const first = fine.length / 4;
    for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) { const a = (i / A - 0.5) * Math.PI, b = (j / B) * Math.PI * 2; fine.push(Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a), k); }
    for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const q = first + i * (B + 1) + j; joins.push(q, q + 1, q + B + 2, q, q + B + 2, q + B + 1); }
  }
  return { points: Float32Array.from(fine), faces: Uint16Array.from(joins) };
}

class Shape {
  readonly out: number[] = [];
  private corner(p: V, n: V, c: V) { this.out.push(...p, ...n, ...c); }
  face(ps: V[], ns: V[], c: V) { for (let i = 1; i + 1 < ps.length; i++) for (const k of [0, i, i + 1]) this.corner(ps[k], ns[k], c); return this; }
  /** Round, from a list of heights and how wide it is at each. `bend` moves it sideways as it goes up. */
  round(list: [z: number, r: number][], c: V | ((angle: number, k: number) => V), at: V = [0, 0, 0], sides = 20, bend: (z: number) => [number, number] = () => [0, 0]) {
    for (let k = 1; k < list.length; k++) {
      const [z0, r0] = list[k - 1], [z1, r1] = list[k], l = Math.hypot(z1 - z0, r1 - r0) || 1, out = (z1 - z0) / l, up = (r0 - r1) / l, [b0, b1] = [bend(z0), bend(z1)];
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2, b = ((i + 1) / sides) * Math.PI * 2, p = (t: number, z: number, r: number, m: [number, number]): V => [at[0] + m[0] + r * Math.cos(t), at[1] + m[1] + r * Math.sin(t), at[2] + z], n = (t: number): V => [Math.cos(t) * out, Math.sin(t) * out, up];
        this.face([p(a, z0, r0, b0), p(b, z0, r0, b0), p(b, z1, r1, b1), p(a, z1, r1, b1)], [n(a), n(b), n(b), n(a)], typeof c === 'function' ? c(a, k) : c);
      }
    }
    return this;
  }
  ball(at: V, r: number, c: V, squash: V = [1, 1, 1]) {
    const M = 8, N = 14, p = (i: number, j: number): V => { const a = (i / M - 0.5) * Math.PI, b = (j / N) * Math.PI * 2; return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)]; };
    for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) { const ns = [p(i, j), p(i, j + 1), p(i + 1, j + 1), p(i + 1, j)]; this.face(ns.map((n) => n.map((v, k) => at[k] + v * r * squash[k]) as V), ns, c); }
    return this;
  }
  box([x0, y0, z0]: V, [x1, y1, z1]: V, c: V) {
    const q = (a: V, b: V, d: V, e: V, n: V) => this.face([a, b, d, e], [n, n, n, n], c);
    q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]); q([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [0, 0, -1]);
    q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]); q([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0]);
    q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]); q([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]);
    return this;
  }
}
/** The top half of a slightly bigger head, from a little above the middle. */
const dome = (r: number, from = 0.02, high = r): [number, number][] => Array.from({ length: 8 }, (_, k) => { const t = (k / 7) * (Math.PI / 2); return [from + Math.sin(t) * (high - from), r * Math.cos(t)]; });

const MAKE: Record<Hat | 'phone', () => Shape> = {
  phone: () => new Shape().box([-0.055, -0.006, -0.03], [0.055, 0.008, 0.03], INK).ball([0.034, 0.01, 0.012], 0.01, WHITE),
  bobble: () => new Shape().round(dome(0.113, 0.03, 0.14), (_, k) => shade(k % 2 ? 1 : 0.8)).round([[0, 0.112], [0, 0.122], [0.046, 0.122], [0.046, 0.108]], WHITE).ball([0, 0, 0.158], 0.042, WHITE),
  cap: () => new Shape().round(dome(0.113, 0.015, 0.122), shade(1)).round([[0.014, 0.1], [0.014, 0.113], [0.026, 0.113], [0.026, 0.09]], shade(0.75)).ball([0, 0.105, 0.022], 0.1, shade(0.75), [0.95, 1, 0.11]).ball([0, 0, 0.122], 0.014, WHITE),
  duck: () => new Shape().ball([0, -0.012, 0.145], 0.1, shade(1), [0.82, 1.1, 0.62]).ball([0, -0.115, 0.178], 0.034, shade(1), [0.8, 1.1, 0.8]).ball([0, 0.052, 0.25], 0.062, shade(1)).ball([0, 0.118, 0.242], 0.03, ORANGE, [1.1, 1, 0.4]).ball([-0.078, -0.02, 0.152], 0.052, shade(0.85), [0.35, 1.1, 0.6]).ball([0.078, -0.02, 0.152], 0.052, shade(0.85), [0.35, 1.1, 0.6]),
  top: () => new Shape().round([[0.062, 0.09], [0.062, 0.172], [0.076, 0.172], [0.076, 0.1]], shade(1)).round([[0.076, 0.1], [0.28, 0.112], [0.28, 0]], shade(1)).round([[0.08, 0.104], [0.116, 0.106]], GOLD),
  cone: () => new Shape().box([-0.135, -0.135, 0.06], [0.135, 0.135, 0.082], shade(0.85)).round([[0.082, 0.1], [0.145, 0.078], [0.2, 0.06], [0.25, 0.043], [0.3, 0.026], [0.335, 0.017], [0.335, 0]], (_, k) => (k === 2 || k === 4 ? WHITE : shade(1))),
  crown: () => {
    const s = new Shape().round([[0.045, 0.104], [0.045, 0.112], [0.098, 0.116], [0.098, 0.108], [0.045, 0.104]], shade(1), [0, 0, 0], 30);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + Math.PI / 2, at = (t: number, r: number, z: number): V => [r * Math.cos(t), r * Math.sin(t), z], n: V = [Math.cos(a), Math.sin(a), 0.1], m: V = [-n[0], -n[1], 0.1]; s.face([at(a - 0.48, 0.116, 0.096), at(a + 0.48, 0.116, 0.096), at(a, 0.124, 0.185)], [n, n, n], shade(1)).face([at(a + 0.48, 0.108, 0.096), at(a - 0.48, 0.108, 0.096), at(a, 0.118, 0.185)], [m, m, m], shade(0.8)).ball(at(a, 0.121, 0.188), 0.016, WHITE); }
    return s;
  },
  wizard: () => { const lean = (z: number): [number, number] => [Math.max(0, z - 0.2) ** 1.5 * 1.1, 0]; return new Shape().round([[0.055, 0.09], [0.05, 0.195], [0.06, 0.198], [0.076, 0.11]], shade(0.8)).round([[0.07, 0.112], [0.16, 0.085], [0.24, 0.058], [0.32, 0.034], [0.38, 0.016], [0.42, 0]], shade(1), [0, 0, 0], 20, lean).round([[0.078, 0.114], [0.108, 0.106]], GOLD); },
  beret: () => new Shape().round([[0.035, 0.104], [0.035, 0.11], [0.058, 0.11]], shade(0.75)).ball([0.04, -0.01, 0.09], 0.148, shade(1), [1, 1, 0.34]).round([[0.13, 0.007], [0.168, 0.006], [0.168, 0]], shade(0.75), [0.04, -0.01, 0], 8),
  propeller: () => new Shape().round(dome(0.113, 0.02, 0.125), (a) => (Math.floor((a / (Math.PI * 2)) * 6 + 0.001) % 2 ? shade(1) : WHITE), [0, 0, 0], 24).ball([0, 0.1, 0.026], 0.07, shade(0.8), [1.2, 1, 0.14]).round([[0.12, 0.008], [0.17, 0.008]], INK, [0, 0, 0], 8).ball([0.062, 0, 0.172], 0.06, whirl(1), [1, 0.34, 0.1]).ball([-0.062, 0, 0.172], 0.06, whirl(0.7), [1, 0.34, 0.1]).ball([0, 0, 0.175], 0.016, GOLD),
  party: () => new Shape().round([[0.062, 0.088], [0.12, 0.066], [0.18, 0.044], [0.24, 0.022], [0.295, 0]], (_, k) => (k % 2 ? shade(1) : WHITE)).ball([0, 0, 0.3], 0.03, GOLD),
  chef: () => { const s = new Shape().round([[0.03, 0.104], [0.03, 0.114], [0.15, 0.108]], shade(0.9)).ball([0, 0, 0.215], 0.1, shade(1), [1.1, 1.1, 0.8]); for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; s.ball([0.085 * Math.cos(a), 0.085 * Math.sin(a), 0.19], 0.066, shade(1)); } return s; },
};
/** Every shape in one list, with where each one begins and how many corners it has. */
export function props(): { numbers: Float32Array; where: Map<Hat | 'phone', [first: number, count: number]> } {
  const all: number[] = [], where = new Map<Hat | 'phone', [number, number]>();
  for (const [name, make] of Object.entries(MAKE) as [Hat | 'phone', () => Shape][]) { const { out } = make(); where.set(name, [all.length / PROP_NUMBERS, out.length / PROP_NUMBERS]); for (const v of out) all.push(v); }
  return { numbers: Float32Array.from(all), where };
}
