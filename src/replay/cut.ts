/**
 * Cuts a whole game down to a couple of minutes: the biggest moments, in order,
 * with at least one clip of everyone. There's no chance in it, so the same file
 * always gives the same film.
 */
import { distanceM, type LatLng } from '../geo';
import type { Moment, MomentKind, Replay } from './types';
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
  kind: MomentKind | 'close' | 'journey' | 'start';
  title: string; words: string;
  /** Something true about this one that sets it apart. */
  fact: string;
  photo?: number;
}
interface Pick extends Omit<Shot, 'from' | 'to' | 'ms'> { moment: Moment; score: number; before: number; after: number; ms: number }

const SEC = 1000, MIN = 60 * SEC;
/** How much each kind of moment matters, how much of the game to show either side of it, and how long for. */
const WORTH: Record<Shot['kind'], [score: number, before: number, after: number, ms: number]> = {
  start: [100, 0, 90, 5_500],
  caught: [90, 70, 12, 6_500], escaped: [200, 90, 3, 9_500], survived: [200, 90, 3, 9_000],
  flag: [80, 75, 14, 6_000], exits: [45, 15, 30, 4_500], trap: [66, 55, 20, 6_000], close: [60, 60, 35, 6_500],
  endgame: [75, 10, 60, 5_500], zone: [24, 10, 90, 4_500], lost: [50, 40, 15, 5_000], found: [26, 45, 8, 4_500],
  race: [52, 80, 8, 5_500], pass: [46, 50, 12, 5_000], potato: [40, 45, 8, 4_500], meet: [44, 80, 10, 5_000], showdown: [34, 15, 45, 4_500],
  together: [12, 15, 60, 4_500], racing: [14, 15, 60, 4_500], holding: [12, 20, 50, 4_500],
  curse: [36, 5, 100, 5_000], handicap: [4, 10, 35, 4_000], power: [4, 10, 35, 4_000], challenge: [24, 50, 15, 4_500], stray: [30, 30, 15, 4_500], journey: [10, 100, 100, 5_000],
};
/** A card being played is only someone walking along, so it's told in the clips around it instead. */
const DULL: ReadonlySet<Shot['kind']> = new Set(['power', 'handicap']);
/** The very last moment gets the longest clip. */
const LAST_MS = 9_500;
/** Two moments closer together than this are one. */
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
  const [score, before, after, ms] = WORTH[kind] ?? WORTH.power;
  const photo = kind === 'flag' ? r.flags.findIndex((f) => f.at === m.at) : -1;
  return { key: m.at, kind, who: m.who, place: m.place, title: m.title, words: m.words ?? '', fact: '', moment: m, score: score + extra, before: before * SEC, after: after * SEC, ms, ...(photo >= 0 && r.photos.some((p) => p.flag === photo) ? { photo } : {}) };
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
    if (p === last && ['caught', 'escaped', 'survived'].includes(p.kind)) p.ms = LAST_MS;
  }
}

export function cut(r: Replay): Shot[] {
  const seen = (i: number) => r.routes[i].length > 1;
  const filmed = (p: Pick) => p.who.some(seen) || !p.who.length || !!p.place;
  const all: Pick[] = [
    ...r.moments.map((m) => pick(r, m, undefined, m.kind === 'caught' && m.at > r.ms - 2 * SEC ? 110 : 0)),
    ...closeCalls(r).map((m) => pick(r, m, 'close', Math.round((CLOSE_M - m.metres) / 2.5))),
  ].filter(filmed);
  // Long enough to see everyone, and short enough to watch twice.
  const room = Math.min(165, 75 + 9 * r.players.length) * SEC;
  const chosen: Pick[] = [], used = new Map<string, number>();
  let length = WORTH.start[3];
  /** A catch hides anything smaller right beside it, and everyone in that is in the catch instead. */
  const clash = (p: Pick) => chosen.find((c) => Math.abs(c.key - p.key) < APART);
  const take = (p: Pick) => { chosen.push(p); used.set(p.kind, (used.get(p.kind) ?? 0) + 1); length += p.ms + 1_600; };
  const worth = (p: Pick) => p.score * (p.kind === 'caught' || p.kind === 'flag' ? 0.95 : p.kind === 'close' ? 0.66 : 0.72) ** (used.get(p.kind) ?? 0);
  const left = all.filter((p) => !DULL.has(p.kind));
  // Leave room for anyone who hasn't been in it yet.
  const missing = () => r.players.map((_, i) => i).filter((i) => seen(i) && !chosen.some((c) => c.who.includes(i)));
  while (left.length) {
    left.sort((a, b) => worth(b) - worth(a) || a.key - b.key);
    const next = left.shift()!;
    if (next.score < 200 && length + next.ms + missing().filter((i) => !next.who.includes(i)).length * 5_000 > room) continue;
    if (!clash(next)) take(next);
  }
  for (const i of missing()) {
    const mine = left.concat(all).filter((p) => p.who.includes(i) && !DULL.has(p.kind) && !clash(p)).sort((a, b) => b.score - a.score)[0] ?? journey(r, i);
    if (!mine) continue;
    const beside = clash(mine);
    // Nothing of their own, so they join whatever is happening at the time.
    if (beside) beside.who = [...beside.who, i]; else take(mine);
  }
  chosen.sort((a, b) => a.key - b.key);
  tell(r, chosen);

  const shots: Shot[] = [{ from: -Math.min(r.headMs, 15 * MIN), key: 0, to: Math.min(90 * SEC, r.ms), ms: WORTH.start[3], who: [], place: r.start, kind: 'start', title: 'The chase is on', words: `From ${r.start.name}`, fact: '' }];
  for (const { score: _, moment: __, before, after, ...p } of chosen) {
    const last = shots.at(-1)!;
    // Don't show the same minute twice.
    const from = Math.max(p.key - before, last.to, 0), to = Math.min(Math.max(p.key + after, from + 5 * SEC), r.ms);
    if (from > p.key - 5 * SEC) last.to = Math.max(last.key, Math.min(last.to, p.key - Math.min(before, 20 * SEC)));
    shots.push({ ...p, from: Math.min(Math.max(p.key - before, shots.at(-1)!.to, 0), p.key), to: Math.max(to, p.key) });
  }
  return shots;
}
