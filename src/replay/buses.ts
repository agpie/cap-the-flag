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
const RED: Ink = [214, 24, 30], DEEP: Ink = [150, 14, 20], WHITE: Ink = [240, 240, 236, 0.35], PALE: Ink = [214, 214, 208], BLACK: Ink = [22, 24, 28], PAPER: Ink = [250, 250, 248, 0.9], BLIND: Ink = [14, 15, 18], AMBER: Ink = [255, 150, 30, 0.8], STEEL: Ink = [120, 126, 134], DARK: Ink = [44, 48, 56], TYRE: Ink = [26, 27, 30], GLASS: Ink = [158, 190, 206, 0.1, true], PANE: Ink = [40, 54, 68, 0.9], LAMP: Ink = [255, 240, 200, 1.6];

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

/** Where the writing on a stop goes: how wide and high it is, and where its middle is. */
export const SIGN = { wide: 0.54, high: 1.34, side: -0.39, up: 2.52, disc: 0.5, top: 3.48 };
/** The post, with the sign hanging over the pavement and a disc on top for the letter. */
function post(k: Kit, letter: boolean) {
  const { wide, high, side, up, disc, top } = SIGN;
  if (letter) { for (const s of [-0.03, 0.03]) k.ring(s, 0, top, 0, disc / 2, RED, 26); k.box(-0.06, 0.06, -0.06, 0.06, top - disc / 2 - 0.08, top - disc / 2 + 0.03, RED); return; }
  k.box(-0.055, 0.055, -0.055, 0.055, 0, top - disc / 2 - 0.08, STEEL).box(-0.13, 0.13, -0.13, 0.13, 0, 0.05, DARK);
  k.box(-0.025, 0.025, side - wide / 2, side + wide / 2, up - high / 2, up + high / 2, PALE);
  for (const z of [-0.5, 0, 0.5]) k.box(-0.02, 0.02, side + wide / 2, -0.04, up + z - 0.03, up + z + 0.03, DARK);
  k.box(-0.07, 0.07, -0.09, 0.09, 1.3, 1.62, DARK);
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
  // A blank sheet of white paper at the far end, where there would be a poster.
  k.box(a - 0.1, a + 0.1, r + 0.05, f - 0.05, 0.25, 2.2, DARK);
  for (const s of [a - 0.112, a + 0.112]) k.quad([s, r + 0.14, 0.38], [s, f - 0.14, 0.38], [s, f - 0.14, 2.08], [s, r + 0.14, 2.08], PAPER);
}
/** A yellow box on the road for buses to stop in, painted on the ground. */
function bay(k: Kit) {
  const Y: Ink = [226, 190, 50];
  for (let s = -11; s < 1.6; s += 1.6) k.box(s, s + 1, 2.65, 2.8, 0.05, 0.06, Y);
  for (const s of [-11.1, 1.7]) for (let w = 0.1; w < 2.6; w += 0.9) k.box(s, s + 0.15, w, w + 0.55, 0.05, 0.06, Y);
}

/** How long a bus is, and how wide, and how high. Its front door is this far behind its front. */
export const BUS = { long: 11.2, wide: 2.52, high: 4.4, door: 1.45 };
/** Where the writing on a bus goes: the screen on the front, and the number on the back. */
export const BLINDS = { front: { wide: 1.86, high: 0.47, up: 2.6, out: BUS.long / 2 + 0.005 }, back: { wide: 0.6, high: 0.35, side: 0.2, up: 2.4, out: -BUS.long / 2 - 0.03 } };
/**
 * A double-decker in the style of the newest ones in London, with its middle at 0. It's all curves: a front that leans
 * back towards a domed roof, and a back that's rounder still. Glass sweeps up each staircase, one on the driver's side
 * and one around the back corner, and there are three sets of doors on the pavement side.
 */
function bus(k: Kit) {
  const L = BUS.long / 2, W = BUS.wide / 2, clamp = (v: number) => Math.min(1, Math.max(0, v)), dome = (z: number) => { const q = clamp((z - 3.72) / (BUS.high - 3.72)); return 1 - Math.sqrt(1 - q * q); };
  // How far it reaches at each height: to the sides, to the front, and to the back. Then how round its corners are.
  const wide = (z: number) => W - 0.05 * clamp((z - 2.3) / 1.4) - 0.42 * dome(z), front = (z: number) => L - 0.06 * clamp((0.9 - z) / 0.6) - 0.05 * clamp((z - 2.3) / 0.5) - 0.24 * clamp((z - 2.85) / 0.9) ** 1.5 - 1.25 * dome(z), rear = (z: number) => L - 0.75 * clamp((z - 2.5) / 1.3) ** 2 - 1.1 * dome(z);
  const round = (w: number, deep: number) => deep * (1 - (1 - Math.abs(clamp(Math.abs(w))) ** 3.1) ** (1 / 3.1)), FRONT = 0.62, BACK = 0.78;
  // w goes from -1 to 1 across the bus. A little is added so that glass sits just proud of the red.
  const at = (end: 1 | -1, w: number, z: number, out = 0): P3 => [end * ((end > 0 ? front(z) : rear(z)) + out - round(w, end > 0 ? FRONT : BACK)), w * (wide(z) + out), z];
  const ACROSS = [-1, -0.985, -0.95, -0.89, -0.8, -0.66, -0.45, -0.2, 0, 0.2, 0.45, 0.66, 0.8, 0.89, 0.95, 0.985, 1], ups = [0.3, 0.9, 2.3, 2.85, 3.3, 3.72, 3.9, 4.06, 4.19, 4.29, 4.36, 4.395];
  const ring = (z: number) => [...ACROSS.map((w) => at(1, w, z)), ...[...ACROSS].reverse().map((w) => at(-1, w, z))];
  ups.slice(1).forEach((z, n) => { const a = ring(ups[n]), b = ring(z); a.forEach((p, i) => { const j = (i + 1) % a.length; k.quad(p, a[j], b[j], b[i], RED); }); });
  ACROSS.slice(1).forEach((w, i) => { const z = ups.at(-1)!; k.quad(at(1, ACROSS[i], z), at(1, w, z), at(-1, w, z), at(-1, ACROSS[i], z), RED); });
  k.box(-L + 0.5, L - 0.5, -W + 0.12, W - 0.12, 0.17, 0.32, DARK);
  // The pale hump on the roof.
  k.box(-2.6, 0.6, -0.55, 0.55, 4.36, 4.45, PALE);

  /** Glass that follows the curve of the front or the back, between two lines that can slope. */
  const wrap = (end: 1 | -1, from: number, to: number, low: (w: number) => number, high: (w: number) => number, c: Ink, out = 0.014) => {
    const ws = [from, ...Array.from({ length: 41 }, (_, i) => -1 + i / 20).filter((w) => w > from && w < to), to], N = 4;
    for (let i = 1; i < ws.length; i++) { const [a, b] = [ws[i - 1], ws[i]]; if (high(a) <= low(a) && high(b) <= low(b)) continue; for (let n = 0; n < N; n++) { const z = (w: number, q: number) => low(w) + Math.max(0, high(w) - low(w)) * (q / N); k.quad(at(end, a, z(a, n), out), at(end, b, z(b, n), out), at(end, b, z(b, n + 1), out), at(end, a, z(a, n + 1), out), c); } }
  };
  /** Glass on one side, as four corners: along the bus and up it. */
  const pane = (side: 1 | -1, pts: [s: number, z: number][], c: Ink = PANE, out = 0.014) => { const [p, q, u, v] = pts.map(([s, z]): P3 => [s, side * (wide(z) + out), z]); k.quad(p, q, u, v, c); };
  const bar = (side: 1 | -1, s: number, z0: number, z1: number, lean = 0) => pane(side, [[s - 0.025, z0], [s + 0.025, z0], [s + 0.025 + lean, z1], [s - 0.025 + lean, z1]], BLACK, 0.02);

  // The front. The top window runs right round the corners. The bottom one dips down towards the pavement, over black.
  const dip = (w: number) => 1.22 - 0.3 * (1 - w) ** 1.15, [HIGH0, HIGH1] = [2.94, 3.68];
  wrap(1, -1, 1, () => HIGH0, () => HIGH1, PANE);
  wrap(1, -1, 1, (w) => Math.max(0.42, dip(w) - 0.18 - 0.1 * (1 - w)), () => 2.24, BLACK, 0.03); wrap(1, -0.93, 0.93, (w) => dip(w) + 0.06, () => 2.18, PANE, 0.042);
  for (const w of [-0.86, 0.86]) wrap(1, w - 0.012, w + 0.012, () => HIGH0, () => HIGH1, BLACK, 0.02);
  k.box(L - 0.16, BLINDS.front.out - 0.008, -BLINDS.front.wide / 2, BLINDS.front.wide / 2, BLINDS.front.up - BLINDS.front.high / 2, BLINDS.front.up + BLINDS.front.high / 2, BLIND);
  for (const q of [-1, 1]) { const s = at(1, q * 0.68, 0.72)[0] + 0.05; k.ring(s, q * 0.78 * W, 0.72, 0, 0.17, BLACK, 18).ring(s + 0.012, q * 0.78 * W, 0.72, 0, 0.135, LAMP, 18); }
  k.box(L - 0.1, L + 0.02, -0.26, 0.26, 0.44, 0.55, WHITE);
  // Mirrors, on arms.
  for (const q of [-1, 1]) k.box(L - 0.32, L - 0.26, q > 0 ? W - 0.1 : -W - 0.2, q > 0 ? W + 0.2 : -W + 0.1, 2.3, 2.34, BLACK).box(L - 0.35, L - 0.22, q * (W + 0.2) - 0.09, q * (W + 0.2) + 0.09, 1.9, 2.3, BLACK);

  // Where the curves at each end start.
  const F = L - FRONT, R = -L + BACK, T0 = HIGH0, T1 = HIGH1, B0 = 1.15, B1 = 2.12;
  // The driver's side. One sweep of glass runs from the bottom windows up the stairs to the front of the top deck.
  const lean = (z: number, from: number) => from + (z - B0) * 0.8;
  pane(1, [[-3.9, B0], [lean(B0, 0.75), B0], [lean(B1, 0.75), B1], [-3.9, B1]]);
  pane(1, [[lean(B1, -0.45), B1], [lean(B1, 0.75), B1], [lean(T0, 0.75), T0], [lean(T0, -0.45), T0]]); pane(1, [[lean(T0, -0.45), T0], [lean(T0, 0.75), T0], [lean(T1, 0.75), T1], [lean(T1, -0.45) + 0.12, T1]]);
  pane(1, [[lean(T0, 0.75), T0], [F, T0], [F - 0.1, T1], [lean(T1, 0.75), T1]]);
  pane(1, [[R + 0.05, T0], [lean(T0, -1), T0], [lean(T1, -1), T1], [R + 0.35, T1]]);
  // The driver's own window has the same slope.
  pane(1, [[lean(0.95, 2.25), 0.95], [F, 0.95], [F, 2.24], [lean(2.24, 2.25), 2.24]], BLACK); pane(1, [[lean(1.3, 2.75), 1.3], [F, 1.3], [F, 2.14], [lean(2.14, 2.75), 2.14]], PANE, 0.02);
  for (const s of [-2.75, -1.6, -0.45]) { bar(1, s, B0, B1); bar(1, s - 0.1, T0, T1); } bar(1, -3.95, T0, T1); bar(1, 0.75, B0, B1, 0.78); bar(1, lean(T0, 0.75), T0, T1, 0.6); bar(1, F - 0.75, T0, T1);

  // The pavement side. The top deck has windows all the way along, and the bottom has doors at the front, middle and back.
  pane(-1, [[R + 0.05, T0], [F, T0], [F - 0.1, T1], [R + 0.35, T1]]);
  for (let s = -3.95; s < F; s += 1.15) bar(-1, s, T0, T1);
  const doors = [[L - BUS.door - 0.62, L - BUS.door + 0.62], [-1.15, 0.1]] as const;
  pane(-1, [[0.16, B0], [doors[0][0] - 0.06, B0], [doors[0][0] - 0.06, B1], [0.16, B1]]); pane(-1, [[-3.5, B0], [-1.21, B0], [-1.21, B1], [-3.5, B1]]);
  for (const s of [1.25, 2.4]) bar(-1, s, B0, B1); bar(-1, -2.35, B0, B1);
  for (const [a, b] of doors) { pane(-1, [[a, 0.36], [b, 0.36], [b, 2.24], [a, 2.24]], BLACK); const m = (a + b) / 2; for (const [p, q] of [[a + 0.06, m - 0.03], [m + 0.03, b - 0.06]]) pane(-1, [[p, 0.5], [q, 0.5], [q, 2.16], [p, 2.16]], PANE, 0.02); }

  // The back. Its door wraps around the corner, and the glass climbs from there to the top deck on the other side.
  const climb = (w: number) => w < -0.25 ? 0.44 : 0.44 + 2.5 * ((w + 0.25) / 1.25) ** 1.15, brow = (w: number) => 2.34 + 1.34 * clamp((w + 0.35) / 1.35) ** 1.5;
  wrap(-1, -1, 1, climb, brow, BLACK, 0.03); wrap(-1, -0.98, -0.5, () => 0.56, () => 2.2, PANE, 0.042); wrap(-1, -0.42, 0.98, (w) => Math.max(climb(w) + 0.1, 1.05), (w) => brow(w) - 0.07, PANE, 0.042);
  pane(-1, [[R - 0.02, 0.44], [R + 0.95, 0.44], [R + 0.95, 2.3], [R - 0.02, 2.3]], BLACK); pane(-1, [[R + 0.02, 0.56], [R + 0.87, 0.56], [R + 0.87, 2.2], [R + 0.02, 2.2]], PANE, 0.02);
  wrap(-1, -0.97, -0.3, () => 0.34, () => 0.42, [214, 180, 90], 0.03);
  // Slats, lights and a number plate.
  for (let i = 0; i < 5; i++) { const z = 2.72 + i * 0.13; wrap(-1, -0.62, -0.08, () => z, () => z + 0.07, DEEP, 0.016); }
  for (const w of [-0.36, 0.86]) for (const [z, c] of [[1.12, AMBER], [0.94, [255, 30, 24, 1.4] as Ink], [0.76, [255, 30, 24, 1.4] as Ink]] as const) { const s = at(-1, w, z)[0] - 0.03; k.ring(s, w * W, z, 0, 0.07, c, 12); }
  wrap(-1, 0.1, 0.5, () => 0.46, () => 0.57, [240, 200, 40, 0.4], 0.03);

  for (const q of [-1, 1] as const) for (const s of [L - 2.75, -L + 2.55]) {
    const N = 14, w = q * (W + 0.008);
    for (let i = 0; i < N; i++) { const [a, b] = [i, i + 1].map((v) => (v / N) * Math.PI), p = (v: number): P3 => [s + 0.64 * Math.cos(v), w, 0.42 + 0.66 * Math.sin(v)]; k.quad([s, w, 0.3], p(a), p(b), [s, w, 0.3], BLACK); }
    k.wheel(s, q > 0 ? W - 0.27 : -W - 0.03, 0.5, 0.3);
  }
}

export type Part = 'post' | 'disc' | 'shelter' | 'glass' | 'bay' | 'bus' | 'card';
/** Every part in one list, with where each one begins. A card is a square 1 across, facing along the road, for anything with writing on. */
export function busParts(): { corners: ArrayBuffer; faces: Uint32Array<ArrayBuffer>; where: Map<Part, [first: number, count: number]> } {
  const k = new Kit(), where = new Map<Part, [number, number]>(), add = (name: Part, make: () => void) => { const first = k.faces.length; make(); where.set(name, [first, k.faces.length - first]); };
  add('post', () => post(k, false)); add('disc', () => post(k, true)); add('shelter', () => shelter(k, false)); add('glass', () => shelter(k, true)); add('bay', () => bay(k)); add('bus', () => bus(k));
  add('card', () => k.quad([0, -0.5, -0.5], [0, 0.5, -0.5], [0, 0.5, 0.5], [0, -0.5, 0.5], [255, 255, 255, 0.5]));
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
export interface Stood { x: number; y: number; /** Which way traffic goes, as a direction 1 long. */ way: [number, number]; stop: StopAt; shelter: boolean; /** How far the middle of a bus is from the post, when it has stopped. */ lane: number; /** How far the post is from the edge of the road, if the road is wide enough to have a box painted on it. */ edge: number | null }
export interface StopAt extends LatLng { letter?: string; name?: string; /** Where its buses go, and their numbers. */ towards?: string; routes?: readonly string[] }

// ---------- Writing ----------

const FONT = 'Overpass, sans-serif', fit = (c: CanvasRenderingContext2D, words: string, size: number, weight: number, most: number) => { c.font = `${weight} ${size}px ${FONT}`; const w = c.measureText(words).width; if (w > most) c.font = `${weight} ${Math.max(10, (size * most) / w)}px ${FONT}`; return Math.min(w, most); };
/** Writes one line with its capitals centred on y. Overpass sits a little high. */
const line = (c: CanvasRenderingContext2D, words: string, x: number, y: number, size: number, weight: number, most: number, align: CanvasTextAlign = 'center') => { c.textAlign = align; c.textBaseline = 'alphabetic'; const w = fit(c, words, size, weight, most), high = c.measureText('H').actualBoundingBoxAscent; c.fillText(words, x, y + high / 2); return w; };
const sheet = (w: number, h: number, back: string, draw: (c: CanvasRenderingContext2D) => void) => { const el = document.createElement('canvas'); el.width = w; el.height = h; const c = el.getContext('2d')!; c.fillStyle = back; c.fillRect(0, 0, w, h); draw(c); return el; };
/** The letter for the top of a stop, in white on red. */
export const discArt = (letter: string) => sheet(128, 128, '#d6181e', (c) => { c.fillStyle = '#fff'; line(c, letter, 64, 64, letter.length > 1 ? 72 : 98, 700, 100); });
/** The sign itself: a plain picture of a bus, the name of the stop, where its buses go, and their numbers. */
export const stopArt = ({ name = '', towards = '', routes = [] }: StopAt) => sheet(256, 636, '#eceae4', (c) => {
  // A bus from the front, in red.
  c.fillStyle = '#d6181e'; c.beginPath(); c.roundRect(83, 26, 90, 114, 15); c.fill(); for (const x of [93, 145]) c.fillRect(x, 134, 18, 16);
  c.fillStyle = '#eceae4'; c.beginPath(); c.roundRect(93, 40, 70, 26, 4); c.roundRect(93, 82, 70, 32, 4); c.fill(); for (const x of [102, 154]) { c.beginPath(); c.arc(x, 126, 5, 0, 7); c.fill(); }
  c.fillStyle = '#d6181e'; c.fillRect(0, 168, 256, 38); c.fillStyle = '#fff'; line(c, 'BUS STOP', 128, 188, 25, 700, 220);
  c.fillStyle = '#272d38'; c.fillRect(0, 206, 256, 62); c.fillStyle = '#fff'; line(c, name, 128, 237, 32, 600, 232);
  c.fillStyle = '#20242c'; if (towards) line(c, `towards ${towards}`, 128, 300, 27, 600, 232);
  const day = routes.filter((r) => !/^N\d/.test(r)), all = [...day, ...routes.filter((r) => !day.includes(r))].slice(0, 12), wide = 256 / 3, high = 76;
  for (let i = 0; i < 12; i++) { const x = (i % 3) * wide, y = 332 + Math.floor(i / 3) * high, r = all[i]; c.fillStyle = r && /^N\d/.test(r) ? '#b3c2d3' : '#e4e1d8'; c.fillRect(x, y, wide, high); c.strokeStyle = '#8f8d86'; c.lineWidth = 2; c.strokeRect(x, y, wide, high); if (r) { c.fillStyle = '#15181d'; line(c, r, x + wide / 2, y + high / 2 + 1, 36, 700, wide - 12); } }
});
/** The front of a bus: where it's going in small letters on the left, and its number on the right. */
export const frontArt = (route: string, to: string) => sheet(768, 194, '#0e0f12', (c) => { c.fillStyle = '#fff'; const w = line(c, route, 742, 99, 138, 600, 300, 'right'); if (to) line(c, to, 28, 99, 74, 600, 742 - w - 28 - 34, 'left'); });
export const backArt = (route: string) => sheet(256, 148, '#14161a', (c) => { c.fillStyle = '#fff'; line(c, route, 128, 76, 118, 600, 236); });

interface Road { wide: number; line: Float32Array }

/**
 * Stands a stop at the edge of the nearest road, with the traffic going the right way past it. People drive on the left here,
 * so that's whichever way has the stop on its left.
 */
export function standStop(x: number, y: number, stop: StopAt, roads: readonly Road[], wall: (x: number, y: number) => boolean): Stood | null {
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
  if (!best) return wall(x, y) ? null : { x, y, way: [1, 0], stop, shelter: false, lane: 2.5, edge: null };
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
    return { ...k, way: [ux, uy], stop, shelter: room, lane: lane(out), edge: wide >= 13 ? out - wide / 2 : null };
  }
  return null;
}
/** Somewhere near a stop, in the same metres: s along the road from the post, and w out into it. */
export const beside = (k: Stood, s: number, w: number): [number, number] => { const [u, v] = k.way; return [k.x + s * u - w * v, k.y + s * v + w * u]; };
