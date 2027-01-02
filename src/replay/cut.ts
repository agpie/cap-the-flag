/**
 * Cuts a whole game down to a few minutes: the biggest moments, more or less in order.
 * In Zombies everyone gets at least one clip. In the classic game it follows the runner
 * through the head start, and nobody is shown just for the sake of it.
 */
import { distanceM, type LatLng } from '../geo';
import type { Scene } from '../kit/card';
import type { Circle, Moment, MomentKind, Replay, Snap, Trip } from './types';
import { whereAt } from './route';
import { tales, type TaleKind } from './tales';
import { aboutCatch, diceOf } from './words';

export interface Shot {
  /** What part of the game it covers, and when the moment itself is. */
  from: number; key: number; to: number;
  /** How long it's on screen. */
  ms: number;
  who: number[];
  /** Somewhere to keep in the picture as well. */
  place?: LatLng;
  kind: MomentKind | 'close' | 'dodge' | 'journey' | 'start' | 'ride' | 'far' | 'trek' | 'alone' | TaleKind;
  title: string; words: string;
  /** Something true about this one that sets it apart. */
  fact: string;
  /** What happens to whoever a card hit. */
  scene?: Scene;
  /** It goes back in time a little, to what someone else was doing. */
  meanwhile?: boolean;
  /** Photos to hold up, and how much longer the clip is for them. */
  photos?: Snap[]; photoMs?: number;
  /** When a race, a meeting or a showdown began, and what to say about it until it's over. */
  began?: number; intro?: { title: string; words: string };
  /** The bus someone is on, in a clip about that. */
  trip?: Trip;
  /** What's shown to build up to it, cutting straight from each to the next. */
  lead?: Lead[];
  /** Places to keep in the picture besides the people, and lines from someone to where they're going. */
  watch?: LatLng[]; lines?: [who: number, to: LatLng][];
  /** The size the zone was the last time anyone saw it, if it has closed in since without a clip of its own. */
  was?: Circle;
  /** Straight on from the clip before, at the same moment: whoever won a showdown, and then whoever lost it. */
  next?: boolean;
  /** Which zones close in, for a clip of that. Several go together, straight from the first size to the last, if nothing happened in between. */
  rings?: number[];
  /** There's only one runner left. */
  alone?: boolean;
  /** This is part of a build-up, and not the moment itself. */
  setup?: boolean;
  /** Each stretch of someone's journey, and how long it's on screen. The longest trip and the furthest anyone got draw it all at once, with time standing still. */
  beats?: Beat[];
}
/**
 * Ways to build up to something:
 * - stalk: low behind a chaser, looking along at whoever they're after
 * - prey: in front of whoever is being chased, with the chaser coming up behind them
 * - above: straight down on both of them, with how far apart they are
 * - wait: over someone's shoulder, with the trap they haven't noticed ahead of them
 * - approach: behind someone on their way to a flag or an exit
 * - shoulder: just behind the last runner, as if you were playing them
 */
export type LeadStyle = 'stalk' | 'prey' | 'above' | 'wait' | 'approach' | 'shoulder';
export interface Lead { style: LeadStyle; from: number; to: number; ms: number; title: string; words: string; place?: LatLng; /** Somebody other than whoever the clip is about. */ who?: number[] }
/** Walking, one ride, or the whole journey from above at the end of it. */
export interface Beat { from: number; to: number; ms: number; name: string; colour: string; words: string; mode: 'walk' | 'rest' | Trip['mode']; stations?: NonNullable<Trip['parts'][number]['stations']> }
interface Pick extends Omit<Shot, 'from' | 'to' | 'ms'> { moment: Moment; score: number; before: number; after: number; ms: number }

const SEC = 1000, MIN = 60 * SEC;
/** How much each kind of moment matters, how much of the game to show either side of it, and how long for. */
const WORTH: Record<Shot['kind'], [score: number, before: number, after: number, ms: number]> = {
  start: [100, 0, 90, 13_000],
  caught: [90, 95, 14, 11_000], escaped: [200, 110, 3, 15_000], survived: [200, 90, 3, 14_500],
  flag: [80, 45, 14, 13_500], exits: [300, 0, 40, 9_000], trap: [70, 75, 25, 12_000], close: [62, 90, 30, 10_500],
  endgame: [95, 10, 240, 14_000], zone: [300, 10, 240, 9_500], lost: [64, 70, 20, 10_000], found: [50, 75, 14, 10_000],
  dodge: [66, 40, 24, 10_000], bus: [72, 12, 22, 15_500],
  race: [68, 85, 12, 17_500], pass: [50, 75, 14, 9_500], potato: [46, 60, 14, 9_000], meet: [50, 80, 14, 17_000], showdown: [60, 15, 60, 9_500],
  together: [22, 15, 60, 6_500], racing: [34, 10, 60, 8_000], holding: [24, 20, 50, 6_500],
  curse: [30, 12, 60, 8_000], handicap: [4, 10, 35, 4_500], power: [4, 10, 35, 4_500], challenge: [24, 50, 15, 6_000], stray: [40, 30, 15, 7_500], journey: [10, 26, 30, 7_500], alone: [150, 26, 12, 8_500], trek: [100, 0, 0, 0],
  ride: [44, 20, 20, 10_500], far: [40, 90, 20, 10_500],
  // The small stories. See tales.ts.
  hide: [60, 50, 45, 11_000], late: [50, 22, 16, 8_000], uturn: [52, 38, 40, 9_500], vanish: [54, 60, 25, 11_000], cross: [44, 40, 25, 9_000], trains: [42, 60, 60, 9_500],
  turned: [50, 34, 30, 10_000], pack: [56, 60, 25, 10_500], sweep: [40, 20, 110, 9_500], outrun: [60, 50, 25, 10_000],
  dare: [62, 0, 22, 17_000], cursed: [50, 45, 240, 10_500], choose: [76, 75, 45, 9_500], guard: [58, 75, 45, 9_500], swap: [72, 80, 45, 9_500],
};
/** Playing a card or finishing a challenge is only someone walking along, so there's nothing to watch. Curses still count towards what kind of player someone was. */
/** These are seen from above, so it doesn't matter if somebody is underground for some of it. */
export const WATCHED: ReadonlySet<Shot['kind']> = new Set(['vanish', 'trains', 'pack', 'sweep', 'cursed', 'choose', 'guard', 'swap']);
const DULL: ReadonlySet<Shot['kind']> = new Set(['power', 'handicap', 'curse', 'challenge']);
/** The very last moment gets the longest clip. */
const LAST_MS = 15_500;
/** How much longer a clip is when there's a photo in it. */
const PHOTO_MS = 4_500;
/** How long a race or a rendezvous spends at the place they have to get to, before anything else. */
export const SPOT_MS = 3_600;
/** How far back in time a clip can go, to follow someone else. There's more going on early in a game. */
const BACK_MS = 6 * MIN, EARLY_BACK_MS = 11 * MIN;
/** Two moments closer together than this are one, if they're about the same people. */
const APART = 45 * SEC;
/** A runner and a chaser this close, without a catch, is worth seeing. */
const CLOSE_M = 70, CAUGHT_SOON = 3 * MIN;

/** A chaser this close to the edge of a trap, who never set it off, had a lucky escape. */
export const DODGE_M = 25;

/** A runner until they're caught, and a chaser from then on. */
export const sideAt = (r: Replay, i: number, at: number): 'runner' | 'chaser' => { const p = r.players[i]; return p.side === 'chaser' || (r.game === 'zombies' && p.caught !== undefined && at >= p.caught) ? 'chaser' : 'runner'; };
const short = (m: number) => `${Math.max(5, Math.round(m / 5) * 5)} m`;

/** The nearest miss each time a chaser got near someone and didn't catch them. */
export function closeCalls(r: Replay): (Moment & { metres: number })[] {
  const out: (Moment & { metres: number })[] = [];
  const step = 10 * SEC;
  r.players.forEach((p, i) => {
    if (p.side !== 'runner') return;
    const gone = p.caught ?? (r.moments.some((m) => m.kind === 'caught' && m.who.includes(i)) ? r.ms : Infinity);
    let best: { at: number; m: number; by: number } | null = null;
    const done = () => {
      if (best && gone - best.at > CAUGHT_SOON) out.push({ at: best.at, kind: 'found', who: [i, best.by], title: 'Close call', words: best.m < 15 ? `${r.players[best.by].name} goes right past ${p.name}` : `${r.players[best.by].name} gets within ${short(best.m)} of ${p.name}`, metres: best.m });
      best = null;
    };
    // Everyone is together at the start, so give them a moment to spread out.
    for (let at = 2 * MIN; at < Math.min(r.ms, gone); at += step) {
      const here = whereAt(r.routes[i], at);
      // Coming up out of the Tube beside someone is too sudden to watch.
      if (!here || here.gap || whereAt(r.routes[i], at - 12 * SEC)!.gap) { done(); continue; }
      let near: { m: number; by: number } | null = null;
      r.players.forEach((_, c) => {
        if (c === i || sideAt(r, c, at) !== 'chaser') return;
        const there = whereAt(r.routes[c], at);
        if (!there || there.gap || whereAt(r.routes[c], at - 12 * SEC)!.gap) return;
        const m = distanceM(here, there);
        if (!near || m < near.m) near = { m, by: c };
      });
      const n = near as { m: number; by: number } | null;
      if (!n || n.m > CLOSE_M * 2) done();
      else if (n.m <= CLOSE_M && (!best || n.m < (best as { m: number }).m)) best = { at, ...n };
    }
    done();
  });
  return out;
}

/** Each time a chaser walked right by a trap without going in. They usually had no idea. */
export function dodges(r: Replay): (Moment & { metres: number; trap: number })[] {
  const out: (Moment & { metres: number; trap: number })[] = [], step = 4 * SEC;
  r.traps.forEach((trap, n) => {
    // Nobody walks into one that its owner sets off.
    if (trap.manual) return;
    r.players.forEach((p, i) => {
      if (i === trap.by) return;
      let best: { at: number; m: number } | null = null, inside = false;
      const done = (at: number) => { if (best && !inside && !(trap.hit === i && trap.at !== null && trap.at - at < CAUGHT_SOON)) out.push({ at: best.at, kind: 'trap', who: [i], title: `${p.name} just misses a trap`, words: `${r.players[trap.by].name}’s ${trap.title} was ${best.m < 7.5 ? 'right there' : `${short(best.m)} away`}`, place: { lat: trap.lat, lng: trap.lng }, metres: best.m, trap: n }); best = null; inside = false; };
      const end = Math.min(r.ms, trap.at ?? Infinity);
      let at = trap.set + 20 * SEC;
      for (; at < end; at += step) {
        const here = whereAt(r.routes[i], at);
        if (!here || here.gap || sideAt(r, i, at) !== 'chaser' || whereAt(r.routes[i], at - 12 * SEC)!.gap) { done(at); continue; }
        const m = distanceM(here, trap) - trap.r;
        if (m > DODGE_M * 3) done(at);
        else if (m <= 0) inside = true;
        else if (m <= DODGE_M && (!best || m < (best as { m: number }).m)) best = { at, m };
      }
      done(at);
    });
  });
  // Two people going past together only had one narrow escape.
  return out.filter((x, n) => !out.some((y, k) => y.trap === x.trap && Math.abs(y.at - x.at) < 3 * MIN && (y.metres < x.metres || (y.metres === x.metres && k < n))));
}

/** When someone covered the most ground, for anyone who would otherwise be left out. */
function journey(r: Replay, i: number): Pick | null {
  const steps = r.routes[i];
  if (steps.length < 2) return null;
  let best = { at: 0, m: -1 };
  for (let at = MIN; at < Math.max(MIN + 1, r.ms - MIN); at += 30 * SEC) {
    // Out in the open all the way through, or there'd be nobody to see.
    const all = [-35, -18, 0, 18, 35].map((s) => whereAt(steps, at + s * SEC)!), m = all.some((p) => p.gap) ? 0 : distanceM(all[0], all[4]);
    if (m > best.m) best = { at, m };
  }
  const side = sideAt(r, i, best.at);
  return pick(r, { at: best.at, kind: 'power', who: [i], title: r.players[i].name, words: side === 'runner' ? 'On the run' : 'On the hunt' }, 'journey');
}

/** Somebody on the move in the middle of a quiet stretch, and how far they are from the other side. Whoever has been seen the least goes first. */
function checkIn(r: Replay, from: number, to: number, chosen: readonly Pick[]): Pick | null {
  const seen = (i: number) => chosen.filter((p) => p.who[0] === i).length, all = r.players.map((_, i) => i).filter((i) => r.routes[i].length > 1).sort((a, b) => seen(a) - seen(b) || a - b);
  for (const i of all) {
    let best = { at: 0, m: 30 };
    for (let at = from + (to - from) * 0.3; at < from + (to - from) * 0.7; at += 15 * SEC) { const steps = [-35, -18, 0, 18, 35].map((s) => whereAt(r.routes[i], at + s * SEC)!), m = steps.some((p) => p.gap) ? 0 : distanceM(steps[0], steps[4]); if (m > best.m) best = { at, m }; }
    if (!best.at) continue;
    const { at } = best, side = sideAt(r, i, at), here = whereAt(r.routes[i], at)!, other = all.filter((k) => sideAt(r, k, at) !== side).map((k) => ({ k, m: distanceM(whereAt(r.routes[k], at)!, here) })).sort((a, b) => a.m - b.m)[0], far = other && (other.m < 950 ? `${Math.max(10, Math.round(other.m / 10) * 10)} m` : `${(other.m / 1000).toFixed(1)} km`);
    return pick(r, { at: Math.round(at), kind: 'power', who: [i], title: `${r.players[i].name} is ${side === 'runner' ? 'on the run' : 'still searching'}`, words: other ? `${r.players[other.k].name} is ${far} away` : '' }, 'journey');
  }
  return null;
}

function pick(r: Replay, m: Moment, kind: Shot['kind'] = m.kind, extra = 0): Pick {
  const [score, before, after] = WORTH[kind] ?? WORTH.power;
  let ms = (WORTH[kind] ?? WORTH.power)[3];
  const flag = kind === 'flag' ? r.flags.findIndex((f) => f.at === m.at) : -1, shown = r.photos.find((p) => p.flag === flag);
  // Long enough to follow both of them.
  if ((kind === 'found' || kind === 'lost') && m.began !== undefined) ms = 15_500;
  const set = m.began === undefined ? undefined : r.moments.find((x) => x.at === m.began && ['together', 'racing', 'showdown'].includes(x.kind));
  // Time to see where it is, before it goes up to watch everyone on their way.
  if ((kind === 'race' || kind === 'meet') && m.place) ms += SPOT_MS;
  // A moment to rise, and then a stop at each exit.
  if (kind === 'exits') ms = 1_500 + 1_900 * Math.max(1, r.exits.length);
  const photos = m.snaps ?? (shown && flag >= 0 ? [{ by: m.who[0] ?? 0, jpeg: shown.jpeg, caption: r.flags[flag].name }] : undefined), extra_ = m.snaps?.length ? PHOTO_MS : 0;
  // It starts once they're back up on the street, if they'd only just got off a train.
  let lead = before * SEC;
  if (kind === 'trap' || kind === 'dodge') { const steps = r.routes[m.who[0]]; for (let i = 1; i < steps.length && steps[i].at < m.at; i++) if (steps[i].gap && distanceM(steps[i - 1], steps[i]) > 150) lead = Math.min(before * SEC, Math.max(5 * SEC, m.at - steps[i].at - SEC)); }
  return { key: m.at, kind, who: m.who, place: m.place, title: m.title, words: m.words ?? '', fact: '', ...(m.scene ? { scene: m.scene } : {}), ...(m.began !== undefined ? { began: m.began } : {}), ...(set ? { intro: { title: set.title, words: set.words ?? '' } } : {}), moment: m, score: score + extra, before: lead, after: after * SEC, ms: ms + extra_, ...(extra_ ? { photoMs: extra_ } : {}), ...(photos?.length ? { photos } : {}) };
}

/** Gives each clip its own words, so that two catches never read the same. */
function tell(r: Replay, chosen: Pick[]) {
  const roll = diceOf(r, 7), name = (i: number) => r.players[i].name, last = chosen.at(-1);
  let spot = '';
  const ways = [0, 1, 2, 3].map((k) => ({ k, n: roll() })).sort((a, b) => a.n - b.n).map((x) => x.k);
  let turn = 0;
  for (const p of chosen) {
    const m = p.moment, here = m.near && m.near !== spot ? `Near ${m.near}` : '';
    if (here) spot = m.near!;
    if (p.kind === 'caught' && m.who.length > 1 && p !== last && r.game === 'zombies') {
      const [a, b] = m.who.map(name);
      p.title = [`${a} is caught`, `${b} catches ${a}`, `${b} gets ${a}`, `${a} is out`][ways[turn++ % 4]];
      const left = /\d+ left/.exec(p.words)?.[0];
      p.words = [p.title.includes(b) ? '' : `By ${b}`, here, left].filter(Boolean).join('. ');
    } else if (here && ['flag', 'close', 'challenge', 'found', 'stray', 'caught'].includes(p.kind)) p.words = p.words.includes(m.near!) ? p.words : [p.words, here].filter(Boolean).join('. ');
    if (p.kind === 'caught' && m.who.length) p.fact = aboutCatch(r, m, roll);
    if (p.kind === 'race' && p.began !== undefined && p.who.length > 1) {
      const [a, b] = p.who.map((i) => metres(r, i, p.began!, p.key)), far = (m: number) => (m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
      if (a > 20 && b > 20) p.fact = `${name(p.who[0])} went ${far(a)}, and ${name(p.who[1])} ${far(b)}`;
    }
    if (p === last && ['caught', 'escaped', 'survived'].includes(p.kind)) p.ms = LAST_MS;
  }
}

/** How far someone went between two moments. */
function metres(r: Replay, i: number, a: number, b: number): number {
  const steps = r.routes[i], ends = [a, b].flatMap((t) => whereAt(steps, t) ?? []);
  // Their route never came.
  if (ends.length < 2) return 0;
  const all = [ends[0], ...steps.filter((s) => s.at > a && s.at < b), ends[1]];
  return all.reduce((m, p, k) => m + (k ? distanceM(all[k - 1], p) : 0), 0);
}
/** What it came to, for a runner who paid for any of it. */
function cost(r: Replay, i: number, a: number, b: number, first: string): string {
  const paid = r.trips.filter((t) => t.who === i && t.to > a && t.from < b).reduce((n, t) => n + (t.cost ?? 0), 0);
  return paid ? `${first}, ${paid.toLocaleString('en-GB')} coins` : first;
}
/** Everywhere someone went between two moments, ride by ride, and then all of it from above. Null if they hardly moved. */
function stretch(r: Replay, who: number, from: number, to: number, most: number, end: { name: string; words: string }): Beat[] | null {
  const trips = r.trips.filter((t) => t.who === who && t.from < to && t.to > from), beats: Beat[] = [], ink = sideAt(r, who, from) === 'runner' ? '#c2410c' : '#1b3fa0';
  const walk = (a: number, b: number) => {
    if (b <= a) return;
    const m = b - a > 5 * SEC ? metres(r, who, a, b) : 0;
    beats.push({ from: a, to: b, ms: m > 30 ? Math.min(5_000, 1_300 + m * 4) : 500, name: 'On foot', colour: ink, words: m <= 30 ? '' : m < 950 ? `${Math.round(m / 50) * 50 || 50} m` : `${(m / 1000).toFixed(1)} km`, mode: 'walk' });
  };
  let at = from;
  for (const t of trips) for (const p of t.parts) {
    if (p.to <= at || p.from >= to) continue;
    const a = Math.max(at, p.from), b = Math.min(to, p.to);
    walk(at, a);
    beats.push({ from: a, to: b, ms: Math.min(5_500, 2_700 + metres(r, who, a, b) * (t.mode === 'bus' ? 1.4 : 0.8)), name: p.name, colour: p.colour, words: p.words, mode: t.mode, ...(p.stations ? { stations: p.stations } : {}) });
    at = b;
  }
  walk(at, to);
  if (!beats.length || metres(r, who, from, to) < 250) return null;
  const fit = Math.min(1, most / beats.reduce((n, b) => n + b.ms, 0));
  for (const b of beats) b.ms = Math.round(b.ms * fit);
  return [...beats, { from: to, to, ms: 3_200, colour: ink, mode: 'rest', ...end }];
}
/** In the classic game, everywhere the runner went before the chasers could move, and exactly how they got there. */
export function headStart(r: Replay): Shot | null {
  const who = r.players.findIndex((p, i) => p.side === 'runner' && r.routes[i].length > 1), begin = -Math.min(r.headMs, 40 * MIN);
  if (r.game !== 'classic' || who < 0 || begin > -MIN) return null;
  const trips = r.trips.filter((t) => t.who === who && t.from < 0 && t.to > begin), to = Math.min(r.ms, Math.max(0, ...trips.map((t) => t.to)));
  // The first clip shows them leaving.
  const from = Math.min(begin + 30 * SEC, trips[0]?.from ?? 0), title = `${r.players[who].name}’s journey`;
  const beats = stretch(r, who, from, to, 27_000, { name: title, words: cost(r, who, from, to, `${(metres(r, who, from, to) / 1000).toFixed(1)} km`) });
  return beats && { from, key: from, to, ms: beats.reduce((n, b) => n + b.ms, 0), who: [who], kind: 'trek', title, words: '', fact: '', beats };
}

/** Clips that only exist because of what kind of player someone was. */
function portraits(r: Replay): Pick[] {
  const out: Pick[] = [], best = <T,>(list: T[], value: (v: T, i: number) => number) => list.map((v, i) => ({ i, n: value(v, i) })).sort((a, b) => b.n - a.n || a.i - b.i)[0];
  const ride = best(r.players, (p) => (p.ride ? p.ride.to - p.ride.from : 0)), { players: ps } = r;
  const add = (kind: 'ride' | 'far', i: number, at: number, title: string, words: string, trek: Beat[] | null) => { if (trek) out.push({ ...pick(r, { at, kind: 'power', who: [i], title, words }, kind), beats: trek }); };
  if (ride && ride.n > 4 * MIN) {
    const x = ps[ride.i].ride!;
    add('ride', ride.i, Math.min(r.ms, x.to), `${ps[ride.i].name} gets off the ${x.mode === 'bus' ? 'bus' : 'Tube'}`, x.words, stretch(r, ride.i, Math.max(0, x.from), Math.min(r.ms, x.to), 15_000, { name: 'The longest trip of the game', words: cost(r, ride.i, x.from, x.to, `${x.words}. ${Math.round(ride.n / MIN)} minutes`) }));
  }
  const far = best(ps, (p) => p.far.m);
  if (far && far.n > 1_500 && ps[far.i].far.at > 5 * MIN) {
    const { at, m } = ps[far.i].far, route = r.routes[far.i], title = `${ps[far.i].name} is ${(m / 1000).toFixed(1)} km from the start`;
    // From the last time they were anywhere near the start.
    let from = route[0].at;
    for (const s of route) if (s.at < at && distanceM(s, r.start) < 250) from = Math.max(from, s.at);
    add('far', far.i, at, title, 'Nobody got further away', stretch(r, far.i, from, at, 15_000, { name: title, words: `Nobody got further away. ${cost(r, far.i, from, at, `${(metres(r, far.i, from, at) / 1000).toFixed(1)} km to get there`)}` }));
  }
  return out;
}
/** How many clips it stays with one person, before somebody else gets a turn. */
const ARC = 4;
/**
 * Follows one person for a few clips, and then hops to somebody they just met, or back
 * to what everyone else was up to. It can go back further early in a game, when there's
 * a lot going on at once. Once only two are left, everything is in order.
 */
function order(r: Replay, list: Pick[]): (Pick & { meanwhile?: boolean })[] {
  const out: (Pick & { meanwhile?: boolean })[] = [], left = [...list].sort((a, b) => a.key - b.key || Number(a.kind === 'lost') - Number(b.kind === 'lost'));
  const share = (a: Pick, b: Pick) => a.who.some((i) => b.who.includes(i)), pair = pairFrom(r);
  /** Who it's following at the moment, and for how many clips so far. */
  let star: number[] = [], run = 0;
  const fits = (k: number) => {
    const first = left[0], next = left[k], over = left.slice(0, k);
    if (next.key > pair || next.key - first.key > (first.key < r.ms / 3 ? EARLY_BACK_MS : BACK_MS)) return false;
    // Going back while the zone is moving would show it closing in twice.
    if (r.zones.some((z) => z.begin < next.key && z.end > first.key - 95 * SEC)) return false;
    // Anything for everyone stays put, and so does the order people were caught in, and what anybody did first.
    if (over.some((p) => !p.who.length || share(p, next) || FIXED.has(p.kind))) return false;
    // Once it's been said who was caught, or how many are left, going back would give away what's about to happen to whoever is still running there.
    return !FIXED.has(next.kind) && k < left.length - 1;
  };
  while (left.length) {
    let k = 0;
    const before = out.at(-1);
    if (before && star.length) {
      const mine = left.findIndex((p) => p.who.some((i) => star.includes(i))), theirs = left.findIndex((p) => share(p, before));
      if (run < ARC && mine > 0 && fits(mine)) k = mine;
      // Whoever they just ran into has a story of their own.
      else if ((run >= ARC || mine < 0) && theirs > 0 && !left[theirs].who.some((i) => star.includes(i)) && fits(theirs)) k = theirs;
    }
    const now = left.splice(k, 1)[0], same = now.who.filter((i) => star.includes(i));
    if (now.who.length) { if (same.length) { star = same; run++; } else { star = now.who.slice(0, 2); run = 1; } }
    out.push({ ...now, ...(before && now.key < before.key ? { meanwhile: true } : {}) });
  }
  return out;
}
/** These are never skipped over, and nothing skips to them. */
const FIXED: ReadonlySet<Shot['kind']> = new Set(['caught', 'alone', 'flag', 'exits', 'zone', 'endgame', 'escaped', 'survived', 'found', 'lost']);
/** When there were only two runners left, in Zombies. */
const pairFrom = (r: Replay): number => { const all = r.players.flatMap((p) => (p.side === 'runner' ? [p.caught ?? Infinity] : [])).sort((a, b) => a - b); return r.game === 'zombies' && all.length > 2 ? all.at(-3)! : Infinity; };

/** Gives the biggest moments something to build up to them, out of the time just before they happen. */
function buildUp(r: Replay, shots: Shot[]) {
  const roll = diceOf(r, 31), name = (i: number) => r.players[i].name, used = new Map<string, number>();
  const ways: LeadStyle[][] = [['stalk'], ['prey'], ['above', 'stalk'], ['stalk', 'prey'], ['above', 'prey'], ['prey', 'above']];
  const close: LeadStyle[][] = [['shoulder', 'stalk'], ['shoulder', 'prey'], ['stalk', 'shoulder'], ['prey', 'shoulder']];
  const at = (i: number, t: number) => { const p = whereAt(r.routes[i], t); return p && !p.gap ? p : null; };
  const went = (i: number, a: number, b: number) => { const [p, q] = [at(i, a), at(i, b)]; return p && q ? distanceM(p, q) : 0; };
  for (const [n, s] of shots.entries()) {
    const last = n === shots.length - 1, [a, b] = s.who, main = s.kind === 'flag' ? 9 * SEC : last ? 40 * SEC : 30 * SEC, span = s.key - main - s.from;
    if (a === undefined || span < 12 * SEC) continue;
    let styles: LeadStyle[] = [], title = '', words = '', place = s.place;
    if ((s.kind === 'caught' || s.kind === 'close') && b !== undefined) {
      const [p, q] = [at(a, s.from + 2 * SEC), at(b, s.from + 2 * SEC)];
      if (!p || !q || distanceM(p, q) > 450) continue;
      // Whichever hasn't been seen for longest. The last one of the game gets everything.
      styles = last ? (s.alone ? ['stalk', 'prey', 'shoulder'] : ['above', 'stalk', 'prey']) : [...(s.alone ? close : ways)].map((w) => ({ w, n: (used.get(w.join()) ?? 0) * 2 + roll() })).sort((x, y) => x.n - y.n)[0].w;
      used.set(styles.join(), (used.get(styles.join()) ?? 0) + 1);
      // The same words either way, so nobody knows yet whether it's a catch.
      title = `${name(b)} is after ${name(a)}`; const near = [at(a, s.key - main), at(b, s.key - main)], closing = near[0] && near[1] && distanceM(near[0], near[1]) < distanceM(p, q) - 5; words = closing ? 'Getting closer' : 'Not far behind';
    } else if (s.kind === 'trap' && place) { const p = at(a, s.from); if (!p || distanceM(p, place) > 400) continue; styles = ['wait']; }
    // Nothing is said before these, because it would spoil them.
    else if (s.kind === 'flag' && place) styles = ['approach'];
    else if (s.kind === 'escaped') { const here = at(a, s.key); place = here ? [...r.exits].sort((x, y) => distanceM(x, here) - distanceM(y, here))[0] : undefined; if (!place) continue; styles = ['approach']; }
    else if (s.kind === 'pass' && b !== undefined) { styles = ['above']; title = `${name(a)} still has the hot potato`; }
    else continue;
    const each = Math.min(17 * SEC, span / styles.length);
    // There's nothing to see if they're underground, or standing still.
    if (styles.some((style, k) => { const from = s.key - main - each * (styles.length - k), who = style === 'stalk' ? b! : a; return went(who, from, from + each) < (style === 'shoulder' ? 14 : 5) || (style !== 'approach' && style !== 'wait' && !(at(b!, from) && at(b!, from + each) && at(a, from) && at(a, from + each))); })) continue;
    s.lead = styles.map((style, k): Lead => ({ style, from: s.key - main - each * (styles.length - k), to: s.key - main - each * (styles.length - k - 1), ms: style === 'above' ? 3_200 : 3_800, title, words, ...(place ? { place } : {}) }));
    s.from = s.key - main;
  }
}

/** When there was only one runner left, in Zombies. */
export function loneFrom(r: Replay): number {
  const caught = r.players.flatMap((p) => (p.side === 'runner' ? [p.caught ?? Infinity] : [])).sort((a, b) => a - b);
  return r.game === 'zombies' && caught.length > 1 ? caught.at(-2)! : Infinity;
}
/** The last runner on their own, seen from close up, before whatever happens in the end. There are two if they last a while. */
function alone(r: Replay): Pick[] {
  const from = loneFrom(r), i = r.players.findIndex((p) => p.side === 'runner' && (p.caught ?? Infinity) > from), until = r.ms - 110 * SEC;
  if (i < 0 || !Number.isFinite(from)) return [];
  const out: Pick[] = [], name = r.players[i].name, parts = until - from > 9 * MIN ? 2 : 1;
  for (let n = 0; n < parts; n++) {
    let best: { at: number; by: number; m: number } | null = null;
    const a = from + 45 * SEC + ((until - from) * n) / parts, b = from + ((until - from) * (n + 1)) / parts - (n + 1 < parts ? 2 * MIN : 0);
    for (let at = a; at < b; at += 5 * SEC) {
      const mine = [-34, -24, -14, -4, 6].map((s) => whereAt(r.routes[i], at + s * SEC));
      // On their feet, and going somewhere.
      if (mine.some((p) => !p || p.gap) || distanceM(mine[0]!, mine[2]!) < 15 || distanceM(mine[2]!, mine[4]!) < 15) continue;
      r.players.forEach((_, c) => { const p = c === i || sideAt(r, c, at) !== 'chaser' ? null : whereAt(r.routes[c], at); const m = p && !p.gap ? distanceM(p, mine[3]!) : Infinity; if (m < 4_000 && (!best || Math.abs(m - 60) < Math.abs(best.m - 60))) best = { at, by: c, m }; });
    }
    const found = best as { at: number; by: number; m: number } | null;
    if (!found) continue;
    const far = found.m < 950 ? `${Math.max(10, Math.round(found.m / 10) * 10)} m` : `${(found.m / 1000).toFixed(1)} km`, chasers = r.players.filter((_, k) => sideAt(r, k, found.at) === 'chaser').length;
    const words = `${r.players[found.by].name} is the closest, ${far} away`;
    out.push(pick(r, { at: found.at, kind: 'power', who: [i, found.by], title: out.length ? `Still only ${name}` : `${name} is the last one left`, words: out.length ? words : `With ${chasers} people after them` }, 'alone'));
  }
  return out;
}

/** How many clips come before the first time the zone closes in, and between one and the next. There are never fewer than three in a whole game, unless it was over too soon. */
export const ZONE_FIRST = 3, ZONE_APART = 5, ZONES_LEAST = 3;
/** Puts each clip of the zone closing in wherever it has the most time to itself, so that it's never seen closing in twice. */
function placeZones(r: Replay, shots: Shot[]): Shot[] {
  const rings = shots.filter((s) => s.kind === 'zone' || s.kind === 'endgame').sort((a, b) => a.key - b.key), others = shots.filter((s) => !rings.includes(s));
  const starts = (s: Shot) => s.lead?.[0]?.from ?? s.from, settled = (x: Shot) => x.beats || x.trip || WATCHED.has(x.kind);
  const zoneOf = (s: Shot) => r.zones.findIndex((x) => Math.abs(x.begin - s.key) < 2 * SEC);
  const put = (out: Shot[], s: Shot, test: boolean) => {
    const z = r.zones[zoneOf(s)];
    let best: { j: number; from: number; to: number } | null = null;
    // First whatever fits between two clips as they are, and then by taking a little off either side.
    for (const trim of [false, true]) {
      if (best && best.to - best.from > 60 * SEC) break;
      for (let j = 1; j < out.length; j++) {
        // Whoever won a showdown and whoever lost it stay together.
        if (out[j].next) continue;
        const before = out.slice(0, j), after = out.slice(j);
        const from = Math.max(z.begin, ...before.map((x) => (trim && !settled(x) ? Math.min(x.to, x.key + 6 * SEC) : x.to))), to = Math.min(z.end, r.ms, ...after.map((x) => (trim && !settled(x) && x.began === undefined ? Math.max(starts(x), x.key - 32 * SEC) : starts(x))));
        if (!best || Math.min(to - from, 5 * MIN) > Math.min(best.to - best.from, 5 * MIN) + 5 * SEC) best = { j, from, to };
      }
    }
    const fits = !!best && best.to - best.from > 20 * SEC, by = out.findIndex((x, k) => k > 0 && x.key > z.begin && !x.next);
    const room = fits ? best! : { j: by < 0 ? Math.max(1, out.length - 1) : by, from: z.begin, to: Math.min(z.end, z.begin + 90 * SEC) };
    if (!test) {
      for (const x of out.slice(0, room.j)) if (!x.trip && x.kind !== 'zone' && x.kind !== 'endgame') x.to = Math.max(x.key, Math.min(x.to, room.from));
      for (const x of out.slice(room.j)) if (!settled(x) && x.began === undefined) { x.from = Math.max(x.from, Math.min(room.to, x.key - 15 * SEC)); if (x.lead && x.lead[0].from < room.to) delete x.lead; }
    }
    out.splice(room.j, 0, { ...s, from: room.from, key: room.from, to: room.to, rings: [zoneOf(s)] });
  };
  const known = rings.filter((s) => zoneOf(s) >= 0);
  // Every way of leaving some out. As many as there's room for, and then the most evenly spread.
  const last = known.at(-1)?.kind === 'endgame' ? known.at(-1)! : null, ways: { kept: Shot[]; score: number }[] = [];
  for (let bits = 0; bits < 2 ** known.length; bits++) {
    const kept = known.filter((s, n) => bits & (1 << n) || s === last);
    if (last && !(bits & (1 << (known.length - 1)))) continue;
    const out = [...others];
    for (const s of kept) put(out, s, true);
    const at = out.flatMap((s, n) => (s.rings ? [n] : [])), gaps = at.map((n, k) => (k ? n - at[k - 1] - 1 - ZONE_APART : n - 1 - ZONE_FIRST)), short = gaps.reduce((n, g) => n + Math.min(0, g), 0);
    ways.push({ kept, score: kept.length * 2 + short * 10 - Math.max(0, Math.min(ZONES_LEAST, known.length) - kept.length) * 45 });
  }
  const { kept } = ways.sort((a, b) => b.score - a.score)[0] ?? { kept: [] }, out = [...others];
  for (const s of kept) put(out, s, false);
  // Anything left out is made up for by the next one, which starts from the size that was last seen.
  let seen = -1;
  for (const s of out) if (s.rings) { const n = s.rings[0]; if (n > seen + 1) s.was = r.zones[seen + 1].from; seen = n; }
  // Nobody can keep ahead of an edge that hasn't been seen to move.
  seen = -1;
  return out.filter((s) => { if (s.rings) seen = s.rings[0]; return s.kind !== 'outrun' || r.zones.findIndex((z) => z.begin <= s.key && z.end >= s.key) <= seen; });
}

/** A film is never shorter than this if anything happened, is usually about this long, and is never longer than the last one. */
export const LEAST_MS = 5 * MIN, USUAL_MS = 7.5 * MIN, MOST_MS = 10 * MIN;
/** How good a clip has to be to get in, once the film is already this long. It gets harder and harder. */
export const barAt = (ms: number) => (ms < LEAST_MS ? 0 : ms < USUAL_MS ? 14 + (22 * (ms - LEAST_MS)) / (USUAL_MS - LEAST_MS) : ms < MOST_MS ? 36 + (44 * (ms - USUAL_MS)) / (MOST_MS - USUAL_MS) : Infinity);
/** How many clips there should be before each flag, and after the last one. */
export const FLAG_FIRST = 3, FLAG_APART = 5, EXIT_LEAST = 4;

/** About how long a clip adds to the film, with getting to it and building up to it. */
const lengthOf = (p: { kind: Shot['kind']; ms: number }) => p.ms + 1_500 + (['caught', 'close', 'trap', 'flag', 'escaped', 'late'].includes(p.kind) ? 4_500 : 0);
/** If everything that has to be in it makes the film too long, it builds up to fewer of them. */
function shorten(shots: Shot[]): Shot[] {
  const long = () => shots.reduce((n, s) => n + s.ms + 1_500 + (s.lead ?? []).reduce((m, l) => m + l.ms, 0), 0);
  for (const most of [2, 1, 0]) for (const s of shots.slice(0, -1)) if (long() > MOST_MS && s.lead && s.kind !== 'late' && s.lead.length > most) { s.lead = s.lead.slice(s.lead.length - most); if (!most) delete s.lead; }
  return shots;
}

export function cut(r: Replay): Shot[] {
  const seen = (i: number) => r.routes[i].length > 1, lone = loneFrom(r);
  const headEnd = headStart(r)?.to ?? 0;
  const filmed = (p: Pick) => p.who.some(seen) || !p.who.length || !!p.place;
  const all: Pick[] = [
    ...r.moments.map((m) => pick(r, m, undefined, m.kind === 'caught' && m.at > r.ms - 2 * SEC ? 110 : 0)),
    ...portraits(r).filter((p) => (p.kind !== 'ride' || p.key > headEnd + MIN) && p.key < lone),
    ...alone(r),
    ...closeCalls(r).map((m) => pick(r, m, 'close', Math.round((CLOSE_M - m.metres) / 2.5))),
    ...dodges(r).map((m) => pick(r, m, 'dodge', Math.round((DODGE_M - m.metres) / 2.5))),
    ...tales(r, sideAt).filter((x) => x.at < lone || !['cross', 'turned'].includes(x.kind)).map((x): Pick => { const { kind, extra, more, before, after, ...m } = x, p = pick(r, { ...m, kind: 'power' }, kind, extra); return { ...p, ...more, ...(before === undefined ? {} : { before }), ...(after === undefined ? {} : { after }) }; }),
  ].filter(filmed);
  const chosen: Pick[] = [], used = new Map<string, number>();
  const trek = headStart(r);
  let length = WORTH.start[3] + (trek?.ms ?? 0);
  /** A catch hides anything smaller right beside it about the same people. Two people can each have their own moment. */
  const clash = (p: Pick) => chosen.find((c) => c.kind !== 'exits' && p.kind !== 'exits' && Math.abs(c.key - p.key) < APART && (!c.who.length || !p.who.length || c.who.some((i) => p.who.includes(i)) || Math.abs(c.key - p.key) < 5 * SEC));
  // With about how long it takes to get to it, and to build up to it.
  const take = (p: Pick) => { chosen.push(p); used.set(p.kind, (used.get(p.kind) ?? 0) + 1); length += lengthOf(p); };
  // Whoever won a showdown, and then whoever lost it. They're a pair, so it's both or neither, and there's always time for the first few.
  const ends = all.filter((p) => p.kind === 'lost'), pair = (p: Pick) => all.find((o) => o !== p && o.key === p.key && ((p.kind === 'lost' && o.kind === 'found' && o.began !== undefined) || (o.kind === 'lost' && p.kind === 'found' && p.began !== undefined)));
  const decided = new Set(ends.slice(0, 3).flatMap((p) => [p, pair(p)]));
  /** Every catch and every flag is shown, and how every showdown ended. Anyone who took a photo gets to show it, everyone has to see where the exits are, and the zone closing in breaks up the action. */
  const must = (p: Pick) => ['caught', 'flag', 'bus', 'exits', 'zone', 'endgame', 'alone', 'escaped', 'survived'].includes(p.kind) || decided.has(p) || !!p.moment.snaps?.length;
  const near = (a: Pick, b: Pick) => Math.abs(a.key - b.key) < 8 * MIN && a.who.some((i) => b.who.includes(i));
  /** What a clip is worth now. Each one of a kind makes the next one worth less, and it helps to carry on somebody's story. */
  const worth = (p: Pick) => p.score * (p.kind === 'close' ? 0.78 : p.kind === 'trap' || p.kind === 'dare' ? 0.88 : 0.72) ** (used.get(p.kind) ?? 0) + (chosen.some((c) => near(c, p)) ? 6 : 0);
  const left = all.filter((p) => !DULL.has(p.kind)), best = (from: Pick[]) => [...from].sort((a, b) => worth(b) - worth(a) || a.key - b.key)[0];
  const drop = (p: Pick) => { left.splice(left.indexOf(p), 1); };
  for (const p of left.filter(must)) { drop(p); take(p); }
  for (const p of chosen.slice()) { const other = pair(p); if (other && !chosen.includes(other)) { if (left.includes(other)) drop(other); take(other); } }
  /** The film is in parts, with flags or the zone closing in between them, and each needs enough going on. */
  const walls = chosen.filter((p) => (r.game === 'classic' ? p.kind === 'flag' : p.kind === 'zone' || p.kind === 'endgame')).map((p) => p.key).sort((a, b) => a - b);
  const fill = (from: number, to: number, want: number, least = 0) => {
    const inside = (p: Pick) => p.key > from + 20 * SEC && p.key < to - 20 * SEC;
    while (length < MOST_MS && chosen.filter(inside).length < want) {
      const next = best(left.filter((p) => inside(p) && !clash(p)));
      if (!next || worth(next) < least) break;
      drop(next); take(next);
    }
  };
  // The emptiest parts first, so that a long film isn't all about one of them.
  for (let n = 1; n <= ZONE_APART; n++) walls.forEach((to, k) => fill(k ? walls[k - 1] : 0, to, Math.min(n, k ? (r.game === 'classic' ? FLAG_APART : ZONE_APART) : r.game === 'classic' ? FLAG_FIRST : ZONE_FIRST), 8));
  if (r.game === 'classic' && walls.length) fill(walls.at(-1)!, r.ms, EXIT_LEAST + 1, 8);
  // When only two are left, they get the same attention, so that nobody can tell who's going to win.
  const two = pairFrom(r);
  if (Number.isFinite(two)) {
    const final = r.players.flatMap((p, i) => (p.side === 'runner' && (p.caught ?? Infinity) > two ? [i] : [])), about = (i: number) => chosen.filter((c) => c.key > two && c.key < lone && c.who[0] === i && c.kind !== 'caught').length;
    for (let n = 0; n < 4 && final.length === 2 && length < MOST_MS; n++) {
      const [a, b] = final.map(about), less = a < b ? final[0] : final[1];
      if (a === b && a > 1) break;
      const next = best(left.filter((p) => p.key > two && p.key < lone && p.who[0] === less && !clash(p)));
      if (!next) break;
      drop(next); take(next);
    }
  }
  while (left.length) {
    const next = best(left);
    drop(next);
    if (worth(next) < barAt(length + lengthOf(next) / 2) || clash(next)) continue;
    take(next);
  }
  // A quiet game still gets a few minutes: a look at somebody during each of the longest stretches when nothing happened.
  for (let n = 0; n < 12 && length < LEAST_MS + 10 * SEC; n++) {
    const keys = [Math.max(0, trek?.to ?? 0), ...chosen.map((p) => p.key), r.ms].sort((a, b) => a - b), gap = keys.slice(1).map((to, k) => ({ from: keys[k], to })).sort((a, b) => b.to - b.from - (a.to - a.from))[0];
    if (!gap || gap.to - gap.from < 4 * MIN) break;
    const curse = r.game === 'classic' ? all.find((p) => p.kind === 'curse' && p.key > gap.from + 90 * SEC && p.key < gap.to - 90 * SEC && !chosen.includes(p) && !clash(p)) : undefined, next = curse ?? checkIn(r, gap.from, gap.to, chosen);
    if (!next) break;
    take(next);
  }
  // In the classic game, someone who did nothing isn't missed.
  const missing = r.game === 'classic' ? [] : r.players.map((_, i) => i).filter((i) => seen(i) && !chosen.some((c) => c.who.includes(i)));
  for (const i of missing) {
    const mine = all.filter((p) => p.who.includes(i) && !DULL.has(p.kind) && !clash(p)).sort((a, b) => b.score - a.score)[0] ?? journey(r, i);
    if (!mine) continue;
    const beside = clash(mine);
    // Nothing of their own, so they join whatever is happening at the time.
    if (beside) beside.who = [...beside.who, i]; else take(mine);
  }
  // The end of a race, a meeting or a showdown goes back to its beginning, so there's no need to show that on its own as well.
  const whole = new Set(chosen.flatMap((p) => p.began ?? []));
  const told = order(r, chosen.filter((p) => !(['together', 'racing', 'showdown'].includes(p.kind) && whole.has(p.key))));
  tell(r, told);

  const shots: Shot[] = [{ from: -Math.min(r.headMs, 40 * MIN), key: -Math.min(r.headMs, 40 * MIN), to: Math.min(90 * SEC, r.ms), ms: WORTH.start[3], who: [], place: r.start, kind: 'start', title: 'The chase is on', words: `From ${r.start.name}`, fact: '' }];
  if (trek) {
    Object.assign(shots[0], { title: 'The head start', words: `${r.players[trek.who[0]].name} sets off from ${r.start.name}`, to: trek.from, ms: 9_500 });
    shots.push(trek);
  }
  for (const { score: _, moment: __, before, after, ...p } of told) {
    if (p.beats) { shots.push({ ...p, from: Math.max(0, p.key - 25 * SEC), to: p.key }); continue; }
    if (p.began !== undefined) { shots.push({ ...p, from: Math.max(p.began, p.key - 20 * MIN), to: Math.min(r.ms, p.key + after) }); continue; }
    // From waiting at the stop until they've got off at the other end.
    if (p.kind === 'bus') {
      const trip = r.trips.find((t) => t.mode === 'bus' && t.who === p.who[0] && t.from === p.key), out = Math.min(r.players[p.who[0]].caught ?? Infinity, ...(trip ? r.routes[p.who[0]].flatMap((s, k, all) => (s.gap && k && all[k - 1].at >= trip.to ? [all[k - 1].at] : [])) : []));
      if (trip) shots.push({ ...p, trip, from: Math.max(0, p.key - before), to: Math.max(trip.to, Math.min(r.ms, trip.to + after, out - 4 * SEC)), fact: trip.ends && trip.ends[0].name !== trip.ends[1].name ? `From ${trip.ends[0].name} to ${trip.ends[1].name}` : '' });
      continue;
    }
    // Straight on from whoever beat them to it, at the same moment, to where the loser was.
    if (p.kind === 'lost' && p.began === undefined) {
      const won = shots.at(-1)?.kind === 'found' && shots.at(-1)!.began !== undefined ? shots.at(-1)! : null;
      if (won) { won.to = won.key + 4 * SEC; won.ms -= 1_500; shots.push({ ...p, next: true, ms: 7_500, from: won.to, key: won.to + 2 * SEC, to: Math.min(r.ms, won.to + 9 * SEC) }); } else shots.push({ ...p, from: Math.max(0, p.key - 16 * SEC), to: Math.min(r.ms, p.key + after) });
      continue;
    }
    if (WATCHED.has(p.kind)) { shots.push({ ...p, from: Math.max(0, p.key - before), to: Math.min(r.ms, p.key + after) }); continue; }
    // Don't show the same minute of the same person twice.
    const mine = shots.filter((s) => (!s.meanwhile || p.who.length) && (s.kind === 'start' || (s.who.length > 0 && s.who.some((i) => p.who.includes(i)) && s.key <= p.key))).sort((a, b) => b.to - a.to)[0] ?? shots[0];
    if (!mine.beats && !mine.trip && Math.max(p.key - before, mine.to) > p.key - 15 * SEC) mine.to = Math.max(mine.key, Math.min(mine.to, p.key - Math.min(before, 25 * SEC)));
    // It starts once everyone in it is back above ground, or they'd turn up halfway through.
    const up = Math.max(0, ...p.who.flatMap((i) => r.routes[i].filter((s) => s.gap && s.at > p.key - before && s.at <= p.key - 3 * SEC).map((s) => s.at + SEC)));
    const from = Math.min(Math.max(p.key - before, mine.to, up, 0), p.key);
    // And it's over before any of them go back down.
    const down = Math.min(...p.who.flatMap((i) => r.routes[i].flatMap((s, k, all) => (s.gap && k && all[k - 1].at >= p.key ? [all[k - 1].at] : []))));
    shots.push({ ...p, from, to: Math.max(p.key, Math.min(Math.max(p.key + after, from + 5 * SEC), Math.max(p.key + 3 * SEC, down), r.ms)) });
  }
  for (const s of shots) if (s.key > lone && s.kind !== 'zone' && s.kind !== 'endgame') s.alone = true;
  buildUp(r, shots);
  return shorten(placeZones(r, shots));
}
