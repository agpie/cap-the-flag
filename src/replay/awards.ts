/** The badges on the last screen: a few plain numbers that everyone gets, and awards, which only ever go to one person each. */
import { distanceM } from '../geo';
import { whereAt } from './route';
import type { Replay } from './types';
import { lasted, longClock } from './words';

/** Plain ones are white, awards are gold, and the hardest to get are purple. */
export type Tier = 'plain' | 'gold' | 'purple';
export interface Badge { id: string; tier: Tier; /** Inside a 40 by 40 box. */ art: string; /** Under the badge. */ label: string; /** What it's for, and what they did, once it's tapped. */ title: string; words: string; /** Nobody did more of it. */ best?: boolean }

const MIN = 60_000;
/** What someone has to beat, before being the best at something counts. */
export const LEAST = { curses: 2, traps: 2, journeyMs: 10 * MIN, farM: 2_500, buses: 2, calls: 4, underMs: 15 * MIN, lines: 4, spent: 2_000, turnMs: 15 * MIN, ghostM: 200, onFootKm: 5, catches: 3, catchesMs: 30 * MIN, missM: 25, homeM: 1_000, gameMs: 45 * MIN } as const;
const num = (n: number) => n.toLocaleString('en-GB'), km = (m: number) => `${(m / 1_000).toFixed(1)} km`;
const list = (all: string[]) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`);

/** In the classic game, this close to the runner counts as being on their trail. */
export const TRAIL_M = 300;
export interface Miss { who: number[]; metres: number; at: number }
interface Told { score: number; words: string }
interface Award { id: string; name: string; tier: Exclude<Tier, 'plain'>; art: string; title: string; /** How well a player did at it, or null if they don't qualify. The highest gets it. */ of: (r: Replay, i: number, misses: readonly Miss[]) => Told | null }

/** When the last zone starts to close in. Nobody has to do anything clever after that to be caught, or to catch someone. */
const endgame = (r: Replay) => r.moments.find((m) => m.kind === 'endgame')?.at ?? Infinity;
/** When someone was caught and joined the chasers, or never. */
const turned = (r: Replay, i: number) => (r.players[i].side === 'chaser' ? -Infinity : r.players[i].caught ?? Infinity);
const catchesOf = (r: Replay, i: number) => r.moments.filter((m) => m.kind === 'caught' && m.who[1] === i);
const cards = (r: Replay, kind: 'curse' | 'trap', i: number) => r.moments.filter((m) => m.kind === kind && m.by === i && !(kind === 'trap' && m.who[0] === i)).map((m) => m.card ?? m.title);

/** How close any chaser ever got to a runner, leaving out the start, when everyone is together. Null if it can't be known. */
function nearest(r: Replay, i: number, until: number): number | null {
  let least = Infinity, seen = 0, looked = 0;
  if (r.routes.some((route, k) => r.players[k].side === 'chaser' && route.length < 2)) return null;
  for (let at = 3 * MIN; at < until; at += 10_000) {
    looked++;
    const here = whereAt(r.routes[i], at);
    if (!here || here.gap) continue;
    seen++;
    r.players.forEach((_, c) => { if (c === i || at < turned(r, c)) return; const there = whereAt(r.routes[c], at); if (there && !there.gap) least = Math.min(least, distanceM(here, there)); });
  }
  return looked && seen > looked / 2 ? least : null;
}
/** Whether they were ever too quick, for too long, to have been walking. */
function rode(r: Replay, i: number): boolean {
  const p = r.players[i], route = r.routes[i];
  if (p.trains || p.buses || p.ride || p.hiddenMs > 3 * MIN) return true;
  for (let at = route[0].at; at < route.at(-1)!.at; at += 30_000) { const a = whereAt(route, at), b = whereAt(route, at + 90_000); if (a && b && distanceM(a, b) > 90 * 3.9) return true; }
  return false;
}

export const AWARDS: readonly Award[] = [
  { id: 'ghost', name: 'Ghost', tier: 'purple', title: 'Never had a chaser close', art: '<path d="M8 35V18a12 12 0 0124 0v17l-6-5-6 5-6-5z"/><path d="M16 18v.1M24 18v.1" stroke-width="5"/>',
    of: (r, i) => { if (r.players[i].side !== 'runner' || r.ms < LEAST.gameMs || r.moments.some((m) => m.kind === 'caught' && m.who[0] === i)) return null; const m = nearest(r, i, r.ms); return m !== null && Number.isFinite(m) && m > LEAST.ghostM ? { score: m, words: `No chaser got within ${Math.floor(m / 10) * 10} m, all game.` } : null; } },
  { id: 'venomous', name: 'Venomous', tier: 'purple', title: 'Three catches in half an hour', art: '<path d="M8 33c0-7 8-7 12-9s4-7-1-8-9-2-9-6 5-5 10-5 11 1 11 7-4 7-7 7"/><path d="M24 19l8 3M32 22l3-3M32 22l3 3"/>',
    of: (r, i) => { const all = catchesOf(r, i), n = LEAST.catches; let best = Infinity, from = 0; for (let k = n - 1; k < all.length; k++) if (all[k].at - all[k - n + 1].at < best) { best = all[k].at - all[k - n + 1].at; from = k - n + 1; } return best <= LEAST.catchesMs ? { score: -best, words: `${list(all.slice(from, from + n).map((m) => r.players[m.who[0]].name))}, in ${lasted(best)}.` } : null; } },
  { id: 'chameleon', name: 'Chameleon', tier: 'purple', title: 'Closest miss of the game', art: '<path d="M5 20s6-10 15-10 15 10 15 10-6 10-15 10S5 20 5 20z"/><circle cx="20" cy="20" r="4.5"/><path d="M6 34L34 6"/>',
    of: (r, i, misses) => { const m = misses.filter((x) => x.who[0] === i).sort((a, b) => a.metres - b.metres)[0]; return m && m.metres < LEAST.missM ? { score: -m.metres, words: `${r.players[m.who[1]].name} was ${Math.max(5, Math.round(m.metres / 5) * 5)} m away, and didn’t notice.` } : null; } },
  { id: 'natural', name: 'Natural', tier: 'purple', title: 'Went everywhere on foot', art: '<path d="M8 32C6 16 16 6 34 6c0 18-10 28-22 25"/><path d="M6 36c4-10 10-16 18-20"/>',
    of: (r, i) => { const p = r.players[i]; return p.km > LEAST.onFootKm && r.ms > LEAST.gameMs && r.routes[i].length > 1 && !rode(r, i) ? { score: p.km, words: `${p.km.toFixed(1)} km, with no trains or buses.` } : null; } },
  { id: 'homebody', name: 'Homebody', tier: 'purple', title: 'Never went far', art: '<path d="M4 20L20 6l16 14"/><path d="M9 16v18h22V16M16 34V24h8v10"/>',
    of: (r, i) => { const p = r.players[i]; return p.far.m < LEAST.homeM && p.km > 2 && r.ms > LEAST.gameMs && r.routes[i].at(-1)!.at > r.ms * 0.8 ? { score: -p.far.m, words: `Stayed within ${Math.ceil(p.far.m / 50) * 50} m of the start, and still covered ${p.km.toFixed(1)} km.` } : null; } },
  { id: 'hexer', name: 'Hexer', tier: 'gold', title: 'Most curses', art: '<path d="M6 14a20 20 0 0128 0M12 21a12 12 0 0116 0M8 35L32 5"/>',
    of: (r, i) => { const all = cards(r, 'curse', i); return all.length >= LEAST.curses ? { score: all.length, words: `Played ${all.length}: ${list([...new Set(all)])}.` } : null; } },
  { id: 'trapper', name: 'Trapper', tier: 'gold', title: 'Most traps that worked', art: '<path d="M20 5l17 30H3zM20 16v8"/><path d="M20 29.500v.1" stroke-width="5"/>',
    of: (r, i) => { const all = cards(r, 'trap', i); return all.length >= LEAST.traps ? { score: all.length, words: `Caught the chasers out ${all.length} times: ${list([...new Set(all)])}.` } : null; } },
  { id: 'commuter', name: 'Commuter', tier: 'gold', title: 'Longest journey', art: '<rect x="10" y="5" width="20" height="23" rx="5"/><path d="M10 17h20M15 28l-4 7M25 28l4 7"/>',
    of: (r, i) => { const x = r.players[i].ride; return x && x.to - x.from > LEAST.journeyMs ? { score: x.to - x.from, words: `${x.words}, in ${lasted(x.to - x.from)}.` } : null; } },
  { id: 'explorer', name: 'Explorer', tier: 'gold', title: 'Furthest from the start', art: '<path d="M20 36C12 27 7 22 7 15a13 13 0 0126 0c0 7-5 12-13 21z"/><circle cx="20" cy="15" r="4"/>',
    of: (r, i) => { const { m, near } = r.players[i].far; return m > LEAST.farM ? { score: m, words: `${km(m)} away${near ? `, near ${near}` : ''}.` } : null; } },
  { id: 'purist', name: 'Purist', tier: 'gold', title: 'Buses only, and not one train', art: '<rect x="5" y="8" width="30" height="22" rx="4"/><path d="M5 20h30M11 30v5M29 30v5"/>',
    of: (r, i) => { const p = r.players[i]; return p.buses >= LEAST.buses && !p.trains ? { score: p.buses, words: `Took ${p.buses} buses.` } : null; } },
  { id: 'rat', name: 'Rat', tier: 'gold', title: 'Most close calls', art: '<path d="M4 28c0-9 6-15 15-15 7 0 12 5 17 12-2 3-5 4-9 4H4z"/><path d="M13 14a4.500 4.500 0 118-1M4 28c-3 6 6 8 13 6"/><path d="M28 21v.1" stroke-width="5"/>',
    of: (_, i, misses) => { const n = misses.filter((m) => m.who[0] === i).length; return n >= LEAST.calls ? { score: n, words: `A chaser got close ${n} times, and missed.` } : null; } },
  { id: 'mole', name: 'Mole', tier: 'gold', title: 'Longest underground', art: '<path d="M4 9h9v8h8v8h8v8h7"/>',
    of: (r, i) => { const ms = r.players[i].hiddenMs; return ms > LEAST.underMs ? { score: ms, words: `${lasted(ms)} in all.` } : null; } },
  { id: 'collector', name: 'Collector', tier: 'gold', title: 'Most Tube lines', art: '<path d="M4 11h9l14 18h9M4 29h9L27 11h9"/>',
    // Only for anyone who paid, because a chaser's lines are only guessed.
    of: (r, i) => { const all = [...new Set(r.trips.filter((t) => t.who === i && t.mode === 'train' && t.cost !== undefined).flatMap((t) => t.parts.map((p) => p.name.replace(/ line$/, ''))))]; return all.length >= LEAST.lines ? { score: all.length, words: `${list(all)}.` } : null; } },
  { id: 'golden', name: 'Golden', tier: 'gold', title: 'Biggest spender', art: '<ellipse cx="20" cy="11" rx="13" ry="5"/><path d="M7 11v9c0 3 6 5 13 5s13-2 13-5v-9M7 20v9c0 3 6 5 13 5s13-2 13-5v-9"/>',
    of: (r, i) => { const n = r.players[i].spent; return n > LEAST.spent ? { score: n, words: `Spent ${num(n)} coins on travel and cards.` } : null; } },
  { id: 'turncoat', name: 'Turncoat', tier: 'gold', title: 'Quickest to change sides', art: '<path d="M8 15h17a9 9 0 010 18H13M15 7l-8 8 8 8"/>',
    // Once the endgame starts, catches come thick and fast, so lasting until then rules it out.
    of: (r, i) => { const was = turned(r, i), next = Number.isFinite(was) && was < endgame(r) ? catchesOf(r, i).find((m) => m.at > was) : undefined; return next && next.at - was <= LEAST.turnMs ? { score: was - next.at, words: `Caught ${r.players[next.who[0]].name} ${lasted(next.at - was)} after being caught.` } : null; } },
];

/** How long a chaser was near any runner, in milliseconds. */
export function trailMs(r: Replay, i: number): number {
  const EVERY = 10_000;
  let n = 0;
  for (let at = 0; at < r.ms; at += EVERY) {
    const here = whereAt(r.routes[i], at);
    if (here && !here.gap && r.players.some((p, k) => { const there = p.side === 'runner' ? whereAt(r.routes[k], at) : null; return !!there && !there.gap && distanceM(here, there) < TRAIL_M; })) n++;
  }
  return n * EVERY;
}
/** Everyone's badges, in the order they're shown: the plain ones, then the rarest. */
export function badgesOf(r: Replay, misses: readonly Miss[]): Badge[][] {
  const scores: Record<string, { i: number; value: number }[]> = {}, score = (id: string, i: number, value: number) => { (scores[id] ??= []).push({ i, value }); };
  const hunted = list(r.players.filter((p) => p.side === 'runner').map((p) => p.name));
  const out = r.players.map((p, i): Badge[] => {
    const ran = p.side === 'runner', caught = catchesOf(r, i), classic = r.game === 'classic', trail = classic && !ran ? Math.round(trailMs(r, i) / MIN) : 0, catches = !classic && (!ran || caught.length > 0);
    score('km', i, p.km);
    if (ran) score('coins', i, p.earned); else if (classic) score('trail', i, trail);
    if (catches) score('catches', i, p.catches);
    return [
      { id: 'km', tier: 'plain', art: '<path d="M7 33c12 0 1-13 13-13S21 7 33 7"/><path d="M7 33v.1M33 7v.1" stroke-width="7"/>', label: `${p.km.toFixed(1)} km`, title: 'Distance covered', words: p.trains || p.buses || p.hiddenMs ? 'On foot, and on trains and buses.' : 'Over the whole game.' },
      ...(ran ? [{ id: 'coins', tier: 'plain' as const, art: '<circle cx="20" cy="20" r="15"/><path d="M20 13v14"/>', label: num(p.earned), title: 'Coins earned', words: p.earned ? `${num(p.coins)} from challenges${p.earned > p.coins ? `, and ${num(p.earned - p.coins)} from everything else` : ''}.` : 'None this time.' }] : []),
      // In the classic game there's only ever one catch, so chasers are measured by how long they kept close.
      ...(classic && !ran ? [{ id: 'trail', tier: 'plain' as const, art: '<circle cx="20" cy="20" r="12"/><path d="M20 3v9M20 28v9M3 20h9M28 20h9"/>', label: `${trail} min`, title: 'On the trail', words: trail ? `Time spent within ${TRAIL_M} m of ${hunted}.` : `Never within ${TRAIL_M} m of ${hunted} for long.` }] : []),
      ...(catches ? [{ id: 'catches', tier: 'plain' as const, art: '<path d="M7 21l9 9L33 11"/>', label: `${p.catches}`, title: p.catches === 1 ? 'Runner caught' : 'Runners caught', words: caught.length ? `${list(caught.map((m) => `${r.players[m.who[0]].name} at ${longClock(m.at)}`))}.` : 'None this time.' }] : []),
    ];
  });
  // A star for whoever did most of each. It means nothing if nobody else was trying.
  const MORE: Record<string, string> = { km: 'Nobody went further.', coins: 'Nobody earned more.', trail: 'Nobody kept close for longer.', catches: 'Nobody caught more.' };
  for (const [id, all] of Object.entries(scores)) {
    const most = Math.max(...all.map((x) => x.value));
    if (all.length < 2 || most <= 0 || all.every((x) => x.value === most)) continue;
    for (const { i, value } of all) if (value === most) { const b = out[i].find((x) => x.id === id)!; b.best = true; b.words = `${b.words} ${MORE[id]}`; }
  }
  // Awards are only for Zombies, where there are enough people to win them.
  if (r.game === 'classic') return out;
  for (const a of AWARDS) {
    let best: { i: number; told: Told } | null = null;
    r.players.forEach((_, i) => { const told = r.routes[i].length > 1 ? a.of(r, i, misses) : null; if (told && (!best || told.score > best.told.score)) best = { i, told }; });
    const won = best as { i: number; told: Told } | null;
    if (won) out[won.i].push({ id: a.id, tier: a.tier, art: a.art, label: a.name, title: a.title, words: won.told.words });
  }
  return out;
}
