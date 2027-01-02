/** Where the film is and where the camera looks, at every moment of it. Nothing here draws anything. */
import { bearingDeg, distanceM, travel, type LatLng } from '../geo';
import { SPOT_MS, WATCHED, sideAt, type Beat, type LeadStyle, type Shot } from './cut';
import type { Circle, Replay } from './types';
import { roadAt } from './models';
import { whereAt } from './route';
import { diceOf } from './words';

export interface Camera { lat: number; lng: number; zoom: number; pitch: number; bearing: number }
/** One piece of film: a shot, or the quick trip from one to the next. */
export interface Piece { start: number; ms: number; shot: Shot | null; from: number; to: number; style: Style; /** Which way it turns, and where it starts from. */ way: number; turn: number; /** Turned this much further round, to see past a building, and this much closer and lower. */ swing: number; closer: number; tilt: number; /** It starts close up, and not from high up. */ hard?: boolean; /** It starts with a cut, and not a glide. */ cut?: boolean; /** How it gets from one clip to the next. */ join?: Join; /** Who it stays with on the way. */ on?: number }
/**
 * Ways to get from one clip to the next, other than a straight cut:
 * - glide: up over the rooftops and down again
 * - follow: up to the flat map, along with somebody as time speeds up, and back down when they get there
 * - fade: to black and back, somewhere else
 * - low: along the streets, with time standing still, from whoever won a showdown to whoever lost it
 */
export type Join = 'glide' | 'follow' | 'fade' | 'low';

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
 * - ring: along the edge of the zone as it sweeps over the city, and then up to the flat map to see all of it
 * - trek: stays with the runner through their head start, going up to the flat map for trains
 * - reveal: rises from wherever the last clip ended, and does a quick lap of the exits
 * - recall: close up on someone, then up to the flat map. Time stops while everywhere they went is drawn
 * - round: starts behind the last runner, and goes right round to the front, to see who's coming
 * - line: looks along the line between two people who aren't close together, so that both are big enough to see
 * - facing: the same, from the other end
 * - duel: follows everyone in a race or a meeting from above, then comes down for the finish
 * - edge: looks past a chaser at the trap they're about to miss
 * - ride: waits at a bus stop with someone, follows their bus from above, and is there when they get off
 * - watch: from high up, or the flat map, with everyone in it and anywhere they're heading
 * - clock: close up on someone starting a challenge, then high up as the chasers come, and back down for how it ends
 * - snap: right beside someone taking a photo, then up and away to see the flag
 */
export type Style = 'orbit' | 'chase' | 'hunter' | 'side' | 'drop' | 'pull' | 'tripod' | 'sweep' | 'finale' | 'opening' | 'closing' | 'map' | 'trek' | 'snap' | 'reveal' | 'recall' | 'duel' | 'ring' | 'line' | 'facing' | 'round' | 'ride' | 'edge' | 'watch' | 'clock' | LeadStyle;
/** These turn to wherever there's a clear view by themselves. */
const LINED: ReadonlySet<Style> = new Set(['opening', 'snap', 'recall']);
const PEOPLE: readonly Style[] = ['chase', 'hunter', 'side'];
const STYLES: Partial<Record<Shot['kind'], readonly Style[]>> = {
  start: ['opening'], zone: ['ring'], endgame: ['closing'], ride: ['recall'], far: ['recall'], exits: ['reveal'],
  caught: ['hunter', 'chase', 'tripod', 'side', 'drop', 'orbit'], flag: ['snap'], trek: ['trek'],
  bus: ['ride'], dodge: ['edge'], trap: ['drop', 'tripod', 'chase', 'sweep'], meet: ['duel'],
  race: ['duel'], potato: ['chase', 'orbit', 'drop'], pass: ['tripod', 'side', 'drop', 'orbit'], showdown: ['sweep', 'pull', 'orbit'], found: ['side', 'drop', 'chase'], lost: ['drop', 'side', 'orbit'],
  racing: ['pull', 'drop', 'orbit'], together: ['pull', 'drop'], holding: ['chase', 'orbit'],
  alone: ['shoulder', 'round'], stray: ['drop', 'chase'], close: ['hunter', 'chase', 'side', 'tripod', 'drop'], journey: ['side', 'chase', 'sweep'],
  hide: ['facing'], late: ['tripod', 'side', 'orbit'], uturn: ['chase', 'side', 'drop'], cross: ['tripod', 'drop', 'orbit'], turned: ['chase', 'side', 'drop'], outrun: ['chase', 'side', 'tripod'], dare: ['clock'],
  ...Object.fromEntries([...WATCHED].map((k) => [k, ['watch']])),
};
/** How far through a clip about a challenge the camera goes up, and comes back down. */
export const CLOCK_UP = 0.24, CLOCK_DOWN = 0.7;
const FADE_MS = 900;
/** How far through a clip about a bus it sets off, and how far through it gets there. */
export const BUS_GO = 0.31, BUS_THERE = 0.74;
/** How much of a zone closing in is seen from down by its edge, and how long that is in the game. */
const ZONE_MS = 9_500, LOW = 0.5, sweepOf = (shot: Shot) => Math.min(90_000, (shot.to - shot.key) * 0.35);
/** How far through a clip of the zone closing in the camera starts to go up. */
const lowUntil = (shot: Shot) => (LOW * ZONE_MS) / shot.ms;
/** How far the edge moves while the camera is down beside it, in a clip that goes through several zones at once. */
const SWEEP_M = 260;
/** How long before anything happens the camera is already there, waiting for it. In a showdown that would say who's going to win. */
const EARLY_MS = 2_600;
const hunt = (shot: Shot) => shot.kind === 'found' && shot.began !== undefined;
const arriveAt = (shot: Shot) => { const k = keyAt(shot); return Math.max(k * 0.5, k - (hunt(shot) ? 500 : EARLY_MS) / shot.ms); };
/** How long a race, a meeting or a showdown waits before anyone moves, so there's time to read what it is. */
export const HOLD_MS = 2_400;
/** How far through a shot its moment comes, if it isn't at the very start. Traps leave time to see what they do. */
const keyAt = (shot: Shot) => { const extra = spotMs(shot); return (extra + keyOf_(shot) * (shot.ms - extra)) / shot.ms; };
/** How long a clip spends where everyone has to get to, before it starts watching them. */
export const spotMs = (shot: Shot) => ((shot.kind === 'race' || shot.kind === 'meet') && shot.place && !shot.setup ? SPOT_MS : 0);
/** When everyone in a race, a meeting or a showdown sets off. */
export const holdMs = (shot: Shot) => (spotMs(shot) ? SPOT_MS + 900 : HOLD_MS);
const keyOf_ = (shot: Shot) => shot.kind === 'zone' || shot.kind === 'endgame' ? 0.002 : ((shot.setup ? 0.999 : (shot.kind === 'found' || shot.kind === 'lost') && shot.began !== undefined ? 0.76 : ['trap', 'potato', 'lost'].includes(shot.kind) ? 0.46 : shot.kind === 'dare' ? 0.84 : shot.kind === 'bus' ? BUS_GO : shot.kind === 'race' || shot.kind === 'meet' ? 0.76 : shot.kind === 'flag' ? 0.68 : shot.kind === 'ride' || shot.kind === 'far' ? 0.3 : 0.62) * (shot.ms - (shot.photoMs ?? 0))) / shot.ms;
/** These come right down to the street. Flags begin there, then go up to where they look best. */
const TIGHT: ReadonlySet<Shot['kind']> = new Set(['caught', 'escaped', 'survived', 'trap', 'meet', 'race', 'pass', 'potato', 'found', 'lost', 'close', 'stray', 'hide', 'late', 'uturn', 'cross', 'turned', 'outrun']);
/** As close as it comes, on an ordinary phone, and how long the opening spends with everyone at the start. */
/** People turn from dots into figures between these zooms. Buildings only ever open up to show a figure, so they start and finish together. */
export const PEOPLE_FROM = 17.5, PEOPLE_BY = 18.1;
const STREET = 20.3, TOGETHER = 0.44;
/** How often the camera's path is worked out, and how far either side it's smoothed. */
const EVERY_MS = 100, SMOOTH = 10;

const RAD = Math.PI / 180;
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (p: number) => p * p * (3 - 2 * p);
/** The same, but slower to get going and slower to stop, like a bus. */
const glide = (p: number) => p * p * p * (p * (6 * p - 15) + 10);
/** How much of a figure someone is at this zoom, and not a dot. */
export const figured = (zoom: number) => clamp((zoom - PEOPLE_FROM) / (PEOPLE_BY - PEOPLE_FROM));
/** The short way round from one bearing to another. */
const turnTo = (from: number, to: number) => ((to - from + 540) % 360 + 360) % 360 - 180;

/** How far through a flag's clip the camera leaves the person who took its photo, and when they took it. */
export const SNAP = 0.48, SHUTTER = 0.15;
/** How far through a race the camera starts to come down. */
const downAt = (shot: Shot) => (spotMs(shot) + (hunt(shot) ? 0.6 : 0.47) * (shot.ms - spotMs(shot) - (shot.photoMs ?? 0))) / shot.ms;
/** Between two views, `q` of the way from the high one to the low one. Whatever the low one shows crosses the screen steadily, instead of rushing in at the end. */
function dive(high: { lat: number; lng: number; zoom: number }, low: { lat: number; lng: number; zoom: number }, q: number): { lat: number; lng: number; zoom: number } {
  const zoom = mix(high.zoom, low.zoom, q), off = (1 - q) * 2 ** (high.zoom - zoom);
  return { lat: low.lat + (high.lat - low.lat) * off, lng: low.lng + (high.lng - low.lng) * off, zoom };
}
/** How far up the camera is in a clip about a challenge: 0 in the street, and 1 once it can see the chasers. */
export const flatness = (p: number) => ease(clamp((p - CLOCK_UP) / 0.11)) * (1 - ease(clamp((p - CLOCK_DOWN) / 0.12)));
/** Which stretch of the head start is on screen, and how far through it is. */
export function beatAt(x: Piece, film: number): { beat: Beat; p: number; i: number } {
  const beats = x.shot!.beats!;
  let left = film - x.start, i = 0;
  while (i < beats.length - 1 && left >= beats[i].ms) left -= beats[i++].ms;
  return { beat: beats[i], p: clamp(left / beats[i].ms), i };
}

/** When time stops in the clips that look back, when the camera is up at the flat map, and when the whole journey has been drawn. */
const STOP = 0.3, UP = 0.54, DRAWN = 0.76;
/** How much of a journey has been drawn, for a clip that looks back at one. */
export function recallAt(x: Piece, film: number): { beat: Beat; i: number; at: number } | null {
  const beats = x.shot!.beats!, all = beats.reduce((n, b) => n + (b.mode === 'rest' ? 0 : b.ms), 0), done = (film - x.start) / x.ms;
  if (done < UP) return null;
  let left = clamp((done - UP) / (DRAWN - UP)) * all, i = 0;
  while (i < beats.length - 1 && left >= beats[i].ms) left -= beats[i++].ms;
  if (done >= DRAWN) i = beats.length - 1;
  return { beat: beats[i], i, at: mix(beats[i].from, beats[i].to, clamp(left / beats[i].ms)) };
}
/** The exits in the order the camera passes them: once round, starting with whichever is nearest. `at` is when it gets to each, from 0 to 1. */
export function lapOf(r: Replay, shot: Shot): { exits: { i: number; p: LatLng }[]; at: number[] } {
  const from = r.flags.filter((f) => f.at !== null).sort((a, b) => b.at! - a.at!)[0] ?? r.start, n = r.exits.length || 1;
  const mid = { lat: r.exits.reduce((s, e) => s + e.lat, 0) / n, lng: r.exits.reduce((s, e) => s + e.lng, 0) / n };
  const round = r.exits.map((p, i) => ({ p, i, a: bearingDeg(mid, p) })).sort((a, b) => a.a - b.a), first = round.reduce((best, e, k) => (distanceM(e.p, from) < distanceM(round[best].p, from) ? k : best), 0);
  const turn = round.map((_, k) => round[(first + k) % n]), other = [turn[0], ...turn.slice(1).reverse()], long = (l: typeof turn) => l.reduce((m, e, k) => m + (k ? distanceM(l[k - 1].p, e.p) : 0), 0);
  const rise = 1_500 / shot.ms;
  return { exits: n > 1 && long(other) < long(turn) ? other : turn, at: r.exits.map((_, k) => rise + ((1 - rise) * (k + 1)) / (n + 0.25)) };
}

/** Which way the camera looks once it reaches everyone at the start, so that they can line up to face it. */
export const lineUp = (x: Piece) => x.turn + x.way * 130 + x.swing;
/** Which way it looks while a photo is taken. The flag is in the middle, and whoever took it is on the left. */
export const snapAt = (x: Piece) => x.turn + x.swing;

export class Timeline {
  readonly pieces: Piece[] = [];
  readonly ms: number;
  private path: Camera[] = [];
  private parts: number[] = [];
  /** Every moment of the film where the picture changes at once. */
  cuts: number[] = [];

  constructor(readonly r: Replay, readonly shots: readonly Shot[], private size: { w: number; h: number }, private calm = false) {
    let start = 0;
    // Chosen from the game itself, so that it's the same on every phone, and different for every game.
    const roll = diceOf(r), used = new Map<Style, number>();
    let before: Style | null = null;
    shots.forEach((shot, i) => {
      const last = shots[i - 1], lead = shot.lead ?? [], from = lead[0]?.from ?? shot.from;
      let cut = false;
      if (last) {
        const join = this.joining(last, shot, from, i), base = { start, shot: null, from: last.to, to: shot.meanwhile || last.rings ? from : Math.max(last.to, from), style: 'orbit' as const, way: roll() < 0.5 ? -1 : 1, turn: roll() * 360, swing: 0, closer: 0, tilt: 0 };
        if (join) { this.pieces.push({ ...base, ...join, ...(last.kind === 'alone' && join.join !== 'fade' ? { cut: true } : {}) }); start += join.ms; } else cut = true;
      }
      // The build-up, one straight after another, and then the moment itself.
      lead.forEach((l, k) => {
        const way = roll() < 0.5 ? -1 : 1, setup: Shot = { from: l.from, key: l.to, to: l.to, ms: l.ms, who: l.who ?? shot.who, kind: shot.kind, title: l.title, words: l.words, fact: '', setup: true, ...(l.place ? { place: l.place } : {}), ...(shot.meanwhile ? { meanwhile: true } : {}), ...(shot.alone ? { alone: true } : {}) };
        this.pieces.push({ start, ms: l.ms, shot: setup, from: l.from, to: l.to, style: l.style, way, turn: 0, swing: 0, closer: 0, tilt: 0, ...(k ? { hard: true } : {}), ...(k || cut ? { cut: true } : {}) });
        start += l.ms;
      });
      const won = i === shots.length - 1 && ['caught', 'escaped', 'survived'].includes(shot.kind);
      let style: Style = won ? 'finale' : hunt(shot) || (shot.kind === 'lost' && shot.began !== undefined) ? 'duel' : [...(STYLES[shot.kind] ?? ['orbit'])].filter((s, _, list) => ((s !== before && s !== lead.at(-1)?.style) || list.length === 1) && this.suits(shot, s)).map((s) => ({ s, n: (used.get(s) ?? 0) * 1.5 + roll() * 2 })).sort((a, b) => a.n - b.n)[0]?.s ?? 'orbit';
      // From one end, two people who never got very close still fit in a close-up.
      const ends = ['close', 'pass', 'hide', 'uturn', 'turned'].includes(shot.kind) ? shot.who.slice(0, 2).map((k) => whereAt(r.routes[k], shot.key)) : [];
      if (ends[0] && ends[1] && !ends[0].gap && !ends[1].gap && distanceM(ends[0], ends[1]) > 22 && distanceM(ends[0], ends[1]) < 130) style = shot.kind === 'hide' ? 'facing' : before === 'line' ? 'facing' : before === 'facing' || roll() < 0.6 ? 'line' : 'facing';
      used.set(style, (used.get(style) ?? 0) + 1);
      before = style;
      const way = roll() < 0.5 ? -1 : 1, x: Piece = { start, ms: shot.ms, shot, from: shot.from, to: shot.to, style, way, turn: roll() * 360, swing: 0, closer: 0, tilt: 0, ...(lead.length || shot.next ? { hard: true } : {}), ...(lead.length || cut ? { cut: true } : {}) };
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
    let seen = -1;
    this.pieces.forEach((x, k) => { const on = x.shot ?? (x.join === 'fade' ? null : this.pieces[k + 1]?.shot); if (on?.rings) seen = on.rings[0]; if (r.zones.length) this.skipped.set(x, seen); });
    this.frame(size);
  }
  /** How to get from one clip to the next. Null is a straight cut. */
  private joining(last: Shot, shot: Shot, from: number, i: number): { ms: number; join: Join; on?: number } | null {
    const skip = Math.abs(from - last.to), glide = (ms = Math.round(Math.min(2_800, 1_500 + (skip / 60_000) * 90))) => ({ ms, join: 'glide' as const });
    if (shot.kind === 'exits') return glide(300);
    if (last.kind === 'start' || shot.beats || this.calm) return glide();
    const where = (s: Shot, k: number, at: number) => { const p = whereAt(this.r.routes[k] ?? [], at); return p ?? s.place ?? null; };
    if (shot.next) { const [a, b] = [where(last, last.who[0], last.to), where(shot, shot.who[0], from)], m = a && b ? distanceM(a, b) : 0; return { ms: Math.round(Math.min(4_600, 2_200 + m * 2.2)), join: 'low' }; }
    // The zone is about the whole city, so it's a break from whatever was going on.
    if (shot.rings) return { ms: FADE_MS, join: 'fade' };
    if (last.rings) return null;
    const first = shot.lead?.[0]?.who ?? shot.who, both = last.who.filter((k) => first.includes(k)), on = both.includes(first[0]) ? first[0] : both[0];
    if (on !== undefined && !shot.meanwhile && from >= last.to - 2_000) {
      const [a, b] = [where(last, on, last.to), where(shot, on, from)];
      if (a && b) {
        const gone = this.went(on, last.to, from);
        // Hardly anything happened in between, so there's nothing to follow.
        if (gone < 70 && skip < 90_000) return i % 2 ? null : glide(1_300);
        return { ms: Math.round(Math.min(5_400, 2_700 + gone * 1.1)), join: 'follow', on };
      }
    }
    // Somebody else, at about the same time, is a cut. A long way off, or going back, takes a moment.
    return shot.meanwhile || skip > 4 * 60_000 || last.kind === 'flag' ? { ms: FADE_MS, join: 'fade' } : null;
  }
  /** How far someone went between two moments. */
  private went(i: number, a: number, b: number): number { const all = [whereAt(this.r.routes[i], a), ...this.r.routes[i].filter((s) => s.at > a && s.at < b), whereAt(this.r.routes[i], b)].filter((p) => p !== null); return all.reduce((m, p, k) => m + (k ? distanceM(all[k - 1], p) : 0), 0); }
  /** Who a clip can't do without at this moment, if it's close up. Whoever matters most comes last. */
  private stars(x: Piece, film: number): number[] {
    const { shot } = x;
    if (!shot || this.calm || !shot.who.length || ['opening', 'reveal', 'ring', 'closing', 'map', 'trek', 'snap', 'above', 'ride', 'watch'].includes(x.style)) return [];
    if (x.style === 'clock' && flatness((film - x.start) / x.ms) > 0) return [];
    if (x.style === 'duel' && (shot.kind === 'lost' || (film - x.start) / x.ms < downAt(shot))) return [];
    const [a, b] = shot.who;
    if (x.style === 'stalk') return b === undefined ? [a] : [b];
    if (x.style === 'line' || x.style === 'facing') return [b, a];
    // Someone following a chaser stays with the chaser until they've caught up.
    if (x.style === 'hunter' && film < x.start + x.ms * arriveAt(shot) * 0.6) return [shot.who.at(-1)!];
    return [a];
  }
  /** Keeps whoever it's about well inside the picture, however sharply they turn. */
  private follow() {
    const { w, h } = this.size, { path } = this, n = path.length;
    const at = path.map((_, i) => { const film = i * EVERY_MS, now = this.pieceAt(film), n_ = now.join === 'fade' ? (film - now.start < now.ms / 2 ? -1 : 1) : film - now.start < 700 ? -1 : 0, x = !now.shot && n_ ? this.pieces[this.pieces.indexOf(now) + n_] : now; return path[i].zoom > PEOPLE_FROM ? { who: this.stars(x, film), game: this.gameAt(film) } : null; });
    // Gently at first, and then whatever is left over, so that nothing is ever out of sight.
    for (const [side, up, down, soft] of [[0.24, 0.24, 0.2, 7], [0.26, 0.26, 0.22, 4], [0.32, 0.31, 0.26, 2], [0.36, 0.35, 0.3, 1]] as const) {
      const push = path.map((c, i): [number, number] => {
        const now = at[i];
        if (!now) return [0, 0];
        let east = 0, north = 0;
        for (const who of now.who) {
          const p = whereAt(this.r.routes[who], now.game);
          if (!p || p.gap) continue;
          const metres = (78_271.517 * Math.cos(c.lat * RAD)) / 2 ** c.zoom, away = 1.5 * h * metres, turn = c.bearing * RAD, tilt = c.pitch * RAD, sin = Math.sin(tilt), cos = Math.cos(tilt);
          const dx = (p.lng - c.lng) * Math.cos(c.lat * RAD) * 111_195 - east, dy = (p.lat - c.lat) * 111_195 - north, across = dx * Math.cos(turn) - dy * Math.sin(turn), ahead = dx * Math.sin(turn) + dy * Math.cos(turn);
          // How far up or down the ground it can be and still be in the middle part of the screen.
          const reach = (share: number) => { const y = share * h * metres, under = cos * away - y * sin; return under <= 0.05 * away * cos ? Infinity : (y * away) / under; };
          const to = Math.min(reach(up), Math.max(reach(-down), ahead)), wide = ((away + to * sin) / away) * side * w * metres, over = Math.min(wide, Math.max(-wide, across)), fx = ahead - to, sx = across - over, much = figured(c.zoom);
          east += (sx * Math.cos(turn) + fx * Math.sin(turn)) * much; north += (-sx * Math.sin(turn) + fx * Math.cos(turn)) * much;
        }
        return [east, north];
      });
      path.forEach((c, i) => {
        let east = 0, north = 0, all = 0;
        for (let k = Math.max(0, i - soft + 1); k < Math.min(n, i + soft); k++) { if (this.parts[k] !== this.parts[i]) continue; const weight = soft - Math.abs(k - i); east += push[k][0] * weight; north += push[k][1] * weight; all += weight; }
        if (east || north) { c.lat += north / all / 111_195; c.lng += east / all / (111_195 * Math.cos(c.lat * RAD)); }
      });
    }
  }
  /** Following someone only works if it's known where they went. */
  private suits(shot: Shot, style: Style): boolean {
    // Once there's only one runner left, it stays down in the street with them.
    if (shot.alone && ['drop', 'sweep', 'pull', 'orbit'].includes(style)) return false;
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
    // Which stretch each moment belongs to. There's a cut between one and the next.
    const cuts = this.cuts = this.pieces.flatMap((p) => (p.join === 'fade' ? [p.start + p.ms / 2] : p.cut ? [p.start] : [])), part = this.parts = raw.map((_, i) => cuts.filter((c) => c <= i * EVERY_MS).length);
    // On a bridge, people are higher up, so look a little further on.
    raw.forEach((c) => { if (c.zoom <= 17) return; const up = roadAt(c); if (up) Object.assign(c, travel(c, c.bearing, up * Math.tan(Math.min(78, c.pitch) * RAD))); });
    // Going from 350 to 10 degrees is a small turn, not nearly all the way round.
    raw.forEach((c, i) => { if (i && part[i] === part[i - 1]) c.bearing = raw[i - 1].bearing + turnTo(raw[i - 1].bearing, c.bearing); });
    // Cuts become glides, because each point is the average of those around it.
    const weights = Array.from({ length: SMOOTH * 2 + 1 }, (_, k) => Math.exp(-(((k - SMOOTH) / (SMOOTH / 2)) ** 2) / 2));
    this.path = raw.map((_, i) => {
      const sum: Camera = { lat: 0, lng: 0, zoom: 0, pitch: 0, bearing: 0 };
      const near = weights.map((w, k) => ({ w, x: Math.min(raw.length - 1, Math.max(0, i + k - SMOOTH)) })).filter(({ x }) => part[x] === part[i]), all = near.reduce((n, { w }) => n + w, 0);
      for (const { w, x } of near) for (const key of ['lat', 'lng', 'zoom', 'pitch', 'bearing'] as const) sum[key] += (raw[x][key] * w) / all;
      return sum;
    });
    this.follow();
    if (!this.hidden) return;
    const shut = this.path.map((c, i) => (c.zoom > PEOPLE_FROM ? this.covered(c, i * EVERY_MS) : []));
    // Walls sink a moment before they'd be in the way, for each person they'd hide.
    this.open = shut.map((_, i) => {
      const now = new Map<number, number>();
      let all = 0;
      for (let k = -6; k <= 9; k++) { const w = 1 - Math.abs(k - 1.5) / 9; all += w; if (this.parts[i + k] === this.parts[i]) for (const who of shut[i + k] ?? []) now.set(who, (now.get(who) ?? 0) + w); }
      return [...now].map(([who, n]) => ({ who, cut: ease(Math.min(1, (n / all) * 2.4)) * figured(this.path[i].zoom) })).sort((a, b) => b.cut - a.cut).slice(0, 4);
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
    if (x.join === 'fade') return p < 0.5 ? x.from : x.to;
    // On the map, time goes by while it's up there.
    if (x.join === 'follow') return mix(x.from, x.to, ease(clamp((p - 0.2) / 0.62)));
    if (!x.shot) return mix(x.from, x.to, ease(p));
    const { from, key, to } = x.shot, k = keyAt(x.shot);
    if (x.shot.setup) return mix(from, to, p);
    // Everyone waits to go, and then the whole head start goes by.
    if (x.style === 'opening') return p < TOGETHER ? mix(from, from + 4_000, p / TOGETHER) : mix(from + 4_000, to, ((p - TOGETHER) / (1 - TOGETHER)) ** 1.7);
    if (x.style === 'ride') { const there = x.shot.trip!.to; return p < BUS_GO ? mix(from, key, p / BUS_GO) : p < BUS_THERE ? mix(key, there, glide((p - BUS_GO) / (BUS_THERE - BUS_GO))) : mix(there, to, (p - BUS_THERE) / (1 - BUS_THERE)); }
    // Down by the edge for a minute and a half while it sweeps past, and then the rest of it from high up.
    if (x.style === 'ring') { const low = key + sweepOf(x.shot), down = lowUntil(x.shot); if (x.shot.was) return mix(key, to, this.shrunk(x, p)); return p < down ? mix(key, low, p / down) : mix(low, to, ((p - down) / (1 - down)) ** 1.4); }
    if (x.style === 'closing') return mix(key, to, p);
    if (x.style === 'watch') return p < k ? mix(from, key, p / k) : mix(key, to, (p - k) / (1 - k));
    if (x.style === 'clock') return p < CLOCK_UP ? mix(from, from + 5_000, p / CLOCK_UP) : p < k ? mix(from + 5_000, key, 1 - (1 - (p - CLOCK_UP) / (k - CLOCK_UP)) ** 1.3) : mix(key, to, ((p - k) / (1 - k)) ** 1.5);
    // Then time stops.
    if (x.style === 'recall') return p < STOP ? mix(from, key, 1 - (1 - p / STOP) ** 2) : key;
    if (x.shot.beats) { const b = beatAt(x, film); return mix(b.beat.from, b.beat.to, b.p); }
    // Nothing much moves while the photo is taken.
    if (x.style === 'snap') return p < SNAP ? key - 1_500 : p < k ? mix(key - 1_500, key - 1, (p - SNAP) / (k - SNAP)) : mix(key, to, ((p - k) / (1 - k)) ** 1.5);
    if (x.style === 'duel') { const DOWN = downAt(x.shot), near = this.nearlyAt(x.shot); const wait = holdMs(x.shot) / x.ms; return p < wait ? from : p < DOWN ? mix(from, near, 1 - (1 - (p - wait) / (DOWN - wait)) ** 1.25) : p < k ? mix(near, key, (p - DOWN) / (k - DOWN)) : mix(key, to, ((p - k) / (1 - k)) ** 1.5); }
    if (key <= from) return mix(from, to, p);
    return p < k ? mix(from, key, 1 - (1 - p / k) ** 2) : mix(key, to, ((p - k) / (1 - k)) ** 1.5);
  }
  /** How much of several zones closing in has been shown, as if they were one. */
  private shrunk(x: Piece, p: number): number {
    if (x.style === 'closing') return ease(clamp(p * 1.1));
    const shot = x.shot!, down = lowUntil(shot), far = Math.max(1, shot.was!.r - (zoneOf(this.r, shot.to)?.r ?? 0)), low = Math.min(0.5, SWEEP_M / far);
    return p < down ? (low * p) / down : mix(low, 1, ease(clamp((p - down) / (0.94 - down))));
  }
  /** The zone as it's shown, and what it's closing in on. When several close in one after another, it goes straight to the last. */
  wallAt(film: number): { now: Circle | null; aim: Circle | null } {
    const x = this.pieceAt(film), { shot } = x, at = this.gameAt(film);
    if (!shot?.rings) {
      // If it has closed in since without being shown, it stays the size it was, until it is.
      const real = this.r.zones.filter((z) => z.begin <= at).length - 1, skipped = this.skipped.get(x);
      if (skipped !== undefined && real > skipped) return { now: skipped < 0 ? null : this.r.zones[skipped], aim: null };
      return { now: zoneOf(this.r, at), aim: nextZone(this.r, at) };
    }
    if (!shot.was) return { now: zoneOf(this.r, at), aim: nextZone(this.r, at) };
    const a = shot.was, b = zoneOf(this.r, shot.to)!, u = this.shrunk(x, clamp((film - x.start) / x.ms));
    return { now: { lat: mix(a.lat, b.lat, u), lng: mix(a.lng, b.lng, u), r: mix(a.r, b.r, u) }, aim: this.r.zones[shot.rings.at(-1)!] };
  }
  /** The last zone that had been shown by each piece of film, for a film that leaves any out. */
  private skipped = new Map<Piece, number>();
  /** When everyone in a race or a meeting was nearly there, so that their routes are finished before the camera comes down. Only the winner matters in a race. */
  private nearlyAt(shot: Shot): number {
    const one = shot.kind === 'race' || hunt(shot), who = one ? shot.who.slice(0, 1) : shot.who, there = who.map((i) => whereAt(this.r.routes[i], shot.key));
    let at = shot.key - 1_000;
    for (let t = at; t > Math.max(shot.from, shot.key - 90_000); t -= 1_000) { if (!who.every((i, k) => { const p = whereAt(this.r.routes[i], t), q = there[k]; return !p || !q || (!p.gap && distanceM(p, q) < (one ? 14 : 6)); })) break; at = t; }
    return at;
  }
  /** When in the film a shot's moment comes. */
  keyOf(x: Piece): number { return x.start + (x.shot && x.style !== 'ring' && x.style !== 'closing' && x.shot.key > x.shot.from ? x.ms * keyAt(x.shot) : 0); }

  cameraAt(film: number): Camera {
    const at = Math.min(this.path.length - 1, Math.max(0, film / EVERY_MS)), i = Math.floor(at), p = at - i;
    let a = this.path[i], b = this.path[Math.min(this.path.length - 1, i + 1)];
    // On either side of a cut, it stays on its own side.
    if (this.parts[i] !== this.parts[i + 1] && i + 1 < this.path.length) { if (this.cuts.some((c) => c > i * EVERY_MS && c <= film)) a = b; else b = a; }
    return { lat: mix(a.lat, b.lat, p), lng: mix(a.lng, b.lng, p), zoom: mix(a.zoom, b.zoom, p), pitch: mix(a.pitch, b.pitch, p), bearing: mix(a.bearing, b.bearing, p) };
  }

  /** Which way to look at each place that a race or a meeting is heading for. */
  private facing = new Map<Shot, number>();
  private aim(film: number): Camera {
    const x = this.pieceAt(film), p = clamp((film - x.start) / x.ms);
    if (x.shot) return this.point(x, p);
    const i = this.pieces.indexOf(x), was = this.pieces[i - 1], end = this.point(was, 1);
    if (x.join === 'fade') return p < 0.5 ? end : this.point(this.pieces[i + 1], 0);
    if (x.join === 'low') {
      const b = this.point(this.pieces[i + 1], 0), way = bearingDeg(end, b), far = distanceM(end, b), q = glide(p), up = Math.sin(Math.PI * p) ** 0.8;
      // Never so high that either of them is out of reach.
      const over = Math.min(17.9, this.fit([end, b], 17.9).zoom + 0.9), face = far > 40 ? way : end.bearing, turning = ease(clamp(p / 0.35)), then = ease(clamp((p - 0.65) / 0.35)), mid = end.bearing + turnTo(end.bearing, face) * turning;
      return { lat: mix(end.lat, b.lat, q), lng: mix(end.lng, b.lng, q), zoom: mix(mix(end.zoom, b.zoom, q), Math.min(over, end.zoom, b.zoom), up), pitch: mix(mix(end.pitch, b.pitch, q), 62, up), bearing: mid + turnTo(mid, b.bearing) * then };
    }
    if (x.join === 'follow') {
      const a = { ...end, ...(was.style === 'shoulder' || was.style === 'round' ? { ...this.steady(was.shot!.who[0], was.shot!.to), zoom: 18.4, pitch: 58 } : {}) }, b = this.point(this.pieces[i + 1], 0), route = this.r.routes[x.on!];
      const way = [whereAt(route, x.from), ...route.filter((s) => s.at > x.from && s.at < x.to), whereAt(route, x.to)].filter((v) => v !== null), all = this.fit([...way, a, b], this.went(x.on!, x.from, x.to) < 220 ? 15.9 : 14, 160), now = whereAt(route, this.gameAt(film)) ?? all;
      // All of it at once if it's not far, and otherwise along with them.
      const high = all.zoom > 12.9 ? { lat: mix(all.lat, now.lat, 0.25), lng: mix(all.lng, now.lng, 0.25), zoom: all.zoom } : { lat: now.lat, lng: now.lng, zoom: 12.9 };
      const up = ease(clamp(p / 0.3)), down = ease(clamp((p - 0.7) / 0.3)), low = p < 0.5 ? a : b, q = p < 0.5 ? up : 1 - down, c = dive(high, low, 1 - q);
      return { ...c, pitch: mix(low.pitch, 0, ease(clamp(q * 1.15))), bearing: p < 0.5 ? a.bearing + turnTo(a.bearing, 0) * up : turnTo(0, b.bearing) * down };
    }
    // From right behind someone, it cuts to above them first. Going straight up would take it through a wall.
    const a = was.style === 'shoulder' || was.style === 'round' ? { ...end, ...this.steady(was.shot!.who[0], was.shot!.to), zoom: 18.4, pitch: 58 } : end, b = this.point(this.pieces[i + 1], 0);
    // The exits follow straight on from the last flag.
    if (this.pieces[i + 1].style === 'reveal') return b;
    // Far enough up to see where it's going, but never so high that the city is only a map.
    const far = this.fit([a, b], 15.2), low = this.pieces[i - 1].shot!.alone && this.pieces[i + 1].shot!.alone && distanceM(a, b) < 1_600, both = { zoom: Math.max(far.zoom + (low ? 0.8 : 0), 13.2) }, q = ease(p), up = Math.sin(Math.PI * p);
    return {
      lat: mix(a.lat, b.lat, q), lng: mix(a.lng, b.lng, q), zoom: mix(mix(a.zoom, b.zoom, q), Math.min(both.zoom, a.zoom, b.zoom), up),
      // Some trips look ahead to the skyline, and some look down at the map.
      pitch: this.calm ? 40 : mix(mix(a.pitch, b.pitch, q), both.zoom < 14.4 ? 0 : x.turn < 180 ? 36 : 64, up), bearing: a.bearing + turnTo(a.bearing, b.bearing) * q,
    };
  }

  /** Where everyone has to get to, or the nearest bit of street if that's inside a building, as stations often are. */
  spotOf(shot: Shot): LatLng { return this.spots_.get(shot) ?? shot.place!; }
  private spots_ = new Map<Shot, LatLng>();
  /** Down beside where everyone has to get to. */
  private onSpot(shot: Shot, turn: number, way: number, p: number): Camera {
    const tall = Math.log2(Math.min(this.size.h, this.size.w * 2) / 780);
    const { lat, lng } = this.spotOf(shot);
    return { lat, lng, zoom: 18.25 + tall + 0.3 * p, pitch: 62, bearing: (this.facing.get(shot) ?? turn) + way * (14 * p - 7) };
  }
  /** The camera for a shot, this far through it, turned to wherever there's a clear view. */
  private point(x: Piece, p: number): Camera {
    const c = this.plain(x, p), near = x.style === 'snap' || x.shot!.setup ? 1 : ease(clamp(p / (x.style === 'opening' ? TOGETHER * 0.7 : arriveAt(x.shot!))));
    // The opening and the photo have already turned, because people line up to face them.
    if (x.style === 'recall') return c;
    if (x.style === 'clock') { const low = 1 - flatness(p); return { ...c, zoom: c.zoom + x.closer * low, pitch: c.pitch + x.tilt * low, bearing: c.bearing + x.swing * low }; }
    // It's only turned for the end, once it's on its way down from the flat map.
    if (x.style === 'duel' && spotMs(x.shot!)) { const DOWN = downAt(x.shot!), q = ease(clamp((p - DOWN) / (arriveAt(x.shot!) - DOWN))); return { ...c, zoom: c.zoom + x.closer * q, pitch: c.pitch + x.tilt * q }; }
    return { ...c, zoom: c.zoom + x.closer * near, pitch: c.pitch + x.tilt * near, bearing: c.bearing + (LINED.has(x.style) ? 0 : x.swing) };
  }

  /** Where someone is really drawn, if that isn't quite where their phone said: waiting for a bus, or on one. */
  shown: ((who: number, film: number) => LatLng | null) | null = null;
  /** Which way the traffic goes past the stops where someone gets on and off a bus, if those are known. */
  kerbs: ((shot: Shot) => [number | null, number | null]) | null = null;
  private whereIs(i: number, at: number, film: number) { const p = whereAt(this.r.routes[i], at), on = p && this.shown?.(i, film); return on ? { ...p, ...on } : p; }
  /** How many metres of building are between a camera and somewhere. */
  private hidden: ((centre: LatLng, camera: { away: number; pitch: number; bearing: number }, p: LatLng, up: number) => number) | null = null;
  /** The worst of anything between the camera and whoever it's there to see. */
  private walls(c: Camera, film: number): number {
    const { shot } = this.pieceAt(film), at = this.gameAt(film), eye = { away: (1.5 * this.size.h * (78_271.517 * Math.cos(c.lat * RAD))) / 2 ** c.zoom, pitch: c.pitch, bearing: c.bearing };
    const people = c.zoom > 17 && shot ? shot.who.slice(0, 3).flatMap((i) => { const p = this.whereIs(i, at, film); return p && distanceM(p, c) < 40 ? [p] : []; }) : [];
    return Math.max(...(people.length ? people : [c]).map((p) => this.hidden!(c, eye, p, 0.8 + roadAt(p))));
  }
  /** Everyone who's on the screen as a figure and has a building in front of them. */
  private covered(c: Camera, film: number): number[] {
    const { shot } = this.pieceAt(film), at = this.gameAt(film), { w, h } = this.size, metres = (78_271.517 * Math.cos(c.lat * RAD)) / 2 ** c.zoom, eye = { away: 1.5 * h * metres, pitch: c.pitch, bearing: c.bearing };
    const turn = c.bearing * RAD, tilt = c.pitch * RAD;
    return (shot?.who.length ? shot.who : this.r.players.map((_, i) => i)).filter((i) => {
      const p = this.whereIs(i, at, film);
      // Nobody is drawn while they're underground, except all together at the start.
      if (!p || (p.gap && shot?.kind !== 'start')) return false;
      const east = (p.lng - c.lng) * Math.cos(c.lat * RAD) * 111_195, north = (p.lat - c.lat) * 111_195, side = east * Math.cos(turn) - north * Math.sin(turn), ahead = east * Math.sin(turn) + north * Math.cos(turn), depth = eye.away + ahead * Math.sin(tilt);
      if (depth < eye.away * 0.2 || Math.abs((side * eye.away) / depth / metres) > w / 2 || Math.abs((ahead * Math.cos(tilt) * eye.away) / depth / metres) > h / 2) return false;
      // A corner that only just clips them isn't worth cutting into.
      return this.hidden!(c, eye, p, 0.8 + roadAt(p)) > 4;
    });
  }
  /** How much would have to be cut away to see everyone: from 0, a clear view, to 1. It looks a little to each side of them too. */
  private blocked(c: Camera, film: number): number {
    const { shot } = this.pieceAt(film), at = this.gameAt(film), eye = { away: (1.5 * this.size.h * (78_271.517 * Math.cos(c.lat * RAD))) / 2 ** c.zoom, pitch: c.pitch, bearing: c.bearing };
    const people = shot ? shot.who.slice(0, 2).flatMap((i) => { const p = this.whereIs(i, at, film); return p && distanceM(p, c) < 60 ? [p] : []; }) : [];
    let bad = 0, n = 0;
    for (const p of people.length ? people : [c]) for (const [side, up, weight] of shot?.kind === 'start' ? [[0, 0.8, 2], [-4.5, 0.8, 2], [4.5, 0.8, 2]] : [[0, 0.8, 3], [-3.5, 1, 1], [3.5, 1, 1]]) { bad += weight * Math.min(1, this.hidden!(c, eye, side ? travel(p, c.bearing + 90, side) : p, up + roadAt(p)) / 14); n += weight; }
    return bad / n;
  }
  /** Once the buildings are known, tries every way round for each clip, from a little higher and closer in as well, and keeps whichever has the least in the way. */
  look(hidden: NonNullable<Timeline['hidden']>, street?: (p: LatLng) => LatLng) {
    this.hidden = hidden;
    // Nothing should stand between the camera and where they're all going.
    for (const { shot, turn, way } of this.pieces) if (shot && spotMs(shot)) {
      if (street) this.spots_.set(shot, street(shot.place!));
      const c = this.onSpot(shot, turn, way, 0.5), away = (1.5 * this.size.h * (78_271.517 * Math.cos(c.lat * RAD))) / 2 ** c.zoom;
      const bad = (b: number) => [-10, 0, 10].reduce((n, k) => n + hidden(c, { away, pitch: c.pitch, bearing: b + k }, this.spotOf(shot), 0.5), 0);
      this.facing.set(shot, Array.from({ length: 24 }, (_, k) => turn + ((k + 1) >> 1) * 15 * (k % 2 ? 1 : -1)).map((b, k) => ({ b, n: bad(b) + k * 0.05 })).sort((p, q) => p.n - q.n)[0].b);
    }
    for (const x of this.pieces) {
      // So close to someone, there's nowhere else to look from.
      if (x.shot && !this.calm && (x.style === 'shoulder' || x.style === 'round')) {
        const seen = [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95].map((p) => { const c = this.point(x, p), on = whereAt(this.r.routes[x.shot!.who[0]], this.gameAt(x.start + p * x.ms)) ?? c; return this.hidden!(c, { away: (1.5 * this.size.h * (78_271.517 * Math.cos(c.lat * RAD))) / 2 ** c.zoom, pitch: c.pitch, bearing: c.bearing }, on, 1.8 + roadAt(on)); });
        if (seen.filter((m) => m > 2).length < 2) continue;
        // Behind them is clearer than all the way round.
        if (x.style === 'round') { x.style = 'shoulder'; if ([0.05, 0.35, 0.65, 0.95].every((p) => { const c = this.point(x, p), on = whereAt(this.r.routes[x.shot!.who[0]], this.gameAt(x.start + p * x.ms)) ?? c; return this.hidden!(c, { away: (1.5 * this.size.h * (78_271.517 * Math.cos(c.lat * RAD))) / 2 ** c.zoom, pitch: c.pitch, bearing: c.bearing }, on, 1.8 + roadAt(on)) <= 2; })) continue; }
        x.style = x.shot.setup ? 'prey' : 'chase';
      }
      if (!x.shot || this.calm || ['map', 'ring', 'trek', 'closing', 'reveal', 'above', 'wait', 'watch'].includes(x.style)) continue;
      const { shot } = x, main = this.pieces.filter((p) => p.shot && !p.shot.setup), k = main.indexOf(x), before = main[k - 1]?.style, after = main[k + 1]?.style;
      const first = { style: x.style, way: x.way, swing: 0, closer: 0, tilt: 0 };
      let best = this.best(x);
      // If that kind of shot is hopeless here, another might not be.
      if (x.style !== 'duel' && best.bad > 0.3 && TIGHT.has(shot.kind) && !shot.setup && x.style !== 'finale') for (const style of STYLES[shot.kind] ?? []) {
        if (style === first.style || style === before || style === after || !this.suits(shot, style)) continue;
        Object.assign(x, first, { style });
        const other = this.best(x);
        if (other.bad + 0.1 < best.bad) best = other;
      }
      const { bad: _, ...way } = best;
      Object.assign(x, way);
    }
    this.frame(this.size);
  }
  private best(x: Piece): { style: Style; way: number; swing: number; closer: number; tilt: number; bad: number } {
    const shot = x.shot!, { style, way } = x, k = keyAt(shot), fixed = style === 'opening' || style === 'snap', follows = PEOPLE.includes(style) || !!shot.setup;
    const near = shot.setup ? [0.05, 0.3, 0.55, 0.8, 0.98] : style === 'opening' ? [0.2, 0.28, 0.36, 0.44] : style === 'snap' ? [0.02, 0.12, 0.22, 0.32, 0.45, k, 0.85] : style === 'recall' ? [0.04, 0.12, 0.2, 0.28, 0.34] : TIGHT.has(shot.kind) ? [k - 0.16, k - 0.1, k - 0.05, k, k + 0.08, k + 0.16, k + 0.25, k + 0.35] : [0.15, 0.3, 0.45, k, 0.75, 0.9];
    const quick = near.filter((_, i) => i % 3 === 1 || near.length < 5), all = { style, way, swing: 0, closer: 0, tilt: 0 };
    const score = (when: number[], full: boolean) => when.reduce((n, p) => { const c = this.point(x, Math.min(1, p)), film = x.start + Math.min(1, p) * x.ms; return n + (full ? this.blocked(c, film) : Math.min(1, this.walls(c, film) / 14)); }, 0) / when.length;
    Object.assign(x, all);
    const start = score(near, true);
    if (start < 0.01) return { ...all, bad: start };
    const tries: { way: number; swing: number; closer: number; tilt: number; cost: number; bad: number }[] = [];
    // Turning less, or the other way, counts as well: a slow turn can stay in the gap between two buildings.
    for (const turning of fixed ? [1] : [1, 0.25, -1]) for (const tilt of [0, -9, -18]) for (const closer of style === 'ride' ? [0] : shot.setup ? [0, 0.5] : [0, 0.6, 1.1]) for (let s = 0; s < 24; s++) {
      // The line between two people is only worth looking along from one end.
      if ((style === 'line' || style === 'facing') && s > 2) break;
      // From the other side of the road, the bus would hide whoever is waiting for it.
      if (style === 'ride' && s > 3) break;
      const swing = ((s + 1) >> 1) * 15 * (s % 2 ? 1 : -1), cost = (Math.abs(swing) / 180) * (follows ? 0.16 : 0.05) + closer * 0.03 + Math.abs(tilt) * 0.006 + (turning === 1 ? 0 : 0.02);
      if (cost >= start) continue;
      Object.assign(x, { way: way * turning, swing, closer, tilt });
      tries.push({ way: way * turning, swing, closer, tilt, cost, bad: score(quick, false) + cost });
    }
    let best = { ...all, bad: start };
    for (const { cost, bad: rough, ...t } of tries.sort((a, b) => a.bad - b.bad).slice(0, 26)) {
      if (rough >= best.bad + 0.1) continue;
      Object.assign(x, t);
      const bad = score(near, true) + cost;
      if (bad < best.bad) best = { style, ...t, bad };
    }
    return best;
  }
  /** Who has buildings in front of them, and how far to open those up, from 0 to 1. Usually it's nobody. */
  cutsAt(film: number): { who: number; cut: number }[] { return this.open[Math.min(this.open.length - 1, Math.round(film / EVERY_MS))] ?? []; }
  private open: { who: number; cut: number }[][] = [];

  private plain(x: Piece, p: number): Camera {
    const shot = x.shot!, film = x.start + p * x.ms, at = this.gameAt(film), secs = (film - x.start) / 1000, { way, turn } = x, k = keyAt(shot);
    const key = shot.key > shot.from ? k : 0.5, near = clamp(p / (shot.key > shot.from ? arriveAt(shot) : 0.5)), after = clamp((p - key) / (1 - key));
    // A bigger screen shows more, so it can come closer.
    const tall = Math.log2(Math.min(this.size.h, this.size.w * 2) / 780), close = (z: number) => z + tall;
    if (x.style === 'map') {
      const ring = zoneOf(this.r, shot.to), now = zoneOf(this.r, at);
      const see = shot.kind === 'zone' && ring ? [...around(nextZone(this.r, at) ?? ring), ...(now && ring && now.r < ring.r * 2 ? around(now) : [])] : shot.kind === 'far' ? [this.r.start, ...this.subjects(shot, at)] : shot.kind === 'ride' ? [shot.from, mix(shot.from, shot.to, 0.5), shot.to].flatMap((w) => this.subjects(shot, w)) : this.subjects(shot, at);
      const c = this.fit(see, 14.7);
      return { ...c, zoom: c.zoom + 0.12 * p, pitch: 0, bearing: 0 };
    }
    if (x.style === 'ring') {
      // The flat map takes over halfway through.
      const down = lowUntil(shot), wall = this.wallAt(film), now = wall.now ?? zoneOf(this.r, shot.to), ring = wall.aim ?? zoneOf(this.r, shot.to), q = ease(clamp((p - down + (0.03 * ZONE_MS) / x.ms) / ((0.22 * ZONE_MS) / x.ms))), flat = this.fit(ring ? [...around(ring), ...(now && now.r < ring.r * 2 ? around(now) : [])] : this.subjects(shot, at), 13.9);
      if (!now || !ring || this.calm) return { ...flat, pitch: 0, bearing: 0 };
      // It starts where the edge is closest to anybody, because that's who it's about to matter to.
      const all = this.r.players.flatMap((_, i) => { const w = whereAt(this.r.routes[i], shot.key); return w ? [w] : []; }), last = [...all].sort((a, b) => distanceM(b, now) - distanceM(a, now))[0];
      const side = (last ? bearingDeg(ring, last) : turn) + way * (16 * p - 4), then = this.wallAt(x.start + x.ms * down * 0.45).now ?? now, edge = travel(then, side, then.r), face = side + way * 62;
      const low = { ...travel(edge, face, 160), zoom: close(15.4 + 0.3 * p) }, to = dive({ ...flat, zoom: flat.zoom + 0.08 * p }, low, 1 - q);
      return { ...to, pitch: mix(66, 0, q), bearing: face + turnTo(face, 0) * q };
    }
    if ((x.style === 'shoulder' || x.style === 'round') && !this.calm) {
      // Steadied, because nobody's phone knows exactly where they are.
      const who = shot.who[0], on = this.steady(who, at), ahead = this.trailing(who, at, on) ?? this.heading(who, at, shot), lens = (away: number) => Math.log2((78_271.517 * Math.cos(on.lat * RAD) * 1.5 * this.size.h) / away);
      if (x.style === 'shoulder') return { ...travel(on, ahead + way * (7 - 12 * p), 9), zoom: lens(21 - 3 * p), pitch: 80, bearing: ahead + way * (7 - 12 * p) };
      const look = ahead + way * (6 + 168 * ease(clamp((p - 0.3) / 0.45)));
      return { ...travel(on, look, 7), zoom: lens(21), pitch: 79, bearing: look };
    }
    if (shot.setup && !this.calm) {
      const here = (i: number, when = at): LatLng => { const w = whereAt(this.r.routes[i], when); return w ? { lat: w.lat, lng: w.lng } : this.r.start; }, [a, b] = shot.who, prey = here(a), push = 0.35 * p;
      const hunter = b === undefined ? prey : here(b), gap = distanceM(hunter, prey), along = gap > 8 ? bearingDeg(hunter, prey) : this.heading(a, at, shot);
      switch (x.style) {
        case 'stalk': { const ahead = this.heading(b!, at, shot), look = ahead + turnTo(ahead, along) * 0.5; return { ...travel(hunter, look + x.swing, 7), zoom: close(19.55) + push, pitch: 77, bearing: look + way * (9 - 12 * p) }; }
        case 'prey': { const back = this.heading(a, at, shot) + 180, look = back + turnTo(back, along + 180) * 0.35; return { ...travel(prey, look + x.swing, 5), zoom: close(19.75) + push, pitch: 76, bearing: look + way * (16 - 20 * p) }; }
        case 'above': { const both = this.fit([prey, hunter], PEOPLE_FROM - 0.25, 26); return { ...both, zoom: both.zoom + 0.2 * p, pitch: 12, bearing: along + 90 + way * 14 * p }; }
        case 'wait': { const look = bearingDeg(prey, shot.place!); return { ...travel(prey, look, Math.min(17, distanceM(prey, shot.place!) * 0.3)), zoom: close(18.55) + push, pitch: 72, bearing: look + way * (16 - 20 * p) }; }
        default: { const to = shot.place ?? prey, look = distanceM(prey, to) > 6 ? bearingDeg(prey, to) : this.heading(a, at, shot); return { ...travel(prey, look + x.swing, 8), zoom: close(19.35) + push, pitch: 75, bearing: look + way * (18 - 14 * p) }; }
      }
    }
    if (this.calm) return { ...this.fit(this.subjects(shot, at), 16.5), pitch: 40, bearing: 0 };
    if (x.style === 'opening') {
      const all = this.fit(this.subjects(shot, at), 16.2), { start } = this.r, q = ease(clamp(p / TOGETHER / 0.8)), out = ease(clamp(((p - TOGETHER) / (1 - TOGETHER)) * 1.5));
      return { lat: mix(start.lat, all.lat, out), lng: mix(start.lng, all.lng, out), zoom: mix(mix(11.7, close(STREET + 0.15), q), Math.max(all.zoom, 14.9), out), pitch: mix(mix(0, 74, q), 50, out), bearing: turnTo(0, lineUp(x)) * q + way * 70 * out };
    }
    if (x.style === 'ride') {
      const trip = shot.trip!, who = shot.who[0], spot = (t: number): LatLng => { const q = whereAt(this.r.routes[who], t); return q ? { lat: q.lat, lng: q.lng } : this.r.start; }, [a, b] = trip.ends ?? [spot(trip.from), spot(trip.to)];
      // Seen from the pavement, looking back at the bus as it comes, so that it never hides whoever is waiting.
      const ways = this.kerbs?.(shot), face = (k: 0 | 1, one: number, two: number) => (ways?.[k] ?? bearingDeg(spot(one), spot(two))) + 180 - 24, first = face(0, trip.from + 2_000, trip.from + 22_000), second = face(1, trip.to - 24_000, trip.to - 3_000);
      const u = clamp((p - BUS_GO) / (BUS_THERE - BUS_GO)), up = ease(clamp(u / 0.3)) * ease(clamp((1 - u) / 0.3)), far = Math.max(120, distanceM(a, b)), low = close(20.05), close_ = this.r.players.flatMap((_, i) => {
        // Far enough out to see any chasers who were near them as it left, or on the way.
        if (i === who || sideAt(this.r, i, trip.from) !== 'chaser') return [];
        const gaps = [0, 0.15, 0.3, 0.45, 0.6].map((q) => { const t = mix(trip.from, trip.to, q), c = whereAt(this.r.routes[i], t); return c ? distanceM(c, spot(t)) : Infinity; }), m = Math.min(...gaps);
        return m < 450 ? [m] : [];
      }), high = Math.min(17.2, close(17.35 - Math.log2(far / 320)), close(17.2 - Math.log2(Math.max(0, ...close_, 120) / 120))), along = bearingDeg(a, b) + way * 16;
      const on = this.shown?.(who, film) ?? spot(at), zoom = p < BUS_GO ? low + 0.35 * (p / BUS_GO) : p > BUS_THERE ? low + 0.35 - 0.1 * after : low + 0.35;
      return { lat: on.lat, lng: on.lng, zoom: mix(zoom, high, up), pitch: mix(75, 40, up), bearing: u < 0.5 ? first + 9 * (p / BUS_GO) * Number(u <= 0) + 9 * Number(u > 0) + turnTo(first + 9, along) * ease(clamp(u / 0.4)) : along + turnTo(along, second) * ease(clamp((u - 0.6) / 0.4)) + 9 * after };
    }
    if (x.style === 'trek') {
      const look = (f: number) => { const g = this.gameAt(f), q = whereAt(this.r.routes[shot.who[0]], g); return q ? { lat: q.lat, lng: q.lng } : this.r.start; };
      const { beat, p: q } = beatAt(x, film);
      if (beat.mode === 'rest') { const all = Array.from({ length: 24 }, (_, i) => whereAt(this.r.routes[shot.who[0]], mix(shot.from, shot.to, i / 23))).filter((v) => v !== null), c = this.fit(shot.kind === 'far' ? [...all, this.r.start] : all, 15.4, 260), flat = c.zoom < 14.3; return { ...c, zoom: c.zoom + 0.1 * q, pitch: flat ? 0 : 46, bearing: flat ? 0 : way * 12 }; }
      const on = look(Math.min(x.start + x.ms - 1, film + 250)), train = beat.mode === 'train', across = Math.min(this.size.w, this.size.h * 0.75);
      // Slow enough to follow, however fast they were going.
      const speed = distanceM(look(film - 400), look(Math.min(x.start + x.ms - 1, film + 400))) / 0.8, zoom = Math.log2((78_271.517 * Math.cos(on.lat * RAD) * across * 0.5) / Math.max(1, speed));
      if (train) { const line = this.fit(beat.stations ?? [on], 13.6, 500); return { lat: mix(line.lat, on.lat, 0.35), lng: mix(line.lng, on.lng, 0.35), zoom: Math.min(13.7, line.zoom + 0.15), pitch: 0, bearing: 0 }; }
      return { ...on, zoom: Math.min(beat.mode === 'bus' ? 16 : 16.7, Math.max(shot.kind === 'trek' ? 14.9 : 14.6, zoom)) + 0.15 * q, pitch: 56, bearing: way * (14 + 10 * Math.sin(secs * 0.35)) };
    }
    if (x.style === 'reveal') {
      const before = this.pieces.slice(0, this.pieces.indexOf(x)).reverse().find((p) => p.shot), from = before?.shot ? this.point(before, 1) : { ...this.fit([this.r.start], 16), pitch: 60, bearing: 0 }, { exits, at: when } = lapOf(this.r, shot);
      if (!exits.length) return from;
      const stops = [from, ...exits.map((e) => e.p)], rise = when[0] - (when[1] ?? 1) + when[0], first = Math.max(0.04, Math.min(rise, when[0] * 0.55));
      const leg = when.findIndex((w) => p < w), i = leg < 0 ? stops.length - 2 : leg, u = leg < 0 ? 1 : clamp((p - (i ? when[i - 1] : first)) / (when[i] - (i ? when[i - 1] : first)));
      const a = stops[i], b = stops[i + 1], way_ = (k: number) => bearingDeg(stops[k], stops[k + 1]), far = distanceM(a, b);
      // It slows down at each one, and it's higher up the further it has to go, but never so high that the city is only a map.
      const on = ease(clamp((u - 0.1) / 0.8)), high = Math.max(14.72, 15.9 - Math.log2(Math.max(1, far / 450))), turn_ = i ? ease(clamp(u / 0.6)) : ease(clamp(p / when[0])), was = i ? way_(i - 1) : from.bearing;
      const up = ease(clamp(p / Math.max(first, when[0] * 0.5))), stop = close(15.75), over = i ? mix(stop, high, Math.sin(Math.PI * u) ** 0.8) : mix(mix(from.zoom, high, up), stop, ease(clamp((u - 0.5) / 0.5)));
      const past = leg < 0 ? ((p - when.at(-1)!) / (1 - when.at(-1)!)) * 90 : 0, bearing = was + turnTo(was, way_(i)) * turn_;
      return { ...travel({ lat: mix(a.lat, b.lat, on), lng: mix(a.lng, b.lng, on) }, bearing, past), zoom: over, pitch: mix(from.pitch, 60, up), bearing: bearing + way * past * 0.2 };
    }
    if (x.style === 'recall') {
      const who = shot.who[0], route = this.r.routes[who], seen = (t: number) => { const q = whereAt(route, t); return q ? { lat: q.lat, lng: q.lng } : this.r.start; }, on = seen(at), beats = shot.beats!;
      const all = [beats[0].from, ...route.filter((s) => s.at > beats[0].from && s.at < shot.key).map((s) => s.at), shot.key].map(seen), c = this.fit(shot.kind === 'far' ? [...all, this.r.start] : all, 13.9, 260), q = ease(clamp((p - STOP) / (UP - STOP)));
      const low = { ...on, zoom: close(mix(18.3, 19.7, ease(clamp(p / STOP)))) + x.closer }, to = dive(c, low, 1 - q), facing = turn + x.swing + way * 24 * p;
      return { ...to, zoom: to.zoom + 0.06 * clamp((p - UP) / (1 - UP)), pitch: mix(72 + x.tilt, 0, ease(clamp(q * 1.2))), bearing: facing + turnTo(facing, 0) * q };
    }
    if (x.style === 'edge' && shot.place) {
      // Past their shoulder towards the trap, so that both they and the edge of it are in the picture.
      const on = this.steady(shot.who[0], at), near_ = whereAt(this.r.routes[shot.who[0]], shot.key) ?? on, look = bearingDeg(near_, shot.place);
      return { ...travel(on, look, 16), zoom: mix(close(18), close(18.6), ease(near)) - 0.3 * ease(after), pitch: 46, bearing: look + way * (26 - 30 * p) };
    }
    if (x.style === 'duel') {
      const DOWN = downAt(shot), there = arriveAt(shot), seen = [0, 0.33, 0.66, 1].flatMap((t) => shot.who.flatMap((i) => whereAt(this.r.routes[i], mix(shot.from, shot.key, t)) ?? [])), q = ease(clamp((p - DOWN) / (there - DOWN)));
      const high = this.fit([...seen, ...(shot.place ? [shot.place] : [])], 16.3), at_ = whereAt(this.r.routes[shot.who[0]], shot.key) ?? this.r.start, low = this.fit(shot.who.slice(0, shot.kind === 'race' || hunt(shot) ? 1 : 2).map((i) => whereAt(this.r.routes[i], shot.key) ?? at_).filter((v) => distanceM(v, at_) < 60), close(STREET), 11), to = dive({ ...high, zoom: high.zoom + 0.1 * p }, low, q);
      // When nobody won, it comes only as close as it can with everyone still in the picture.
      if (shot.kind === 'lost') { const all = this.fit(shot.who.flatMap((i) => whereAt(this.r.routes[i], at) ?? []), close(18.4), 70), near_ = dive({ ...high, zoom: high.zoom + 0.1 * p }, all, q); return { ...near_, pitch: mix(high.zoom < 14.2 ? 0 : 44, 56, q), bearing: turn - way * 50 * (1 - q) + way * 10 * after }; }
      const spot = spotMs(shot);
      if (!spot) return { ...to, zoom: to.zoom - 0.5 * ease(after), pitch: mix(high.zoom < 14.2 ? 0 : 44, 73, q), bearing: turn - way * 50 * (1 - q) + way * 14 * after };
      // First where they have to get to, then up to the flat map to watch everyone on their way, and down again at the end.
      const t = (p * x.ms) / spot, up = ease(clamp((t - 0.68) / 0.5)), first = this.onSpot(shot, turn, way, t), flat = high.zoom + 0.1 * p;
      if (up < 1) return { ...dive({ ...high, zoom: flat }, first, 1 - up), pitch: mix(first.pitch, 0, ease(clamp(up * 1.15))), bearing: first.bearing + turnTo(first.bearing, 0) * up };
      return { ...to, zoom: to.zoom - 0.5 * ease(after), pitch: mix(0, 73, q), bearing: turnTo(0, turn + x.swing) * q + way * 14 * after };
    }
    if (x.style === 'watch') {
      // Everywhere they go while it's watching, so that it hardly has to move.
      const all = [0, 0.33, 0.66, 1].flatMap((q) => shot.who.flatMap((i) => whereAt(this.r.routes[i], mix(shot.from, shot.to, q)) ?? [])), c = this.fit([...all, ...(shot.watch ?? [])], 16.7, 110), flat = c.zoom < 14.05;
      return { ...c, zoom: (flat ? Math.min(13.8, c.zoom + 0.25) : Math.max(14.65, c.zoom + 0.25)) + 0.16 * p, pitch: flat ? 0 : 42, bearing: flat ? 0 : way * (14 * p - 7) };
    }
    if (x.style === 'clock') {
      const all = [0, 0.33, 0.66, 1].flatMap((q) => shot.who.flatMap((i) => whereAt(this.r.routes[i], mix(shot.from, shot.key, q)) ?? [])), c = this.fit(all, 16.4, 90), q = flatness(p), on = this.steady(shot.who[0], p < 0.5 ? shot.from : Math.max(at, shot.key - 4_000));
      const low = { ...on, zoom: close(p < 0.5 ? mix(19.3, 19.9, clamp(p / CLOCK_UP)) : STREET - 0.1 - 0.4 * ease(after)) }, flat = c.zoom < 14.5, facing = turn + way * 16 * p;
      return { ...dive({ ...c, zoom: c.zoom + 0.1 * p }, low, 1 - q), pitch: mix(73, flat ? 0 : 40, q), bearing: facing + turnTo(facing, flat ? 0 : way * 8) * q };
    }
    if (x.style === 'snap' && shot.place) {
      const q = ease(clamp((p - SNAP) / (k - SNAP + 0.02))), c = shot.place, low = travel(c, snapAt(x) - 90, 1.3);
      return { lat: mix(low.lat, c.lat, q), lng: mix(low.lng, c.lng, q), zoom: mix(close(STREET + 0.75 + 0.5 * p), close(16.75), q) - 0.5 * ease(after), pitch: mix(77, 66, q), bearing: snapAt(x) + way * (22 * q + 20 * after) };
    }
    if (x.style === 'closing') {
      const z = this.wallAt(film).now ?? this.r.zones.at(-1), last = this.r.zones.at(-1);
      if (!z || !last) return { ...this.fit(this.subjects(shot, at), 15), pitch: 0, bearing: 0 };
      const q = ease(clamp((p - 0.38) / 0.4)), up = this.fit([...around(z), ...around(last)], 15), down = this.fit(around(last), 16.2);
      return { lat: mix(up.lat, down.lat, q), lng: mix(up.lng, down.lng, q), zoom: mix(up.zoom, down.zoom + 0.9, q), pitch: mix(0, 68, q), bearing: way * 130 * ease(clamp((p - 0.38) / 0.62)) };
    }
    // The middle of a trap can be a long way from whoever is at the edge of it, so a close-up is about them.
    const all = this.fit(this.subjects(x.hard && shot.kind === 'trap' && shot.who.length ? { ...shot, place: undefined } : shot, at), 16.5), tight = TIGHT.has(shot.kind);
    const here = (i: number, when: number): LatLng => { const q = whereAt(this.r.routes[i], when); return q ? { lat: q.lat, lng: q.lng } : this.r.start; };
    // Whoever it's about, just before it happens, and how close that lets the camera come.
    const pair = tight && shot.who.length ? this.fit(shot.who.map((i) => here(i, shot.key)).filter((q, _, [one]) => distanceM(q, one) < 160), close(STREET), 11) : null;
    const centre = (): LatLng => on_ ?? shot.place ?? (shot.who.length ? here(shot.who[0], shot.key) : this.fit(this.subjects(shot, shot.key), 16));
    // Straight after a build-up it's already close, because going back up would turn everyone into dots again.
    const hard = x.hard && pair ? ease(near) : null, on_ = hard === null ? pair : { ...pair!, lat: mix(all.lat, pair!.lat, hard), lng: mix(all.lng, pair!.lng, hard) };
    /** Comes in from `z` to the street, slowly at first. */
    const into = (z: number, more = 0) => (pair ? mix(hard === null ? z : Math.max(z, close(18.75)), Math.min(close(STREET), pair.zoom + more), ease(near) ** 1.4) - (shot.scene ? 0.1 : 0.55) * ease(after) : z);
    switch (x.style) {
      case 'line': case 'facing': {
        const a = here(shot.who[0], at), b = here(shot.who[1], at), [from, to] = x.style === 'line' ? [b, a] : [a, b], far = distanceM(a, b), along = bearingDeg(from, to);
        const big = Math.max(18.45, close(Math.min(19.9, 20.05 - Math.log2(Math.max(1, far / 20)))));
        return { lat: mix(from.lat, to.lat, 0.42), lng: mix(from.lng, to.lng, 0.42), zoom: mix(x.hard ? Math.max(18.3, big - 0.35) : close(17.2), big, ease(near)) - 0.2 * ease(after), pitch: 75, bearing: along + way * (17 - 24 * p) };
      }
      case 'chase': case 'side': case 'hunter': {
        const who = x.style === 'hunter' ? shot.who.at(-1)! : shot.who[0], on = here(who, at);
        let ahead = this.heading(who, at, shot);
        const quarry = x.style === 'hunter' ? here(shot.who[0], at) : null;
        if (quarry && distanceM(on, quarry) > 12) ahead += turnTo(ahead, bearingDeg(on, quarry)) * clamp(distanceM(on, quarry) / 40);
        const speed = distanceM(here(who, at - 4_000), here(who, at + 4_000)) / 8, rate = ((shot.key - shot.from) / (x.ms * k)) * speed;
        // The faster the film goes by, the further back it has to be.
        const base = close(x.hard || !pair ? 18.6 : x.style === 'side' ? 16.9 : 17.25) - Math.min(1.1, Math.max(0, Math.log2(Math.max(1, rate) / 32)));
        const zoom = pair ? into(base, x.style === 'side' ? 0 : 0.9) : base + 0.35 * ease(near) - 0.5 * ease(after), q = pair ? ease(near) * (x.style === 'side' ? 1 : 0.6) : 0;
        const look = travel(on, ahead + x.swing, x.style === 'side' ? 0 : 25 * (1 - q)), c = pair ? { lat: mix(look.lat, pair.lat, q), lng: mix(look.lng, pair.lng, q) } : look;
        return { ...c, zoom, pitch: x.style === 'side' ? 66 + 8 * q : 73 - 5 * after, bearing: x.style === 'side' ? ahead + way * (pair ? mix(82, 24, ease(near)) + 16 * after : 82 - 24 * p) : ahead + way * (10 * Math.sin(secs * 0.7)) + way * 38 * ease(after) };
      }
      case 'drop': { const q = ease(near), c = pair ?? all; return { lat: mix(all.lat, c.lat, q), lng: mix(all.lng, c.lng, q), zoom: pair ? into(Math.min(all.zoom, 16.4)) : mix(all.zoom - 2.1, all.zoom + 0.25, q) - 0.25 * after, pitch: mix(hard !== null ? 48 : pair ? 20 : 8, pair ? 72 : 64, q), bearing: turn + way * (70 * q + 30 * after) }; }
      case 'pull': { const q = ease(clamp(p * 1.15)), c = centre(); return { lat: mix(c.lat, all.lat, q), lng: mix(c.lng, all.lng, q), zoom: mix(close(pair ? 18.9 : 17.5), Math.min(all.zoom, close(pair ? 17 : 16.1)), q), pitch: mix(77, 48, q), bearing: turn + way * 40 * p }; }
      case 'tripod': return { ...centre(), zoom: pair ? into(close(17.6)) : close(16.95) + 0.3 * ease(near), pitch: pair ? 74 : 70, bearing: turn + way * 26 * p };
      case 'sweep': { const c = centre(), back = mix(hard === null ? 520 : 30, 0, ease(near)), to = turn + way * 14 * p; return { ...travel(c, to + 180, back), zoom: pair ? into(close(16.6)) : close(16.6), pitch: mix(76, 62, ease(near)), bearing: to }; }
      case 'finale': { const c = centre(), q = ease(near), out = ease(clamp((after - 0.35) / 0.65)); return { ...c, zoom: mix(close(hard === null ? 15.2 : 18.6), pair?.zoom ?? close(17.5), q) - 2.2 * out, pitch: mix(hard === null ? 48 : 66, 77, q) - 22 * out, bearing: turn + way * (250 * near ** 0.8 + 110 * after) }; }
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
  /** Which way someone is from where they were a few steps ago, so that a camera behind them goes round corners the way they did. Null if they haven't moved. */
  private trailing(who: number, at: number, on: LatLng): number | null {
    for (let back = 4_000; back < 90_000; back += 1_000) { const p = whereAt(this.r.routes[who], at - back); if (!p || p.gap) return null; if (distanceM(p, on) > 10) return bearingDeg(p, on); }
    return null;
  }
  /** Where someone is, averaged over a few seconds. */
  private steady(who: number, at: number): LatLng {
    const all = [-7, -4, -2, 0, 2, 4, 7].flatMap((s) => { const p = whereAt(this.r.routes[who], at + s * 1000); return p && !p.gap ? [p] : []; }), n = all.length;
    return n ? { lat: all.reduce((t, p) => t + p.lat, 0) / n, lng: all.reduce((t, p) => t + p.lng, 0) / n } : this.r.start;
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
    const first = out[0], reach = 1_500;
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
