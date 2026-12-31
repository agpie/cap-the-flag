/** Chooses where flags and exits go. */
import { bearingDeg, distanceM, travel, type LatLng } from './geo';
import { placesFor, type Place } from './places';
import { RULES, SPREAD, type Mode } from './settings';

export type Random = () => number;

function shuffled<T>(items: readonly T[], random: Random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Test games work anywhere, so their places are just spots near the players. */
function spotsAround(centre: LatLng, from: number, to: number, label: string, random: Random): Place[] {
  return Array.from({ length: 80 }, (_, i) => ({
    name: `${label} ${i + 1}`,
    ...travel(centre, random() * 360, from + random() * (to - from)),
  }));
}
const relabel = (places: Place[], label: string) => places.map((p, i) => ({ ...p, name: `${label} ${'ABC'[i]}` }));

/** Picks places at least `gap` apart, or null if this order doesn't allow it. */
function spaced(options: readonly Place[], count: number, gap: number): Place[] | null {
  const out: Place[] = [];
  for (const p of options) {
    if (out.every((q) => distanceM(p, q) >= gap)) out.push(p);
    if (out.length === count) return out;
  }
  return null;
}

/** Three flags, spread away from the start and from each other. */
export function pickFlags(start: LatLng, mode: Mode, random: Random = Math.random): Place[] {
  const s = SPREAD[mode];
  for (let ease = 1; ; ease *= 0.85) {
    const pool = mode !== 'quick' ? placesFor(mode) : spotsAround(start, s.flagFromStartM, s.flagFromStartM * 1.8, 'Spot', random);
    const options = pool.filter((p) => distanceM(p, start) >= s.flagFromStartM * ease);
    for (let i = 0; i < 40; i++) {
      const flags = spaced(shuffled(options, random), RULES.flags, s.flagGapM * ease);
      if (flags) return mode !== 'quick' ? flags : relabel(flags, 'Test flag');
    }
  }
}

const angleBetween = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/**
 * One exit beyond each group of chasers, so the runner has to get past them,
 * plus one more: beyond them too if there is a single group, or off to the
 * side, away from both, if there are two.
 */
export function pickExits(
  runner: LatLng,
  teams: readonly (LatLng | null)[],
  avoid: readonly LatLng[],
  mode: Mode,
  random: Random = Math.random,
): Place[] {
  const s = SPREAD[mode];
  const count = teams.length + RULES.extraExits;
  const known = teams.filter((t) => t !== null);
  const furthest = Math.max(s.exitGapM, ...known.map((t) => distanceM(runner, t)));
  const pool = (mode !== 'quick' ? placesFor(mode) : spotsAround(runner, s.exitClearM, furthest + s.exitReachM, 'Spot', random))
    .filter((p) => avoid.every((a) => distanceM(a, p) > s.exitClearM / 2));
  const finish = (exits: Place[]) => (mode !== 'quick' ? exits : relabel(shuffled(exits, random), 'Test exit'));

  const beyond = (p: LatLng, team: LatLng, cone: number) => {
    const out = distanceM(runner, team);
    const d = distanceM(runner, p);
    return angleBetween(bearingDeg(runner, p), bearingDeg(runner, team)) <= cone && d >= out + s.exitBeyondM && d <= out + s.exitReachM;
  };

  // Try the ideal layout first, then loosen it a little at a time.
  for (const [cone, ease] of [[45, 1], [60, 0.9], [70, 0.8], [80, 0.65], [90, 0.5]] as const) {
    const clear = pool.filter((p) =>
      known.every((t) => distanceM(t, p) >= s.exitClearM * ease) && distanceM(runner, p) >= s.exitClearM);
    for (let i = 0; i < 60; i++) {
      const chosen: Place[] = [];
      const add = (options: Place[]) => {
        const p = shuffled(options, random).find((o) => chosen.every((c) => distanceM(c, o) >= s.exitGapM * ease));
        if (p) chosen.push(p);
      };
      for (const t of known) add(clear.filter((p) => beyond(p, t, cone)));
      if (known.length === 1) add(clear.filter((p) => beyond(p, known[0], cone)));
      if (known.length === 2) {
        const away = [...clear].sort((a, b) =>
          Math.min(...known.map((t) => distanceM(t, b))) - Math.min(...known.map((t) => distanceM(t, a))));
        add(away.slice(0, 12));
      }
      if (known.length && chosen.length === known.length + 1) {
        while (chosen.length < count) { const n = chosen.length; add(clear); if (chosen.length === n) break; }
        if (chosen.length === count) return finish(chosen);
      }
    }
  }

  // No room beyond the chasers: go as far to either side of them as possible.
  const sideways = (p: LatLng) => known.length
    ? Math.min(...known.map((t) => {
        const turn = angleBetween(bearingDeg(runner, p), bearingDeg(runner, t));
        return Math.min(distanceM(t, p), distanceM(runner, p) * Math.sin((Math.min(turn, 90) * Math.PI) / 180) + 1);
      }))
    : random();
  const ranked = pool.filter((p) => distanceM(runner, p) >= s.exitClearM).sort((a, b) => sideways(b) - sideways(a));
  for (let ease = 1; ; ease *= 0.8) {
    const exits = spaced(ranked, count, s.exitGapM * ease);
    if (exits) return finish(exits);
  }
}
