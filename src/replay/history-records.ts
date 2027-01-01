import type { Summary } from './file';
import { longClock } from './words';

const key = (name: string) => name.trim().toLowerCase();

export interface Best { what: string; value: string; who: string }
/** The best of everything. Without accounts, the same name is taken to be the same person. */
export function records(all: readonly Summary[]): Best[] {
  const counts = (of: (p: Summary['players'][number]) => number) => {
    const sums = new Map<string, { name: string; n: number }>();
    for (const g of all) for (const p of g.players) { const s = sums.get(key(p.name)) ?? { name: p.name, n: 0 }; s.n += of(p); sums.set(key(p.name), s); }
    return [...sums.values()].sort((a, b) => b.n - a.n)[0];
  };
  const longest = (game: Summary['game']) => all.filter((g) => g.game === game).flatMap((g) => g.players.filter((p) => p.ms !== undefined)).sort((a, b) => b.ms! - a.ms!)[0];
  const out: Best[] = [];
  const classic = longest('classic'), zombies = longest('zombies');
  if (classic) out.push({ what: 'Best score', value: longClock(classic.ms!), who: classic.name });
  if (zombies) out.push({ what: 'Longest in Zombies', value: longClock(zombies.ms!), who: zombies.name });
  const wins = counts((p) => (p.won ? 1 : 0)), catches = counts((p) => p.catches), far = counts((p) => p.km);
  if (wins?.n) out.push({ what: 'Most wins', value: String(wins.n), who: wins.name });
  if (catches?.n) out.push({ what: 'Most catches', value: String(catches.n), who: catches.name });
  if (far?.n) out.push({ what: 'Furthest travelled', value: `${far.n.toFixed(1)} km`, who: far.name });
  return out;
}

