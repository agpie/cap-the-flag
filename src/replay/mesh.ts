/** Turns a tile of the map into things that stand up: walls, roofs, water and trees. Distances are in metres from the tile's top left corner. */
import { VectorTile } from '@mapbox/vector-tile';
import earcut from 'earcut';
import { PbfReader } from 'pbf';

/**
 * Each corner of a wall or roof takes 20 bytes: where it is and how far along the wall, as four
 * small whole numbers, then how tall the building is and a number of its own, which way it faces,
 * and its colour. Lengths are in twentieths of a metre.
 */
export const STRIDE = 20, UNIT = 0.05;
export interface Mesh { corners: ArrayBuffer; count: number; faces: Uint32Array; water: Float32Array; trees: Float32Array; /** How tall things are across the tile, in squares this many to a side, in units of 2 metres. */ heights: Uint8Array; /** Where there's a wall or anything behind one, a bit for each square, WALLS to a side. */ walls: Uint8Array; /** Grass and parks, as triangles. */ grass: Float32Array; /** Streets, each with a kind, and a line as pairs of numbers. */ roads: { kind: string; name?: string; line: Float32Array }[] }

type Ring = { x: number; y: number }[];
const signed = (r: Ring) => r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p.x * q.y - q.x * p.y; }, 0);
/** Splits the rings of a shape into outlines, each with its holes. */
function shapes(rings: Ring[]): Ring[][] {
  const out: Ring[][] = [];
  let way = 0;
  for (const r of rings) {
    const a = signed(r);
    if (!a) continue;
    way ||= Math.sign(a);
    if (Math.sign(a) === way) out.push([r]); else out.at(-1)?.push(r);
  }
  return out;
}
/** The same number for the same place every time, from 0 to 1. */
export const hash = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43_758.5453; return s - Math.floor(s); };
const open = (r: Ring) => (r.length > 1 && r[0].x === r.at(-1)!.x && r[0].y === r.at(-1)!.y ? r.slice(0, -1) : r);
function rgb(v: unknown): [number, number, number] | null {
  const m = typeof v === 'string' && /^#([0-9a-f]{6})$/i.exec(v);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
function inside(p: { x: number; y: number }, shape: Ring[]): boolean {
  let hit = false;
  for (const r of shape) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i].y > p.y !== r[j].y > p.y && p.x < ((r[j].x - r[i].x) * (p.y - r[i].y)) / (r[j].y - r[i].y) + r[i].x) hit = !hit;
  return hit;
}

/** Squares along each side of a tile, for knowing what a building hides. */
export const SQUARES = 384;
/** Fills in the squares a shape covers. */
function raise(heights: Uint8Array, shape: Ring[], size: number, high: number) {
  const h = Math.min(255, Math.ceil(high / 2)), k = SQUARES / size, ys = shape[0].map((p) => p.y * k);
  for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < Math.min(SQUARES, Math.ceil(Math.max(...ys))); y++) {
    const at = (y + 0.5) / k, xs: number[] = [];
    for (const r of shape) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i].y > at !== r[j].y > at) xs.push((((r[j].x - r[i].x) * (at - r[i].y)) / (r[j].y - r[i].y) + r[i].x) * k);
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(0, Math.round(xs[i])); x < Math.min(SQUARES, Math.round(xs[i + 1])); x++) heights[y * SQUARES + x] = Math.max(heights[y * SQUARES + x], h);
  }
}

/** Finer squares, for keeping people out of buildings. They're about a metre across. */
export const WALLS = 1_536;
function fillIn(walls: Uint8Array, shape: Ring[], size: number) {
  const k = WALLS / size, ys = shape[0].map((p) => p.y * k);
  for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < Math.min(WALLS, Math.ceil(Math.max(...ys))); y++) {
    const at = (y + 0.5) / k, xs: number[] = [];
    for (const r of shape) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i].y > at !== r[j].y > at) xs.push((((r[j].x - r[i].x) * (at - r[i].y)) / (r[j].y - r[i].y) + r[i].x) * k);
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(0, Math.round(xs[i])); x < Math.min(WALLS, Math.round(xs[i + 1])); x++) { const n = y * WALLS + x; walls[n >> 3] |= 1 << (n & 7); }
  }
}

/** `across` is how wide the tile is, in metres. `plots` are strips of ground where something better is standing, as five numbers each: its two ends, and half its width. */
export function buildMesh(data: ArrayBuffer, across: number, plots: readonly number[] = [], mostTrees = 700): Mesh {
  const place = (x: number, y: number): [number, number] => [x * across, y * across];
  const tile = new VectorTile(new PbfReader(new Uint8Array(data)));
  const { building, water, landcover, park, transportation, transportation_name: names } = tile.layers;
  // Count first, so everything fits in one block of memory.
  const blocks: { shape: Ring[]; low: number; high: number; colour: [number, number, number] | null; small: boolean }[] = [];
  let corners = 0;
  const heights = new Uint8Array(SQUARES * SQUARES), walls = new Uint8Array((WALLS * WALLS) / 8);
  const taken = (ring: Ring, size: number) => {
    const xs = ring.map((p) => p.x), ys = ring.map((p) => p.y), [x, y] = place((Math.min(...xs) + Math.max(...xs)) / 2 / size, (Math.min(...ys) + Math.max(...ys)) / 2 / size);
    for (let i = 0; i < plots.length; i += 5) {
      const [ax, ay, bx, by, half] = plots.slice(i, i + 5), dx = bx - ax, dy = by - ay, t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
      if (t >= 0 && t <= 1 && Math.abs((x - ax) * dy - (y - ay) * dx) / Math.hypot(dx, dy) <= half) return true;
    }
    return false;
  };
  for (let i = 0; building && i < building.length; i++) {
    const f = building.feature(i), p = f.properties;
    if (p.hide_3d) continue;
    const high = Math.max(3, Number(p.render_height) || 8), low = Math.min(high - 1, Number(p.render_min_height) || 0);
    for (const shape of shapes(f.loadGeometry().map(open)).map((s) => s.filter((r) => r.length > 2))) {
      if (!shape.length || (plots.length && taken(shape[0], building.extent))) continue;
      // Low decks full of holes are mapped too roughly to trust, so they count as solid, and get opened up when someone's underneath.
      raise(heights, high < 6 ? shape.slice(0, 1) : shape, building.extent, high);
      // People can walk under anything that starts above their heads.
      if (low < 2.5) fillIn(walls, shape, building.extent);
      // Statues and kiosks are mapped as tiny buildings, which look odd with windows.
      const xs = shape[0].map((v) => v.x), ys = shape[0].map((v) => v.y), small = high < 20 && place(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / building.extent, 0)[0] < 9;
      blocks.push({ shape, low, high, colour: small ? [150, 146, 136] : rgb(p.colour), small });
      corners += shape.reduce((n, r) => n + r.length * 5, 0);
    }
  }
  const buffer = new ArrayBuffer(corners * STRIDE), i16 = new Int16Array(buffer), u16 = new Uint16Array(buffer), i8 = new Int8Array(buffer), u8 = new Uint8Array(buffer);
  const faces: number[] = [];
  let n = 0;
  const size = building?.extent ?? 4096;
  const put = (x: number, y: number, z: number, along: number, high: number, seed: number, nx: number, ny: number, nz: number, c: [number, number, number] | null, plain = false) => {
    const s = (n * STRIDE) / 2, b = n * STRIDE;
    i16[s] = Math.round(x / UNIT); i16[s + 1] = Math.round(y / UNIT); i16[s + 2] = Math.round(z / UNIT); i16[s + 3] = Math.round(along / UNIT);
    u16[s + 4] = Math.round(high / UNIT); u16[s + 5] = Math.floor(seed * 65_535);
    i8[b + 12] = nx * 127; i8[b + 13] = ny * 127; i8[b + 14] = nz * 127;
    if (c) { u8[b + 16] = c[0]; u8[b + 17] = c[1]; u8[b + 18] = c[2]; u8[b + 19] = plain ? 128 : 255; }
    return n++;
  };
  const edge = (v: number) => v <= 0 || v >= size;
  for (const [k, { shape, low, high, colour, small }] of blocks.entries()) {
    const seed = hash(Math.round(shape[0][0].x / 3) + k * 7, Math.round(shape[0][0].y / 3)), flip = signed(shape[0]) > 0 ? 1 : -1;
    const flat: number[] = [], holes: number[] = [], roof: number[] = [];
    for (const ring of shape) {
      if (flat.length) holes.push(flat.length / 2);
      const pts = ring.map((p) => place(p.x / size, p.y / size));
      let along = 0;
      ring.forEach((p, i) => {
        const j = (i + 1) % ring.length, a = pts[i], b = pts[j], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
        flat.push(a[0], a[1]);
        roof.push(put(a[0], a[1], high, 0, high, seed, 0, 0, 1, colour, small));
        // Where the map was cut into tiles isn't a wall.
        if (len > 0.05 && !((edge(p.x) && edge(ring[j].x) && p.x === ring[j].x) || (edge(p.y) && edge(ring[j].y) && p.y === ring[j].y))) {
          const nx = (dy / len) * flip, ny = (-dx / len) * flip;
          const w = [put(a[0], a[1], low, along, high, seed, nx, ny, 0, colour, small), put(b[0], b[1], low, along + len, high, seed, nx, ny, 0, colour, small), put(b[0], b[1], high, along + len, high, seed, nx, ny, 0, colour, small), put(a[0], a[1], high, along, high, seed, nx, ny, 0, colour, small)];
          faces.push(w[0], w[1], w[2], w[0], w[2], w[3]);
        }
        along = (along + len) % 1_500;
      });
    }
    for (const k of earcut(flat, holes)) faces.push(roof[k]);
  }

  const wet: number[] = [], grass: number[] = [];
  const spread = (out: number[], rings: Ring[], extent: number) => {
    for (const shape of shapes(rings.map(open))) {
      const pts = shape.flatMap((r) => r.map((p) => place(p.x / extent, p.y / extent)));
      const holes = shape.slice(1).map((_, k) => shape.slice(0, k + 1).reduce((s, r) => s + r.length, 0));
      for (const k of earcut(pts.flat(), holes)) out.push(pts[k][0], pts[k][1]);
    }
  };
  for (let i = 0; water && i < water.length; i++) { const f = water.feature(i); if (f.type === 3 && f.properties.brunnel !== 'tunnel') spread(wet, f.loadGeometry(), water.extent); }
  for (let i = 0; landcover && i < landcover.length; i++) { const f = landcover.feature(i); if (f.type === 3 && ['grass', 'wood'].includes(String(f.properties.class))) spread(grass, f.loadGeometry(), landcover.extent); }
  // Streets come once for their shape, and again in longer pieces for their names.
  const roads: Mesh['roads'] = [];
  for (const layer of [transportation, names]) for (let i = 0; layer && i < layer.length; i++) {
    const f = layer.feature(i), p = f.properties, kind = String(p.class), name = layer === names ? String(p['name:en'] ?? p.name ?? '') : undefined;
    if (f.type !== 2 || name === '' || p.brunnel === 'tunnel' || p.indoor || ['rail', 'transit', 'ferry', 'aerialway', 'raceway'].includes(kind) || p.subclass === 'steps') continue;
    for (const line of f.loadGeometry()) roads.push({ kind, ...(name ? { name } : {}), line: Float32Array.from(line.flatMap((q) => place(q.x / layer.extent, q.y / layer.extent))) });
  }

  // OpenStreetMap doesn't send its trees with these tiles, so parks get some of their own, in the same places every time.
  const trees: number[] = [];
  for (const layer of [landcover, park]) for (let i = 0; layer && i < layer.length && trees.length < mostTrees * 4; i++) {
    const f = layer.feature(i);
    if (f.type !== 3 || (layer === landcover && !['grass', 'wood'].includes(String(f.properties.class))) || (layer === park && !trees.length && f.properties.class === 'protected_area')) continue;
    if (layer === park) continue;
    for (const shape of shapes(f.loadGeometry().map(open))) {
      const xs = shape[0].map((p) => p.x), ys = shape[0].map((p) => p.y), step = f.properties.class === 'wood' ? 34 : 62;
      for (let x = Math.ceil(Math.max(0, Math.min(...xs)) / step) * step; x < Math.min(layer.extent, Math.max(...xs)); x += step) for (let y = Math.ceil(Math.max(0, Math.min(...ys)) / step) * step; y < Math.min(layer.extent, Math.max(...ys)); y += step) {
        const r = hash(x, y), p = { x: x + (hash(y, x) - 0.5) * step * 0.9, y: y + (r - 0.5) * step * 0.9 };
        if (r < 0.35 || trees.length >= mostTrees * 4 || !inside(p, shape)) continue;
        const [e, s] = place(p.x / layer.extent, p.y / layer.extent);
        trees.push(e, s, 7 + r * 9, hash(x + 7, y));
      }
    }
  }
  return { corners: buffer, count: n, faces: Uint32Array.from(faces), water: Float32Array.from(wet), trees: Float32Array.from(trees), heights, walls, grass: Float32Array.from(grass), roads };
}
