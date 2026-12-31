/** Things to look for in a showdown, wherever OpenStreetMap says they are. They come from tools/hunts.ts. */
import { distanceM, type LatLng } from './geo';

/** What each kind is called. `hint` is for anything that isn't obvious. */
export const THINGS: Record<string, { name: string; hint?: string }> = {
  pub: { name: 'a pub' }, postbox: { name: 'a post box' }, phonebox: { name: 'a phone box' }, plaque: { name: 'a plaque', hint: 'Look up: they’re usually on the front of a building.' },
  statue: { name: 'a statue or sculpture' }, church: { name: 'a church' }, cafe: { name: 'a café' }, pret: { name: 'a Pret' }, hotel: { name: 'a hotel' }, bench: { name: 'a public bench' },
  bikes: { name: 'a bike hire dock' }, water: { name: 'a fountain', hint: 'Drinking fountains count too.' }, clock: { name: 'a public clock' }, books: { name: 'a bookshop' }, theatre: { name: 'a theatre' },
  cash: { name: 'a bank or cash machine' }, pharmacy: { name: 'a pharmacy' }, supermarket: { name: 'a supermarket or corner shop' }, hairdresser: { name: 'a hairdresser or barber' }, zebra: { name: 'a zebra crossing' },
  school: { name: 'a school, college or university' }, embassy: { name: 'an embassy' }, gym: { name: 'a gym' }, bakery: { name: 'a bakery' },
};
export type Hunts = Record<string, LatLng[]>;
/** How near one has to be to count. Entrances and GPS can both be a little way off. */
export const FOUND_M = 35;

export function readHunts({ from, each, things }: { from: number[]; each: number; things: Record<string, number[]> }): Hunts {
  return Object.fromEntries(Object.entries(things).filter(([k]) => THINGS[k]).map(([k, flat]) => [k, Array.from({ length: flat.length / 2 }, (_, i) => ({ lat: from[0] + flat[i * 2] / each, lng: from[1] + flat[i * 2 + 1] / each }))]));
}
/** How far the nearest one inside the zone is, or Infinity. */
export const nearest = (all: readonly LatLng[] | undefined, p: LatLng, inside: (p: LatLng) => boolean = () => true): { at: LatLng | null; m: number } =>
  (all ?? []).reduce<{ at: LatLng | null; m: number }>((best, t) => { const m = distanceM(t, p); return m < best.m && inside(t) ? { at: t, m } : best; }, { at: null, m: Infinity });

/** Something every runner has a fair chance of finding: several inside the zone, one not far from each of them, and nobody already standing by one. */
export function pickThing(hunts: Hunts, runners: readonly LatLng[], inside: (p: LatLng) => boolean, had: readonly string[], random: () => number = Math.random): string | null {
  const ways = Object.entries(hunts).filter(([k]) => !had.includes(k)).map(([k, all]) => {
    const here = all.filter(inside), far = runners.map((r) => nearest(here, r).m);
    return { k, n: here.length, least: Math.min(...far), most: Math.max(...far) };
  });
  const fair = ways.filter((w) => w.n >= 3 && w.least > FOUND_M + 15 && w.most < 400);
  const near = ways.filter((w) => w.n >= 1 && w.least > FOUND_M + 15 && w.most < 800);
  // Better that someone is lucky than that nothing happens.
  const fine = fair.length ? fair : near.length ? near : ways.filter((w) => w.n >= 2 && w.most < 1_000);
  return fine[Math.floor(random() * fine.length)]?.k ?? null;
}
