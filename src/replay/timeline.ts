/** Where the film is and where the camera looks, at every moment of it. Nothing here draws anything. */
import { distanceM, type LatLng } from '../geo';
import { sideAt, type Shot } from './cut';
import type { Circle, Replay } from './types';
import { whereAt } from './route';

export interface Camera { lat: number; lng: number; zoom: number; pitch: number; bearing: number }
/** One piece of film: a shot, or the quick trip from one to the next. */
export interface Piece { start: number; ms: number; shot: Shot | null; from: number; to: number }
/** How far through a shot its moment comes, if it isn't at the very start. */
const KEY_AT = 0.62;
/** How often the camera's path is worked out, and how far either side it's smoothed. */
const EVERY_MS = 100, SMOOTH = 8;
const SPIN = 4.5;

const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const ease = (p: number) => p * p * (3 - 2 * p);

export class Timeline {
  readonly pieces: Piece[] = [];
  readonly ms: number;
  private path: Camera[] = [];

  constructor(readonly r: Replay, readonly shots: readonly Shot[], private size: { w: number; h: number }, private calm = false) {
    let start = 0;
    shots.forEach((shot, i) => {
      const last = shots[i - 1];
      if (last) {
        const skip = Math.max(0, shot.from - last.to);
        const ms = Math.round(Math.min(2_400, 1_100 + (skip / 60_000) * 90));
        this.pieces.push({ start, ms, shot: null, from: last.to, to: Math.max(last.to, shot.from) });
        start += ms;
      }
      this.pieces.push({ start, ms: shot.ms, shot, from: shot.from, to: shot.to });
      start += shot.ms;
    });
    this.ms = start;
    this.frame(size);
  }

  /** Works out the camera again for a screen this size. */
  frame(size: { w: number; h: number }) {
    this.size = size;
    const raw = Array.from({ length: Math.ceil(this.ms / EVERY_MS) + 1 }, (_, i) => this.aim(i * EVERY_MS));
    // Cuts become glides, because each point is the average of those around it.
    const weights = Array.from({ length: SMOOTH * 2 + 1 }, (_, k) => Math.exp(-(((k - SMOOTH) / (SMOOTH / 2)) ** 2) / 2));
    this.path = raw.map((c, i) => {
      const sum = { lat: 0, lng: 0, zoom: 0, pitch: 0 }; let all = 0;
      weights.forEach((w, k) => { const x = raw[Math.min(raw.length - 1, Math.max(0, i + k - SMOOTH))]; all += w; sum.lat += x.lat * w; sum.lng += x.lng * w; sum.zoom += x.zoom * w; sum.pitch += x.pitch * w; });
      return { lat: sum.lat / all, lng: sum.lng / all, zoom: sum.zoom / all, pitch: sum.pitch / all, bearing: c.bearing };
    });
  }

  pieceAt(film: number): Piece {
    let p = this.pieces[0];
    for (const x of this.pieces) if (x.start <= film) p = x;
    return p;
  }
  /** When in the game this moment of the film is. It slows down towards the thing worth seeing. */
  gameAt(film: number): number {
    const x = this.pieceAt(film), p = Math.min(1, Math.max(0, (film - x.start) / x.ms));
    if (!x.shot) return mix(x.from, x.to, ease(p));
    const { from, key, to } = x.shot;
    if (key <= from) return mix(from, to, p);
    return p < KEY_AT ? mix(from, key, 1 - (1 - p / KEY_AT) ** 2) : mix(key, to, ((p - KEY_AT) / (1 - KEY_AT)) ** 1.5);
  }
  /** When in the film a shot's moment comes. */
  keyOf(x: Piece): number { return x.start + (x.shot && x.shot.key > x.shot.from ? x.ms * KEY_AT : 0); }

  cameraAt(film: number): Camera {
    const at = Math.min(this.path.length - 1, Math.max(0, film / EVERY_MS)), i = Math.floor(at), p = at - i;
    const a = this.path[i], b = this.path[Math.min(this.path.length - 1, i + 1)];
    return { lat: mix(a.lat, b.lat, p), lng: mix(a.lng, b.lng, p), zoom: mix(a.zoom, b.zoom, p), pitch: mix(a.pitch, b.pitch, p), bearing: mix(a.bearing, b.bearing, p) };
  }

  private aim(film: number): Camera {
    const x = this.pieceAt(film), p = Math.min(1, Math.max(0, (film - x.start) / x.ms));
    const bearing = this.calm ? 0 : -25 + (SPIN * film) / 1000;
    if (x.shot) return { ...this.fit(this.subjects(x.shot, this.gameAt(film)), x.shot.kind === 'zone' || x.shot.kind === 'endgame' ? 15 : 16.4), pitch: this.calm ? 40 : 58, bearing };
    const i = this.pieces.indexOf(x), a = this.pieces[i - 1].shot!, b = this.pieces[i + 1].shot!;
    const before = this.subjects(a, a.to), after = this.subjects(b, b.from);
    const from = this.fit(before, 16.4), to = this.fit(after, 16.4), both = this.fit([...before, ...after], 15);
    const q = ease(p), up = Math.sin(Math.PI * p);
    return { lat: mix(from.lat, to.lat, q), lng: mix(from.lng, to.lng, q), zoom: mix(mix(from.zoom, to.zoom, q), Math.min(both.zoom, from.zoom, to.zoom), up), pitch: this.calm ? 40 : mix(58, 38, up), bearing };
  }
  /** What has to be in the picture. */
  private subjects(shot: Shot, at: number): LatLng[] {
    const out: LatLng[] = shot.place ? [shot.place] : [];
    const who = shot.who.length ? shot.who : shot.kind === 'zone' || shot.kind === 'endgame' || shot.kind === 'start' || !out.length ? this.r.players.map((_, i) => i) : [];
    for (const i of who) { const p = whereAt(this.r.routes[i], at); if (p) out.push(p); }
    if (shot.kind === 'start') return out.filter((p) => distanceM(p, this.r.start) < 2_500);
    if (shot.kind === 'endgame') { const z = this.r.zones.at(-1); if (z) return [{ lat: z.lat, lng: z.lng }, ...around(z)]; }
    // One person miles from the rest would turn a close-up into a map of London.
    if (shot.place && out.length > 1) { const near = out.filter((p) => distanceM(p, shot.place!) < 2_000); return near.length ? near : [shot.place]; }
    const first = out[0];
    return first && shot.who.length ? out.filter((p) => distanceM(p, first) < 2_500) : out.length ? out : [this.r.start];
  }
  private fit(points: readonly LatLng[], most: number): { lat: number; lng: number; zoom: number } {
    const ps = points.length ? points : [this.r.start];
    const lats = ps.map((p) => p.lat), lngs = ps.map((p) => p.lng);
    const mid = { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 };
    const wide = 2 * Math.max(...ps.map((p) => distanceM(p, mid))) + 140;
    // Leave room round the edge for captions, and for the tilt.
    const perPixel = wide / (Math.min(this.size.w, this.size.h * 0.75) * 0.62);
    return { ...mid, zoom: Math.min(most, Math.max(10.5, Math.log2((78_271.517 * Math.cos((mid.lat * Math.PI) / 180)) / perPixel))) };
  }
}
const around = (z: Circle): LatLng[] => { const d = z.r / 111_195, k = d / Math.cos((z.lat * Math.PI) / 180); return [{ lat: z.lat + d, lng: z.lng }, { lat: z.lat - d, lng: z.lng }, { lat: z.lat, lng: z.lng + k }, { lat: z.lat, lng: z.lng - k }]; };

/** The zone at a moment, or null while it's the whole map. */
export function zoneOf(r: Replay, at: number): (Circle & { moving: boolean }) | null {
  const k = r.zones.filter((z) => z.begin <= at).length - 1;
  if (k < 0) return null;
  const z = r.zones[k], p = Math.min(1, (at - z.begin) / Math.max(1, z.end - z.begin));
  return { lat: mix(z.from.lat, z.lat, p), lng: mix(z.from.lng, z.lng, p), r: mix(z.from.r, z.r, p), moving: p < 1 };
}
export { sideAt };
