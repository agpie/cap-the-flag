/** What kind of player everyone turned out to be: one each, from what they really did. */
import type { Replay } from './types';
import { lasted } from './words';

export type Trait = 'earner' | 'bus' | 'mole' | 'explorer' | 'escape' | 'hexer' | 'trapper' | 'commuter' | 'hunter' | 'survivor' | 'walker' | 'wanderer' | 'rambler' | 'stroller';
export interface Archetype { trait: Trait; title: string; words: string }
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const MIN = 60_000;

/** Each has a number for every player, the least worth mentioning, and how special it is. */
const TRAITS: [trait: Trait, title: string, least: number, special: number, value: (r: Replay, i: number, close: number) => number, words: (r: Replay, i: number, v: number) => string][] = [
  ['survivor', 'The survivor', 1, 1.5, (r, i) => (r.game === 'zombies' && r.players[i].won ? r.players[i].ms ?? 0 : 0), (_, __, v) => `Lasted ${lasted(v)}`],
  ['hunter', 'The hunter', 2, 1.35, (r, i) => r.players[i].catches, (_, __, v) => `Caught ${v} runners`],
  ['escape', 'The escape artist', 2, 1.3, (_, __, close) => close, (_, __, v) => `${v} close calls`],
  ['hexer', 'The hexer', 1, 1.15, (r, i) => r.players[i].curses, (_, __, v) => `Cursed the chasers ${times(v)}`],
  ['trapper', 'The trapper', 1, 1.1, (r, i) => r.players[i].traps, (_, __, v) => `Caught someone in a trap ${v === 1 ? '' : times(v)}`.trim()],
  ['commuter', 'The commuter', 4 * MIN, 1.2, (r, i) => { const x = r.players[i].ride; return x ? x.to - x.from : 0; }, (r, i) => `Longest journey: ${r.players[i].ride!.words}`],
  ['mole', 'The mole', 5 * MIN, 1.1, (r, i) => r.players[i].hiddenMs, (_, __, v) => `Underground for ${lasted(v)}`],
  ['bus', 'The bus regular', 1, 1.1, (r, i) => r.players[i].buses, (_, __, v) => `Took ${v} ${v === 1 ? 'bus' : 'buses'}`],
  ['earner', 'The earner', 300, 1.15, (r, i) => r.players[i].coins, (_, __, v) => `Won ${v.toLocaleString('en-GB')} coins in challenges`],
  ['explorer', 'The explorer', 1_200, 1, (r, i) => r.players[i].far.m, (_, __, v) => `Got ${(v / 1000).toFixed(1)} km from the start`],
  ['walker', 'The marathon walker', 0.1, 0.8, (r, i) => r.players[i].km, (_, __, v) => `Covered ${v.toFixed(1)} km`],
  // For anyone who did a bit of everything.
  ...(['wanderer', 'rambler', 'stroller'] as const).map((k, n): (typeof TRAITS)[number] => [k, `The ${k}`, 0.1, 0.5 - n * 0.1, (r, i) => r.players[i].km, (_, __, v) => `Covered ${v.toFixed(1)} km`]),
];

/** `held` is who has the award of the same name, for titles that have one. Nobody else can be called that. */
export function archetypes(r: Replay, close: readonly { who: number[] }[], held: Partial<Record<string, number>> = {}): (Archetype | null)[] {
  const table = TRAITS.map(([trait, title, least, special, value, words]) => {
    const all = r.players.map((_, i) => value(r, i, close.filter((c) => c.who[0] === i).length)), top = Math.max(...all);
    return { trait, title, least, special, words, all, top };
  });
  // Whoever stands out most is settled first, and nobody gets two, so the rest go to whoever comes next.
  const pairs = table.flatMap((x) => x.all.map((v, i) => {
    const next = Math.max(0, ...x.all.filter((_, k) => k !== i));
    return { x, i, v, score: v < x.least ? 0 : x.special * (v === x.top ? 1 + Math.min(1, v / (next || v / 2) - 1) : (v / x.top) * 0.6) };
  })).filter((p) => p.score > 0 && (held[p.x.trait] ?? p.i) === p.i).sort((a, b) => b.score - a.score || a.i - b.i);
  const out: (Archetype | null)[] = r.players.map(() => null), used = new Set<Trait>();
  for (const { x, i, v } of pairs) if (!out[i] && !used.has(x.trait)) { used.add(x.trait); out[i] = { trait: x.trait, title: x.title, words: x.words(r, i, v) }; }
  return out;
}
