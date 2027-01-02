/** Where one person went, kept small enough to send to everyone in a single message. */
import { unzlibSync, zlibSync } from 'fflate';
import { distanceM, type LatLng } from '../geo';

/** `at` is when, in milliseconds. `gap` means nobody knows how they got here from the point before, such as underground. */
export interface Step extends LatLng { at: number; gap?: boolean }

const TO_E5 = 1e5;
/** Losing touch for this long, and turning up this far away, leaves a gap. */
const GAP_MS = 40_000, GAP_M = 150;
/** How far the kept points can be from where someone really was. */
const SLACK_M = 6;
const WORST_ACC_M = 60;

/** Collects points as they come. What it holds is plain numbers, so it can be saved as it is. */
export class RouteRecorder {
  /** Three numbers for each point: when, and where in hundred-thousandths of a degree. */
  constructor(public game: string, private points: number[] = []) {}
  add(p: LatLng & { at: number; acc?: number }): boolean {
    if ((p.acc ?? 0) > WORST_ACC_M) return false;
    const n = this.points.length, last = n ? this.at(n - 3) : null;
    if (last && (p.at <= last.at || p.at - last.at < 2_500 || (distanceM(last, p) < 4 && p.at - last.at < 30_000))) return false;
    this.points.push(Math.round(p.at), Math.round(p.lat * TO_E5), Math.round(p.lng * TO_E5));
    return true;
  }
  private at(i: number): Step { return { at: this.points[i], lat: this.points[i + 1] / TO_E5, lng: this.points[i + 2] / TO_E5 }; }
  toJSON(): { game: string; points: number[] } { return { game: this.game, points: this.points }; }
  get steps(): Step[] { return markGaps(Array.from({ length: Math.floor(this.points.length / 3) }, (_, i) => this.at(i * 3))); }
}

export function markGaps(steps: readonly Step[]): Step[] {
  return steps.map((s, i) => {
    const was = steps[i - 1];
    return was && s.at - was.at > GAP_MS && distanceM(was, s) > GAP_M ? { ...s, gap: true } : s;
  });
}

/** Drops every point that a straight line, walked at a steady speed, already goes through. */
export function thin(steps: readonly Step[], slackM = SLACK_M): Step[] {
  if (steps.length < 3) return [...steps];
  const keep = new Uint8Array(steps.length);
  keep[0] = keep[steps.length - 1] = 1;
  steps.forEach((s, i) => { if (s.gap) { keep[i] = 1; keep[i - 1] = 1; } });
  const fixed = [...keep.keys()].filter((i) => keep[i]);
  const todo = fixed.slice(1).map((b, i) => [fixed[i], b]);
  while (todo.length) {
    const [a, b] = todo.pop()!;
    const from = steps[a], to = steps[b];
    let worst = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const off = distanceM(steps[i], between(from, to, steps[i].at));
      if (off > worst) { worst = off; at = i; }
    }
    if (worst > slackM) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return steps.filter((_, i) => keep[i]);
}

const between = (a: Step, b: Step, at: number): LatLng => {
  const part = b.at === a.at ? 1 : Math.min(1, Math.max(0, (at - a.at) / (b.at - a.at)));
  return { lat: a.lat + (b.lat - a.lat) * part, lng: a.lng + (b.lng - a.lng) * part };
};
/** Where they were at a moment, or null if it isn't known at all. Before they set off and after they stop, it's where that was. */
export function whereAt(steps: readonly Step[], at: number): (LatLng & { gap: boolean; i: number }) | null {
  if (!steps.length) return null;
  let lo = 0, hi = steps.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (steps[mid].at <= at) lo = mid + 1; else hi = mid; }
  if (!lo) return { lat: steps[0].lat, lng: steps[0].lng, gap: false, i: 0 };
  if (lo === steps.length) return { lat: steps[lo - 1].lat, lng: steps[lo - 1].lng, gap: false, i: lo - 1 };
  return { ...between(steps[lo - 1], steps[lo], at), gap: !!steps[lo].gap, i: lo - 1 };
}
/**
 * Rounds off a route, so that someone glides along it instead of jerking from one point to the next. Phones only say
 * where they are every few seconds, and never exactly. Each spot becomes the average of wherever they were for a few
 * seconds either side, over about the same distance however fast they were going. Both ends, and both ends of every gap, stay put.
 */
export function smooth(steps: readonly Step[]): Step[] {
  const out: Step[] = [], EVERY = 2_000, FAR_M = 8;
  for (let a = 0; a < steps.length;) {
    let b = a + 1;
    while (b < steps.length && !steps[b].gap) b++;
    const run = steps.slice(a, b), n = Math.floor((run.at(-1)!.at - run[0].at) / EVERY);
    a = b;
    if (run.length < 3 || n < 4) { out.push(...run); continue; }
    const times = Array.from({ length: n + 1 }, (_, i) => run[0].at + i * EVERY);
    if (times[n] < run.at(-1)!.at) times.push(run.at(-1)!.at);
    let k = 0;
    const even = times.map((at) => { while (k < run.length - 2 && run[k + 1].at <= at) k++; return between(run[k], run[k + 1], at); }), last = even.length - 1;
    const round = times.map((at, i): Step => {
      const from = Math.max(0, i - 6), to = Math.min(last, i + 6), speed = distanceM(even[from], even[to]) / Math.max(1, (times[to] - times[from]) / 1_000);
      const wide = Math.min(6, Math.max(1.5, FAR_M / Math.max(0.5, speed))) / (EVERY / 1_000), reach = Math.min(i, last - i, Math.ceil(wide * 2.5));
      let lat = 0, lng = 0, all = 0;
      for (let j = i - reach; j <= i + reach; j++) { const w = Math.exp(-(((j - i) / wide) ** 2) / 2); lat += even[j].lat * w; lng += even[j].lng * w; all += w; }
      return { at, lat: lat / all, lng: lng / all };
    });
    const kept = thin(round, 0.4);
    out.push({ ...kept[0], ...(run[0].gap ? { gap: true } : {}) }, ...kept.slice(1));
  }
  return out;
}
/** Where to draw someone, and how solidly: they fade out as they go underground, and back in as they come up. Null if nobody could see them. */
export function seenAt(steps: readonly Step[], at: number): (LatLng & { solid: number }) | null {
  const p = whereAt(steps, at);
  if (!p) return null;
  if (!p.gap) return { lat: p.lat, lng: p.lng, solid: 1 };
  // A train can go through several stations in a row.
  let a = p.i, b = p.i + 1;
  while (a > 0 && steps[a].gap && steps[a - 1]) { if (!steps[a].gap) break; a--; }
  while (b + 1 < steps.length && steps[b + 1].gap) b++;
  const FADE = 7_000, down = 1 - (at - steps[a].at) / FADE, up = 1 - (steps[b].at - at) / FADE;
  return down > 0 && down >= up ? { lat: steps[a].lat, lng: steps[a].lng, solid: down } : up > 0 ? { lat: steps[b].lat, lng: steps[b].lng, solid: up } : null;
}
/** How far they walked or rode, in metres. Gaps count in a straight line. */
export const lengthM = (steps: readonly Step[]) => steps.reduce((m, s, i) => m + (i ? distanceM(steps[i - 1], s) : 0), 0);

// ---------- Packing ----------

const put = (out: number[], n: number) => { let v = n; while (v > 127) { out.push((v % 128) | 128); v = Math.floor(v / 128); } out.push(v); };
const zig = (n: number) => (n < 0 ? -2 * n - 1 : 2 * n);
const zag = (n: number) => (n % 2 ? -(n + 1) / 2 : n / 2);
const words = (b: Uint8Array) => btoa(Array.from(b, (c) => String.fromCharCode(c)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** The most one packed route can be. A whole day out is a few thousand letters. */
export const MAX_ROUTE = 45_000;
/** Each point as the change since the last one, then squeezed. Times are to the second. */
export function packRoute(steps: readonly Step[]): string {
  for (let slack = SLACK_M; ; slack *= 2) {
    const out: number[] = [], kept = thin(steps, slack);
    // The head start is before zero, so the first time can be negative.
    let at = kept.length ? Math.round(kept[0].at / 1000) : 0, lat = 0, lng = 0;
    if (kept.length) put(out, zig(at));
    for (const s of kept) {
      const now = [Math.round(s.at / 1000), Math.round(s.lat * TO_E5), Math.round(s.lng * TO_E5)];
      put(out, Math.max(0, now[0] - at) * 2 + (s.gap ? 1 : 0)); put(out, zig(now[1] - lat)); put(out, zig(now[2] - lng));
      at = Math.max(at, now[0]); lat = now[1]; lng = now[2];
    }
    const packed = words(zlibSync(Uint8Array.from(out), { level: 9 }));
    if (packed.length <= MAX_ROUTE) return packed;
  }
}
/** Throws if it isn't a route. */
export function unpackRoute(packed: string): Step[] {
  const b = unzlibSync(bytes(packed), { out: new Uint8Array(400_000) });
  const nums: number[] = [];
  for (let i = 0; i < b.length;) {
    let n = 0, by = 1;
    for (;;) { if (i >= b.length || by > 2 ** 42) throw new Error('not a route'); const c = b[i++]; n += (c & 127) * by; by *= 128; if (c < 128) break; }
    nums.push(n);
  }
  if (nums.length && nums.length % 3 !== 1) throw new Error('not a route');
  const steps: Step[] = [];
  let at = zag(nums[0] ?? 0), lat = 0, lng = 0;
  for (let i = 1; i < nums.length; i += 3) {
    at += Math.floor(nums[i] / 2); lat += zag(nums[i + 1]); lng += zag(nums[i + 2]);
    if (Math.abs(lat) > 90 * TO_E5 || Math.abs(lng) > 180 * TO_E5) throw new Error('not a route');
    steps.push({ at: at * 1000, lat: lat / TO_E5, lng: lng / TO_E5, ...(nums[i] % 2 && steps.length ? { gap: true } : {}) });
  }
  return steps;
}
