/** Words for the film, and the dice that make each one different. */
import type { Moment, Replay } from './types';

/** "1:02:05", or "2:05". */
export const longClock = (ms: number) => { const s = Math.floor(Math.abs(ms) / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${ms < 0 ? '−' : ''}${h ? `${h}:` : ''}${h ? String(m).padStart(2, '0') : m}:${String(s % 60).padStart(2, '0')}`; };
export const dayOf = (when: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long', year: 'numeric' }).format(when);

/** Random numbers that come from the game itself: the same on every phone, and different for every game. */
export function diceOf(r: Replay, salt = 0): () => number {
  let s = [...`${r.when}${r.ms}${r.players.map((p) => p.name).join()}`].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16_777_619), 2_166_136_261 ^ salt) >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296; };
}
/** "Saturday night". */
export function titleOf(when: number): string {
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...o }).format(when), hour = Number(part({ hour: 'numeric', hourCycle: 'h23' }));
  return `${part({ weekday: 'long' })} ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 21 ? 'evening' : 'night'}`;
}
const TIMES = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];
const ago = (ms: number) => (ms < 90_000 ? `${Math.round(ms / 10_000) * 10} seconds` : `${Math.round(ms / 60_000)} minutes`);
export const lasted = (ms: number) => { const m = Math.round(ms / 60_000), h = Math.floor(m / 60); return h ? `${h} hour${h > 1 ? 's' : ''}${m % 60 ? ` ${m % 60} min` : ''}` : `${m} minute${m === 1 ? '' : 's'}`; };

/** One true thing about a catch that makes it different from the others, such as whose third it is. */
export function aboutCatch(r: Replay, m: Moment, roll: () => number): string {
  const [who, by] = m.who, all = r.moments.filter((x) => x.kind === 'caught'), n = all.indexOf(m), before = all.slice(0, n), last = before.at(-1), name = (i: number) => r.players[i].name;
  const streak = by === undefined ? 0 : before.filter((x) => x.who[1] === by).length + 1;
  const card = r.moments.filter((x) => (x.kind === 'power' || x.kind === 'handicap' || x.kind === 'curse') && (x.by ?? x.who[0]) === who && m.at - x.at < 6 * 60_000 && x.at < m.at).at(-1);
  const facts: [score: number, words: string][] = [];
  if (streak > 1) facts.push([5 + streak, `${TIMES[streak] ?? `${streak}th`} catch for ${name(by)}`]);
  if (last && by !== undefined && last.who[0] === by) facts.push([9, `${name(by)} was caught just ${ago(m.at - last.at)} before`]);
  else if (by !== undefined && streak === 1 && r.players[by].side === 'runner') facts.push([5, `${name(by)} used to be a runner too`]);
  if (last && m.at - last.at < 5 * 60_000) facts.push([7, `Only ${ago(m.at - last.at)} after ${name(last.who[0])}`]);
  if (card) facts.push([6, `${ago(m.at - card.at)} after playing ${card.card ?? card.title}`.replace(/^./, (c) => c.toUpperCase())]);
  if (!n && all.length > 1) facts.push([6, `The first one out, after ${lasted(m.at)}`]);
  facts.push([3, `Lasted ${lasted(m.at)}`]);
  return facts.map(([s, w]) => ({ s: s + roll() * 2, w })).sort((a, b) => b.s - a.s)[0].w;
}

/** Who to show first at the end: whoever was running, or the last one standing in Zombies. */
export const lineOf = (r: Replay): number[] => r.players.map((p, i) => ({ p, i })).sort((a, b) => Number(b.p.side === 'runner') - Number(a.p.side === 'runner') || Number(!!b.p.won) - Number(!!a.p.won) || (b.p.ms ?? -1) - (a.p.ms ?? -1) || b.p.catches - a.p.catches || a.i - b.i).map((x) => x.i);

/** How long someone lasted as a runner. In the classic game their score can be longer or shorter than that. */
export const lastedMs = (r: Replay, i: number): number | undefined => (r.players[i].ms === undefined ? undefined : r.game === 'classic' ? r.ms : r.players[i].ms);
export interface Ranked { i: number; /** Two people who did equally well share a place. */ place: number; value: number }
/** Runners by how long they lasted, and chasers by how many they caught. Runners who joined the chasers and caught someone are in both. */
export function ranking(r: Replay): { runners: Ranked[]; chasers: Ranked[] } {
  const rank = (list: { i: number; value: number }[]): Ranked[] => list.sort((a, b) => b.value - a.value || a.i - b.i).map((x, _, all) => ({ ...x, place: all.findIndex((o) => o.value === x.value) + 1 }));
  return {
    runners: rank(r.players.flatMap((_, i) => { const ms = lastedMs(r, i); return ms === undefined ? [] : [{ i, value: Math.floor(ms / 1_000) * 1_000 }]; })),
    chasers: rank(r.players.flatMap((p, i) => (p.side === 'chaser' || p.catches > 0 ? [{ i, value: p.catches }] : []))),
  };
}
