/**
 * Draws the city for a replay: buildings with windows, real sunlight and shadows
 * for that day and time, the river, trees, and whatever matters in each clip.
 * It sits inside the ordinary map. If a phone can't do it, the map's plain blocks are used instead.
 */
import type { CustomLayerInterface, CustomRenderMethodInput, Map as Maplibre } from 'maplibre-gl';
import type { LatLng } from '../geo';
import { sunAt } from '../sun';
import type { Wearing } from '../hats';
import { body, PROP_NUMBERS, props } from './props';
import { limbs, type Bits, type Pose } from './scenes';
import { STREETS } from './inset';
import { nearestOpen } from './streetwise';
import { backArt, beside, BLINDS, BUS_SCALE, busParts, discArt, FINE, frontArt, SHELTER, SIGN, standStop, stopArt, type Part, type Stood, type StopAt } from './buses';
import { buildMesh, SQUARES, STRIDE, WALLS, type Mesh } from './mesh';
import { models, roadAt, type Model } from './models';
import { BITS_FRAG, BITS_VERT, BUILDING_FRAG, BUILDING_VERT, CARD_FRAG, CARD_VERT, FIGURE_FRAG, FIGURE_VERT, PARTS, PROP_FRAG, PROP_VERT, SHADOW_FRAG, SIGN_FRAG, SIGN_VERT, TREE_FRAG, TREE_VERT, WATER_FRAG, WATER_VERT } from './shaders';

type V3 = [number, number, number];
/** A place to light up: how wide, what colour, and how strongly from 0 to 1. */
export interface Lit extends LatLng { r: number; colour: V3; power: number; beam?: boolean; /** How wide the beam is, if it isn't the usual. */ narrow?: number; dome?: boolean; flag?: V3 }
/** Someone standing in the street: how tall in metres, whether they're a chaser, which way they face, and how solid they are. */
export interface Figure extends LatLng, Pose { /** How high the ground is, such as on a bridge. */ ground: number; high: number; chaser: boolean; facing: number; solid: number; hat?: Wearing | null; phone?: boolean }
/** Something flying about: where, how long ago it began in seconds, and how big. */
export interface Burst extends LatLng, Bits { ground: number; age: number; big: number }
/** A bus on the road. It can be drawn bigger than it is, to be seen from high up. */
export interface Bus { x: number; y: number; way: [number, number]; route: string; /** Where it says it's going. */ sign: string; big: number; ground: number }
export interface Post extends LatLng { ground: number; high: number; ink: V3 }
interface Tile { vao: WebGLVertexArrayObject; faces: number; wet: WebGLVertexArrayObject | null; drops: number; wood: WebGLVertexArrayObject | null; trees: number; /** Its top left corner, and when it was last in view. */ corner: [number, number]; used: number; buffers: WebGLBuffer[] }
interface Program { p: WebGLProgram; at: Map<string, WebGLUniformLocation | null> }

/** Tiles kept ready, and how far off it's worth fetching more, in metres. */
const Z = 14, KEEP = 46, FETCH_M = 1_500;
let worker: Worker | null | undefined, jobs = 0;
const waiting = new Map<number, (got: { mesh?: Mesh; error?: string }) => void>();
/** Builds a tile in the background, or right here if the phone can't do that. */
async function build(data: ArrayBuffer, size: number, plots: number[]): Promise<Mesh> {
  if (worker === undefined) {
    try {
      worker = new Worker(new URL('./mesh-worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data: got }: MessageEvent<{ id: number; mesh?: Mesh; error?: string }>) => { waiting.get(got.id)?.(got); waiting.delete(got.id); };
      worker.onerror = () => { worker = null; for (const done of waiting.values()) done({ error: 'worker' }); waiting.clear(); };
    } catch { worker = null; }
  }
  if (!worker) return buildMesh(data, size, plots);
  const id = jobs++, got = await new Promise<{ mesh?: Mesh; error?: string }>((done) => { waiting.set(id, done); worker!.postMessage({ id, data, size, plots }); });
  return got.mesh ?? buildMesh(data, size, plots);
}
/** Where a place is on a flat map of the world that's 1 wide, which is how the map measures everything. */
const flat = (p: LatLng) => ({ x: (p.lng + 180) / 360, y: (1 - Math.log(Math.tan(Math.PI / 4 + (p.lat * Math.PI) / 360)) / Math.PI) / 2 });
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const blend = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
/** How the light looks at each height of the sun. Straight up, along the horizon, and the sun itself. */
const LIGHT: [height: number, zenith: V3, horizon: V3, sun: V3][] = [
  [-14, [0.012, 0.022, 0.06], [0.035, 0.05, 0.11], [0.1, 0.13, 0.22]], [-5, [0.035, 0.06, 0.15], [0.2, 0.15, 0.19], [0.12, 0.1, 0.13]], [0, [0.12, 0.2, 0.42], [0.95, 0.46, 0.2], [1.3, 0.45, 0.12]],
  [7, [0.2, 0.36, 0.68], [0.95, 0.68, 0.45], [2.9, 1.65, 0.75]], [20, [0.24, 0.45, 0.85], [0.78, 0.82, 0.88], [3.1, 2.6, 2]], [90, [0.2, 0.42, 0.88], [0.72, 0.82, 0.95], [3.3, 3.05, 2.75]],
];
export function lightAt(height: number): { zenith: V3; horizon: V3; sun: V3; night: number } {
  const k = Math.max(1, LIGHT.findIndex((l) => l[0] >= height)), a = LIGHT[k - 1], b = LIGHT[k] ?? a, t = Math.min(1, Math.max(0, (height - a[0]) / (b[0] - a[0] || 1)));
  return { zenith: blend(a[1], b[1], t), horizon: blend(a[2], b[2], t), sun: blend(a[3], b[3], t), night: Math.min(1, Math.max(0, (2 - height) / 7)) };
}

/** The same as `film` in the shaders: light in, a colour for the screen out. */
const shown = (c: readonly number[]) => `#${c.map((v) => v * 0.8).map((v) => Math.round(255 * Math.min(1, Math.max(0, (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14))) ** (1 / 2.2)).toString(16).padStart(2, '0')).join('')}`;
/** Colours for the ground and the sky, to match how the buildings are lit at that time. */
export function paint(middle: LatLng, when: number) {
  const { height } = sunAt(middle, when), { zenith, horizon, sun, night } = lightAt(height), up = Math.sin((Math.max(height, height > -0.8 ? 3 : 42) * Math.PI) / 180);
  return {
    night: night > 0.5,
    lit: (made: readonly [number, number, number], street: boolean) => shown(made.map((m, i) => m * ((zenith[i] * 0.62 + horizon[i] * 0.38) * 1.05 + sun[i] * up * 0.9) + (street ? [0.042, 0.027, 0.012][i] * night : 0))),
    sky: { top: shown(zenith), horizon: shown(horizon) },
  };
}

export class City implements CustomLayerInterface {
  readonly id = 'city';
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;
  /** How much of the city has risen, how far into the film it is, and what the camera is watching. */
  grow = 1; time = 0;
  /** Who has to be seen through any buildings in front of them, and how far to open those up. There's room for four. */
  cuts: (LatLng & { cut: number })[] = [];
  /** Who trees shouldn't be in front of. */
  watched: LatLng[] = [];
  /** Whether trees move out of the way. */
  /** How red it is outside the zone. */
  red = 0.6;
  prune = 0;
  /** Whether bridges and landmarks are opened up too. Not for anyone standing on one. */
  under = false;
  watching: LatLng;
  places: Lit[] = [];
  people: Figure[] = []; bursts: Burst[] = []; posts: Post[] = []; buses: Bus[] = [];
  /** 0 is the city, and 1 is only the flat map. */
  flatness = 0;
  /** The edge of the zone, as a wall of light. */
  wall: (LatLng & { r: number }) | null = null;
  /** 2 draws everything, 1 leaves out reflections and trees' shadows, 0 leaves out shadows and trees too. */
  detail = 2;
  broken = false;
  /** How many triangles the last picture took. */
  drawn = 0;
  private map!: Maplibre;
  private gl!: WebGL2RenderingContext;
  private tiles = new Map<string, Tile | null>();
  /** How tall everything is, kept after a tile is let go because it's small. */
  private heights = new Map<string, Uint8Array>();
  /** What's on the ground in each tile, for the little map and for keeping people out of buildings. */
  private plans = new Map<string, { corner: [number, number]; walls: Uint8Array; water: Float32Array; grass: Float32Array; roads: { wide: number; name?: string; line: Float32Array; box: [number, number, number, number] }[] }>();
  private stands: { m: Model; at: [number, number]; vao: WebGLVertexArrayObject; n: number }[] = [];
  private coming = new Map<string, Promise<void>>();
  /** Every bus stop there is, and the ones that are standing so far. */
  private stopList: readonly StopAt[] = [];
  private stood = new Map<string, Stood[]>();
  /** Each square metre with a shelter on it. */
  private sheltered = new Set<number>();
  private parts!: { vao: WebGLVertexArrayObject; where: ReturnType<typeof busParts>['where'] };
  private programs: Record<'building' | 'shadow' | 'water' | 'tree' | 'treeShadow' | 'sign' | 'figure' | 'prop' | 'bits' | 'card', Program> | null = null;
  private ball!: { buffer: WebGLBuffer; faces: WebGLBuffer; n: number };
  private body!: { vao: WebGLVertexArrayObject; n: number };
  private things!: { vao: WebGLVertexArrayObject; where: ReturnType<typeof props>['where'] };
  private bits!: { vao: WebGLVertexArrayObject; n: number };
  /** What the last picture was drawn with, for putting names over people's heads. */
  private seen_: { view: Float32Array; w: number; h: number } | null = null;
  private grid!: { vao: WebGLVertexArrayObject; n: number };
  private origin: { x: number; y: number };
  private unit: number;
  /** How wide a tile is, in metres. */
  private across: number;
  private frame = 0;
  private sun: { height: number; bearing: number };
  private light: ReturnType<typeof lightAt>;

  constructor(middle: LatLng, when: number, private fetchTile: (z: number, x: number, y: number) => Promise<ArrayBuffer>) {
    this.origin = flat(middle);
    this.unit = 1 / (40_075_016.7 * Math.cos((middle.lat * Math.PI) / 180));
    this.across = 1 / 2 ** Z / this.unit;
    this.watching = middle;
    this.sun = sunAt(middle, when);
    this.light = lightAt(this.sun.height);
  }
  /** Metres east and south of the middle. */
  local(p: LatLng): [number, number] {
    const m = flat(p);
    return [(m.x - this.origin.x) / this.unit, (m.y - this.origin.y) / this.unit];
  }

  onAdd(map: Maplibre, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map;
    this.gl = gl as WebGL2RenderingContext;
    try {
      if (!(gl instanceof WebGL2RenderingContext)) throw new Error('needs WebGL 2');
      this.programs = {
        building: this.program(BUILDING_VERT, BUILDING_FRAG), card: this.program(CARD_VERT, CARD_FRAG), shadow: this.program(BUILDING_VERT, SHADOW_FRAG), water: this.program(WATER_VERT, WATER_FRAG),
        tree: this.program(TREE_VERT, TREE_FRAG), treeShadow: this.program(TREE_VERT, SHADOW_FRAG), sign: this.program(SIGN_VERT, SIGN_FRAG), figure: this.program(FIGURE_VERT, FIGURE_FRAG), prop: this.program(PROP_VERT, PROP_FRAG), bits: this.program(BITS_VERT, BITS_FRAG),
      };
      this.shapes();
      this.stand();
    } catch (e) { console.warn('Plain buildings instead:', e); this.broken = true; }
  }
  private gone = false;
  onRemove() { this.gone = true; for (const t of this.tiles.values()) this.drop(t); this.tiles.clear(); }

  private program(vert: string, frag: string): Program {
    const { gl } = this, p = gl.createProgram()!;
    for (const [type, text] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, text); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'program');
    return { p, at: new Map() };
  }
  private buffer(data: AllowSharedBufferSource, target: number = this.gl.ARRAY_BUFFER) { const b = this.gl.createBuffer()!; this.gl.bindBuffer(target, b); this.gl.bufferData(target, data, this.gl.STATIC_DRAW); return b; }
  private shapes() {
    const { gl } = this, pts: number[] = [], faces: number[] = [], M = 7, N = 10;
    for (let i = 0; i <= M; i++) for (let j = 0; j <= N; j++) { const a = (i / M - 0.5) * Math.PI, b = (j / N) * Math.PI * 2; pts.push(Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)); }
    for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) { const k = i * (N + 1) + j; faces.push(k, k + 1, k + N + 2, k, k + N + 2, k + N + 1); }
    gl.bindVertexArray(null);
    this.ball = { buffer: this.buffer(Float32Array.from(pts)), faces: this.buffer(Uint16Array.from(faces), gl.ELEMENT_ARRAY_BUFFER), n: faces.length };
    const { points, faces: joins } = body(PARTS);
    const person = gl.createVertexArray()!;
    gl.bindVertexArray(person); this.buffer(points); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); this.buffer(joins, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null);
    this.body = { vao: person, n: joins.length };
    const all = props(), worn = gl.createVertexArray()!;
    gl.bindVertexArray(worn); this.buffer(all.numbers as Float32Array<ArrayBuffer>);
    for (const i of [0, 1, 2]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, PROP_NUMBERS * 4, i * 12); }
    gl.bindVertexArray(null);
    this.things = { vao: worn, where: all.where };
    const bits: number[] = [];
    for (let i = 0; i < 220; i++) for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) bits.push(x, y, i);
    const fly = gl.createVertexArray()!;
    gl.bindVertexArray(fly); this.buffer(Float32Array.from(bits)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    this.bits = { vao: fly, n: bits.length / 3 };
    const grid: number[] = [], W = 96, H = 8;
    for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) grid.push((i + u) / W, (j + v) / H);
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao); this.buffer(Float32Array.from(grid)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    this.grid = { vao, n: grid.length / 2 };
  }

  private corners() {
    const { gl } = this;
    for (const [i, size, type, norm, at] of [[0, 4, gl.SHORT, false, 0], [1, 2, gl.UNSIGNED_SHORT, false, 8], [2, 3, gl.BYTE, true, 12], [3, 4, gl.UNSIGNED_BYTE, true, 16]] as const) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, type, norm, STRIDE, at); }
  }
  /** Bridges and landmarks. They're small, so they all stay ready. */
  private stand() {
    const { gl } = this;
    this.stands = models().map((m) => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao); this.buffer(m.corners); this.buffer(m.faces as Uint32Array<ArrayBuffer>, gl.ELEMENT_ARRAY_BUFFER); this.corners();
      gl.bindVertexArray(null);
      return { m, at: this.local(m.middle), vao, n: m.faces.length };
    });
    const { corners, faces, where } = busParts(), vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao); this.buffer(corners); this.buffer(faces, gl.ELEMENT_ARRAY_BUFFER); this.corners(); gl.bindVertexArray(null);
    this.parts = { vao, where };
  }

  // ---------- Bus stops and buses ----------

  /** Where every real bus stop is. They go up as the streets around them arrive. */
  stops(list: readonly StopAt[]) { this.stopList = list; for (const key of this.plans.keys()) this.standStops(key); }
  private standStops(key: string) {
    const plan = this.plans.get(key);
    if (!plan || !this.stopList.length || this.stood.has(key)) return;
    const [a, b] = plan.corner, size = this.across, out: Stood[] = [], cell = (x: number, y: number) => Math.floor(x) * 200_000 + Math.floor(y);
    for (const stop of this.stopList) {
      const [x, y] = this.local(stop);
      if (x < a || y < b || x >= a + size || y >= b + size) continue;
      const k = standStop(x, y, stop, this.roads(x, y, 30), (u, v) => this.isWall(u, v));
      // Some are listed twice, a few steps apart.
      if (!k || out.some((o) => Math.hypot(o.x - k.x, o.y - k.y) < 5)) continue;
      out.push(k);
      if (k.shelter) for (let s = SHELTER.from; s <= SHELTER.to; s += 0.5) for (let w = SHELTER.back; w <= SHELTER.front - 0.3; w += 0.5) this.sheltered.add(cell(...beside(k, s * BUS_SCALE, w * BUS_SCALE)));
    }
    this.stood.set(key, out);
  }
  /** Everything with writing on that's in view, and the pictures made for them so far. */
  private cards: { key: string; make: () => HTMLCanvasElement; at: [number, number]; way: [number, number]; big: number; up: number; size: [number, number] }[] = [];
  private art = new Map<string, WebGLTexture>();
  private write(s: ReturnType<City['use']>, back: ReturnType<City['use']>) {
    const { gl } = this, [first, count] = this.parts.where.get('card')!, unit = gl.getParameter(gl.ACTIVE_TEXTURE) as number, was = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
    gl.uniform1i(s.at('uArt'), unit - gl.TEXTURE0); s.list4('uWho[0]', new Array(16).fill(0));
    for (const k of this.cards) {
      let made = this.art.get(k.key);
      if (made) { this.art.delete(k.key); gl.bindTexture(gl.TEXTURE_2D, made); }
      else {
        made = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, made);
        const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL) as boolean, mult = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) as boolean;
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, k.make()); gl.generateMipmap(gl.TEXTURE_2D);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, mult);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const sharp = gl.getExtension('EXT_texture_filter_anisotropic'); if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      }
      // The ones seen longest ago go first.
      this.art.set(k.key, made);
      s.v2('uShift', k.at); s.v4('uTurn', [...k.way, k.big * FINE, k.up]); s.v2('uCard', k.size);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);
    }
    for (const [key, old] of this.art) { if (this.art.size <= Math.max(50, this.cards.length)) break; gl.deleteTexture(old); this.art.delete(key); }
    gl.bindTexture(gl.TEXTURE_2D, was); back.again();
  }
  /** The closest stop to a place, if there is one near enough. */
  stopNear(p: LatLng, within: number): Stood | null {
    const [x, y] = this.local(p);
    let best: Stood | null = null, m = within;
    for (const list of this.stood.values()) for (const k of list) { const d = Math.hypot(k.x - x, k.y - y); if (d < m) { m = d; best = k; } }
    return best;
  }

  /** The tiles around a place, nearest first. */
  private near(p: LatLng, metres: number): { key: string; x: number; y: number; far: number }[] {
    const m = flat(p), n = 2 ** Z, r = metres * this.unit, out: { key: string; x: number; y: number; far: number }[] = [];
    for (let x = Math.floor((m.x - r) * n); x <= Math.floor((m.x + r) * n); x++) for (let y = Math.floor((m.y - r) * n); y <= Math.floor((m.y + r) * n); y++) out.push({ key: `${x}/${y}`, x, y, far: Math.hypot((x + 0.5) / n - m.x, (y + 0.5) / n - m.y) / this.unit });
    return out.sort((a, b) => a.far - b.far);
  }
  /** Gets everything within reach of a place ready to draw. */
  async prepare(p: LatLng, metres: number): Promise<void> {
    if (this.broken) return;
    await Promise.all(this.near(p, metres).map(({ key, x, y }) => {
      let job = this.coming.get(key);
      if (!job) this.coming.set(key, (job = this.load(key, x, y)));
      return job;
    }));
  }
  private async load(key: string, x: number, y: number) {
    try {
      const n = 2 ** Z, corner: [number, number] = [(x / n - this.origin.x) / this.unit, (y / n - this.origin.y) / this.unit];
      const plots = models().flatMap((m) => m.plots).flatMap((p) => { const [a, b] = [this.local(p.from), this.local(p.to)]; return [a[0] - corner[0], a[1] - corner[1], b[0] - corner[0], b[1] - corner[1], p.wide / 2]; });
      const mesh = await build(await this.fetchTile(Z, x, y), this.across, plots), { gl } = this;
      if (this.gone) return;
      this.heights.set(key, mesh.heights);
      this.plans.set(key, { corner, walls: mesh.walls, water: mesh.water, grass: mesh.grass, roads: mesh.roads.map(({ kind, name, line }) => {
        const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
        for (let i = 0; i < line.length; i += 2) { const x = (line[i] += corner[0]), y = (line[i + 1] += corner[1]); box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
        return { wide: STREETS[kind] ?? 8, name, line, box };
      }) });
      this.standStops(key);
      const buffers: WebGLBuffer[] = [], add = (d: AllowSharedBufferSource, target?: number) => { const b = this.buffer(d, target); buffers.push(b); return b; };
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao); add(mesh.corners); add(mesh.faces as Uint32Array<ArrayBuffer>, gl.ELEMENT_ARRAY_BUFFER);
      this.corners();
      let wet: WebGLVertexArrayObject | null = null, wood: WebGLVertexArrayObject | null = null;
      if (mesh.water.length) { wet = gl.createVertexArray()!; gl.bindVertexArray(wet); add(mesh.water as Float32Array<ArrayBuffer>); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); }
      if (mesh.trees.length) {
        wood = gl.createVertexArray()!; gl.bindVertexArray(wood);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.ball.buffer); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        add(mesh.trees as Float32Array<ArrayBuffer>); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ball.faces);
      }
      gl.bindVertexArray(null);
      this.tiles.set(key, { vao, faces: mesh.faces.length, wet, drops: mesh.water.length / 2, wood, trees: mesh.trees.length / 4, buffers, used: this.frame, corner });
      this.tidy();
      this.map.triggerRepaint();
    } catch (e) { console.warn('No buildings for', key, e); this.tiles.set(key, null); }
  }
  /** Lets go of whatever hasn't been seen for longest, because phones don't have much memory for this. */
  private tidy() {
    const all = [...this.tiles].filter(([, t]) => t).sort((a, b) => a[1]!.used - b[1]!.used);
    for (const [key, t] of all.slice(0, Math.max(0, all.length - KEEP))) { this.drop(t); this.tiles.delete(key); this.coming.delete(key); }
  }
  private drop(t: Tile | null) { if (!t) return; for (const v of [t.vao, t.wet, t.wood]) if (v) this.gl.deleteVertexArray(v); for (const b of t.buffers) this.gl.deleteBuffer(b); }

  /** How tall the buildings are at a spot, in metres from the middle, or 0 if it's open or nobody knows. */
  private heightAt(x: number, y: number): number {
    const n = 2 ** Z, u = this.unit, tx = (x * u + this.origin.x) * n, ty = (y * u + this.origin.y) * n, h = this.heights.get(`${Math.floor(tx)}/${Math.floor(ty)}`);
    // Landmarks are drawn on their own, so they aren't in the grid.
    for (const { at, m } of this.stands) {
      if (!m.solid || Math.abs(x - at[0]) > m.half || Math.abs(y - at[1]) > m.half) continue;
      const { cell, n: wide, high } = m.solid, z = high[Math.floor((y - at[1]) / cell + wide / 2) * wide + Math.floor((x - at[0]) / cell + wide / 2)];
      if (z) return z;
    }
    return h ? h[Math.floor((ty % 1) * SQUARES) * SQUARES + Math.floor((tx % 1) * SQUARES)] * 2 : 0;
  }
  /** Whether somewhere, in metres from the middle, is inside a building. */
  isWall(x: number, y: number): boolean {
    for (const { at, m } of this.stands) {
      if (!m.solid || Math.abs(x - at[0]) > m.half || Math.abs(y - at[1]) > m.half) continue;
      const { cell, n: wide, high } = m.solid;
      if (high[Math.floor((y - at[1]) / cell + wide / 2) * wide + Math.floor((x - at[0]) / cell + wide / 2)]) return true;
    }
    if (this.sheltered.size && this.sheltered.has(Math.floor(x) * 200_000 + Math.floor(y))) return true;
    const tx = Math.floor(((x * this.unit + this.origin.x) * 2 ** Z)), ty = Math.floor(((y * this.unit + this.origin.y) * 2 ** Z)), plan = this.plans.get(`${tx}/${ty}`);
    if (!plan) return false;
    const k = WALLS / this.across, n = Math.min(WALLS - 1, Math.max(0, Math.floor((y - plan.corner[1]) * k))) * WALLS + Math.min(WALLS - 1, Math.max(0, Math.floor((x - plan.corner[0]) * k)));
    return (plan.walls[n >> 3] & (1 << (n & 7))) !== 0;
  }
  /** The nearest place that isn't inside anything. */
  outside(p: LatLng): LatLng { const [x, y] = this.local(p), q = nearestOpen((a, b) => this.isWall(a, b), x, y); return q && (q.x !== x || q.y !== y) ? this.place(q.x, q.y) : p; }
  /** The middle of the nearest street, or a proper road if there's one not much further. */
  street(p: LatLng): LatLng {
    const [x, y] = this.local(p);
    let best = p, least = 120;
    for (const { wide, line } of this.roads(x, y, 110)) for (let i = 2; i < line.length; i += 2) {
      const [ax, ay, dx, dy] = [line[i - 2], line[i - 1], line[i] - line[i - 2], line[i + 1] - line[i - 1]], t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), u = ax + dx * t, v = ay + dy * t, cost = Math.hypot(u - x, v - y) + (wide < 9 ? 22 : 0);
      if (cost < least && !this.isWall(u, v)) { least = cost; best = this.place(u, v); }
    }
    return best === p ? this.outside(p) : best;
  }
  private around(x: number, y: number, reach: number) { const { across } = this; return [...this.plans.values()].filter(({ corner: [a, b] }) => a < x + reach && a + across > x - reach && b < y + reach && b + across > y - reach); }
  /** How many of the tiles round somewhere have come. */
  ready(x: number, y: number, reach: number): number { return this.around(x, y, reach).length; }
  grounds(x: number, y: number, reach: number) { return this.around(x, y, reach).map(({ corner, water, grass }) => ({ corner, water, grass })); }
  private lines(x: number, y: number, reach: number) { return this.around(x, y, reach).flatMap((t) => t.roads.filter(({ box: [a, b, c, d] }) => a < x + reach && c > x - reach && b < y + reach && d > y - reach)); }
  roads(x: number, y: number, reach: number) { return this.lines(x, y, reach).filter((r) => !r.name); }
  names(x: number, y: number, reach: number): { wide: number; name: string; line: Float32Array }[] { return this.lines(x, y, reach).flatMap(({ wide, name, line }) => (name ? [{ wide, name, line }] : [])); }
  /** Back from metres to a place. */
  place(x: number, y: number): LatLng { const u = x * this.unit + this.origin.x, v = y * this.unit + this.origin.y; return { lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * v))) * 180) / Math.PI, lng: u * 360 - 180 }; }
  tall(p: LatLng): number { return this.heightAt(...this.local(p)); }
  /** How many metres of building are between a camera pointing at one place, and somewhere this far off the ground. */
  hidden(centre: LatLng, camera: { away: number; pitch: number; bearing: number }, p: LatLng = centre, up = 1.5): number {
    const [cx, cy] = this.local(centre), [x, y] = this.local(p), tilt = (camera.pitch * Math.PI) / 180, turn = (camera.bearing * Math.PI) / 180, back = Math.sin(tilt) * camera.away, high = Math.cos(tilt) * camera.away, step = 2.5;
    const dx = cx - Math.sin(turn) * back - x, dy = cy + Math.cos(turn) * back - y, flat = Math.hypot(dx, dy);
    let walls = 0;
    for (let d = 1; d < flat; d += step) { const z = up + ((high - up) * d) / flat; if (z > 320) break; if (this.heightAt(x + (dx * d) / flat, y + (dy * d) / flat) > z - (d < 12 ? 1.5 : 0)) walls += step; }
    return walls;
  }

  /** Roughly where the sun is on a screen this big, and how strongly it throws rays, or null if it's behind the camera or too high. */
  sunOnScreen(w: number, h: number): { x: number; y: number; strength: number } | null {
    if (this.sun.height < -1 || this.sun.height > 32) return null;
    const off = ((this.sun.bearing - this.map.getBearing() + 540) % 360) - 180;
    if (Math.abs(off) > 75) return null;
    const up = this.sun.height + 90 - this.map.getPitch();
    return { x: w / 2 + Math.tan((off * Math.PI) / 180) * 1.5 * h, y: h / 2 - Math.tan((Math.min(80, up) * Math.PI) / 180) * 1.5 * h * 0.5, strength: (1 - Math.abs(off) / 75) * Math.min(1, this.map.getPitch() / 70) * (1 - Math.max(0, this.sun.height) / 32) };
  }

  private use(which: Program) {
    const { gl } = this;
    gl.useProgram(which.p);
    const at = (name: string) => { let u = which.at.get(name); if (u === undefined) which.at.set(name, (u = gl.getUniformLocation(which.p, name))); return u; };
    return {
      at, again: () => gl.useProgram(which.p),
      f: (name: string, v: number) => gl.uniform1f(at(name), v), v2: (name: string, v: readonly number[]) => gl.uniform2f(at(name), v[0], v[1]), v3: (name: string, v: readonly number[]) => gl.uniform3f(at(name), v[0], v[1], v[2]),
      v4: (name: string, v: readonly number[]) => gl.uniform4f(at(name), v[0], v[1], v[2], v[3]), list4: (name: string, v: number[]) => gl.uniform4fv(at(name), v), list3: (name: string, v: number[]) => gl.uniform3fv(at(name), v), m: (name: string, v: Float32Array) => gl.uniformMatrix4fv(at(name), false, v),
    };
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const { gl, map, programs } = this;
    if (this.broken || !programs) return;
    // Everything is measured from the middle of the film, because the world is too big for a phone's numbers.
    const M = args.defaultProjectionData.mainMatrix as ArrayLike<number>, u = this.unit, o = this.origin, view = new Float32Array(16);
    for (let i = 0; i < 4; i++) { view[i] = M[i] * u; view[4 + i] = M[4 + i] * u; view[8 + i] = M[8 + i] * u; view[12 + i] = M[i] * o.x + M[4 + i] * o.y + M[12 + i]; }
    const mid = map.getCenter(), c = this.local(mid), pitch = (map.getPitch() * Math.PI) / 180, turn = (map.getBearing() * Math.PI) / 180;
    const away = (1.5 * map.getContainer().clientHeight * 78_271.517 * Math.cos((mid.lat * Math.PI) / 180)) / 2 ** map.getZoom();
    const eye: V3 = [c[0] - Math.sin(turn) * Math.sin(pitch) * away, c[1] + Math.cos(turn) * Math.sin(pitch) * away, Math.cos(pitch) * away];
    this.seen_ = { view, w: map.getContainer().clientWidth, h: map.getContainer().clientHeight };
    // Zoomed right out, the map says it better.
    if (this.flatness >= 1) return;
    const middle = view[3] * c[0] + view[7] * c[1] + view[15], range = [middle * 0.08, middle * 14];
    const reach = Math.min(5_200, 1_100 + away * 2.4), size = this.across;
    this.frame++; this.drawn = 0;
    /** Whether any of a tile could be on screen. Every corner being off the same side means it can't be. */
    const inView = ([x, y]: [number, number], down = false, wide = size) => {
      const off = [0, 0, 0, 0, 0];
      for (let i = 0; i < 8; i++) {
        const px = x + (i & 1 ? wide : 0), py = y + (i & 2 ? wide : 0), pz = i & 4 ? (down ? -310 : 310) : 0;
        const [cx, cy, , cw] = [0, 1, 2, 3].map((k) => view[k] * px + view[4 + k] * py + view[8 + k] * pz + view[12 + k]);
        if (cx < -cw) off[0]++; if (cx > cw) off[1]++; if (cy < -cw) off[2]++; if (cy > cw) off[3]++; if (cw <= 0) off[4]++;
      }
      return !off.includes(8);
    };
    const seen = this.near({ lat: mid.lat, lng: mid.lng }, reach).flatMap(({ key, x, y, far }) => {
      const t = this.tiles.get(key);
      if (t === undefined && !this.coming.has(key) && far < FETCH_M) this.coming.set(key, this.load(key, x, y));
      if (!t || !inView(t.corner)) return [];
      t.used = this.frame;
      return [t];
    });

    // By night the moon does the sun's job.
    const day = this.sun.height > -0.8, height = ((day ? Math.max(this.sun.height, 3) : 42) * Math.PI) / 180, way = ((day ? this.sun.bearing : 140) * Math.PI) / 180;
    const sun: V3 = [Math.sin(way) * Math.cos(height), -Math.cos(way) * Math.cos(height), Math.sin(height)];
    const { zenith, horizon, sun: glare, night } = this.light, lit = [...this.places].sort((a, b) => b.power - a.power), four = (list: (LatLng & { cut: number })[]) => [0, 1, 2, 3].flatMap((i) => (list[i] ? [...this.local(list[i]), list[i].cut, 0] : [0, 0, 0, 0]));
    const common = (p: Program, flat = false) => {
      const s = this.use(p);
      s.m('uView', view); s.v2('uRange', range); s.f('uGrow', this.grow * (1 - this.flatness)); s.f('uTime', this.time); s.f('uFlip', 1); s.v3('uShadow', [0, 0, 0]); s.v4('uTurn', [1, 0, 1, 0]);
      s.v3('uEye', eye); s.f('uGap', Math.min(20, Math.max(7, away * 0.06)));
      if (flat) return s;
      s.v3('uSun', sun); s.v3('uSunColour', glare); s.v3('uZenith', zenith); s.v3('uHorizon', horizon); s.v3('uGroundLight', blend(horizon.map((v) => v * 0.28) as V3, [0.05, 0.045, 0.05], night));
      s.v3('uZone', this.wall ? [...this.local(this.wall), this.wall.r] : [0, 0, 0]); s.f('uRed', this.red); s.f('uNight', night); s.f('uHaze', mix(0.00009, 0.00016, night)); s.f('uLit', 1); s.f('uMirror', 0);
      const at: number[] = [], colours: number[] = [];
      for (let i = 0; i < 6; i++) { const l = lit[i]; at.push(...(l ? [...this.local(l), l.r, l.power] : [0, 0, 1, 0])); colours.push(...(l?.colour ?? [0, 0, 0])); }
      s.list4('uPlace[0]', at); s.list3('uPlaceColour[0]', colours);
      return s;
    };
    type Set = ReturnType<typeof common>;
    const stands = this.stands.filter(({ at, m }) => Math.hypot(at[0] - c[0], at[1] - c[1]) < reach + m.half && inView([at[0] - m.half, at[1] - m.half], false, m.half * 2));
    const statues = (s: Set) => { for (const { at, vao, n } of stands) { s.v2('uShift', at); this.drawn += n / 3; gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, 0); } };
    const stood = away > 1_400 ? [] : [...this.stood.values()].flatMap((list) => list.filter((k) => Math.hypot(k.x - c[0], k.y - c[1]) < 480 && view[3] * k.x + view[7] * k.y + view[15] > 0)), ground = (k: Stood) => roadAt(this.place(k.x, k.y));
    /** Bus stops and buses, without the glass if it's for shadows. */
    const transport = (s: Set, shadows = false) => {
      if (!stood.length && !this.buses.length) return;
      gl.bindVertexArray(this.parts.vao);
      const part = (name: Part) => { const at = this.parts.where.get(name); if (at) { this.drawn += at[1] / 3; gl.drawElements(gl.TRIANGLES, at[1], gl.UNSIGNED_INT, at[0] * 4); } };
      const turn = (x: number, y: number, way: readonly [number, number], big: number, up: number) => { s.v2('uShift', [x, y]); s.v4('uTurn', [way[0], way[1], big * FINE, up]); };
      const plain = s, put = this.cards; put.length = shadows ? put.length : 0;
      /** Something with writing on, this far from the middle of whatever it's on, for anyone looking along the road or back along it. */
      const card = (key: string, make: () => HTMLCanvasElement, x: number, y: number, way: [number, number], big: number, [out, side, up]: [number, number, number], size: [number, number], back: boolean) => { const [u, v] = way; put.push({ key, make, at: [x + (out * u - side * v) * big, y + (out * v + side * u) * big], way: back ? [-u, -v] : way, big, up: ground_ + up * big, size }); };
      let ground_ = 0;
      for (const k of stood) {
        const far = Math.hypot(k.x - c[0], k.y - c[1]), { letter } = k.stop;
        if (shadows && far > 260) continue;
        ground_ = ground(k); turn(k.x, k.y, k.way, BUS_SCALE, ground_);
        part('post'); if (letter) part('disc'); if (!shadows && k.edge !== null) { const [x, y] = beside(k, 0, k.edge); turn(x, y, k.way, BUS_SCALE, ground_); part('bay'); turn(k.x, k.y, k.way, BUS_SCALE, ground_); }
        if (k.shelter) { part('shelter'); if (!shadows) part('glass'); }
        if (!shadows && far < 130 && away < 420) for (const back of [false, true]) {
          const out = back ? 0.034 : -0.034;
          card(`stop ${k.stop.lat} ${k.stop.lng}`, () => stopArt(k.stop), k.x, k.y, k.way, BUS_SCALE, [out, SIGN.side, SIGN.up], [SIGN.wide, SIGN.high], back);
          if (letter) card(`disc ${letter}`, () => discArt(letter), k.x, k.y, k.way, BUS_SCALE, [out * 1.2, 0, SIGN.top], [SIGN.disc * 0.66, SIGN.disc * 0.66], back);
        }
      }
      for (const b of this.buses) {
        const big = b.big * BUS_SCALE, { front, back } = BLINDS;
        ground_ = b.ground; turn(b.x, b.y, b.way, big, ground_); part('bus');
        if (shadows) continue;
        card(`front ${b.route} ${b.sign}`, () => frontArt(b.route, b.sign), b.x, b.y, b.way, big, [front.out, 0, front.up], [front.wide, front.high], true);
        card(`back ${b.route}`, () => backArt(b.route), b.x, b.y, b.way, big, [back.out - 0.03, back.side, back.up], [back.wide, back.high], false);
      }
      if (!shadows && put.length) this.write(common(this.programs!.card), plain);
      s.v4('uTurn', [1, 0, 1, 0]);
    };
    const walls = (s: Set, ts: Tile[]) => { for (const t of ts) { s.v2('uShift', t.corner); this.drawn += t.faces / 3; gl.bindVertexArray(t.vao); gl.drawElements(gl.TRIANGLES, t.faces, gl.UNSIGNED_INT, 0); } };
    const water = (s: Set, ts: Tile[]) => { for (const t of ts) { s.v2('uShift', t.corner); gl.bindVertexArray(t.wet); gl.drawArrays(gl.TRIANGLES, 0, t.drops); } };
    const woods = (s: Set) => { for (const t of seen) if (t.wood) { s.v2('uShift', t.corner); gl.bindVertexArray(t.wood); gl.drawElementsInstanced(gl.TRIANGLES, this.ball.n, gl.UNSIGNED_SHORT, 0, t.trees); } };

    gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.depthMask(true); gl.depthRange(0, 1); gl.clearDepth(1); gl.clearStencil(0); gl.stencilMask(255);
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.STENCIL_TEST); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // Shadows, each spot darkened once however many buildings are in the way.
    // From high up they'd only be specks.
    if (this.detail > 0 && away < 5_000 && this.flatness < 0.5) {
      const long = Math.min(6, 1 / Math.tan(height)), slide: V3 = [(sun[0] / Math.cos(height)) * long, (sun[1] / Math.cos(height)) * long, 1], tint = [...blend([0.06, 0.085, 0.16], [0, 0.01, 0.04], night), mix(0.56, 0.4, night)];
      gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
      const s = common(programs.shadow, true); s.v3('uShadow', slide); s.v4('uTint', tint); walls(s, seen.slice(0, 9)); statues(s); transport(s, true);
      if (this.detail > 1) { const q = common(programs.treeShadow, true); q.v3('uShadow', slide); q.v4('uTint', tint); woods(q); }
      gl.clear(gl.STENCIL_BUFFER_BIT);
    }
    const wet = seen.filter((t) => t.wet);
    if (wet.length) {
      // The river is a mirror: mark where it is, draw the city upside down inside it, then lay ripples on top.
      gl.stencilFunc(gl.ALWAYS, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      let w = common(programs.water); w.f('uOver', 0); water(w, wet);
      if (this.detail > 1) {
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.stencilFunc(gl.EQUAL, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
        const s = common(programs.building); s.f('uFlip', -1); s.f('uMirror', 1); s.list4('uWho[0]', four([]));
        statues(s);
        walls(s, seen.filter((t) => wet.some((v) => Math.hypot(v.corner[0] - t.corner[0], v.corner[1] - t.corner[1]) < size * 1.1)).slice(0, 5));
        gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.DEPTH_TEST);
      }
      w = common(programs.water); w.f('uOver', 1); water(w, wet);
    }
    gl.disable(gl.STENCIL_TEST); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
    const solid = common(programs.building);
    solid.list4('uWho[0]', four(this.cuts)); walls(solid, seen); if (!this.under) solid.list4('uWho[0]', four([])); statues(solid); solid.list4('uWho[0]', four([])); transport(solid);
    if (this.detail > 0) { const q = common(programs.tree); q.list4('uWho[0]', four(this.watched.map((p) => ({ ...p, cut: this.prune })))); woods(q); }
    this.folk(common, sun, height, turn, pitch);
    this.signs(lit, common);

    // Leave things as the map expects, so names still go on top.
    gl.bindVertexArray(null); gl.disable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Where somewhere this many metres up is on the screen, or null if it's behind the camera. */
  project(p: LatLng, up: number): { x: number; y: number } | null {
    if (!this.seen_) return null;
    const { view: v, w, h } = this.seen_, [x, y] = this.local(p), at = (k: number) => v[k] * x + v[4 + k] * y + v[8 + k] * up + v[12 + k], d = at(3);
    return d <= 0 ? null : { x: ((at(0) / d + 1) / 2) * w, y: ((1 - at(1) / d) / 2) * h };
  }

  /** The people, whatever's standing round them, and anything flying about. */
  private folk(common: (p: Program) => ReturnType<City['use']>, sun: V3, height: number, turn: number, pitch: number) {
    const { gl } = this, night = this.light.night;
    if (this.people.length || this.posts.length) {
      const s = common(this.programs!.figure), long = Math.min(4, 1 / Math.tan(height)), slide: V3 = [(sun[0] / Math.cos(height)) * long, (sun[1] / Math.cos(height)) * long, 1];
      gl.bindVertexArray(this.body.vao);
      const poses = this.people.map(limbs), pixel = (78_271.517 * Math.cos((this.map.getCenter().lat * Math.PI) / 180)) / 2 ** this.map.getZoom();
      const shape = (f: Figure, k: number) => { s.v4('uWhere', [...this.local(f), f.ground, f.lift * (f.high / 2.8)]); s.f('uTall', f.high); s.v4('uPose', [((f.facing * Math.PI) / 180) + f.spin, f.roll, f.tip, f.squash]); s.list4('uFrom[0]', poses[k].from); s.list3('uTo[0]', poses[k].to); gl.drawElements(gl.TRIANGLES, this.body.n, gl.UNSIGNED_SHORT, 0); };
      const ink = (f: Figure): V3 => (f.chaser ? [0.106, 0.247, 0.627] : [0.9, 0.29, 0.04]);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); s.f('uRim', 0);
      // Shadows, then a faint shape through any wall that's in the way, then the people themselves with a thin white line round them, like the dots.
      gl.depthMask(false); s.v3('uShadow', slide); s.f('uKind', 9);
      this.people.forEach((f, k) => { s.v4('uInk', [0, 0, 0, 0.16 * f.solid]); shape(f, k); });
      s.v3('uShadow', [0, 0, 0]); gl.depthFunc(gl.GREATER);
      this.people.forEach((f, k) => { s.v4('uInk', [...ink(f).map((v) => v * 0.3 * f.solid), 0.3 * f.solid]); shape(f, k); });
      gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      this.people.forEach((f, k) => {
        s.f('uKind', 1); s.f('uRim', 1.7 * pixel); s.v4('uInk', [1, 1, 1, f.solid]); shape(f, k);
        s.f('uKind', 0); s.f('uRim', 0); s.v4('uInk', [...ink(f), f.solid]); shape(f, k);
      });
      const dressed = this.people.flatMap((f, k) => [...(f.hat ? [{ f, k, what: f.hat.hat, ink: f.hat.ink }] : []), ...(f.phone && (f.hold ?? 0) > 0.5 ? [{ f, k, what: 'phone' as const, ink: '#10162b' }] : [])]);
      if (dressed.length) {
        const q = common(this.programs!.prop);
        gl.bindVertexArray(this.things.vao);
        const wear = ({ f, k, what, ink }: (typeof dressed)[number]) => {
          const [first, count] = this.things.where.get(what)!, [x, y, z] = poses[k].from, n = parseInt(ink.slice(1), 16);
          q.v4('uWhere', [...this.local(f), f.ground, f.lift * (f.high / 2.8)]); q.f('uTall', f.high); q.v4('uPose', [((f.facing * Math.PI) / 180) + f.spin, f.roll, f.tip, f.squash]);
          q.v4('uOn', what === 'phone' ? [0, 0.235, 0.9, 0] : [x, y, z, (f.droop ?? 0) * 0.75]); q.v3('uTint', [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map((v) => v ** 2.2)); q.f('uSolid', f.solid);
          gl.drawArrays(gl.TRIANGLES, first, count);
        };
        q.v3('uShadow', slide); q.f('uRim', 0); q.f('uKind', 9); gl.depthMask(false); dressed.forEach(wear); gl.depthMask(true); q.v3('uShadow', [0, 0, 0]);
        q.f('uKind', 1); q.f('uRim', 1.7 * pixel); dressed.forEach(wear);
        q.f('uKind', 0); q.f('uRim', 0); dressed.forEach(wear);
        gl.useProgram(this.programs!.figure.p); gl.bindVertexArray(this.body.vao);
      }
      // A post is one part, standing up.
      const post: number[] = [], top: number[] = [];
      for (let k = 0; k < PARTS; k++) { post.push(0, 0, 0, 0.07); top.push(0, 0, 0.93); }
      if (this.posts.length) { s.f('uKind', 2); s.list4('uFrom[0]', post); s.list3('uTo[0]', top); }
      for (const p of this.posts) { s.v4('uInk', [...p.ink, 1]); s.v4('uWhere', [...this.local(p), p.ground, 0]); s.f('uTall', p.high); s.v4('uPose', [0, 0, 0, 1]); gl.drawElements(gl.TRIANGLES, this.body.n / PARTS, gl.UNSIGNED_SHORT, 0); }
    }
    if (!this.bursts.length) return;
    const s = common(this.programs!.bits);
    gl.bindVertexArray(this.bits.vao); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    s.f('uNight', night); s.v3('uRight', [Math.cos(turn), Math.sin(turn), 0]); s.v3('uUp', [Math.sin(turn) * Math.cos(pitch), -Math.cos(turn) * Math.cos(pitch), Math.sin(pitch)]);
    for (const b of this.bursts) { s.v3('uWhere', [...this.local(b), b.ground]); s.f('uMode', b.mode); s.f('uAge', b.age); s.f('uBig', b.big); s.v3('uInk', b.ink); gl.drawArrays(gl.TRIANGLES, 0, this.bits.n); }
    gl.depthMask(true);
  }

  private signs(lit: Lit[], common: (p: Program) => ReturnType<City['use']>) {
    const { gl } = this, s = common(this.programs!.sign), zoom = this.map.getZoom(), close = zoom > 18 ? Math.max(0.17, 1 - (zoom - 18) * 0.36) : Math.max(1, Math.min(7, 2 ** (16.4 - zoom)));
    gl.bindVertexArray(this.grid.vao);
    const draw = (kind: number, l: Lit, ink: V3, r = l.r) => { s.f('uKind', kind); s.v4('uWhere', [...this.local(l), 0, r]); s.v3('uInk', ink); s.f('uStrength', l.power); s.f('uBig', close * 1.7); gl.drawArrays(gl.TRIANGLES, 0, this.grid.n); };
    for (const l of lit) if (l.flag) { draw(0, l, [0.8, 0.8, 0.8]); draw(1, l, l.flag); }
    // Light adds to what's behind it.
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    if (this.wall) draw(4, { ...this.wall, colour: [1, 0.12, 0.08], power: 1 }, [1, 0.12, 0.08]);
    for (const l of lit) { if (l.beam && l.power > 0.02) draw(2, l, l.colour, (l.narrow ?? 7) * close); if (l.dome && l.power > 0.02) draw(3, l, l.colour); }
    gl.depthMask(true);
  }
}
