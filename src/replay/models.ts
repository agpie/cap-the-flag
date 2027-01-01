/**
 * Bridges and landmarks that the map only has as boxes, built by hand for replays.
 * Bridge ends are where OpenStreetMap has them, trimmed to the river banks.
 */
import type { LatLng } from '../geo';
import { STRIDE, UNIT } from './mesh';

type P3 = [number, number, number];
type Ink = [number, number, number];
/** `corners` and `faces` are laid out like a tile's. `half` is how far it reaches from the middle. */
export interface Model { name: string; middle: LatLng; half: number; corners: ArrayBuffer; faces: Uint32Array; /** The ground it stands on, whose own boxes are left out. */ plots: Plot[]; /** How tall it is, for the landmarks, in a square of cells this many metres wide. Bridges can be seen past, and walked over. */ solid?: { cell: number; n: number; high: Uint8Array } }
/** A strip of ground from one place to another, this many metres wide. */
export interface Plot { from: LatLng; to: LatLng; wide: number }

const STONE: Ink = [190, 180, 160], PALE: Ink = [198, 194, 184], DARK: Ink = [88, 92, 98], ROAD: Ink = [96, 99, 106], STEEL: Ink = [150, 156, 164], WHITE: Ink = [216, 216, 212], GLASS: Ink = [150, 178, 196];
const flatM = (lat: number) => 111_195 * Math.cos((lat * Math.PI) / 180);

/** Builds shapes in metres: s runs along the thing, w across it, and z is up. */
class Sculpt {
  private at: { p: P3; n: P3; c: Ink }[] = [];
  private faces: number[] = [];
  private way: [number, number];
  readonly middle: LatLng;
  readonly long: number;
  constructor(readonly from: LatLng, readonly to: LatLng) {
    this.middle = { lat: (from.lat + to.lat) / 2, lng: (from.lng + to.lng) / 2 };
    const e = (to.lng - from.lng) * flatM(this.middle.lat), s = -(to.lat - from.lat) * 111_195;
    this.long = Math.hypot(e, s);
    this.way = [e / this.long, s / this.long];
  }
  private world([s, w, z]: P3): P3 { const a = s - this.long / 2, [u, v] = this.way; return [a * u - w * v, a * v + w * u, z]; }
  quad(a: P3, b: P3, c: P3, d: P3, ink: Ink) {
    const q = [a, b, c, d].map((p) => this.world(p)), x = [0, 1, 2].map((k) => q[1][k] - q[0][k]), y = [0, 1, 2].map((k) => q[3][k] - q[0][k]), z = [0, 1, 2].map((k) => q[2][k] - q[0][k]);
    let n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    if (Math.hypot(...n) < 1e-6) n = [x[1] * z[2] - x[2] * z[1], x[2] * z[0] - x[0] * z[2], x[0] * z[1] - x[1] * z[0]];
    const l = Math.hypot(...n);
    if (l < 1e-6) return;
    const first = this.at.length;
    for (const p of q) this.at.push({ p, n: n.map((v) => v / l) as P3, c: ink });
    this.faces.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  box(s0: number, s1: number, w0: number, w1: number, z0: number, z1: number, ink: Ink) { this.beam(s0, s1, w0, w1, () => z0, () => z1, ink, 1); }
  /** A long shape whose top and bottom can curve. */
  beam(s0: number, s1: number, w0: number, w1: number, low: (s: number) => number, top: (s: number) => number, ink: Ink, steps = Math.max(1, Math.round((s1 - s0) / 5)), roof = ink) {
    for (let i = 0; i < steps; i++) {
      const a = s0 + ((s1 - s0) * i) / steps, b = s0 + ((s1 - s0) * (i + 1)) / steps, [la, lb, ta, tb] = [low(a), low(b), top(a), top(b)];
      this.quad([a, w0, ta], [b, w0, tb], [b, w1, tb], [a, w1, ta], roof); this.quad([a, w0, la], [a, w1, la], [b, w1, lb], [b, w0, lb], ink);
      this.quad([a, w0, la], [b, w0, lb], [b, w0, tb], [a, w0, ta], ink); this.quad([a, w1, la], [a, w1, ta], [b, w1, tb], [b, w1, lb], ink);
    }
    this.quad([s0, w0, low(s0)], [s0, w0, top(s0)], [s0, w1, top(s0)], [s0, w1, low(s0)], ink); this.quad([s1, w0, low(s1)], [s1, w1, low(s1)], [s1, w1, top(s1)], [s1, w0, top(s1)], ink);
  }
  /** Something round or many-sided, from a list of heights and how wide it is at each. */
  turn(s: number, w: number, shape: [z: number, r: number][], ink: Ink, sides = 8, twist = 0) {
    for (let k = 1; k < shape.length; k++) for (let i = 0; i < sides; i++) {
      const [z0, r0] = shape[k - 1], [z1, r1] = shape[k], a = ((i + twist) / sides) * Math.PI * 2, b = ((i + 1 + twist) / sides) * Math.PI * 2;
      this.quad([s + r0 * Math.cos(a), w + r0 * Math.sin(a), z0], [s + r0 * Math.cos(b), w + r0 * Math.sin(b), z0], [s + r1 * Math.cos(b), w + r1 * Math.sin(b), z1], [s + r1 * Math.cos(a), w + r1 * Math.sin(a), z1], ink);
    }
  }
  /** The same, but square. */
  tower(s: number, w: number, shape: [z: number, r: number][], ink: Ink) { this.turn(s, w, shape.map(([z, r]) => [z, r * Math.SQRT2]), ink, 4, 0.5); }
  /** A cable or a rod. */
  rod(a: P3, b: P3, thick: number, ink: Ink) {
    const t = thick / 2;
    this.quad([a[0], a[1], a[2] - t], [b[0], b[1], b[2] - t], [b[0], b[1], b[2] + t], [a[0], a[1], a[2] + t], ink);
    this.quad([a[0] - t, a[1] - t, a[2]], [b[0] - t, b[1] - t, b[2]], [b[0] + t, b[1] + t, b[2]], [a[0] + t, a[1] + t, a[2]], ink);
  }
  done(name: string, plots: Plot[]): Model {
    const n = this.at.length, corners = new ArrayBuffer(n * STRIDE), i16 = new Int16Array(corners), u16 = new Uint16Array(corners), i8 = new Int8Array(corners), u8 = new Uint8Array(corners);
    let half = 0;
    this.at.forEach(({ p, n: face, c }, i) => {
      const s = (i * STRIDE) / 2, b = i * STRIDE;
      half = Math.max(half, Math.hypot(p[0], p[1]));
      i16[s] = Math.round(p[0] / UNIT); i16[s + 1] = Math.round(p[1] / UNIT); i16[s + 2] = Math.round(p[2] / UNIT); i16[s + 3] = 0;
      u16[s + 4] = 200 / UNIT; u16[s + 5] = 0;
      i8[b + 12] = face[0] * 127; i8[b + 13] = face[1] * 127; i8[b + 14] = face[2] * 127;
      // Half see-through means it's a plain colour, with no windows.
      u8[b + 16] = c[0]; u8[b + 17] = c[1]; u8[b + 18] = c[2]; u8[b + 19] = 128;
    });
    return { name, middle: this.middle, half, corners, faces: Uint32Array.from(this.faces), plots };
  }
}

// ---------- Bridges ----------

/** Streets are flat on this map, so each bridge rises a little in the middle to let the river through. */
const RISE = 7, RAMP = 32, THICK = 1.1;
type Ends = [number, number, number, number];
interface Bridge { ends: Ends; wide: number; build: (b: Sculpt, deck: (s: number) => number, half: number) => void; rise?: number; road?: Ink; /** Only trains cross it. */ rail?: boolean }
const ease = (p: number) => p * p * (3 - 2 * p);
/** Arches side by side, between piers. */
const arches = (n: number, ink: Ink, pier: Ink, low = 0.2) => (b: Sculpt, deck: (s: number) => number, half: number) => {
  const a = 14, each = (b.long - 2 * a) / n;
  for (let k = 0; k < n; k++) {
    const s0 = a + k * each, arch = (s: number) => { const p = ((s - s0) / each) * 2 - 1; return low + (deck(s) - THICK - 0.9 - low) * Math.sqrt(Math.max(0, 1 - p * p * 0.97)); };
    for (const side of [-1, 1]) b.beam(s0, s0 + each, side * half - (side > 0 ? 1.1 : 0), side * half + (side < 0 ? 1.1 : 0), arch, (s) => deck(s) - 0.3, ink, 12);
    b.beam(s0, s0 + each, -half + 1, half - 1, arch, (s) => deck(s) - THICK, ink, 10);
  }
  for (let k = 0; k <= n; k++) { const s = a + k * each; b.box(s - 2, s + 2, -half - 1.6, half + 1.6, -0.1, deck(s) - 1.4, pier); b.box(s - 1.3, s + 1.3, -half - 0.7, -half + 0.3, 0, deck(s) + 1.7, pier); b.box(s - 1.3, s + 1.3, half - 0.3, half + 0.7, 0, deck(s) + 1.7, pier); }
};
/** Flat spans on plain piers. */
const spans = (n: number, ink: Ink, pier: Ink) => (b: Sculpt, deck: (s: number) => number, half: number) => {
  const a = 16, each = (b.long - 2 * a) / n;
  for (let k = 0; k < n; k++) { const s0 = a + k * each, low = (s: number) => { const p = ((s - s0) / each) * 2 - 1; return deck(s) - THICK - 0.5 - 2.1 * p * p; }; b.beam(s0, s0 + each, -half + 1.5, half - 1.5, low, (s) => deck(s) - THICK, ink, 10); }
  for (let k = 0; k <= n; k++) { const s = a + k * each; b.box(s - 1.8, s + 1.8, -half + 2, half - 2, -0.1, deck(s) - THICK, pier); }
};
/** Towers with cables hanging between them. */
const hung = (towers: [number, number], high: number, ink: Ink, cable: Ink, tower: (b: Sculpt, s: number, w: number, high: number, ink: Ink) => void, fan = false) => (b: Sculpt, deck: (s: number) => number, half: number) => {
  const [t0, t1] = towers.map((t) => t * b.long);
  for (const w of [-half - 0.4, half + 0.4]) {
    for (const s of [t0, t1]) { tower(b, s, w, high, ink); b.box(s - 2.4, s + 2.4, w - 1.8, w + 1.8, -0.1, deck(s) - 0.8, STONE); }
    const sag = (s: number) => { if (s < t0) return deck(s) + 1 + (high - deck(s) - 1) * (s / t0) ** 1.5; if (s > t1) return deck(s) + 1 + (high - deck(s) - 1) * ((b.long - s) / (b.long - t1)) ** 1.5; const p = ((s - t0) / (t1 - t0)) * 2 - 1; return deck(s) + 1.6 + (high - deck(s) - 1.6) * p * p; };
    if (fan) { for (const s of [t0, t1]) for (let k = -5; k <= 5; k++) if (k) { const e = s + k * ((t1 - t0) / 11); if (e > 2 && e < b.long - 2) b.rod([s, w, high - 0.5], [e, w, deck(e)], 0.24, cable); } continue; }
    for (let s = 0; s < b.long; s += 5) { const e = Math.min(b.long, s + 5); b.rod([s, w, sag(s)], [e, w, sag(e)], 0.5, cable); if (s > 6 && s < b.long - 6) b.rod([s, w, deck(s)], [s + 0.01, w, sag(s)], 0.18, cable); }
  }
  for (const s of [t0, t1]) b.box(s - 0.9, s + 0.9, -half - 0.4, half + 0.4, high - 3, high - 1.6, ink);
};
const post = (b: Sculpt, s: number, w: number, high: number, ink: Ink) => b.tower(s, w, [[0, 1.3], [high - 0.8, 1], [high, 1.3], [high + 1, 0.2]], ink);
/** Trains run on these, with a girder along each side. */
const girders = (n: number, ink: Ink, pier: Ink, high = 3.2) => (b: Sculpt, deck: (s: number) => number, half: number) => {
  for (const w of [-half, half]) { b.beam(0, b.long, w - 0.35, w + 0.35, (s) => deck(s) - 1.6, (s) => deck(s) - 1, ink); b.beam(0, b.long, w - 0.35, w + 0.35, (s) => deck(s) + high - 0.5, (s) => deck(s) + high, ink); for (let s = 3; s < b.long - 7; s += 7) { b.rod([s, w, deck(s) - 1], [s + 3.5, w, deck(s + 3.5) + high], 0.4, ink); b.rod([s + 3.5, w, deck(s + 3.5) + high], [s + 7, w, deck(s + 7) - 1], 0.4, ink); } }
  for (let k = 1; k <= n; k++) { const s = (b.long * k) / (n + 1); for (const w of [-half + 2, half - 2]) b.turn(s, w, [[-0.1, 2.2], [deck(s) - 1.4, 2]], pier, 10); }
};

const BRIDGES: Record<string, Bridge> = {
  'Battersea Railway Bridge': { ends: [51.47251, -0.1776, 51.47372, -0.18057], rail: true, wide: 12, build: arches(5, [122, 134, 122], STONE), road: DARK },
  'Battersea Bridge': { ends: [51.48017, -0.17165, 51.48202, -0.17333], wide: 17, build: arches(5, [60, 92, 84], [168, 160, 140]) },
  'Albert Bridge': { ends: [51.48129, -0.1662, 51.48323, -0.16716], wide: 13, build: hung([0.3, 0.7], 21, [236, 226, 214], [226, 160, 170], (b, s, w, high, ink) => { b.turn(s, w, [[0, 1.3], [high - 6, 1.1], [high - 5, 1.5], [high, 1.2], [high + 3, 0.1]], ink, 8); b.turn(s + 2.6, w, [[0, 0.7], [high - 6, 0.6]], [150, 190, 170], 6); }, true) },
  'Chelsea Bridge': { ends: [51.48359, -0.14961, 51.4855, -0.14998], wide: 25, build: hung([0.27, 0.73], 19, WHITE, [200, 60, 52], post) },
  'Grosvenor Bridge': { ends: [51.48353, -0.14742, 51.48566, -0.14738], rail: true, wide: 42, build: arches(4, [92, 108, 128], STONE), road: DARK },
  'Vauxhall Bridge': { ends: [51.48698, -0.12571, 51.48823, -0.12845], wide: 24, build: arches(5, [196, 62, 44], [222, 180, 74]) },
  'Lambeth Bridge': { ends: [51.49444, -0.12123, 51.49482, -0.12478], wide: 18, build: (b, deck, half) => { arches(5, [186, 50, 48], STONE)(b, deck, half); for (const s of [6, b.long - 6]) for (const w of [-half, half]) b.tower(s, w, [[0, 1.4], [13, 1], [14, 1.3], [16.5, 0.1]], STONE); } },
  'Westminster Bridge': { ends: [51.50083, -0.11991, 51.50088, -0.12366], wide: 26, build: arches(7, [74, 128, 84], [186, 190, 170]) },
  'Hungerford Bridge': { ends: [51.50565, -0.11831, 51.50683, -0.12177], rail: true, wide: 15, build: girders(6, [142, 70, 56], [170, 120, 96], 5), road: DARK },
  'Golden Jubilee Bridge (south)': { ends: [51.50543, -0.11848, 51.50651, -0.12211], wide: 4.6, build: leaning(-1) },
  'Golden Jubilee Bridge (north)': { ends: [51.50581, -0.11817, 51.50698, -0.12175], wide: 4.6, build: leaning(1) },
  'Waterloo Bridge': { ends: [51.50737, -0.11583, 51.50975, -0.11788], wide: 24, build: spans(5, WHITE, [214, 214, 208]) },
  'Blackfriars Bridge': { ends: [51.50858, -0.10429, 51.51084, -0.10425], wide: 32, build: arches(5, [190, 56, 52], [236, 230, 220]) },
  'Blackfriars Railway Bridge': {
    ends: [51.50858, -0.10325, 51.51089, -0.10323], rail: true, wide: 26, road: DARK,
    build: (b, deck, half) => { arches(5, [120, 46, 44], STONE)(b, deck, half); b.beam(4, b.long - 4, -half - 1, half + 1, (s) => deck(s) + 6.4, (s) => deck(s) + 7.2, [70, 86, 118], 24, [46, 62, 100]); for (let s = 10; s < b.long - 6; s += 11) for (const w of [-half + 0.6, half - 0.6]) b.rod([s, w, deck(s)], [s + 0.01, w, deck(s) + 6.5], 0.6, WHITE); },
  },
  'Millennium Bridge': {
    ends: [51.50842, -0.09858, 51.51076, -0.09845], wide: 4, rise: 8, road: STEEL,
    build: (b, deck, half) => {
      const piers = [0.28, 0.74].map((p) => p * b.long);
      for (const s of piers) { b.turn(s, 0, [[-0.1, 2.6], [1.6, 2.2], [deck(s) - 3, 1]], PALE, 12); for (const w of [-1, 1]) b.rod([s, 0, deck(s) - 3.2], [s, w * 7.5, deck(s) + 2], 0.9, STEEL); }
      const stops = [0, ...piers, b.long];
      for (const w of [-7.5, 7.5]) for (let k = 1; k < stops.length; k++) { const [a, z] = [stops[k - 1], stops[k]], hang = (s: number) => { const p = ((s - a) / (z - a)) * 2 - 1; return deck(s) + 0.1 + 1.9 * p * p; }, out = (s: number) => w * (k === 1 ? Math.min(1, (s - a) / (z - a) + 0.25) : k === 3 ? Math.min(1, (z - s) / (z - a) + 0.25) : 1); for (let s = a; s < z - 0.1; s += 8) { const e = Math.min(z, s + 8); b.rod([s, out(s), hang(s)], [e, out(e), hang(e)], 0.3, STEEL); b.rod([s, Math.sign(w) * half, deck(s) - 0.5], [s + 0.01, out(s), hang(s)], 0.22, STEEL); } }
    },
  },
  'Southwark Bridge': { ends: [51.50793, -0.09452, 51.50986, -0.09358], wide: 17, build: arches(5, [52, 128, 98], [228, 206, 120]) },
  'Cannon Street Railway Bridge': {
    ends: [51.50733, -0.092, 51.50932, -0.09145], rail: true, wide: 26, road: DARK,
    build: (b, deck, half) => { girders(4, [106, 122, 116], [176, 170, 156], 1.6)(b, deck, half); for (const w of [-half - 2, half + 2]) { const s = b.long + 3; b.tower(s, w, [[0, 4], [30, 3.6], [31, 4.2]], [190, 150, 104]); b.turn(s, w, [[31, 3.8], [34, 3.4], [37, 2], [41, 0.9], [46, 0.05]], [96, 126, 122], 8); } },
  },
  'London Bridge': { ends: [51.50687, -0.08816, 51.50902, -0.0874], wide: 32, build: spans(3, [206, 200, 188], [196, 190, 178]) },
  'Tower Bridge': { ends: [51.50435, -0.07615, 51.50666, -0.07459], wide: 18, rise: 8.5, build: towerBridge },
};

/** One of a pair of footbridges, hanging from white masts that lean outwards. */
function leaning(side: number) {
  return (b: Sculpt, deck: (s: number) => number, half: number) => {
    for (let k = 1; k <= 6; k++) {
      const s = (b.long * k) / 7, foot: P3 = [s, side * (half + 1.5), 0.2], top: P3 = [s, side * (half + 8), 25];
      b.rod(foot, top, 1, WHITE); b.turn(s, side * (half + 1.5), [[-0.1, 1.8], [1.4, 1.5]], PALE, 10);
      for (let j = -3; j <= 3; j++) if (j) { const e = s + (j * b.long) / 46; for (const w of [-half, half]) b.rod(top, [e, w, deck(e)], 0.16, WHITE); }
    }
  };
}

function towerBridge(b: Sculpt, deck: (s: number) => number, half: number) {
  const towers = [0.36, 0.64].map((p) => p * b.long), blue: Ink = [96, 156, 190], roof: Ink = [92, 104, 116], h = 46;
  for (const s of towers) {
    b.turn(s, 0, [[-0.1, 15], [3.4, 14], [deck(s) - 1.1, 13]], [176, 166, 148], 12);
    // Two legs with a gateway between them, joined above it.
    for (const w of [-half / 2 - 3.2, half / 2 + 3.2]) b.box(s - 7, s + 7, w - 3.4, w + 3.4, deck(s) - 1, 20, STONE);
    b.box(s - 7, s + 7, -half / 2 - 6.6, half / 2 + 6.6, 19, h, STONE);
    for (let z = 23; z < h - 4; z += 7) for (const q of [-1, 1]) { for (const w of [-7, 0, 7]) b.box(s + q * 7 - 0.15, s + q * 7 + 0.15, w - 1.5, w + 1.5, z, z + 4.2, [92, 104, 122]); for (const e of [-3.4, 3.4]) b.box(s + e - 1.2, s + e + 1.2, q * (half / 2 + 6.6) - 0.15, q * (half / 2 + 6.6) + 0.15, z, z + 4.2, [92, 104, 122]); }
    b.box(s - 7.6, s + 7.6, -half / 2 - 7.2, half / 2 + 7.2, h, h + 1.2, PALE);
    for (const e of [-1, 1]) for (const w of [-1, 1]) b.turn(s + e * 7, w * (half / 2 + 6.6), [[deck(s) - 1, 2.1], [h + 4, 2.1], [h + 5, 2.6], [h + 7, 2], [h + 15, 0.05]], STONE, 8);
    // A steep slate roof, with a gold point.
    b.tower(s, 0, [[h + 1, 8.4], [h + 13, 2], [h + 14, 2.3]], roof); b.turn(s, 0, [[h + 14, 1], [h + 20, 0.05]], [220, 180, 80], 6);
  }
  for (const w of [-6.5, 6.5]) { b.box(towers[0] + 7, towers[1] - 7, w - 1.8, w + 1.8, 38.5, 39.3, blue); b.box(towers[0] + 7, towers[1] - 7, w - 1.8, w + 1.8, 42.4, 43.2, WHITE); for (let s = towers[0] + 7; s < towers[1] - 9; s += 4.4) for (const q of [-1.8, 1.8]) { b.rod([s, w + q, 39], [s + 4.4, w + q, 42.8], 0.4, WHITE); b.rod([s, w + q, 42.8], [s + 4.4, w + q, 39], 0.4, blue); } }
  // The side spans hang from curved girders, from each tower to a smaller one on the bank.
  for (const [t, end] of [[towers[0] - 7, 9], [towers[1] + 7, b.long - 9]]) for (const w of [-half / 2 - 4.4, half / 2 + 4.4]) {
    const low = t + (end - t) * 0.68, z = (s: number) => { const p = (s - t) / (end - t); return p < 0.68 ? deck(low) + 2 + 29 * (1 - p / 0.68) ** 2 : deck(low) + 2 + 11 * ((p - 0.68) / 0.32) ** 2; };
    for (let k = 0; k < 16; k++) { const a = t + ((end - t) * k) / 16, e = t + ((end - t) * (k + 1)) / 16; b.rod([a, w, z(a)], [e, w, z(e)], 1.1, blue); b.rod([a, w, z(a) + 2.2], [e, w, z(e) + 2.2], 0.7, blue); b.rod([a, w, z(a)], [e, w, z(e) + 2.2], 0.35, WHITE); b.rod([a, w, deck(a)], [a + 0.01, w, z(a)], 0.3, WHITE); }
  }
  for (const s of [9, b.long - 9]) { for (const w of [-half / 2 - 4, half / 2 + 4]) { b.tower(s, w, [[0, 3], [19, 3], [20, 3.5]], STONE); b.turn(s, w, [[20, 3.4], [26, 0.1]], roof, 4, 0.5); } b.box(s - 2.2, s + 2.2, -half / 2 - 4, half / 2 + 4, 13, 17.5, STONE); }
  b.box(towers[0] + 13, towers[1] - 13, -half / 2 - 0.3, -half / 2 + 0.3, 4.6, deck(b.long / 2) + 1, blue); b.box(towers[0] + 13, towers[1] - 13, half / 2 - 0.3, half / 2 + 0.3, 4.6, deck(b.long / 2) + 1, blue);
}

const deckOf = (b: Bridge, long: number) => (s: number) => (b.rise ?? RISE) * ease(Math.min(1, Math.max(0, Math.min(s, long - s)) / RAMP)) + 0.25;
function bridge(name: string, b: Bridge): Model {
  const [a, c, d, e] = b.ends, s = new Sculpt({ lat: a, lng: c }, { lat: d, lng: e }), deck = deckOf(b, s.long), half = b.wide / 2;
  // The road itself, with a pavement and a low wall down each side.
  s.beam(0, s.long, -half, half, (x) => Math.max(0, deck(x) - THICK), deck, name === 'Tower Bridge' ? [96, 156, 190] : [170, 170, 166], Math.ceil(s.long / 4), b.road ?? ROAD);
  if (b.wide > 10) for (const w of [-1, 1]) { const edge = w * half, walk = w * (half - 3); s.beam(0, s.long, Math.min(edge, walk), Math.max(edge, walk), deck, (x) => deck(x) + 0.16, PALE, Math.ceil(s.long / 4)); }
  for (const w of [-half, half]) s.beam(0, s.long, w - 0.18, w + 0.18, deck, (x) => deck(x) + 1.15, b.wide > 10 ? [206, 202, 192] : STEEL, Math.ceil(s.long / 6));
  b.build(s, deck, half);
  return s.done(name, [{ from: s.from, to: s.to, wide: b.wide + 12 }]);
}

// ---------- Landmarks ----------

/** A place to stand something, facing this many degrees from north. */
const stand = (lat: number, lng: number, facing = 90) => { const r = (facing * Math.PI) / 180, d = 0.5 / 111_195; return new Sculpt({ lat: lat - Math.cos(r) * d, lng: lng - (Math.sin(r) * 0.5) / flatM(lat) }, { lat: lat + Math.cos(r) * d, lng: lng + (Math.sin(r) * 0.5) / flatM(lat) }); };
const around = (lat: number, lng: number, m: number): Plot => ({ from: { lat, lng: lng - m / flatM(lat) }, to: { lat, lng: lng + m / flatM(lat) }, wide: m * 2 });
const LANDMARKS: Record<string, () => Model> = {
  'Big Ben': () => {
    const at: [number, number] = [51.5007, -0.12458], b = stand(...at, 90), gold: Ink = [214, 178, 92], iron: Ink = [88, 96, 92];
    b.tower(0.5, 0, [[0, 6.9], [3, 6.9], [3.4, 6.3], [54, 6.3], [55, 7.2], [66, 7.2], [67, 7.8], [68, 7.4]], [206, 186, 144]);
    for (const q of [-1, 1]) for (const e of [-3.6, -1.2, 1.2, 3.6]) { b.box(0.5 + e - 0.35, 0.5 + e + 0.35, q * 6.3 - 0.35, q * 6.3 + 0.35, 4, 53, [184, 164, 124]); b.box(0.5 + q * 6.3 - 0.35, 0.5 + q * 6.3 + 0.35, e - 0.35, e + 0.35, 4, 53, [184, 164, 124]); }
    // Four clock faces, with hands at ten past ten.
    for (const q of [-1, 1]) for (const across of [true, false]) {
      const face = (r: number, out: number, ink: Ink) => { for (let i = 0; i < 24; i++) { const [a, c] = [(i / 24) * 6.2832, ((i + 1) / 24) * 6.2832], p = (t: number, k: number): P3 => (across ? [0.5 + k * Math.cos(t), q * out, 60.5 + k * Math.sin(t)] : [0.5 + q * out, k * Math.cos(t), 60.5 + k * Math.sin(t)]); b.quad(p(a, 0), p(a, r), p(c, r), p(c, 0.001), ink); } };
      face(4.6, 7.35, gold); face(4, 7.5, [246, 244, 228]);
      for (const [turn, far] of [[1.05, 3.5], [2.62, 2.4]]) { const c = Math.cos(turn) * far, s = Math.sin(turn) * far; if (across) b.rod([0.5, q * 7.65, 60.5], [0.5 + c, q * 7.65, 60.5 + s], 0.5, [30, 34, 40]); else b.rod([0.5 + q * 7.65, 0, 60.5], [0.5 + q * 7.65, c, 60.5 + s], 0.5, [30, 34, 40]); }
    }
    b.tower(0.5, 0, [[68, 7], [75, 4.4]], iron); b.tower(0.5, 0, [[75, 4], [80, 4], [80.5, 4.6]], gold); b.tower(0.5, 0, [[80.5, 4.4], [92, 0.5]], iron); b.turn(0.5, 0, [[92, 0.5], [96.5, 0.05]], gold, 6);
    for (const e of [-1, 1]) for (const w of [-1, 1]) b.turn(0.5 + e * 6.6, w * 6.6, [[55, 1], [70, 0.9], [76, 0.05]], [206, 186, 144], 6);
    return b.done('Big Ben', [around(...at, 9)]);
  },
  'St Paul’s': () => {
    const at: [number, number] = [51.513786, -0.098313], b = stand(...at, 84), lead: Ink = [126, 138, 146], s0 = 0.5;
    // A cross of two halls, with two towers at the west end and the dome over the middle.
    b.box(s0 - 74, s0 + 76, -18, 18, 0, 30, PALE); b.box(s0 - 19, s0 + 19, -38, 38, 0, 30, PALE); b.turn(s0 + 76, 0, [[0, 12], [30, 12], [33, 9], [35, 0.1]], PALE, 14);
    for (const w of [-38, 38]) b.turn(s0, w, [[0, 9], [14, 9], [15, 9.4], [18, 5], [19, 0.1]], PALE, 14);
    b.beam(s0 - 74, s0 + 74, -10, 10, () => 30, () => 33, lead, 1); b.beam(s0 - 11, s0 + 11, -36, 36, () => 30, () => 33, lead, 1);
    for (let e = -68; e < 76; e += 8) for (const q of [-1, 1]) if (Math.abs(e) > 21) for (const z of [4, 18]) b.box(s0 + e - 1.4, s0 + e + 1.4, q * 18 - 0.15, q * 18 + 0.15, z, z + 7, [120, 126, 134]);
    for (let w = -13; w <= 13; w += 5.2) for (const [z0, z1] of [[2, 15], [16.5, 28]]) b.turn(s0 - 79, w, [[z0, 0.9], [z1, 0.8]], WHITE, 8);
    b.box(s0 - 82, s0 - 74, -16, 16, 0, 2, PALE); b.box(s0 - 81, s0 - 74, -16, 16, 15, 16.5, PALE); b.box(s0 - 81, s0 - 74, -16, 16, 28, 30, PALE);
    b.quad([s0 - 81, -16, 30], [s0 - 81, 16, 30], [s0 - 81, 0, 37], [s0 - 81, 0, 37], PALE); b.quad([s0 - 81, -16, 30], [s0 - 81, 0, 37], [s0 - 70, 0, 37], [s0 - 70, -16, 30], lead); b.quad([s0 - 81, 16, 30], [s0 - 81, 0, 37], [s0 - 70, 0, 37], [s0 - 70, 16, 30], lead);
    for (const w of [-21, 21]) { b.tower(s0 - 74, w, [[0, 6.5], [38, 6.5], [39, 7]], PALE); b.turn(s0 - 74, w, [[39, 5.4], [50, 5], [51, 5.6], [56, 3.6], [60, 2.6], [64, 0.1]], PALE, 12); }
    b.turn(s0, 0, [[30, 22], [41, 22], [41.5, 23.4], [43, 23.4], [43, 17], [57, 16.6], [57.5, 19.4], [59.5, 19.4], [59.5, 16.4], [64, 16.2]], PALE, 32);
    for (let i = 0; i < 32; i++) { const a = (i / 32) * 6.2832; b.turn(s0 + 20 * Math.cos(a), 20 * Math.sin(a), [[43, 0.7], [57, 0.6]], WHITE, 5); }
    b.turn(s0, 0, Array.from({ length: 11 }, (_, k): [number, number] => [64 + 23 * Math.sin((k / 10) * 1.45), 16.6 * Math.cos((k / 10) * 1.45)]), lead, 32);
    b.turn(s0, 0, [[86.6, 3.2], [95, 3], [95.5, 3.6], [99, 1.8], [101, 0.9]], PALE, 10); b.turn(s0, 0, [[101, 0.3], [103, 1.1], [105, 0.3], [111, 0.2]], [222, 184, 84], 8); b.box(s0 - 0.2, s0 + 0.2, -1.4, 1.4, 108, 108.6, [222, 184, 84]);
    return b.done('St Paul’s', [{ from: { lat: 51.513697, lng: -0.099605 }, to: { lat: 51.513867, lng: -0.097135 }, wide: 92 }]);
  },
  'The Shard': () => {
    const at: [number, number] = [51.50446, -0.0865], b = stand(...at, 20), dark: Ink = [112, 142, 164];
    // Eight sheets of glass that lean in and never quite meet.
    const base: [number, number][] = [[-27, -19], [-8, -28], [17, -27], [28, -10], [27, 14], [10, 28], [-14, 27], [-28, 8]];
    base.forEach(([x, y], i) => { const [p, q] = base[(i + 1) % 8], high = [304, 292, 309, 286, 300, 295, 308, 290][i], k = 0.055, out = 1.02; for (let z = 0; z < 12; z++) { const f = (n: number) => 1 - (1 - k) * (n / 12), a = f(z), c = f(z + 1); b.quad([0.5 + x * a * out, y * a * out, (high * z) / 12], [0.5 + p * a * out, q * a * out, (high * z) / 12], [0.5 + p * c * out, q * c * out, (high * (z + 1)) / 12], [0.5 + x * c * out, y * c * out, (high * (z + 1)) / 12], (z + i) % 2 ? GLASS : dark); } });
    for (let z = 8; z < 250; z += 8) { const f = 1 - 0.945 * (z / 306); for (let i = 0; i < 8; i++) { const [x, y] = base[i], [p, q] = base[(i + 1) % 8]; b.rod([0.5 + x * f * 1.03, y * f * 1.03, z], [0.5 + p * f * 1.03, q * f * 1.03, z], 0.5, WHITE); } }
    return b.done('The Shard', [around(...at, 30)]);
  },
  'Nelson’s Column': () => {
    const at: [number, number] = [51.50772, -0.12793], b = stand(...at, 180), granite: Ink = [168, 162, 152], bronze: Ink = [74, 78, 72];
    b.tower(0.5, 0, [[0, 9], [1, 9], [1, 7], [2, 7], [2, 5], [3, 5], [3, 3.2], [11, 2.9], [12, 3.4]], granite); b.turn(0.5, 0, [[12, 1.9], [13, 1.6], [42, 1.35], [43, 2.2]], granite, 16); b.tower(0.5, 0, [[43, 2.2], [44.5, 2.2]], bronze); b.turn(0.5, 0, [[44.5, 1], [46, 0.8]], granite, 10);
    b.turn(0.5, 0, [[46, 0.6], [48.5, 0.75], [50, 0.55], [50.3, 0.35], [50.9, 0.45], [51.4, 0.1]], granite, 8); b.box(0.2, 0.8, -1, 1, 51.1, 51.5, bronze);
    for (const e of [-1, 1]) for (const w of [-1, 1]) { b.box(0.5 + e * 9 - 2.6, 0.5 + e * 9 + 2.6, w * 9 - 1.3, w * 9 + 1.3, 0, 2.6, granite); b.box(0.5 + e * 9 - 2.2, 0.5 + e * 9 + 2, w * 9 - 0.8, w * 9 + 0.8, 2.6, 4, bronze); b.box(0.5 + e * 9 + e * 1.2, 0.5 + e * 9 + e * 2.4, w * 9 - 0.7, w * 9 + 0.7, 3.4, 5.4, bronze); }
    return b.done('Nelson’s Column', [around(...at, 14)]);
  },
  'Victoria Memorial': () => {
    const at: [number, number] = [51.50186, -0.14062], b = stand(...at, 31), marble: Ink = [204, 200, 190], gold: Ink = [222, 178, 70];
    b.turn(0.5, 0, [[0, 14], [0.8, 14], [0.8, 11], [1.6, 11], [1.6, 8], [2.4, 8]], marble, 24); b.tower(0.5, 0, [[2.4, 4.4], [6, 4], [7, 3], [13, 2.4], [14, 3], [15, 1.8]], marble); b.turn(0.5, 0, [[15, 1.4], [17, 1.6], [18, 0.7]], marble, 12);
    b.turn(0.5, 0, [[18, 0.9], [20, 0.6], [21.5, 0.7], [22.6, 0.35], [23.2, 0.4], [23.7, 0.05]], gold, 8); for (const q of [-1, 1]) { b.quad([0.5, 0, 20], [0.5 + q * 2.4, -0.4, 21.5], [0.5 + q * 2.8, -0.5, 24.5], [0.5, 0, 21.8], gold); b.box(0.5 + q * 6 - 1, 0.5 + q * 6 + 1, -1.6, 1.6, 2.4, 6.2, marble); }
    return b.done('Victoria Memorial', [around(...at, 12)]);
  },
  'Buckingham Palace': () => {
    // The long east front, which looks down the Mall, with the rest of the square behind it.
    const at: [number, number] = [51.50128, -0.14176], b = stand(...at, 31), cream: Ink = [196, 184, 156], win: Ink = [84, 92, 106], lead: Ink = [132, 140, 148], s0 = 0.5;
    b.box(s0 - 54, s0 + 54, 0, 15, 0, 21, cream); b.box(s0 - 54, s0 + 54, -62, -48, 0, 20, cream); for (const e of [-54, 41]) b.box(s0 + e, s0 + e + 13, -50, 2, 0, 19, cream);
    for (const e of [-54, -9, 42]) { const long = e === -9 ? 18 : 12; b.box(s0 + e, s0 + e + long, 15, 16.6, 0, 22, cream); b.quad([s0 + e, 16.6, 22], [s0 + e + long, 16.6, 22], [s0 + e + long / 2, 16.6, 25.5], [s0 + e + long / 2, 16.6, 25.5], cream); b.quad([s0 + e, 16.6, 22], [s0 + e + long / 2, 16.6, 25.5], [s0 + e + long / 2, 6, 25.5], [s0 + e, 6, 22], lead); b.quad([s0 + e + long, 16.6, 22], [s0 + e + long / 2, 16.6, 25.5], [s0 + e + long / 2, 6, 25.5], [s0 + e + long, 6, 22], lead); for (let k = 0; k <= 4; k++) b.turn(s0 + e + 0.8 + ((long - 1.6) * k) / 4, 17.3, [[6.5, 0.6], [20, 0.5]], cream, 8); }
    for (let e = -50; e <= 50; e += 4.6) for (const [z, t] of [[1.5, 3], [7.5, 4.2], [14, 3]]) b.box(s0 + e - 0.8, s0 + e + 0.8, 14.95, Math.abs(e) < 9 || Math.abs(e) > 42 ? 16.75 : 15.15, z, z + t, win);
    for (const q of [-1, 1]) for (let w = -45; w <= 10; w += 5) for (const [z, t] of [[1.5, 3], [7.5, 4], [14, 3]]) b.box(s0 + q * 54 - 0.1, s0 + q * 54 + 0.1, w - 0.8, w + 0.8, z, z + t, win);
    b.box(s0 - 55, s0 + 55, -0.6, 15.8, 20.6, 21.6, PALE); b.box(s0 - 52, s0 + 52, 2, 13, 21.6, 22.4, lead); b.rod([s0, 8, 22], [s0 + 0.01, 8, 34], 0.35, WHITE); b.box(s0 - 4, s0, 7.9, 8.1, 31, 33.6, [196, 40, 44]);
    return b.done('Buckingham Palace', [around(51.50136, -0.1421, 64)]);
  },
};

let built: Model[] | null = null;
/** The highest thing over each bit of ground a landmark stands on. */
function solidOf(m: Model): NonNullable<Model['solid']> {
  const cell = 2, n = Math.ceil(m.half / cell) * 2 + 2, high = new Uint8Array(n * n), at = new Int16Array(m.corners), to = (v: number) => v / cell + n / 2;
  for (let f = 0; f < m.faces.length; f += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => { const s = (m.faces[f + k] * STRIDE) / 2; return [to(at[s] * UNIT), to(at[s + 1] * UNIT), at[s + 2] * UNIT]; });
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]), z = Math.min(255, Math.max(a[2], b[2], c[2]));
    if (Math.abs(area) < 1e-3) continue;
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= Math.min(n - 1, Math.max(a[1], b[1], c[1])); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= Math.min(n - 1, Math.max(a[0], b[0], c[0])); x++) {
      const px = x + 0.5, py = y + 0.5, u = ((b[0] - px) * (c[1] - py) - (c[0] - px) * (b[1] - py)) / area, v = ((c[0] - px) * (a[1] - py) - (a[0] - px) * (c[1] - py)) / area;
      if (u > -0.01 && v > -0.01 && u + v < 1.01) high[y * n + x] = Math.max(high[y * n + x], z);
    }
  }
  return { cell, n, high };
}
export const models = (): Model[] => (built ??= [...Object.entries(BRIDGES).map(([name, b]) => bridge(name, b)), ...Object.values(LANDMARKS).map((make) => { const m = make(); return { ...m, solid: solidOf(m) }; })]);

const spansOf = Object.values(BRIDGES).map((b) => { const s = new Sculpt({ lat: b.ends[0], lng: b.ends[1] }, { lat: b.ends[2], lng: b.ends[3] }); return { s, b, deck: deckOf(b, s.long) }; });
/** The bridge at a place, if there's one of this kind, and how far along it. GPS wanders, so it's generous about being beside a bridge rather than on it. */
function bridgeAt(p: LatLng, rail: boolean) {
  for (const { s, b, deck } of spansOf) {
    if (!!b.rail !== rail) continue;
    const k = flatM(s.middle.lat), e = (p.lng - s.from.lng) * k, n = (p.lat - s.from.lat) * 111_195, ue = ((s.to.lng - s.from.lng) * k) / s.long, un = ((s.to.lat - s.from.lat) * 111_195) / s.long;
    const along = e * ue + n * un, off = Math.abs(e * un - n * ue);
    if (along > (rail ? -12 : 0) && along < s.long + (rail ? 12 : 0) && off < b.wide / 2 + 9) return { along, deck };
  }
  return null;
}
/** How high the road is here: 0 in the street, and a few metres up in the middle of a bridge. */
export const roadAt = (p: LatLng): number => { const b = bridgeAt(p, false); return b ? b.deck(b.along) : 0; };
/** Whether a railway bridge is overhead. */
export const underBridge = (p: LatLng): boolean => !!bridgeAt(p, true) && !bridgeAt(p, false);
