/**
 * The rules of Zombies, for seven or more: a few chasers, everyone else runs
 * alone, and whoever is caught joins the chasers. The last runner left wins.
 * Like the rest of the game, it is worked out from everyone's messages.
 */
import type { Entry, Game } from './game';
import { distanceM, travel, type LatLng } from './geo';
import type { Place } from './places';
import { CARDS } from './kit/card-engine';
import { ZOMBIES as Z } from './settings';

export interface Zone extends LatLng { radiusM: number; /** When it closes in, counted from when the chase begins. */ at: number }
/** Chosen by whoever starts the game, and shown to everyone bit by bit. */
export interface ZombieSetup { zones: Zone[]; /** 1 for a real game. Practice games go faster. */ pace: number }

export type EventKind = 'rendezvous' | 'race' | 'potato' | 'showdown';
export interface ZEvent {
  n: number; kind: EventKind; who: string[]; place: Place | null; at: number; until: number;
  reached: string[];
  /** Who has the hot potato, and who they got it from. */
  holder: string | null; gave: string | null; heldAt: number;
  marks: Record<string, number>;
  over: boolean; winner: string | null; loser: string | null;
}
export interface Ping { n: number; by: string; spots: LatLng[]; near: number | null; gold: boolean; at: number }
export interface ZState {
  /** Everyone who began the game. */
  all: string[];
  caught: { id: string; at: number }[];
  pings: Ping[];
  /** Who got the coins for being closest at each sweep. */
  bonus: Record<number, string>;
  /** Since when each runner has been outside, or 0. */
  outside: Record<string, number>;
  /** Until when the chasers can see someone who lost a showdown. */
  revealed: Record<string, number>;
  events: ZEvent[];
  penalty: Record<string, number>;
  saps: string[];
  /** Every runner still in, whoever is looking. */
  alive: string[];
  /** Curses at work on some of the chasers, whoever played them. */
  curses: { hits: string[]; until: number }[];
}

/** What phones tell each other in this mode, on top of the usual messages. */
export type ZombieBody = { type: 'zombie'; game: string; n: number; at: number } & (
  | { do: 'ping'; spots: LatLng[]; near: number | null; gold: boolean }
  | { do: 'bonus'; to: string }
  | { do: 'outside'; on: boolean }
  | { do: 'sap' }
  | { do: 'event'; kind: EventKind; who: string[]; place: Place | null }
  | { do: 'reach' }
  | { do: 'pass'; to: string }
  | { do: 'mark'; value: number }
  | { do: 'over'; to: string | null }
);

export const newState = (all: string[]): ZState => ({ all, caught: [], pings: [], bonus: {}, outside: {}, revealed: {}, events: [], penalty: {}, saps: [], alive: [], curses: [] });
type Raw = Game & { z: ZState; zombies: ZombieSetup };
const pay = (g: Game, by: string, entry: Entry) => g.money.push({ ...entry, by });
const LASTS: Record<EventKind, number> = { rendezvous: Z.pairs.forMs, race: Z.pairs.forMs, potato: Z.potato.forMs, showdown: Z.showdown.forMs };

export function zombieStep(g: Raw, from: string, b: ZombieBody) {
  const { z } = g, alive = g.runners.includes(from);
  if (!z.all.includes(from)) return;
  const e = z.events.find((x) => x.n === b.n);
  const on = e && !e.over && b.at >= e.at ? e : null;
  switch (b.do) {
    case 'ping':
      if (alive && !z.pings.some((p) => p.n === b.n && p.by === from)) z.pings.push({ n: b.n, by: from, spots: b.spots, near: b.near, gold: b.gold, at: b.at });
      return;
    case 'bonus':
      if (z.bonus[b.n] || !g.runners.includes(b.to)) return;
      z.bonus[b.n] = b.to;
      return void pay(g, b.to, { kind: 'earn', at: b.at, label: 'Closest to a chaser', amount: Z.bonus });
    case 'outside': if (alive) z.outside[from] = b.on ? b.at : 0; return;
    case 'sap': {
      const key = `${from}${b.n}`;
      if (!alive || z.saps.includes(key)) return;
      z.saps.push(key);
      return void pay(g, from, { kind: 'sap', at: b.at, label: 'Outside the zone', amount: Z.border.coins });
    }
    case 'event': {
      const who = b.who.filter((id) => g.runners.includes(id));
      if (e || who.length < 2) return;
      z.events.push({ n: b.n, kind: b.kind, who, place: b.place, at: b.at, until: b.at + LASTS[b.kind] * g.zombies.pace, reached: [], holder: b.kind === 'potato' ? who[0] : null, gave: null, heldAt: b.at, marks: {}, over: false, winner: null, loser: null });
      return;
    }
    case 'reach':
      if (!on || !alive || !on.who.includes(from) || b.at > on.until) return;
      on.over = true;
      if (on.kind === 'race') { on.winner = from; pay(g, from, { kind: 'earn', at: b.at, label: 'Race', amount: Z.race.coins }); }
      if (on.kind === 'rendezvous') { on.reached = on.who; for (const id of on.who) if (g.runners.includes(id)) pay(g, id, { kind: 'earn', at: b.at, label: 'Rendezvous', amount: Z.rendezvous.coins }); }
      return;
    case 'pass':
      if (on?.kind === 'potato' && on.holder === from && g.runners.includes(b.to) && b.to !== on.gave) Object.assign(on, { holder: b.to, gave: from, heldAt: b.at });
      return;
    case 'mark': if (on?.kind === 'showdown' && alive) on.marks[from] ??= b.value; return;
    case 'over':
      if (!on || b.at < on.until) return;
      on.over = true;
      if (on.kind === 'potato' && on.holder) { on.loser = on.holder; pay(g, on.holder, { kind: 'sap', at: b.at, label: 'Hot potato', amount: Z.potato.coins }); }
      if (on.kind === 'showdown' && b.to && g.runners.includes(b.to)) { on.loser = b.to; z.revealed[b.to] = b.at + Z.showdown.revealMs * g.zombies.pace; }
  }
}

/** Someone caught, or gone for good. They join the chasers unless they've left. */
export function zombieCaught(g: Raw, id: string, at: number, stays: boolean) {
  if (!g.runners.includes(id)) return;
  g.runners = g.runners.filter((r) => r !== id);
  if (stays) g.teams = [[...g.teams.flat(), id]];
  g.z.caught.push({ id, at });
  for (const c of g.cards) if (c.owner === id && (c.state === 'held' || c.state === 'set')) c.state = 'done';
  for (const e of g.z.events) {
    if (e.over) continue;
    // Nobody is left holding it, or nobody is left to meet or race.
    if (e.holder === id || (e.kind !== 'showdown' && e.who.filter((w) => g.runners.includes(w)).length < 2)) e.over = true;
  }
  if (g.runners.length <= 1) g.end = { how: 'last', at };
}

/** The game as one player's phone needs it: a runner is alone against the chasers, with their own coins and cards. */
export function viewAs(g: Game, me: string): Game {
  if (!g.z) return g;
  const curses = g.cards.flatMap((c) => (c.deck === 'curse' && c.state === 'played' && c.hits ? [{ hits: c.hits, until: c.playedAt + (CARDS.get(c.id)?.file.lastsMs ?? 0) }] : []));
  const z = { ...g.z, alive: g.runners, curses };
  if (!g.runners.includes(me)) return { ...g, z, money: [] };
  return { ...g, z, runners: [me], money: g.money.filter((e) => e.by === me), cards: g.cards.filter((c) => c.owner === me), penaltyUntil: z.penalty[me] ?? 0, challenger: null };
}

// ---------- Time ----------

const since = (g: Game, now: number) => now - (g.startedAt + (g.introMs ?? 0) + g.headStartMs);
export const paced = (g: Game, ms: number) => ms * (g.zombies?.pace ?? 1);
/** The last sweep there has been, or -1 before the first, which comes as the chase begins. */
export const sweepNow = (g: Game, now: number) => Math.floor(since(g, now) / paced(g, Z.sweepMs));
export const sweepIn = (g: Game, now: number) => { const t = since(g, now), every = paced(g, Z.sweepMs); return t < 0 ? -t : every - (t % every); };
export const sweepAt = (g: Game, n: number) => g.startedAt + (g.introMs ?? 0) + g.headStartMs + n * paced(g, Z.sweepMs);
/** The circle everyone has to be inside, or null while it's still the whole map. */
export const zoneNow = (g: Game, now: number): Zone | null => g.zombies!.zones.filter((q) => q.at <= since(g, now)).at(-1) ?? null;
/** The next one, and how long until it closes in. `shown` is whether players may see it yet. */
export function zoneNext(g: Game, now: number): { zone: Zone; inMs: number; shown: boolean } | null {
  const zone = g.zombies!.zones.find((q) => q.at > since(g, now));
  if (!zone) return null;
  const inMs = zone.at - since(g, now);
  return { zone, inMs, shown: inMs <= paced(g, Z.warnMs) };
}
/** Everything the runners are set to do, in order. Showdowns are numbered from 100. */
export function dueEvent(g: Game, now: number): { n: number; showdown: boolean } | null {
  const t = since(g, now);
  const fights = Math.floor((t - paced(g, Z.showdown.fromMs)) / paced(g, Z.showdown.everyMs));
  if (fights >= 0) return { n: 100 + fights, showdown: true };
  const n = Z.eventsAt.filter((at) => paced(g, at) <= t).length - 1;
  return n < 0 ? null : { n, showdown: false };
}
/** Someone just caught can't catch anyone straight away. */
export const readyAt = (g: Game, id: string) => (g.z?.caught.find((c) => c.id === id)?.at ?? -Infinity) + paced(g, Z.turnMs);

// ---------- Compasses ----------

export interface Spotted extends LatLng { id: string }
/** Chasers who are each within reach of another in the same group. */
export function groupsOf(people: readonly Spotted[], withinM: number = Z.compass.togetherM): Spotted[][] {
  const left = [...people], groups: Spotted[][] = [];
  while (left.length) {
    const group = [left.pop()!];
    for (const p of group) for (let i = left.length - 1; i >= 0; i--) if (distanceM(left[i], p) <= withinM) group.push(...left.splice(i, 1));
    groups.push(group);
  }
  return groups;
}
export const rangeOf = (together: number) => Math.min(Z.compass.mostM, Z.compass.aloneM + Z.compass.eachM * (together - 1));
const middle = (ps: readonly LatLng[]): LatLng => ({ lat: ps.reduce((s, p) => s + p.lat, 0) / ps.length, lng: ps.reduce((s, p) => s + p.lng, 0) / ps.length });
/** Which runner a group's compass points at. It holds on to the same one until they're well out of range. */
export function pickTarget(group: readonly LatLng[], runners: readonly Spotted[], had: string | null, rangeM: number): string | null {
  if (!group.length) return null;
  const at = middle(group), far = (r: Spotted) => distanceM(r, at);
  const old = runners.find((r) => r.id === had);
  if (old && far(old) <= rangeM + Z.compass.holdM) return old.id;
  return runners.filter((r) => far(r) <= rangeM).sort((a, b) => far(a) - far(b))[0]?.id ?? null;
}
/** Whether a runner is close enough to be on some group's compass. */
export const isHunted = (runner: LatLng, chasers: readonly Spotted[]) =>
  groupsOf(chasers).some((g) => distanceM(middle(g), runner) <= rangeOf(g.length));

// ---------- Choosing places ----------

/** Circles inside circles, ending somewhere busy. */
export function makeZones(edge: readonly LatLng[], busy: readonly LatLng[], inside: (p: LatLng) => boolean, pace: number, random: () => number = Math.random): Zone[] {
  const radii = Z.radiiM, last = radii[radii.length - 1];
  const fits = (p: LatLng, r: number) => [0, 60, 120, 180, 240, 300].every((way) => inside(travel(p, way, r)));
  const tries = Array.from({ length: 60 }, () => busy[Math.floor(random() * busy.length)]).filter((p) => p && fits(p, last * 1.5));
  const stops = (p: LatLng) => busy.filter((b) => distanceM(b, p) <= last).length;
  // One of the busier half, so it isn't always the same few streets.
  const ranked = tries.map((p) => ({ p, n: stops(p) })).sort((a, b) => b.n - a.n);
  let at: LatLng = ranked[Math.floor(random() * Math.ceil(ranked.length / 2))]?.p ?? middle(edge);
  const out: Zone[] = [];
  for (let i = radii.length - 1; i >= 0; i--) {
    if (i < radii.length - 1) {
      const room = (radii[i] - radii[i + 1]) * 0.9, inner = at;
      const moved = Array.from({ length: 12 }, () => travel(inner, random() * 360, Math.sqrt(random()) * room));
      at = moved.find((p) => fits(p, radii[i] * 0.8)) ?? moved.find(inside) ?? inner;
    }
    out.unshift({ lat: at.lat, lng: at.lng, radiusM: radii[i], at: Z.shrinkAt[i] * pace });
  }
  return out;
}

/** A spot about as far from everyone, but not right beside them. */
export function fairSpot(people: readonly LatLng[], streets: readonly Place[], inside: (p: LatLng) => boolean, random: () => number = Math.random): Place | null {
  let best: { place: Place; score: number } | null = null;
  const pool = streets.filter(inside);
  for (let i = 0; i < 400 && pool.length; i++) {
    const s = pool[Math.floor(random() * pool.length)];
    const far = people.map((p) => distanceM(p, s));
    const most = Math.max(...far), least = Math.min(...far);
    // Fair first, then close, and never a spot someone is already standing on.
    const score = (most - least) + most * 0.3 + (least < 150 ? 2_000 : 0);
    if (!best || score < best.score) best = { place: { name: s.name.slice(0, 60), lat: s.lat, lng: s.lng }, score };
  }
  return best?.place ?? null;
}

/** Points round a circle, for drawing it. */
export const ringOf = (z: { lat: number; lng: number; radiusM: number }): LatLng[] => Array.from({ length: 72 }, (_, i) => travel(z, i * 5, z.radiusM));
export const inZone = (z: Zone, p: LatLng) => distanceM(z, p) <= z.radiusM;
/** Somewhere to pretend to be: a fair way off, but still inside. */
export function fakeSpot(at: LatLng, inside: (p: LatLng) => boolean, random: () => number = Math.random): LatLng {
  for (let i = 0; i < 40; i++) { const p = travel(at, random() * 360, 700 + random() * 1_300 * (1 - i / 60)); if (inside(p)) return p; }
  return travel(at, random() * 360, 400);
}
