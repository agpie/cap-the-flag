/** Keeps people out of buildings. Phones are often a few metres wrong, and rounding off a route cuts its corners, so wherever it goes through a wall it's sent round instead. Everything is in metres. */
export interface Spot { x: number; y: number; at: number }
export type Wall = (x: number, y: number) => boolean;

/** How far from a wall people like to be, and how far round it's worth sending them. */
const ROOM = 0.9, FAR = 50;
const near = (wall: Wall, x: number, y: number) => wall(x, y) || wall(x + ROOM, y) || wall(x - ROOM, y) || wall(x, y + ROOM) || wall(x, y - ROOM);

/** The closest open spot, or null if there isn't one nearby. */
export function nearestOpen(wall: Wall, x: number, y: number, most = FAR): { x: number; y: number } | null {
  if (!near(wall, x, y)) return { x, y };
  for (let r = 1; r <= most; r++) {
    const n = Math.max(8, Math.round(r * 4));
    for (let i = 0; i < n; i++) { const a = (i * 2 * Math.PI) / n, q = { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r }; if (!near(wall, q.x, q.y)) return q; }
  }
  return null;
}

/** The shortest way from one open spot to another without going through a wall, or null if it's too far round. */
export function wayRound(wall: Wall, a: { x: number; y: number }, b: { x: number; y: number }): { x: number; y: number }[] | null {
  const flat = Math.hypot(b.x - a.x, b.y - a.y), most = Math.max(90, flat * 2.6 + 50), pad = 55;
  if (flat > 220) return null;
  const x0 = Math.floor(Math.min(a.x, b.x) - pad), y0 = Math.floor(Math.min(a.y, b.y) - pad), w = Math.ceil(Math.abs(b.x - a.x) + pad * 2) + 2, h = Math.ceil(Math.abs(b.y - a.y) + pad * 2) + 2;
  const cost = new Float32Array(w * h).fill(Infinity), from = new Int32Array(w * h).fill(-1), shut = new Int8Array(w * h), cell = (p: { x: number; y: number }) => Math.floor(p.y - y0) * w + Math.floor(p.x - x0), start = cell(a), goal = cell(b), gx = goal % w, gy = Math.floor(goal / w);
  const blocked = (i: number) => { if (!shut[i]) shut[i] = near(wall, x0 + (i % w) + 0.5, y0 + Math.floor(i / w) + 0.5) ? 2 : 1; return shut[i] === 2 && i !== goal && i !== start; };
  const heap: [number, number][] = [[0, start]], push = (x: [number, number]) => { let i = heap.push(x) - 1; while (i) { const up = (i - 1) >> 1; if (heap[up][0] <= heap[i][0]) break; [heap[up], heap[i]] = [heap[i], heap[up]]; i = up; } };
  const pop = () => { const top = heap[0], end = heap.pop()!; if (heap.length) { heap[0] = end; for (let i = 0; ;) { const l = i * 2 + 1; let s = i; if (l < heap.length && heap[l][0] < heap[s][0]) s = l; if (l + 1 < heap.length && heap[l + 1][0] < heap[s][0]) s = l + 1; if (s === i) break; [heap[s], heap[i]] = [heap[i], heap[s]]; i = s; } } return top; };
  cost[start] = 0;
  while (heap.length) {
    const [, i] = pop();
    if (i === goal) break;
    const x = i % w, y = Math.floor(i / w);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || x + dx < 0 || y + dy < 0 || x + dx >= w || y + dy >= h) continue;
      const j = i + dy * w + dx;
      if (blocked(j) || (dx && dy && (blocked(i + dx) || blocked(i + dy * w)))) continue;
      const c = cost[i] + (dx && dy ? Math.SQRT2 : 1);
      if (c < cost[j] - 1e-4 && c <= most) { cost[j] = c; from[j] = i; push([c + Math.hypot(x + dx - gx, y + dy - gy), j]); }
    }
  }
  if (cost[goal] === Infinity) return null;
  const out = [b];
  for (let i = from[goal]; i !== start && i >= 0; i = from[i]) out.push({ x: x0 + (i % w) + 0.5, y: y0 + Math.floor(i / w) + 0.5 });
  return [...out, a].reverse();
}

/** Somewhere along a line, from 0 at its start to 1 at its end. */
function along(line: { x: number; y: number }[], parts: number[]): { x: number; y: number }[] {
  const far = [0];
  line.slice(1).forEach((p, i) => far.push(far[i] + Math.hypot(p.x - line[i].x, p.y - line[i].y)));
  let k = 0;
  return parts.map((t) => { const d = t * far.at(-1)!; while (k < line.length - 2 && far[k + 1] < d) k++; const long = far[k + 1] - far[k], p = long ? Math.min(1, Math.max(0, (d - far[k]) / long)) : 0; return { x: line[k].x + (line[k + 1].x - line[k].x) * p, y: line[k].y + (line[k + 1].y - line[k].y) * p }; });
}

/** Someone's route, a second at a time, with every part that goes through a building moved out into the street. */
export function keepOut(path: readonly Spot[], wall: Wall): Spot[] {
  const out = path.map((p) => ({ ...p }));
  // Halfway between two points counts too, or they could step through a corner.
  const bad = out.map((p, i) => near(wall, p.x, p.y) || (i > 0 && near(wall, (p.x + out[i - 1].x) / 2, (p.y + out[i - 1].y) / 2)));
  if (!bad.includes(true)) return out;
  for (let a = 0; a < out.length; a++) {
    if (!bad[a]) continue;
    let b = a;
    // Out for only a moment doesn't count as out.
    while (b + 1 < out.length && (bad[b + 1] || bad[b + 2])) b++;
    const ends = [a - 1, b + 1].map((i) => (i < 0 || i >= out.length ? null : out[i])), first = ends[0] ?? nearestOpen(wall, out[a].x, out[a].y), last = ends[1] ?? nearestOpen(wall, out[b].x, out[b].y);
    // Really indoors, such as in a big station.
    if (first && last) {
      const way = wayRound(wall, first, last);
      // Too far round, so wherever they were, they're put just outside it.
      if (!way) for (let i = a; i <= b; i++) Object.assign(out[i], nearestOpen(wall, out[i].x, out[i].y) ?? {});
      if (way) { const from = ends[0] ? 1 : 0, n = b - a + 1, steps = Math.max(1, n - 1 + from + (ends[1] ? 1 : 0)); along(way, Array.from({ length: n }, (_, i) => (i + from) / steps)).forEach((p, i) => Object.assign(out[a + i], p)); }
    }
    a = b;
  }
  // Take the corners off, as long as that doesn't put anyone back inside.
  for (let go = 0; go < 4; go++) for (let i = 1; i + 1 < out.length; i++) {
    const x = (out[i - 1].x + out[i].x * 2 + out[i + 1].x) / 4, y = (out[i - 1].y + out[i].y * 2 + out[i + 1].y) / 4;
    if (!near(wall, x, y) && !near(wall, (x + out[i - 1].x) / 2, (y + out[i - 1].y) / 2) && !near(wall, (x + out[i + 1].x) / 2, (y + out[i + 1].y) / 2)) { out[i].x = x; out[i].y = y; }
  }
  return out;
}
