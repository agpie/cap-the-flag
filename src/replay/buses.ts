/**
 * London's bus stops and buses, built by hand for replays. Where the stops are, and the letters on top of them, come from TfL.
 * TfL's list doesn't say which ones have a shelter, so a stop gets one if there's enough pavement for it.
 *
 * Sizes are in real metres. s runs the way the traffic goes, w is to the right of that, towards the middle of the road, and z is up.
 */
import type { LatLng } from '../geo';
import { STRIDE, UNIT } from './mesh';

type P3 = [number, number, number];
/** A colour, and how brightly it shines at night. Glass is see-through. */
type Ink = readonly [r: number, g: number, b: number, glow?: number, glass?: boolean];
/** Everything is drawn a bit bigger than it really is, because the people are too. */
export const BUS_SCALE = 1.35;
/** How much finer these are than buildings. */
export const FINE = 1 / 8;
const RED: Ink = [214, 24, 30], DEEP: Ink = [150, 14, 20], BLUE: Ink = [20, 50, 140], WHITE: Ink = [240, 240, 236, 0.35], STEEL: Ink = [120, 126, 134], DARK: Ink = [44, 48, 56], TYRE: Ink = [26, 27, 30], GLASS: Ink = [158, 190, 206, 0.1, true], PANE: Ink = [40, 54, 68, 0.9], LAMP: Ink = [255, 240, 200, 1.6];

class Kit {
  readonly at: { p: P3; n: P3; c: Ink }[] = [];
  readonly faces: number[] = [];
  quad(a: P3, b: P3, c: P3, d: P3, ink: Ink) {
    const q = [a, b, c, d], x = [0, 1, 2].map((k) => c[k] - a[k]), y = [0, 1, 2].map((k) => d[k] - b[k]), n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], l = Math.hypot(...n) || 1, first = this.at.length;
    for (const p of q) this.at.push({ p, n: n.map((v) => v / l) as P3, c: ink });
    this.faces.push(first, first + 1, first + 2, first, first + 2, first + 3);
    return this;
  }
  box(s0: number, s1: number, w0: number, w1: number, z0: number, z1: number, c: Ink) {
    this.quad([s0, w0, z1], [s1, w0, z1], [s1, w1, z1], [s0, w1, z1], c).quad([s0, w0, z0], [s1, w0, z0], [s1, w1, z0], [s0, w1, z0], c);
    this.quad([s0, w0, z0], [s1, w0, z0], [s1, w0, z1], [s0, w0, z1], c).quad([s0, w1, z0], [s1, w1, z0], [s1, w1, z1], [s0, w1, z1], c);
    return this.quad([s0, w0, z0], [s0, w1, z0], [s0, w1, z1], [s0, w0, z1], c).quad([s1, w0, z0], [s1, w1, z0], [s1, w1, z1], [s1, w0, z1], c);
  }
  /** A ring or a disc, standing up and facing along the road. */
  ring(s: number, w: number, z: number, r0: number, r1: number, c: Ink, sides = 20) {
    for (let i = 0; i < sides; i++) { const [a, b] = [i, i + 1].map((k) => (k / sides) * Math.PI * 2), p = (t: number, r: number): P3 => [s, w + r * Math.cos(t), z + r * Math.sin(t)]; this.quad(p(a, r0), p(a, r1), p(b, r1), p(b, Math.max(r0, 1e-3)), c); }
    return this;
  }
  /** A wheel, facing across the road. */
  wheel(s: number, w: number, r: number, wide: number) {
    const N = 14;
    for (let i = 0; i < N; i++) { const [a, b] = [i, i + 1].map((k) => (k / N) * Math.PI * 2), p = (t: number, q: number, y: number): P3 => [s + q * Math.cos(t), y, r + q * Math.sin(t)]; this.quad(p(a, r, w), p(b, r, w), p(b, r, w + wide), p(a, r, w + wide), TYRE); for (const y of [w, w + wide]) this.quad(p(a, r, y), p(b, r, y), p(b, r * 0.5, y), p(a, r * 0.5, y), TYRE).quad(p(a, r * 0.5, y), p(b, r * 0.5, y), p(b, 0.01, y), p(a, 0.01, y), STEEL); }
    return this;
  }
}

/** The post, with the sign hanging over the pavement. */
function post(k: Kit) {
  k.box(-0.05, 0.05, -0.05, 0.05, 0, 3.05, STEEL).box(-0.14, 0.14, -0.14, 0.14, 0, 0.06, DARK);
  k.box(-0.035, 0.035, -0.64, -0.06, 2.1, 2.9, WHITE);
  for (const s of [-0.045, 0.045]) {
    k.ring(s, -0.35, 2.58, 0.13, 0.205, RED);
    const q = s * 1.35; k.quad([q, -0.61, 2.535], [q, -0.09, 2.535], [q, -0.09, 2.625], [q, -0.61, 2.625], RED);
    // Route numbers, too small to read.
    for (let i = 0; i < 3; i++) for (const [z, c] of [[2.22, BLUE], [2.13, RED]] as const) k.quad([q, -0.6 + i * 0.18, z], [q, -0.45 + i * 0.18, z], [q, -0.45 + i * 0.18, z + 0.06], [q, -0.6 + i * 0.18, z + 0.06], c);
  }
  // The letter goes on here.
  for (const s of [-0.03, 0.03]) k.ring(s, -0.35, 3.12, 0, 0.22, RED, 22);
  // Timetables.
  k.box(-0.08, 0.08, -0.25, 0.25, 1.15, 1.75, DARK); for (const s of [-0.09, 0.09]) k.quad([s, -0.21, 1.2], [s, 0.21, 1.2], [s, 0.21, 1.7], [s, -0.21, 1.7], WHITE);
}
/** Where the shelter is, measured from the post. It's behind it, for people to wait in. */
export const SHELTER = { from: -6.3, to: -2.3, front: -0.75, back: -2.15 };
function shelter(k: Kit, glass: boolean) {
  const { from: a, to: b, front: f, back: r } = SHELTER, bay = (b - a) / 3;
  if (glass) {
    for (let i = 0; i < 3; i++) k.quad([a + i * bay + 0.07, r, 0.25], [a + (i + 1) * bay - 0.07, r, 0.25], [a + (i + 1) * bay - 0.07, r, 2.15], [a + i * bay + 0.07, r, 2.15], GLASS);
    k.quad([b, r + 0.05, 0.25], [b, f - 0.25, 0.25], [b, f - 0.25, 2.15], [b, r + 0.05, 2.15], GLASS);
    return;
  }
  for (let i = 0; i <= 3; i++) { const s = a + i * bay; k.box(s - 0.05, s + 0.05, r - 0.05, r + 0.05, 0, 2.3, DARK); }
  k.box(b - 0.04, b + 0.04, f - 0.28, f - 0.2, 0, 2.3, DARK);
  for (const z of [0.2, 2.15]) k.box(a, b, r - 0.03, r + 0.03, z, z + 0.06, DARK);
  // The roof, with a red edge and a light under it.
  k.box(a - 0.15, b + 0.25, r - 0.15, f + 0.15, 2.32, 2.42, DARK).box(a - 0.17, b + 0.27, f + 0.12, f + 0.2, 2.26, 2.5, RED).box(a + 0.3, b - 0.3, (f + r) / 2 - 0.06, (f + r) / 2 + 0.06, 2.28, 2.32, LAMP);
  k.box(a + 0.45, b - 0.35, r + 0.12, r + 0.5, 0.52, 0.6, RED); for (const s of [a + 0.8, b - 0.7]) k.box(s - 0.04, s + 0.04, r + 0.2, r + 0.4, 0, 0.52, DARK);
  // A lit poster at the far end, which is nobody's in particular.
  k.box(a - 0.1, a + 0.1, r + 0.05, f - 0.05, 0.25, 2.2, DARK);
  for (const s of [a - 0.11, a + 0.11]) { const q = (w0: number, w1: number, z0: number, z1: number, c: Ink, out = 1) => { const x = a + (s - a) * (1 + 0.1 * out); k.quad([x, w0, z0], [x, w1, z0], [x, w1, z1], [x, w0, z1], c); }; q(r + 0.13, f - 0.13, 0.4, 2.1, [250, 196, 60, 1.1]); q(r + 0.13, f - 0.13, 0.4, 0.95, [20, 110, 120, 1.1], 2); k.ring(a + (s - a) * 1.3, (r + f) / 2, 1.35, 0, 0.3, [226, 84, 60, 1.1], 18); }
}
/** A yellow box on the road for buses to stop in, painted on the ground. */
function bay(k: Kit) {
  const Y: Ink = [226, 190, 50];
  for (let s = -11; s < 1.6; s += 1.6) k.box(s, s + 1, 2.65, 2.8, 0.05, 0.06, Y);
  for (const s of [-11.1, 1.7]) for (let w = 0.1; w < 2.6; w += 0.9) k.box(s, s + 0.15, w, w + 0.55, 0.05, 0.06, Y);
}

/** How long a bus is, and how wide, and how high. Its front door is this far behind its front. */
export const BUS = { long: 10.6, wide: 2.55, high: 4.35, door: 1.5 };
/** A double-decker, with its middle at 0. */
function bus(k: Kit) {
  const L = BUS.long / 2, W = BUS.wide / 2, H = BUS.high, body = (z0: number, z1: number, cut: number, c: Ink) => {
    // Its corners are cut off, so it isn't a box.
    const at: [number, number][] = [[-L, -W + cut], [-L + cut, -W], [L - cut * 1.6, -W], [L, -W + cut * 1.3], [L, W - cut * 1.3], [L - cut * 1.6, W], [-L + cut, W], [-L, W - cut]];
    at.forEach(([s, w], i) => { const [q, v] = at[(i + 1) % 8]; k.quad([s, w, z0], [q, v, z0], [q, v, z1], [s, w, z1], c); });
    k.quad([-L, -W + cut, z1], [L, -W + cut * 1.3, z1], [L, W - cut * 1.3, z1], [-L, W - cut, z1], c).quad([-L + cut, -W, z1], [L - cut * 1.6, -W, z1], [L, -W + cut * 1.3, z1], [-L, -W + cut, z1], c).quad([-L, W - cut, z1], [L, W - cut * 1.3, z1], [L - cut * 1.6, W, z1], [-L + cut, W, z1], c);
  };
  body(0.3, H - 0.14, 0.28, RED);
  // The roof is a little smaller.
  k.quad([-L + 0.3, -W + 0.3, H], [L - 0.5, -W + 0.3, H], [L - 0.5, W - 0.3, H], [-L + 0.3, W - 0.3, H], [232, 230, 224]);
  for (const q of [-1, 1]) { k.quad([-L + 0.3, q * (W - 0.3), H], [L - 0.5, q * (W - 0.3), H], [L - 0.5, q * W, H - 0.14], [-L + 0.3, q * W, H - 0.14], RED); }
  k.quad([L - 0.5, -W + 0.3, H], [L - 0.5, W - 0.3, H], [L, W - 0.4, H - 0.14], [L, -W + 0.4, H - 0.14], RED).quad([-L + 0.3, -W + 0.3, H], [-L + 0.3, W - 0.3, H], [-L, W - 0.3, H - 0.14], [-L, -W + 0.3, H - 0.14], RED);
  k.box(-L + 0.2, L - 0.2, -W + 0.1, W - 0.1, 0.16, 0.32, DARK);
  for (const q of [-1, 1]) {
    const w = q * (W + 0.012), pane = (s0: number, s1: number, z0: number, z1: number, c: Ink = PANE) => k.quad([s0, w, z0], [s1, w, z0], [s1, w, z1], [s0, w, z1], c);
    for (let i = 0; i < 6; i++) { const s = -L + 0.45 + i * 1.6; pane(s, s + 1.48, 2.72, 3.62); if (q > 0 || (i !== 3 && i < 5)) pane(s, s + 1.48, 1.3, 2.18); }
    k.quad([-L + 0.3, w, 2.38], [L - 0.5, w, 2.38], [L - 0.5, w, 2.44], [-L + 0.3, w, 2.44], DEEP);
    for (const s of [L - 2.6, -L + 2.4]) k.wheel(s, q > 0 ? W - 0.3 : -W - 0.02, 0.5, 0.32);
  }
  // Two sets of doors, on the side with the pavement.
  for (const s of [L - 1.5, -L + 6]) for (const d of [-0.62, 0.02]) k.quad([s + d, -W - 0.02, 0.42], [s + d + 0.6, -W - 0.02, 0.42], [s + d + 0.6, -W - 0.02, 2.3], [s + d, -W - 0.02, 2.3], PANE);
  // The front: two decks of window, the number, and lights. The back has an engine.
  const f = L + 0.015, face = (s: number, w0: number, w1: number, z0: number, z1: number, c: Ink) => k.quad([s, w0, z0], [s, w1, z0], [s, w1, z1], [s, w0, z1], c);
  face(f, -0.86, 0.86, 1.05, 2.22, PANE); face(f, -0.86, 0.86, 2.95, 3.95, PANE); face(f, -0.8, 0.8, 2.32, 2.82, [16, 17, 20]);
  for (const q of [-1, 1]) { face(f, q * 0.84 - 0.13, q * 0.84 + 0.05, 0.62, 0.84, LAMP); face(-L - 0.015, q * 0.84 - 0.08, q * 0.84 + 0.08, 0.7, 1.1, [255, 40, 30, 1.3]); }
  face(f, -0.35, 0.35, 0.5, 0.62, WHITE); face(-L - 0.015, -0.8, 0.8, 2.8, 3.7, PANE); face(-L - 0.015, -0.7, 0.7, 0.6, 1.5, DEEP); face(-L - 0.015, 0.1, 0.75, 1.75, 2.15, [16, 17, 20]);
}

/** Letters and numbers, five dots wide and seven high, one row to a number. */
const DOTS: Record<string, number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 14], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17], Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 6, 8, 16, 31], 3: [30, 1, 1, 14, 1, 1, 30], 4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14], 6: [14, 16, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 1, 14],
};
/** One letter, 1 high and centred, for someone looking the way the traffic goes. Shared dots are joined, so it's only a few shapes. */
function glyph(k: Kit, rows: number[], ink: Ink) {
  const d = 1 / 7;
  rows.forEach((row, y) => { for (let x = 0; x < 5; x++) { if (!(row & (16 >> x))) continue; let to = x; while (to < 4 && row & (16 >> (to + 1))) to++; const z = 0.5 - (y + 1) * d; k.quad([0, (x - 2.5) * d, z], [0, (to - 1.5) * d, z], [0, (to - 1.5) * d, z + d], [0, (x - 2.5) * d, z + d], ink); x = to; } });
}

export type Part = 'post' | 'shelter' | 'glass' | 'bay' | 'bus' | `${'w' | 'a'}${string}`;
/** Every part in one list, with where each one begins. Letters come in white for stops, and amber for the front of a bus. */
export function busParts(): { corners: ArrayBuffer; faces: Uint32Array<ArrayBuffer>; where: Map<Part, [first: number, count: number]> } {
  const k = new Kit(), where = new Map<Part, [number, number]>(), add = (name: Part, make: () => void) => { const first = k.faces.length; make(); where.set(name, [first, k.faces.length - first]); };
  add('post', () => post(k)); add('shelter', () => shelter(k, false)); add('glass', () => shelter(k, true)); add('bay', () => bay(k)); add('bus', () => bus(k));
  for (const [c, rows] of Object.entries(DOTS)) { add(`w${c}`, () => glyph(k, rows, [250, 250, 250, 0.9])); add(`a${c}`, () => glyph(k, rows, [255, 176, 20, 3])); }
  const corners = new ArrayBuffer(k.at.length * STRIDE), i16 = new Int16Array(corners), u16 = new Uint16Array(corners), i8 = new Int8Array(corners), u8 = new Uint8Array(corners);
  k.at.forEach(({ p, n, c }, i) => {
    const s = (i * STRIDE) / 2, b = i * STRIDE;
    for (const j of [0, 1, 2]) { i16[s + j] = Math.round(p[j] / FINE / UNIT); i8[b + 12 + j] = Math.round(n[j] * 127); u8[b + 16 + j] = [c[0], c[1], c[2]][j]; }
    // How brightly it shines goes where a building keeps how far along its wall this is.
    i16[s + 3] = Math.round((c[3] ?? 0) / UNIT); u16[s + 4] = 200 / UNIT; u8[b + 19] = c[4] ? 168 : 128;
  });
  return { corners, faces: Uint32Array.from(k.faces), where };
}

/** Where a stop stands, in metres east and south of the middle, and which way its buses go. */
export interface Stood { x: number; y: number; /** Which way traffic goes, as a direction 1 long. */ way: [number, number]; letter: string; shelter: boolean; /** How far the middle of a bus is from the post, when it has stopped. */ lane: number; /** How far the post is from the edge of the road, if the road is wide enough to have a box painted on it. */ edge: number | null }
export interface StopAt extends LatLng { letter?: string }
interface Road { wide: number; line: Float32Array }

/**
 * Stands a stop at the edge of the nearest road, with the traffic going the right way past it. People drive on the left here,
 * so that's whichever way has the stop on its left.
 */
export function standStop(x: number, y: number, letter: string, roads: readonly Road[], wall: (x: number, y: number) => boolean): Stood | null {
  let best: { off: number; cost: number; px: number; py: number; ux: number; uy: number; wide: number } | null = null;
  for (const { wide, line } of roads) {
    if (wide < 5) continue;
    for (let i = 2; i < line.length; i += 2) {
      const ax = line[i - 2], ay = line[i - 1], dx = line[i] - ax, dy = line[i + 1] - ay, l = Math.hypot(dx, dy);
      if (l < 0.5) continue;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (l * l))), px = ax + dx * t, py = ay + dy * t, off = Math.hypot(x - px, y - py);
      // Buses prefer a proper road to an alley that happens to be closer.
      const cost = Math.max(0, off - wide / 2) + (wide < 9 ? 7 : 0) + off * 0.05;
      if (off < 30 && (!best || cost < best.cost)) best = { off, cost, px, py, ux: dx / l, uy: dy / l, wide };
    }
  }
  if (!best) return wall(x, y) ? null : { x, y, way: [1, 0], letter, shelter: false, lane: 2.5, edge: null };
  let { ux, uy } = best;
  const { px, py, wide } = best;
  // y is south, so left of (ux, uy) is (uy, -ux).
  if ((x - px) * uy - (y - py) * ux < 0) { ux = -ux; uy = -uy; }
  const S = BUS_SCALE, spot = (s: number, w: number, k: { x: number; y: number }): [number, number] => [k.x + (s * ux - w * uy) * S, k.y + (s * uy + w * ux) * S];
  const kerb = wide / 2 + 0.55, from = Math.min(kerb + 2.5, Math.max(kerb, best.off)), lane = (out: number) => Math.max((BUS.wide / 2) * S + 0.8, out - Math.max(0, wide / 2 - (BUS.wide / 2) * S - 0.35));
  // Nearer the road, or a few steps along it, if there's a building in the way.
  for (const along of [0, 4, -4, 8, -8, 13, -13]) for (const out of [from, kerb, wide / 2 - 0.4, wide / 2 - 1.3, wide / 2 - 2.2]) {
    const k = { x: px + uy * out + ux * along, y: py - ux * out + uy * along };
    if ([[0, 0], [0, -0.6], [0.5, 0], [-0.5, 0]].some(([s, w]) => wall(...spot(s, w, k)))) continue;
    const { from: a, to: b, front, back } = SHELTER, room = [a - 0.2, (a + b) / 2, b + 0.2, (a * 3 + b) / 4, (a + b * 3) / 4].every((s) => [front, (front + back) / 2, back, back - 0.9].every((w) => !wall(...spot(s, w, k))));
    return { ...k, way: [ux, uy], letter, shelter: room, lane: lane(out), edge: wide >= 13 ? out - wide / 2 : null };
  }
  return null;
}
/** Somewhere near a stop, in the same metres: s along the road from the post, and w out into it. */
export const beside = (k: Stood, s: number, w: number): [number, number] => { const [u, v] = k.way; return [k.x + s * u - w * v, k.y + s * v + w * u]; };
