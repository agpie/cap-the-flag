/** Where the film is and where the camera looks, at every moment of it. Nothing here draws anything. */
import { bearingDeg, distanceM, travel, type LatLng } from '../geo';
import { sideAt, type Shot } from './cut';
import type { Circle, Replay } from './types';
import { whereAt } from './route';
import { diceOf } from './words';

export interface Camera { lat: number; lng: number; zoom: number; pitch: number; bearing: number }
/** One piece of film: a shot, or the quick trip from one to the next. */
export interface Piece { start: number; ms: number; shot: Shot | null; from: number; to: number; style: Style; /** Which way it turns, and where it starts from. */ way: number; turn: number }

/**
 * Ways to film something:
 * - orbit: turns slowly round everyone
 * - chase: low behind the first person, going where they go
 * - hunter: low behind the last person, looking at the first
 * - side: runs alongside
 * - drop: falls out of the sky, arriving at the moment itself
 * - pull: starts at street level and backs away
 * - top: straight down, like a board game
 * - tripod: stands still at the place, and waits for them to come
 * - sweep: flies over the rooftops towards it
 * - finale: comes down in a spiral, right round, and backs away at the end
 */
export type Style = 'orbit' | 'chase' | 'hunter' | 'side' | 'drop' | 'pull' | 'top' | 'tripod' | 'sweep' | 'finale';
const PEOPLE: readonly Style[] = ['chase', 'hunter', 'side'];
const STYLES: Partial<Record<Shot['kind'], readonly Style[]>> = {
  start: ['pull', 'top', 'sweep', 'orbit'], caught: ['hunter', 'chase', 'tripod', 'side', 'drop', 'orbit'], flag: ['tripod', 'drop', 'pull', 'sweep', 'orbit'], exits: ['top', 'sweep'],
  trap: ['drop', 'tripod', 'chase', 'top', 'sweep'], curse: ['hunter', 'drop', 'top', 'pull', 'side'], zone: ['top', 'sweep', 'orbit'], endgame: ['sweep', 'top', 'orbit'], meet: ['drop', 'tripod', 'side', 'orbit'],
  race: ['side', 'tripod', 'chase', 'top'], potato: ['pull', 'chase', 'orbit'], pass: ['tripod', 'side', 'drop', 'orbit'], showdown: ['sweep', 'pull', 'top'], found: ['side', 'drop', 'chase'], lost: ['pull', 'drop', 'top'],
  challenge: ['pull', 'tripod', 'sweep', 'orbit'], stray: ['drop', 'chase'], close: ['hunter', 'chase', 'side', 'top', 'tripod'], journey: ['side', 'chase', 'sweep'],
};
/** How far through a shot its moment comes, if it isn't at the very start. */
const KEY_AT = 0.62;
/** How often the camera's path is worked out, and how far either side it's smoothed. */
const EVERY_MS = 100, SMOOTH = 10;

const RAD = Math.PI / 180;
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (p: number) => p * p * (3 - 2 * p);
/** The short way round from one bearing to another. */
const turnTo = (from: number, to: number) => ((to - from + 540) % 360 + 360) % 360 - 180;

export class Timeline {
  readonly pieces: Piece[] = [];
  readonly ms: number;
  private path: Camera[] = [];

  constructor(readonly r: Replay, readonly shots: readonly Shot[], private size: { w: number; h: number }, private calm = false) {
    let start = 0;
    // Chosen from the game itself, so that it's the same on every phone, and different for every game.
    const roll = diceOf(r), used = new Map<Style, number>();
    let before: Style | null = null;
    shots.forEach((shot, i) => {
      const last = shots[i - 1];
      if (last) {
        const skip = Math.max(0, shot.from - last.to);
        const ms = Math.round(Math.min(2_400, 1_200 + (skip / 60_000) * 90));
        this.pieces.push({ start, ms, shot: null, from: last.to, to: Math.max(last.to, shot.from), style: 'orbit', way: roll() < 0.5 ? -1 : 1, turn: roll() * 360 });
        start += ms;
      }
      const won = i === shots.length - 1 && ['caught', 'escaped', 'survived'].includes(shot.kind);
      const style: Style = won ? 'finale' : [...(STYLES[shot.kind] ?? ['orbit'])].filter((s) => s !== before && this.suits(shot, s)).map((s) => ({ s, n: (used.get(s) ?? 0) * 1.5 + roll() * 2 })).sort((a, b) => a.n - b.n)[0]?.s ?? 'orbit';
      used.set(style, (used.get(style) ?? 0) + 1);
      before = style;
      this.pieces.push({ start, ms: shot.ms, shot, from: shot.from, to: shot.to, style, way: roll() < 0.5 ? -1 : 1, turn: roll() * 360 });
      start += shot.ms;
    });
    this.ms = start;
    this.frame(size);
  }
  /** Following someone only works if it's known where they went. */
  private suits(shot: Shot, style: Style): boolean {
    if (!PEOPLE.includes(style)) return true;
    const who = style === 'hunter' ? shot.who.at(-1) : shot.who[0];
    if (who === undefined || (style === 'hunter' && shot.who.length < 2)) return false;
    let far = 0, was: LatLng | null = null;
    for (let k = 0; k <= 10; k++) { const p = whereAt(this.r.routes[who], mix(shot.from, shot.to, k / 10)); if (!p || p.gap) return false; if (was) far += distanceM(was, p); was = p; }
    // And there's no point following someone who's standing still.
    return far > 25;
  }

  /** Somewhere in the middle of it all. */
  get middle(): LatLng { return this.r.start; }

  /** Works out the camera again for a screen this size. */
  frame(size: { w: number; h: number }) {
    this.size = size;
    const raw = Array.from({ length: Math.ceil(this.ms / EVERY_MS) + 1 }, (_, i) => this.aim(i * EVERY_MS));
    // Going from 350 to 10 degrees is a small turn, not nearly all the way round.
    raw.forEach((c, i) => { if (i) c.bearing = raw[i - 1].bearing + turnTo(raw[i - 1].bearing, c.bearing); });
    // Cuts become glides, because each point is the average of those around it.
    const weights = Array.from({ length: SMOOTH * 2 + 1 }, (_, k) => Math.exp(-(((k - SMOOTH) / (SMOOTH / 2)) ** 2) / 2)), all = weights.reduce((a, b) => a + b, 0);
    this.path = raw.map((_, i) => {
      const sum: Camera = { lat: 0, lng: 0, zoom: 0, pitch: 0, bearing: 0 };
      weights.forEach((w, k) => { const x = raw[Math.min(raw.length - 1, Math.max(0, i + k - SMOOTH))]; for (const key of ['lat', 'lng', 'zoom', 'pitch', 'bearing'] as const) sum[key] += (x[key] * w) / all; });
      return sum;
    });
  }

  pieceAt(film: number): Piece {
    let p = this.pieces[0];
    for (const x of this.pieces) if (x.start <= film) p = x;
    return p;
  }
  /** When in the game this moment of the film is. It slows down towards the thing worth seeing. */
  gameAt(film: number): number {
    const x = this.pieceAt(film), p = clamp((film - x.start) / x.ms);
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
    const x = this.pieceAt(film), p = clamp((film - x.start) / x.ms);
    if (x.shot) return this.point(x, p);
    const i = this.pieces.indexOf(x), a = this.point(this.pieces[i - 1], 1), b = this.point(this.pieces[i + 1], 0);
    // Far enough up to see where it's going, but never so high that the city is only a map.
    const far = this.fit([a, b], 15.2), both = { zoom: Math.max(far.zoom, 13.5) }, q = ease(p), up = Math.sin(Math.PI * p);
    return {
      lat: mix(a.lat, b.lat, q), lng: mix(a.lng, b.lng, q), zoom: mix(mix(a.zoom, b.zoom, q), Math.min(both.zoom, a.zoom, b.zoom), up),
      // Some trips look ahead to the skyline, and some look down at the map.
      pitch: this.calm ? 40 : mix(mix(a.pitch, b.pitch, q), x.turn < 180 ? 36 : 64, up), bearing: a.bearing + turnTo(a.bearing, b.bearing) * q,
    };
  }

  /** The camera for a shot, this far through it. */
  private point(x: Piece, p: number): Camera {
    const shot = x.shot!, film = x.start + p * x.ms, at = this.gameAt(film), secs = (film - x.start) / 1000, wide = ['zone', 'endgame', 'exits'].includes(shot.kind);
    const all = this.fit(this.subjects(shot, at), wide ? 15 : 16.5);
    if (this.calm) return { ...all, pitch: 40, bearing: 0 };
    const key = shot.key > shot.from ? KEY_AT : 0.5, near = clamp(p / key), after = clamp((p - key) / (1 - key)), { way, turn } = x;
    // A bigger screen shows more, so it can come closer.
    const tall = Math.log2(Math.min(this.size.h, this.size.w * 2) / 780), close = (z: number) => z + tall;
    const here = (i: number, when: number): LatLng => { const q = whereAt(this.r.routes[i], when); return q ? { lat: q.lat, lng: q.lng } : this.r.start; };
    const centre = (): LatLng => { const ps = this.subjects(shot, shot.key); return shot.place ?? (shot.who.length ? here(shot.who[0], shot.key) : this.fit(ps, 16)); };
    switch (x.style) {
      case 'chase': case 'side': case 'hunter': {
        const who = x.style === 'hunter' ? shot.who.at(-1)! : shot.who[0], on = here(who, at);
        let ahead = this.heading(who, at, shot);
        const quarry = x.style === 'hunter' ? here(shot.who[0], at) : null;
        if (quarry && distanceM(on, quarry) > 12) ahead += turnTo(ahead, bearingDeg(on, quarry)) * clamp(distanceM(on, quarry) / 40);
        const speed = distanceM(here(who, at - 4_000), here(who, at + 4_000)) / 8, rate = ((shot.key - shot.from) / (x.ms * KEY_AT)) * speed;
        // The faster the film goes by, the further back it has to be.
        const zoom = close(x.style === 'side' ? 16.9 : 17.25) - Math.min(1.1, Math.max(0, Math.log2(Math.max(1, rate) / 32)));
        const look = travel(on, ahead, x.style === 'side' ? 0 : 25);
        return { ...look, zoom: zoom + 0.35 * ease(near) - 0.5 * ease(after), pitch: x.style === 'side' ? 66 : 73 - 6 * after, bearing: x.style === 'side' ? ahead + way * (82 - 24 * p) : ahead + way * (10 * Math.sin(secs * 0.7)) + way * 38 * ease(after) };
      }
      case 'drop': return { ...all, zoom: mix(all.zoom - 2.1, all.zoom + 0.25, ease(near)) - 0.25 * after, pitch: mix(8, 64, ease(near)), bearing: turn + way * (70 * ease(near) + 22 * after) };
      case 'pull': { const q = ease(clamp(p * 1.15)), c = centre(); return { lat: mix(c.lat, all.lat, q), lng: mix(c.lng, all.lng, q), zoom: mix(close(17.5), Math.min(all.zoom, close(16.1)), q), pitch: mix(77, 48, q), bearing: turn + way * 40 * p }; }
      case 'top': return { ...all, zoom: all.zoom + 0.15 * p, pitch: 12, bearing: turn + way * 9 * p };
      case 'tripod': return { ...centre(), zoom: close(16.95) + 0.3 * ease(near), pitch: 70, bearing: turn + way * 20 * p };
      case 'sweep': { const c = wide ? all : centre(), back = mix(wide ? 1_500 : 520, 0, ease(near)), to = turn + way * 14 * p; return { ...travel(c, to + 180, back), zoom: wide ? all.zoom + 0.5 : close(16.6), pitch: mix(76, 62, ease(near)), bearing: to }; }
      case 'finale': { const c = centre(), q = ease(near), out = ease(after); return { ...c, zoom: mix(close(15.4), close(17.5), q) - 1.5 * out, pitch: mix(50, 76, q) - 22 * out, bearing: turn + way * (210 * clamp(p / key) ** 0.8 + 70 * after) }; }
      default: return { ...all, pitch: 60, bearing: turn + way * 9 * secs };
    }
  }
  /** Which way someone is going. If they've stopped, it's the way they were going before. */
  private heading(who: number, at: number, shot: Shot): number {
    const route = this.r.routes[who];
    for (const [back, on] of [[14, 14], [30, 30], [70, 5], [150, 0]]) {
      const a = whereAt(route, Math.max(shot.from - 60_000, at - back * 1000)), b = whereAt(route, at + on * 1000);
      if (a && b && !a.gap && !b.gap && distanceM(a, b) > 9) return bearingDeg(a, b);
    }
    return 0;
  }
  /** What has to be in the picture. */
  private subjects(shot: Shot, at: number): LatLng[] {
    const out: LatLng[] = shot.place ? [shot.place] : [];
    const who = shot.who.length ? shot.who : shot.kind === 'zone' || shot.kind === 'endgame' || shot.kind === 'start' || !out.length ? this.r.players.map((_, i) => i) : [];
    for (const i of who) { const p = whereAt(this.r.routes[i], at); if (p) out.push(p); }
    if (shot.kind === 'start') return out.filter((p) => distanceM(p, this.r.start) < 1_100);
    if (shot.kind === 'endgame') { const z = this.r.zones.at(-1); if (z) return [{ lat: z.lat, lng: z.lng }, ...around(z)]; }
    if (shot.kind === 'exits' && this.r.exits.length) return [...this.r.exits];
    // One person miles from the rest would turn a close-up into a map of London.
    if (shot.place && out.length > 1) { const near = out.filter((p) => distanceM(p, shot.place!) < 1_200); return near.length ? near : [shot.place]; }
    const first = out[0], reach = shot.kind === 'curse' ? 450 : 1_500;
    return first && shot.who.length ? out.filter((p) => distanceM(p, first) < reach) : out.length ? out : [this.r.start];
  }
  private fit(points: readonly LatLng[], most: number): { lat: number; lng: number; zoom: number } {
    const ps = points.length ? points : [this.r.start];
    const lats = ps.map((p) => p.lat), lngs = ps.map((p) => p.lng);
    const mid = { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 };
    const wide = 2 * Math.max(...ps.map((p) => distanceM(p, mid))) + 140;
    // Leave room round the edge for captions, and for the tilt.
    const perPixel = wide / (Math.min(this.size.w, this.size.h * 0.75) * 0.62);
    return { ...mid, zoom: Math.min(most, Math.max(10.5, Math.log2((78_271.517 * Math.cos(mid.lat * RAD)) / perPixel))) };
  }
}
const around = (z: Circle): LatLng[] => { const d = z.r / 111_195, k = d / Math.cos(z.lat * RAD); return [{ lat: z.lat + d, lng: z.lng }, { lat: z.lat - d, lng: z.lng }, { lat: z.lat, lng: z.lng + k }, { lat: z.lat, lng: z.lng - k }]; };

/** The zone at a moment, or null while it's the whole map. */
export function zoneOf(r: Replay, at: number): (Circle & { moving: boolean }) | null {
  const k = r.zones.filter((z) => z.begin <= at).length - 1;
  if (k < 0) return null;
  const z = r.zones[k], p = Math.min(1, (at - z.begin) / Math.max(1, z.end - z.begin));
  return { lat: mix(z.from.lat, z.lat, p), lng: mix(z.from.lng, z.lng, p), r: mix(z.from.r, z.r, p), moving: p < 1 };
}
export { sideAt };
