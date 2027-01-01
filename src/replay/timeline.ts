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
 * - tripod: stands still at the place, and waits for them to come
 * - sweep: flies over the rooftops towards it
 * - finale: comes down in a spiral, right round, and backs away at the end
 * - opening: dives from the whole map to everyone standing at the start, then rises as they scatter
 * - closing: watches the last circle from above, then dives into it
 * - map: the flat map, from straight above
 */
export type Style = 'orbit' | 'chase' | 'hunter' | 'side' | 'drop' | 'pull' | 'tripod' | 'sweep' | 'finale' | 'opening' | 'closing' | 'map';
const PEOPLE: readonly Style[] = ['chase', 'hunter', 'side'];
const STYLES: Partial<Record<Shot['kind'], readonly Style[]>> = {
  start: ['opening'], zone: ['map'], endgame: ['closing'], ride: ['map'], far: ['map'], exits: ['map'],
  caught: ['hunter', 'chase', 'tripod', 'side', 'drop', 'orbit'], flag: ['tripod', 'drop', 'pull', 'sweep', 'orbit'],
  trap: ['drop', 'tripod', 'chase', 'sweep'], curse: ['drop', 'side', 'orbit'], meet: ['drop', 'tripod', 'side', 'orbit'],
  race: ['side', 'chase', 'tripod'], potato: ['chase', 'orbit', 'drop'], pass: ['tripod', 'side', 'drop', 'orbit'], showdown: ['sweep', 'pull', 'orbit'], found: ['side', 'drop', 'chase'], lost: ['drop', 'side', 'orbit'],
  racing: ['pull', 'drop', 'orbit'], together: ['pull', 'drop'], holding: ['chase', 'orbit'],
  challenge: ['tripod', 'sweep', 'orbit', 'drop'], stray: ['drop', 'chase'], close: ['hunter', 'chase', 'side', 'tripod', 'drop'], journey: ['side', 'chase', 'sweep'],
};
/** How far through a shot its moment comes, if it isn't at the very start. Traps leave time to see what they do. */
const keyAt = (shot: Shot) => (['trap', 'curse', 'potato', 'lost'].includes(shot.kind) ? 0.44 : shot.kind === 'ride' ? 0.8 : 0.62);
/** These come right down to the street, to see people's faces. Flags don't, because they look best from further away. */
const TIGHT: ReadonlySet<Shot['kind']> = new Set(['caught', 'escaped', 'survived', 'trap', 'curse', 'meet', 'race', 'pass', 'potato', 'found', 'lost', 'close', 'stray', 'challenge']);
/** As close as it comes, on an ordinary phone, and how long the opening spends with everyone at the start. */
const STREET = 20.3, TOGETHER = 0.44;
/** How often the camera's path is worked out, and how far either side it's smoothed. */
const EVERY_MS = 100, SMOOTH = 10;

const RAD = Math.PI / 180;
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (p: number) => p * p * (3 - 2 * p);
/** The short way round from one bearing to another. */
const turnTo = (from: number, to: number) => ((to - from + 540) % 360 + 360) % 360 - 180;

/** Which way the camera looks once it reaches everyone at the start, so that they can line up to face it. */
export const lineUp = (x: Piece) => x.turn + x.way * 130;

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
        const skip = Math.abs(shot.from - last.to);
        const ms = Math.round(Math.min(2_800, 1_500 + (skip / 60_000) * 90));
        this.pieces.push({ start, ms, shot: null, from: last.to, to: shot.meanwhile || last.kind === 'zone' || last.kind === 'endgame' ? shot.from : Math.max(last.to, shot.from), style: 'orbit', way: roll() < 0.5 ? -1 : 1, turn: roll() * 360 });
        start += ms;
      }
      const won = i === shots.length - 1 && ['caught', 'escaped', 'survived'].includes(shot.kind);
      const style: Style = won ? 'finale' : [...(STYLES[shot.kind] ?? ['orbit'])].filter((s, _, list) => (s !== before || list.length === 1) && this.suits(shot, s)).map((s) => ({ s, n: (used.get(s) ?? 0) * 1.5 + roll() * 2 })).sort((a, b) => a.n - b.n)[0]?.s ?? 'orbit';
      used.set(style, (used.get(style) ?? 0) + 1);
      before = style;
      const way = roll() < 0.5 ? -1 : 1, x: Piece = { start, ms: shot.ms, shot, from: shot.from, to: shot.to, style, way, turn: roll() * 360 };
      // Down in the street, looking along it means there's nothing in the way.
      const first = shot.kind === 'start' ? r.players.findIndex((p, k) => p.side === 'runner' && r.routes[k].length > 1) : TIGHT.has(shot.kind) ? shot.who[0] ?? -1 : -1;
      if (first >= 0) {
        const street = this.heading(first, shot.kind === 'start' ? shot.from + 40_000 : shot.key, shot) + (roll() < 0.5 ? 0 : 180), k = keyAt(shot);
        x.turn = street + 9 * way - way * ({ opening: 130, drop: 70, tripod: 26 * k, sweep: 14 * k, orbit: (9 * shot.ms * k) / 1000, finale: 250 } as Partial<Record<Style, number>>)[style]! || street;
      }
      this.pieces.push(x);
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
    const { from, key, to } = x.shot, k = keyAt(x.shot);
    // Everyone waits to go, and then the whole head start goes by.
    if (x.style === 'opening') return p < TOGETHER ? mix(from, from + 4_000, p / TOGETHER) : mix(from + 4_000, to, ((p - TOGETHER) / (1 - TOGETHER)) ** 1.7);
    if (key <= from) return mix(from, to, p);
    return p < k ? mix(from, key, 1 - (1 - p / k) ** 2) : mix(key, to, ((p - k) / (1 - k)) ** 1.5);
  }
  /** When in the film a shot's moment comes. */
  keyOf(x: Piece): number { return x.start + (x.shot && x.shot.key > x.shot.from ? x.ms * keyAt(x.shot) : 0); }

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
    const far = this.fit([a, b], 15.2), both = { zoom: Math.max(far.zoom, 13.2) }, q = ease(p), up = Math.sin(Math.PI * p);
    return {
      lat: mix(a.lat, b.lat, q), lng: mix(a.lng, b.lng, q), zoom: mix(mix(a.zoom, b.zoom, q), Math.min(both.zoom, a.zoom, b.zoom), up),
      // Some trips look ahead to the skyline, and some look down at the map.
      pitch: this.calm ? 40 : mix(mix(a.pitch, b.pitch, q), both.zoom < 14.4 ? 0 : x.turn < 180 ? 36 : 64, up), bearing: a.bearing + turnTo(a.bearing, b.bearing) * q,
    };
  }

  /** The camera for a shot, this far through it. */
  private point(x: Piece, p: number): Camera {
    const shot = x.shot!, film = x.start + p * x.ms, at = this.gameAt(film), secs = (film - x.start) / 1000, { way, turn } = x, k = keyAt(shot);
    const key = shot.key > shot.from ? k : 0.5, near = clamp(p / key), after = clamp((p - key) / (1 - key));
    // A bigger screen shows more, so it can come closer.
    const tall = Math.log2(Math.min(this.size.h, this.size.w * 2) / 780), close = (z: number) => z + tall;
    if (x.style === 'map') {
      const ring = zoneOf(this.r, shot.to), now = zoneOf(this.r, at);
      const see = shot.kind === 'zone' && ring ? [...around(nextZone(this.r, at) ?? ring), ...(now && ring && now.r < ring.r * 2 ? around(now) : [])] : shot.kind === 'far' ? [this.r.start, ...this.subjects(shot, at)] : shot.kind === 'ride' ? [shot.from, mix(shot.from, shot.to, 0.5), shot.to].flatMap((w) => this.subjects(shot, w)) : this.subjects(shot, at);
      const c = this.fit(see, 14.7);
      return { ...c, zoom: c.zoom + 0.12 * p, pitch: 0, bearing: 0 };
    }
    if (this.calm) return { ...this.fit(this.subjects(shot, at), 16.5), pitch: 40, bearing: 0 };
    if (x.style === 'opening') {
      const all = this.fit(this.subjects(shot, at), 16.2), { start } = this.r, q = ease(clamp(p / TOGETHER / 0.8)), out = ease(clamp(((p - TOGETHER) / (1 - TOGETHER)) * 1.5));
      return { lat: mix(start.lat, all.lat, out), lng: mix(start.lng, all.lng, out), zoom: mix(mix(11.7, close(STREET + 0.15), q), Math.max(all.zoom, 14.9), out), pitch: mix(mix(0, 74, q), 50, out), bearing: turnTo(0, lineUp(x)) * q + way * 70 * out };
    }
    if (x.style === 'closing') {
      const z = zoneOf(this.r, at) ?? this.r.zones.at(-1), last = this.r.zones.at(-1);
      if (!z || !last) return { ...this.fit(this.subjects(shot, at), 15), pitch: 0, bearing: 0 };
      const q = ease(clamp((p - 0.38) / 0.4)), up = this.fit([...around(z), ...around(last)], 15), down = this.fit(around(last), 16.2);
      return { lat: mix(up.lat, down.lat, q), lng: mix(up.lng, down.lng, q), zoom: mix(up.zoom, down.zoom + 0.9, q), pitch: mix(0, 68, q), bearing: way * 130 * ease(clamp((p - 0.38) / 0.62)) };
    }
    const all = this.fit(this.subjects(shot, at), 16.5), tight = TIGHT.has(shot.kind);
    const here = (i: number, when: number): LatLng => { const q = whereAt(this.r.routes[i], when); return q ? { lat: q.lat, lng: q.lng } : this.r.start; };
    // Whoever it's about, just before it happens, and how close that lets the camera come.
    const pair = tight && shot.who.length ? this.fit(shot.who.map((i) => here(i, shot.key)).filter((q, _, [one]) => distanceM(q, one) < 160), close(STREET), 11) : null;
    const centre = (): LatLng => pair ?? shot.place ?? (shot.who.length ? here(shot.who[0], shot.key) : this.fit(this.subjects(shot, shot.key), 16));
    /** Comes in from `z` to the street, slowly at first. */
    const into = (z: number, more = 0) => (pair ? mix(z, Math.min(close(STREET), pair.zoom + more), ease(near) ** 1.4) - (shot.scene ? 0.1 : 0.55) * ease(after) : z);
    switch (x.style) {
      case 'chase': case 'side': case 'hunter': {
        const who = x.style === 'hunter' ? shot.who.at(-1)! : shot.who[0], on = here(who, at);
        let ahead = this.heading(who, at, shot);
        const quarry = x.style === 'hunter' ? here(shot.who[0], at) : null;
        if (quarry && distanceM(on, quarry) > 12) ahead += turnTo(ahead, bearingDeg(on, quarry)) * clamp(distanceM(on, quarry) / 40);
        const speed = distanceM(here(who, at - 4_000), here(who, at + 4_000)) / 8, rate = ((shot.key - shot.from) / (x.ms * k)) * speed;
        // The faster the film goes by, the further back it has to be.
        const base = close(x.style === 'side' ? 16.9 : 17.25) - Math.min(1.1, Math.max(0, Math.log2(Math.max(1, rate) / 32)));
        const zoom = pair ? into(base, x.style === 'side' ? 0 : 0.9) : base + 0.35 * ease(near) - 0.5 * ease(after), q = pair ? ease(near) * (x.style === 'side' ? 1 : 0.6) : 0;
        const look = travel(on, ahead, x.style === 'side' ? 0 : 25 * (1 - q)), c = pair ? { lat: mix(look.lat, pair.lat, q), lng: mix(look.lng, pair.lng, q) } : look;
        return { ...c, zoom, pitch: x.style === 'side' ? 66 + 8 * q : 73 - 5 * after, bearing: x.style === 'side' ? ahead + way * (pair ? mix(82, 24, ease(near)) + 16 * after : 82 - 24 * p) : ahead + way * (10 * Math.sin(secs * 0.7)) + way * 38 * ease(after) };
      }
      case 'drop': { const q = ease(near), c = pair ?? all; return { lat: mix(all.lat, c.lat, q), lng: mix(all.lng, c.lng, q), zoom: pair ? into(Math.min(all.zoom, 16.4)) : mix(all.zoom - 2.1, all.zoom + 0.25, q) - 0.25 * after, pitch: mix(pair ? 20 : 8, pair ? 72 : 64, q), bearing: turn + way * (70 * q + 30 * after) }; }
      case 'pull': { const q = ease(clamp(p * 1.15)), c = centre(); return { lat: mix(c.lat, all.lat, q), lng: mix(c.lng, all.lng, q), zoom: mix(close(pair ? 18.9 : 17.5), Math.min(all.zoom, close(pair ? 17 : 16.1)), q), pitch: mix(77, 48, q), bearing: turn + way * 40 * p }; }
      case 'tripod': return { ...centre(), zoom: pair ? into(close(17.6)) : close(16.95) + 0.3 * ease(near), pitch: pair ? 74 : 70, bearing: turn + way * 26 * p };
      case 'sweep': { const c = centre(), back = mix(520, 0, ease(near)), to = turn + way * 14 * p; return { ...travel(c, to + 180, back), zoom: pair ? into(close(16.6)) : close(16.6), pitch: mix(76, 62, ease(near)), bearing: to }; }
      case 'finale': { const c = centre(), q = ease(near), out = ease(clamp((after - 0.35) / 0.65)); return { ...c, zoom: mix(close(15.2), pair?.zoom ?? close(17.5), q) - 2.2 * out, pitch: mix(48, 77, q) - 22 * out, bearing: turn + way * (250 * near ** 0.8 + 110 * after) }; }
      case 'orbit': return { ...(pair ? { lat: mix(all.lat, pair.lat, ease(near)), lng: mix(all.lng, pair.lng, ease(near)), zoom: into(all.zoom) } : all), pitch: pair ? 60 + 12 * ease(near) : 60, bearing: turn + way * 9 * secs };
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
  private fit(points: readonly LatLng[], most: number, spare = 140): { lat: number; lng: number; zoom: number } {
    const ps = points.length ? points : [this.r.start];
    const lats = ps.map((p) => p.lat), lngs = ps.map((p) => p.lng);
    const mid = { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 };
    const wide = 2 * Math.max(...ps.map((p) => distanceM(p, mid))) + spare;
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
/** The circle it's closing in on, if it's moving. */
export const nextZone = (r: Replay, at: number): Circle | null => { const z = r.zones.filter((x) => x.begin <= at).at(-1); return z && at < z.end ? z : null; };
export { sideAt };
