/**
 * Works out where in Zones 1 and 2 would make a good last circle, from the streets in OpenStreetMap.
 * Run it from the Actions tab: Transport data, ground. `npx tsx tools/ground.ts pack` only scores it again.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Network } from '../src/transport';
import { packGround, STEP_M } from '../src/ground';

/** For each place: how much of a circle is near a street, how much of that joins up, and how many street corners there are. */
export interface Raw { south: number; west: number; dLat: number; dLng: number; across: number; down: number; cover: number[]; joined: number[]; corners: number[] }
const RAW = 'tools/ground-raw.json';
const RADIUS_M = 280, CELL_M = 20, NEAR_CELLS = 1;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
interface Way { id: number; nodes: number[]; geometry: { lat: number; lon: number }[]; tags: Record<string, string> }

async function ask(box: string): Promise<Way[]> {
  const kinds = '^(primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|footway|path|steps|cycleway|service|trunk|primary_link|secondary_link|tertiary_link)$';
  const query = `[out:json][timeout:180];way["highway"~"${kinds}"](${box});out body geom qt;`;
  for (let i = 0; i < 12; i++) {
    try {
      const res = await fetch(SERVERS[i % SERVERS.length], { method: 'POST', body: new URLSearchParams({ data: query }), headers: { 'User-Agent': 'cap-the-flag (github.com/agpie/cap-the-flag)' } });
      if (!res.ok) throw new Error(String(res.status));
      const got = (await res.json()) as { elements: Way[]; remark?: string };
      if (got.remark) throw new Error(got.remark);
      return got.elements;
    } catch (e) { console.log('retrying', box, String(e)); await pause(12_000 * (i + 1)); }
  }
  throw new Error(`gave up on ${box}`);
}
/** Somewhere anyone may walk, that isn't inside a building or only the pavement of a street already counted. */
const open = (t: Record<string, string>) => {
  const foot = t.foot ?? t.access;
  if (['private', 'no', 'customers', 'permit', 'delivery'].includes(foot ?? '') || t.indoor === 'yes' || t.area === 'yes') return false;
  if (['sidewalk', 'crossing', 'traffic_island'].includes(t.footway ?? '') || t.cycleway === 'crossing') return false;
  if (t.highway === 'service' && ['driveway', 'parking_aisle', 'drive-through', 'emergency_access'].includes(t.service ?? '')) return false;
  if (t.tunnel && t.tunnel !== 'no' && t.tunnel !== 'building_passage' && !['footway', 'pedestrian', 'steps', 'path'].includes(t.highway)) return false;
  return !(t.highway === 'trunk' && t.foot === undefined && t.motorroad === 'yes');
};

async function measure(): Promise<Raw> {
  const { edge } = new Network(JSON.parse(readFileSync('public/transport-2.json', 'utf8')));
  const lats = edge.map((p) => p.lat), lngs = edge.map((p) => p.lng);
  const south = Math.min(...lats), west = Math.min(...lngs), north = Math.max(...lats), east = Math.max(...lngs);
  const mLat = 111_195, mLng = mLat * Math.cos((((south + north) / 2) * Math.PI) / 180);
  const x = (lng: number) => (lng - west) * mLng, y = (lat: number) => (lat - south) * mLat;
  const ways = new Map<number, Way>();
  const tiles = [6, 8];
  for (let a = 0; a < tiles[0]; a++) for (let b = 0; b < tiles[1]; b++) {
    const at = (lo: number, hi: number, k: number, n: number) => lo + ((hi - lo) * k) / n;
    const box = [at(south, north, a, tiles[0]) - 0.0005, at(west, east, b, tiles[1]) - 0.0005, at(south, north, a + 1, tiles[0]) + 0.0005, at(west, east, b + 1, tiles[1]) + 0.0005].map((v) => v.toFixed(5)).join(',');
    for (const w of await ask(box)) if (open(w.tags) && w.nodes?.length === w.geometry?.length) ways.set(w.id, w);
    console.log(a, b, ways.size);
    await pause(3_000);
  }
  // Lay every street over small squares.
  const wide = Math.ceil(x(east) / CELL_M) + 1, tall = Math.ceil(y(north) / CELL_M) + 1;
  const lit = new Uint8Array(wide * tall), corner = new Uint8Array(wide * tall);
  const degree = new Map<number, number>(), place = new Map<number, [number, number]>();
  const pieces: { a: number; b: number; m: number; x: number; y: number }[] = [];
  const cell = (px: number, py: number) => { const i = Math.floor(px / CELL_M), j = Math.floor(py / CELL_M); return i >= 0 && j >= 0 && i < wide && j < tall ? j * wide + i : -1; };
  for (const w of ways.values()) for (let k = 0; k < w.nodes.length; k++) {
    const p: [number, number] = [x(w.geometry[k].lon), y(w.geometry[k].lat)];
    place.set(w.nodes[k], p);
    if (!k) continue;
    const q = place.get(w.nodes[k - 1])!, m = Math.hypot(p[0] - q[0], p[1] - q[1]);
    degree.set(w.nodes[k], (degree.get(w.nodes[k]) ?? 0) + 1);
    degree.set(w.nodes[k - 1], (degree.get(w.nodes[k - 1]) ?? 0) + 1);
    pieces.push({ a: w.nodes[k - 1], b: w.nodes[k], m, x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2 });
    for (let s = 0; s <= m; s += CELL_M / 2) { const c = cell(q[0] + ((p[0] - q[0]) * s) / (m || 1), q[1] + ((p[1] - q[1]) * s) / (m || 1)); if (c >= 0) lit[c] = 1; }
  }
  for (const [id, n] of degree) if (n >= 3) { const c = cell(...place.get(id)!); if (c >= 0) corner[c] = 1; }
  const near = new Uint8Array(lit.length);
  for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) if (lit[j * wide + i]) for (let v = -NEAR_CELLS; v <= NEAR_CELLS; v++) for (let u = -NEAR_CELLS; u <= NEAR_CELLS; u++) if (i + u >= 0 && i + u < wide && j + v >= 0 && j + v < tall) near[(j + v) * wide + i + u] = 1;
  // Pieces of street, by rough square, so each circle only looks at its own.
  const boxes = new Map<string, typeof pieces>();
  for (const p of pieces) { const k = `${Math.floor(p.x / 300)},${Math.floor(p.y / 300)}`; (boxes.get(k) ?? boxes.set(k, []).get(k)!).push(p); }
  const across = Math.ceil(x(east) / STEP_M) + 1, down = Math.ceil(y(north) / STEP_M) + 1;
  const raw: Raw = { south, west, dLat: STEP_M / mLat, dLng: STEP_M / mLng, across, down, cover: [], joined: [], corners: [] };
  const r = RADIUS_M / CELL_M;
  for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) {
    const cx = i * STEP_M, cy = j * STEP_M;
    let all = 0, good = 0, corners = 0;
    for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (u * u + v * v <= r * r) { all++; const c = cell(cx + u * CELL_M, cy + v * CELL_M); if (c >= 0) { good += near[c]; corners += corner[c]; } }
    const root = new Map<number, number>(), size = new Map<number, number>();
    const find = (n: number): number => { let t = n; while ((root.get(t) ?? t) !== t) t = root.get(t)!; root.set(n, t); return t; };
    let total = 0;
    const mine: typeof pieces = [];
    for (let bx = Math.floor((cx - RADIUS_M) / 300); bx <= Math.floor((cx + RADIUS_M) / 300); bx++) for (let by = Math.floor((cy - RADIUS_M) / 300); by <= Math.floor((cy + RADIUS_M) / 300); by++)
      for (const p of boxes.get(`${bx},${by}`) ?? []) if (Math.hypot(p.x - cx, p.y - cy) <= RADIUS_M) { mine.push(p); root.set(find(p.a), find(p.b)); total += p.m; }
    for (const p of mine) { const t = find(p.a); size.set(t, (size.get(t) ?? 0) + p.m); }
    raw.cover.push(Math.round((100 * good) / all));
    raw.joined.push(total ? Math.round((100 * Math.max(...size.values())) / total) : 0);
    raw.corners.push(corners);
  }
  return raw;
}
if (process.argv[2] !== 'pack') writeFileSync(RAW, `${JSON.stringify(await measure())}\n`);
const raw = JSON.parse(readFileSync(RAW, 'utf8')) as Raw;
writeFileSync('public/ground.json', `${JSON.stringify(packGround(raw))}\n`);
