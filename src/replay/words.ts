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
const lasted = (ms: number) => { const m = Math.round(ms / 60_000), h = Math.floor(m / 60); return h ? `${h} hour${h > 1 ? 's' : ''}${m % 60 ? ` ${m % 60} min` : ''}` : `${m} minute${m === 1 ? '' : 's'}`; };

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

/** What to say about the whole game at the end: up to three things that stand out. */
export function awards(r: Replay, close: readonly { who: number[]; metres: number }[]): string[] {
  const out: [score: number, words: string][] = [], name = (i: number) => r.players[i].name;
  const most = Math.max(...r.players.map((p) => p.catches)), best = r.players.filter((p) => p.catches === most);
  if (most > 1 && best.length === 1) out.push([8, `${best[0].name} caught the most, with ${most}`]);
  const far = [...r.players].sort((a, b) => b.km - a.km);
  if (far.length > 1 && far[0].km > far[1].km) out.push([3 + (far[0].km - far[1].km) * 2, `${far[0].name} went the furthest, ${far[0].km.toFixed(1)} km`]);
  const miss = [...close].sort((a, b) => a.metres - b.metres)[0];
  if (miss) out.push([6, `The nearest miss was ${Math.max(5, Math.round(miss.metres / 5) * 5)} m, between ${name(miss.who[0])} and ${name(miss.who[1])}`]);
  const caught = r.moments.filter((m) => m.kind === 'caught');
  const gaps = caught.slice(1).map((m, i) => ({ ms: m.at - caught[i].at, a: caught[i].who[0], b: m.who[0] })).sort((a, b) => a.ms - b.ms)[0];
  if (gaps && gaps.ms < 6 * 60_000) out.push([7, `${name(gaps.a)} and ${name(gaps.b)} were caught ${ago(gaps.ms)} apart`]);
  const traps = r.traps.filter((t) => t.at !== null).length;
  if (traps > 1) out.push([4, `${traps} traps went off`]);
  const cards = r.moments.filter((m) => m.kind === 'curse').length;
  if (cards > 1) out.push([3.5, `${cards} curses were played`]);
  return out.sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, w]) => w);
}
