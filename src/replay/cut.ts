/**
 * Cuts a whole game down to a few minutes: the biggest moments, more or less in order.
 * In Zombies everyone gets at least one clip. In the classic game it follows the runner
 * through the head start, and nobody is shown just for the sake of it.
 */
import { distanceM, type LatLng } from '../geo';
import type { Scene } from '../kit/card';
import type { Moment, MomentKind, Replay, Snap, Trip } from './types';
import { whereAt } from './route';
import { aboutCatch, diceOf } from './words';

export interface Shot {
  /** What part of the game it covers, and when the moment itself is. */
  from: number; key: number; to: number;
  /** How long it's on screen. */
  ms: number;
  who: number[];
  /** Somewhere to keep in the picture as well. */
  place?: LatLng;
  kind: MomentKind | 'close' | 'journey' | 'start' | 'ride' | 'far' | 'trek';
  title: string; words: string;
  /** Something true about this one that sets it apart. */
  fact: string;
  /** What happens to whoever a card hit. */
  scene?: Scene;
  /** It goes back in time a little, to what someone else was doing. */
  meanwhile?: boolean;
  /** Photos to hold up, and how much longer the clip is for them. */
  photos?: Snap[]; photoMs?: number;
  /** When a race or a meeting began. */
  began?: number;
  /** What's shown to build up to it, cutting straight from each to the next. */
  lead?: Lead[];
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
 */
export type LeadStyle = 'stalk' | 'prey' | 'above' | 'wait' | 'approach';
export interface Lead { style: LeadStyle; from: number; to: number; ms: number; title: string; words: string; place?: LatLng }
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
  race: [68, 85, 12, 14_500], pass: [50, 75, 14, 9_500], potato: [46, 60, 14, 9_000], meet: [50, 80, 14, 13_000], showdown: [60, 15, 60, 9_500],
  together: [22, 15, 60, 6_500], racing: [34, 10, 60, 8_000], holding: [24, 20, 50, 6_500],
  curse: [30, 12, 60, 8_000], handicap: [4, 10, 35, 4_500], power: [4, 10, 35, 4_500], challenge: [24, 50, 15, 6_000], stray: [40, 30, 15, 7_500], journey: [10, 100, 100, 7_500], trek: [100, 0, 0, 0],
  ride: [44, 20, 20, 10_500], far: [40, 90, 20, 10_500],
};
/** Playing a card or finishing a challenge is only someone walking along, so there's nothing to watch. Curses still count towards what kind of player someone was. */
const DULL: ReadonlySet<Shot['kind']> = new Set(['power', 'handicap', 'curse', 'challenge']);
/** The very last moment gets the longest clip. */
const LAST_MS = 15_500;
/** How much longer a clip is when there's a photo in it. */
const PHOTO_MS = 4_500;
/** How far back in time a clip can go, to follow someone else. There's more going on early in a game. */
const BACK_MS = 3.5 * MIN, EARLY_BACK_MS = 6 * MIN;
/** Two moments closer together than this are one, if they're about the same people. */
const APART = 45 * SEC;
/** A runner and a chaser this close, without a catch, is worth seeing. */
const CLOSE_M = 70, CAUGHT_SOON = 3 * MIN;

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
      if (!here || here.gap) { done(); continue; }
      let near: { m: number; by: number } | null = null;
      r.players.forEach((_, c) => {
        if (c === i || sideAt(r, c, at) !== 'chaser') return;
        const there = whereAt(r.routes[c], at);
        if (!there || there.gap) return;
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

/** When someone covered the most ground, for anyone who would otherwise be left out. */
function journey(r: Replay, i: number): Pick | null {
  const steps = r.routes[i];
  if (steps.length < 2) return null;
  let best = { at: 0, m: -1 };
  for (let at = MIN; at < Math.max(MIN + 1, r.ms - MIN); at += 30 * SEC) {
    const a = whereAt(steps, at - 2 * MIN)!, b = whereAt(steps, at + 2 * MIN)!;
    const m = a.gap || b.gap ? 0 : distanceM(a, b);
    if (m > best.m) best = { at, m };
  }
  const side = sideAt(r, i, best.at);
  return pick(r, { at: best.at, kind: 'power', who: [i], title: r.players[i].name, words: side === 'runner' ? 'On the run' : 'On the hunt' }, 'journey');
}

function pick(r: Replay, m: Moment, kind: Shot['kind'] = m.kind, extra = 0): Pick {
  const [score, before, after] = WORTH[kind] ?? WORTH.power;
  let ms = (WORTH[kind] ?? WORTH.power)[3];
  const flag = kind === 'flag' ? r.flags.findIndex((f) => f.at === m.at) : -1, shown = r.photos.find((p) => p.flag === flag);
  // A moment to rise, and then a stop at each exit.
  if (kind === 'exits') ms = 1_500 + 1_900 * Math.max(1, r.exits.length);
  const photos = m.snaps ?? (shown && flag >= 0 ? [{ by: m.who[0] ?? 0, jpeg: shown.jpeg, caption: r.flags[flag].name }] : undefined), extra_ = m.snaps?.length ? PHOTO_MS : 0;
  return { key: m.at, kind, who: m.who, place: m.place, title: m.title, words: m.words ?? '', fact: '', ...(m.scene ? { scene: m.scene } : {}), ...(m.began !== undefined ? { began: m.began } : {}), moment: m, score: score + extra, before: before * SEC, after: after * SEC, ms: ms + extra_, ...(extra_ ? { photoMs: extra_ } : {}), ...(photos?.length ? { photos } : {}) };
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
/** Tells what one person was up to before going back for the next, where things happened at nearly the same time. */
function order(r: Replay, list: Pick[]): (Pick & { meanwhile?: boolean })[] {
  const out: (Pick & { meanwhile?: boolean })[] = [], left = [...list].sort((a, b) => a.key - b.key);
  const share = (a: Pick, b: Pick) => a.who.some((i) => b.who.includes(i));
  while (left.length) {
    const now = left.shift()!, before = out.at(-1);
    out.push({ ...now, ...(before && now.key < before.key ? { meanwhile: true } : {}) });
    // One step back at a time, or it gets hard to follow.
    if (!now.who.length || (before && now.key < before.key)) continue;
    const k = left.findIndex((p) => share(p, now));
    if (k < 1 || left[k].key - left[0].key > (now.key < r.ms / 3 ? EARLY_BACK_MS : BACK_MS)) continue;
    const over = left.slice(0, k);
    // Anything for everyone stays put, and so does the order people were caught in.
    if (over.some((p) => !p.who.length || share(p, left[k]) || (p.kind === 'caught' && left[k].kind === 'caught')) || k === left.length - 1) continue;
    out.push(left.splice(k, 1)[0]);
  }
  return out;
}

/** Gives the biggest moments something to build up to them, out of the time just before they happen. */
function buildUp(r: Replay, shots: Shot[]) {
  const roll = diceOf(r, 31), name = (i: number) => r.players[i].name, used = new Map<string, number>();
  const ways: LeadStyle[][] = [['stalk'], ['prey'], ['above', 'stalk'], ['stalk', 'prey'], ['above', 'prey'], ['prey', 'above']];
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
      styles = last ? ['above', 'stalk', 'prey'] : [...ways].map((w) => ({ w, n: (used.get(w.join()) ?? 0) * 2 + roll() })).sort((x, y) => x.n - y.n)[0].w;
      used.set(styles.join(), (used.get(styles.join()) ?? 0) + 1);
      // The same words either way, so nobody knows yet whether it's a catch.
      title = `${name(b)} is after ${name(a)}`; const near = [at(a, s.key - main), at(b, s.key - main)], closing = near[0] && near[1] && distanceM(near[0], near[1]) < distanceM(p, q) - 5; words = closing ? 'Getting closer' : 'Not far behind';
    } else if (s.kind === 'trap' && place) { const p = at(a, s.from); if (!p || distanceM(p, place) > 400) continue; styles = ['wait']; title = `${name(a)} is heading for a trap`; words = s.title.replace(/^.* walks into /, ''); }
    else if (s.kind === 'flag' && place) { styles = ['approach']; title = `${name(a)} is close to a flag`; }
    else if (s.kind === 'escaped') { const here = at(a, s.key); place = here ? [...r.exits].sort((x, y) => distanceM(x, here) - distanceM(y, here))[0] : undefined; if (!place) continue; styles = ['approach']; title = `${name(a)} heads for an exit`; }
    else if (s.kind === 'pass' && b !== undefined) { styles = ['above']; title = `${name(a)} still has the hot potato`; }
    else continue;
    const each = Math.min(17 * SEC, span / styles.length);
    // There's nothing to see if they're underground, or standing still.
    if (styles.some((style, k) => { const from = s.key - main - each * (styles.length - k), who = style === 'stalk' ? b! : a; return went(who, from, from + each) < 5 || (style !== 'approach' && style !== 'wait' && !(at(b!, from) && at(b!, from + each) && at(a, from) && at(a, from + each))); })) continue;
    s.lead = styles.map((style, k): Lead => ({ style, from: s.key - main - each * (styles.length - k), to: s.key - main - each * (styles.length - k - 1), ms: style === 'above' ? 3_200 : 3_800, title, words, ...(place ? { place } : {}) }));
    s.from = s.key - main;
  }
}

export function cut(r: Replay): Shot[] {
  const seen = (i: number) => r.routes[i].length > 1;
  const headEnd = headStart(r)?.to ?? 0;
  const filmed = (p: Pick) => p.who.some(seen) || !p.who.length || !!p.place;
  const all: Pick[] = [
    ...r.moments.map((m) => pick(r, m, undefined, m.kind === 'caught' && m.at > r.ms - 2 * SEC ? 110 : 0)),
    ...portraits(r).filter((p) => p.kind !== 'ride' || p.key > headEnd + MIN),
    ...closeCalls(r).map((m) => pick(r, m, 'close', Math.round((CLOSE_M - m.metres) / 2.5))),
  ].filter(filmed);
  // Long enough to see everyone, and short enough to watch twice.
  const room = Math.min(360, 150 + 20 * r.players.length) * SEC;
  const chosen: Pick[] = [], used = new Map<string, number>();
  let length = WORTH.start[3];
  /** A catch hides anything smaller right beside it about the same people. Two people can each have their own moment. */
  const clash = (p: Pick) => chosen.find((c) => c.kind !== 'exits' && p.kind !== 'exits' && Math.abs(c.key - p.key) < APART && (!c.who.length || !p.who.length || c.who.some((i) => p.who.includes(i)) || Math.abs(c.key - p.key) < 5 * SEC));
  const take = (p: Pick) => { chosen.push(p); used.set(p.kind, (used.get(p.kind) ?? 0) + 1); length += p.ms + 1_600 + (['caught', 'close', 'trap', 'flag', 'escaped'].includes(p.kind) ? 4_500 : 0); };
  /** Anyone who took a photo gets to show it, everyone has to see where the exits are, and the zone closing in breaks up the action. */
  const must = (p: Pick) => p.kind === 'exits' || p.kind === 'zone' || p.kind === 'endgame' || !!p.moment.snaps?.length;
  const worth = (p: Pick) => Number(must(p)) * 1_000 + p.score * (p.kind === 'caught' || p.kind === 'flag' ? 0.95 : p.kind === 'close' ? 0.7 : p.kind === 'trap' ? 0.85 : 0.74) ** (used.get(p.kind) ?? 0);
  const left = all.filter((p) => !DULL.has(p.kind));
  // Leave room for anyone who hasn't been in it yet. In the classic game, someone who did nothing isn't missed.
  const missing = () => (r.game === 'classic' ? [] : r.players.map((_, i) => i).filter((i) => seen(i) && !chosen.some((c) => c.who.includes(i))));
  while (left.length) {
    left.sort((a, b) => worth(b) - worth(a) || a.key - b.key);
    const next = left.shift()!;
    if (next.score < 200 && !must(next) && length + next.ms + missing().filter((i) => !next.who.includes(i)).length * 6_500 > room) continue;
    if (must(next) || !clash(next)) take(next);
  }
  for (const i of missing()) {
    const mine = left.concat(all).filter((p) => p.who.includes(i) && !DULL.has(p.kind) && !clash(p)).sort((a, b) => b.score - a.score)[0] ?? journey(r, i);
    if (!mine) continue;
    const beside = clash(mine);
    // Nothing of their own, so they join whatever is happening at the time.
    if (beside) beside.who = [...beside.who, i]; else take(mine);
  }
  // Something always happens between one change to the zone and the next, even if it's only small.
  const walls = chosen.filter((p) => p.kind === 'zone' || p.kind === 'endgame').map((p) => p.key).sort((a, b) => a - b);
  walls.slice(1).forEach((to, k) => {
    const from = walls[k], inside = (p: Pick) => p.key > from + 30 * SEC && p.key < to - 30 * SEC;
    if (chosen.some(inside)) return;
    const best = all.filter((p) => inside(p) && p.kind !== 'power' && p.kind !== 'handicap' && !clash(p)).sort((a, b) => Number(DULL.has(a.kind)) - Number(DULL.has(b.kind)) || b.score - a.score)[0];
    if (best) take(best);
  });
  const told = order(r, chosen);
  tell(r, told);

  const shots: Shot[] = [{ from: -Math.min(r.headMs, 40 * MIN), key: -Math.min(r.headMs, 40 * MIN), to: Math.min(90 * SEC, r.ms), ms: WORTH.start[3], who: [], place: r.start, kind: 'start', title: 'The chase is on', words: `From ${r.start.name}`, fact: '' }];
  const trek = headStart(r);
  if (trek) {
    Object.assign(shots[0], { title: 'The head start', words: `${r.players[trek.who[0]].name} sets off from ${r.start.name}`, to: trek.from, ms: 9_500 });
    shots.push(trek);
  }
  for (const { score: _, moment: __, before, after, ...p } of told) {
    if (p.beats) { shots.push({ ...p, from: Math.max(0, p.key - 25 * SEC), to: p.key }); continue; }
    if (p.began !== undefined) { shots.push({ ...p, from: Math.max(p.began, p.key - 20 * MIN), to: Math.min(r.ms, p.key + after) }); continue; }
    // Don't show the same minute of the same person twice.
    const mine = shots.filter((s) => (!s.meanwhile || p.who.length) && (s.kind === 'start' || (s.who.length > 0 && s.who.some((i) => p.who.includes(i)) && s.key <= p.key))).sort((a, b) => b.to - a.to)[0] ?? shots[0];
    if (!mine.beats && Math.max(p.key - before, mine.to) > p.key - 15 * SEC) mine.to = Math.max(mine.key, Math.min(mine.to, p.key - Math.min(before, 25 * SEC)));
    const from = Math.min(Math.max(p.key - before, mine.to, 0), p.key);
    shots.push({ ...p, from, to: Math.max(p.key, Math.min(Math.max(p.key + after, from + 5 * SEC), r.ms)) });
  }
  buildUp(r, shots);
  // The zone is worth watching until it stops, or until the next thing happens.
  shots.forEach((s, i) => {
    if (s.kind !== 'zone' && s.kind !== 'endgame') return;
    const z = r.zones.find((x) => Math.abs(x.begin - s.key) < 2 * SEC), next = Math.min(...shots.slice(i + 1).map((x) => x.key));
    if (z) s.to = Math.min(z.end, r.ms, Math.max(next - 20 * SEC, s.key + 4 * MIN));
  });
  return shots;
}
