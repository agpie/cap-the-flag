/**
 * The rules of Zombies, for seven or more: a few chasers, everyone else runs
 * alone, and whoever is caught joins the chasers. The last one to be caught wins.
 * Like the rest of the game, it is worked out from everyone's messages.
 */
import type { Entry, Game } from './game';
import { bearingDeg, distanceM, travel, type LatLng } from './geo';
import type { Place } from './places';
import { CARDS } from './kit/card-engine';
import { ZOMBIES as Z } from './settings';

export interface Zone extends LatLng { radiusM: number }
export interface ZombieSetup { /** How big each circle is, from its middle to its edge. */ radiiM: number[]; /** Roughly how far the first circle's edge has to come. */ fromM: number; /** 1 for a real game. Practice games go faster. */ pace: number }

export type EventKind = 'rendezvous' | 'race' | 'potato' | 'showdown';
export interface ZEvent {
  n: number; kind: EventKind; /** Whose phone began it. */ by: string; who: string[]; place: Place | null; at: number; until: number;
  reached: string[];
  /** Who has the hot potato, and who they got it from. */
  holder: string | null; gave: string | null; heldAt: number;
  /** What to find in a showdown. */
  thing: string | null;
  over: boolean; winner: string | null; losers: string[];
}
export interface Ping { n: number; by: string; spots: LatLng[]; near: number | null; gold: boolean; at: number }
export interface ZState {
  /** Everyone who began the game, and how many of them were runners. */
  all: string[];
  began: number;
  caught: { id: string; at: number }[];
  /** Each circle so far, and when it was chosen. */
  zones: (Zone & { fromM: number; at: number })[];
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
  /** Whether a practice game has jumped ahead. */
  skipped: boolean;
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
  | { do: 'zone'; lat: number; lng: number; fromM: number }
  | { do: 'event'; kind: EventKind; who: string[]; place: Place | null; thing: string | null }
  | { do: 'reach' }
  | { do: 'pass'; to: string }
  | { do: 'over' }
  | { do: 'skip'; ms: number }
);

export const newState = (all: string[], began: number): ZState => ({ all, began, caught: [], zones: [], pings: [], bonus: {}, outside: {}, revealed: {}, events: [], penalty: {}, saps: [], skipped: false, alive: [], curses: [] });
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
      return void pay(g, b.to, { kind: 'earn', at: b.at, label: 'Closest to a chaser', amount: bonusNow(g, b.at) });
    case 'outside': if (alive) z.outside[from] = b.on ? b.at : 0; return;
    case 'sap': {
      const key = `${from}${b.n}`;
      if (!alive || z.saps.includes(key)) return;
      z.saps.push(key);
      return void pay(g, from, { kind: 'sap', at: b.at, label: 'Outside the zone', amount: Z.border.coins });
    }
    case 'zone': {
      const radiusM = g.zombies.radiiM[b.n];
      if (b.n === z.zones.length && radiusM) z.zones.push({ lat: b.lat, lng: b.lng, radiusM, fromM: b.fromM, at: b.at });
      return;
    }
    case 'skip': if (g.zombies.pace < 1) skipAhead(g, b.ms); return;
    case 'event': {
      const who = b.who.filter((id) => g.runners.includes(id));
      // One at a time, and only if nobody else's phone got there first.
      if (e || who.length < 2 || z.events.some((x) => !x.over)) return;
      z.events.push({ n: b.n, kind: b.kind, who, place: b.place, by: from, at: b.at, until: b.at + LASTS[b.kind] * g.zombies.pace, reached: [], holder: b.kind === 'potato' ? who[0] : null, gave: null, heldAt: b.at, thing: b.thing, over: false, winner: null, losers: [] });
      return;
    }
    case 'reach':
      if (!on || !alive || !on.who.includes(from) || b.at > on.until) return;
      if (on.kind === 'showdown') { if (!on.reached.includes(from)) on.reached.push(from); return huntOver(g, on, b.at, false); }
      on.over = true;
      if (on.kind === 'race') { on.winner = from; pay(g, from, { kind: 'earn', at: b.at, label: 'Race', amount: Z.race.coins }); }
      if (on.kind === 'rendezvous') { on.reached = on.who; for (const id of on.who) if (g.runners.includes(id)) pay(g, id, { kind: 'earn', at: b.at, label: 'Rendezvous', amount: Z.rendezvous.coins }); }
      return;
    case 'pass':
      if (on?.kind === 'potato' && on.holder === from && g.runners.includes(b.to) && mayPass(g, on, b.to, b.at)) Object.assign(on, { holder: b.to, gave: from, heldAt: b.at });
      return;
    case 'over':
      if (!on || b.at < on.until) return;
      if (on.kind === 'showdown') return huntOver(g, on, b.at, true);
      on.over = true;
      if (on.kind === 'potato' && on.holder) { on.losers = [on.holder]; pay(g, on.holder, { kind: 'sap', at: b.at, label: 'Hot potato', amount: Z.potato.coins }); }
  }
}

/** Practice only. Jumping ahead is the same as everything so far having happened that much earlier. */
function skipAhead(g: Raw, ms: number) {
  const { z } = g;
  g.startedAt -= ms;
  for (const list of [z.caught, z.zones, z.pings, g.money]) for (const x of list) x.at -= ms;
  for (const e of z.events) { e.at -= ms; e.until -= ms; e.heldAt -= ms; }
  for (const c of g.cards) { c.playedAt -= ms; c.setAt -= ms; c.changedAt -= ms; if (c.firedAt) c.firedAt -= ms; }
  for (const times of [z.outside, z.revealed, z.penalty]) for (const id of Object.keys(times)) if (times[id]) times[id] -= ms;
  z.skipped = true;
}
/** How far a practice game can jump to be just before the next circle closes in, or null if it can't. `n` is which circle. */
export function skipTo(g: Game, now: number): { n: number; ms: number } | null {
  const t = since(g, now), stages = stagesOf(g);
  const n = stages.findIndex((s) => !s.to || s.startAt > t);
  if (t < 0 || n < 0) return null;
  const ms = Math.floor(stages[n].startAt - t - Z.skipToMs);
  return ms > 1_000 ? { n, ms } : null;
}

/** Ends a showdown once only one runner is still looking, or when time is up. They're shown to the chasers, or only briefly if nobody found anything. */
function huntOver(g: Raw, e: ZEvent, at: number, timeUp: boolean) {
  const looking = e.who.filter((id) => g.runners.includes(id) && !e.reached.includes(id));
  if (!timeUp && (looking.length > 1 || !e.reached.length)) return;
  e.over = true;
  e.losers = looking;
  for (const id of looking) g.z.revealed[id] = at + (e.reached.length ? Z.showdown.revealMs : Z.showdown.nobodyMs) * g.zombies.pace;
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
    // Nobody is left holding it, or there's nobody left to do it with.
    if (e.holder === id || e.who.filter((w) => g.runners.includes(w)).length < 2) e.over = true;
    else if (e.kind === 'showdown') huntOver(g, e, at, false);
  }
  if (!g.runners.length) g.end = { how: 'last', at };
}
/** Whether whoever has the hot potato can give it to someone. It can't go straight back. */
export const mayPass = (g: Game, e: ZEvent, to: string, now: number) => to !== e.holder && (to !== e.gave || now - e.heldAt >= paced(g, Z.potato.backMs));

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

export interface Stage { /** Null until it's been chosen. */ to: Zone | null; from: Zone | null; /** When it starts and stops moving, counted from when the chase begins. A guess until it's been chosen. */ startAt: number; endAt: number }
/**
 * When each circle closes in. Left alone they're evenly spread, and every catch
 * brings the rest forward by the same share, so that with a few runners left they
 * all come one after another, and the last two are in the smallest one.
 */
export function stagesOf(g: Game): Stage[] {
  const { caught, began, zones, skipped } = g.z!, { radiiM, fromM } = g.zombies!, count = radiiM.length;
  const full = paced(g, Z.lastShrinkMs), least = paced(g, Z.leastWarnMs), share = (k: number) => (k + 1) / count;
  const rush = began >= Z.rushAt.manyFrom ? Z.rushAt.many : Z.rushAt.usual;
  const due = radiiM.map((_, k) => share(k) * full);
  let t = 0, done = 0, left = began;
  for (const c of caught) {
    const at = Math.max(t, since(g, c.at));
    done = Math.min(1, done + (at - t) / full);
    t = at;
    left--;
    done = left <= rush ? 1 : done + (1 - done) / (left - rush + 1);
    // Nothing already on its way changes, and there's always a little warning.
    due.forEach((was, k) => { if (was > at) due[k] = Math.min(was, Math.max(at + (share(k) - done) * full, at + least)); });
  }
  const out: Stage[] = [];
  radiiM.forEach((radiusM, k) => {
    const to = zones[k] ?? null;
    const from = k ? zones[k - 1] ?? null : to && { ...to, radiusM: Math.max(to.fromM, radiusM) };
    const startAt = Math.max(due[k], k ? out[k - 1].endAt + least : 0, to ? since(g, to.at) + (skipped ? Math.min(least, Z.skipToMs) : least) : 0);
    out.push({ from, to, startAt, endAt: startAt + paced(g, Math.min(Z.mostShrinkMs, (((from?.radiusM ?? (k ? radiiM[k - 1] : fromM)) - radiusM) / Z.shrinkMps) * 1000)) });
  });
  return out;
}
export interface ZoneNow extends Zone { moving: boolean; /** It's still closing in on the first circle, so the edge of the map counts too. */ first: boolean }
/** The circle everyone has to be inside, or null while it's still the whole map. */
export function zoneNow(g: Game, now: number): ZoneNow | null {
  const t = since(g, now), stages = stagesOf(g);
  const k = stages.filter((s) => s.to && s.startAt <= t).length - 1;
  if (k < 0) return null;
  const { startAt, endAt } = stages[k], from = stages[k].from!, to = stages[k].to!;
  const part = Math.min(1, (t - startAt) / Math.max(1, endAt - startAt));
  const mix = (a: number, b: number) => a + (b - a) * part;
  return { lat: mix(from.lat, to.lat), lng: mix(from.lng, to.lng), radiusM: mix(from.radiusM, to.radiusM), moving: part < 1, first: k === 0 && part < 1 };
}
/** The circle that's coming, once it's been chosen, and how long until it starts closing in, or 0 while it is. */
export function zoneNext(g: Game, now: number): { zone: Zone | null; n: number; inMs: number } | null {
  const t = since(g, now), stages = stagesOf(g);
  const n = stages.findIndex((s) => !s.to || s.endAt > t);
  return n < 0 ? null : { zone: stages[n].to, n, inMs: Math.max(0, stages[n].startAt - t) };
}
/** Which circle it's time to choose, if any: ten minutes ahead, but only once the one before has finished. */
export function zoneDue(g: Game, now: number): number | null {
  const next = zoneNext(g, now);
  return since(g, now) >= 0 && next && !next.zone && next.inMs <= paced(g, Z.warnMs) ? next.n : null;
}
/** Whether the last circle has started closing in. Everything changes then: see RULES.md. */
export const isEndgame = (g: Game, now: number) => { const last = g.z && stagesOf(g).at(-1)!; return !!last && !!last.to && since(g, now) >= last.startAt; };
/** What being the closest to a chaser is worth. It grows each time the zone has closed in. */
export const bonusNow = (g: Game, now: number) => Z.bonus.first + Z.bonus.more * stagesOf(g).filter((s) => s.to && s.endAt <= since(g, now)).length;
/** Which showdown is due, if any. They're numbered from 100. */
export function dueShowdown(g: Game, now: number): number | null {
  const t = since(g, now) - stagesOf(g).at(-1)!.startAt - paced(g, Z.showdown.afterMs);
  return t < 0 || !isEndgame(g, now) ? null : 100 + Math.floor(t / paced(g, Z.showdown.everyMs));
}
/** Whether a runner asking for a challenge could get one with other runners. */
export const eventAllowed = (g: Game, now: number) => {
  const z = g.z!, last = z.events.at(-1);
  return z.alive.length >= 2 && !isEndgame(g, now) && !z.events.some((e) => !e.over) && (!last || now - last.at >= paced(g, Z.events.gapMs));
};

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

/** How big each circle is for a map this big and this many players: always the same number of steps, each a similar share smaller. */
export function radiiFor(edge: readonly LatLng[], players: number): number[] {
  const { count, lastM, players: usual, eachM, ease } = Z.circles;
  const lats = edge.map((p) => p.lat), lngs = edge.map((p) => p.lng);
  const all = reachOf(edge, { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 });
  const last = lastM + eachM * Math.max(0, players - usual);
  return Array.from({ length: count }, (_, k) => {
    const r = all * (last / all) ** (((k + 1) / count) ** ease);
    return k === count - 1 ? last : Math.round(r / 50) * 50;
  });
}

/**
 * The middle of the next circle: near the middle of all the runners, so it's
 * fair to them, but always inside the last one and somewhere with streets.
 * `quality` says how good the ground is, from 0 to 9, when that matters.
 */
export function nextCentre(r: number, before: Zone | null, runners: readonly LatLng[], streets: readonly LatLng[], inside: (p: LatLng) => boolean, random: () => number = Math.random, quality: ((p: LatLng) => number) | null = null): LatLng | null {
  if (!runners.length) return null;
  const mid = middle(runners);
  const room = before ? before.radiusM - r : Infinity;
  const held = (p: LatLng): LatLng => (before && distanceM(before, p) > room ? travel(before, bearingDeg(before, p), room * 0.999) : p);
  let best: { p: LatLng; score: number } | null = null;
  // If it comes to it, any street that's close enough, starting with the nearest.
  const fallback = streets.filter((s) => inside(s) && (!before || distanceM(before, s) <= room)).sort((a, b) => distanceM(a, mid) - distanceM(b, mid)).slice(0, 40);
  const tries = quality ? 240 : 80;
  for (let i = 0; i < tries + fallback.length; i++) {
    // A small step away at first, and further only if nowhere near is any good.
    const p = i < tries ? held(travel(mid, random() * 360, Math.min(Math.sqrt(random()) * r * Z.drift * (1 + i / 20), Math.max(r * 0.6, 1_500)))) : { lat: fallback[i - tries].lat, lng: fallback[i - tries].lng };
    const good = [0, 45, 90, 135, 180, 225, 270, 315].filter((way) => inside(travel(p, way, Math.min(r * 0.8, 1_500)))).length;
    // Near the middle, so that the next circle can have some too.
    const roads = streets.filter((s) => inside(s) && distanceM(s, p) <= r * 0.55).length;
    const poor = quality ? Math.max(0, Z.goodGround - quality(p)) : 0;
    const score = (inside(p) ? 0 : 50) + (8 - good) * 0.5 + (roads < 3 ? 30 - 8 * roads : 0) + (3 * distanceM(p, mid)) / r + poor * 4;
    if (!best || score < best.score) best = { p, score };
    // The first good one will do, or it would always be dead centre.
    if (good >= 5 && roads >= 3 && !poor && inside(p)) return p;
  }
  return best!.p;
}

/**
 * What matters about the ground for each circle. The last one needs good streets all
 * round it, and the one before has to leave somewhere like that to go.
 */
export function groundFor(n: number, radiiM: readonly number[], ground: ((p: LatLng) => number) | null): ((p: LatLng) => number) | null {
  if (!ground || n < radiiM.length - 2) return null;
  if (n === radiiM.length - 1) return ground;
  const room = (radiiM[n] - radiiM[n + 1]) * 0.8;
  return (p) => Math.max(ground(p), ...[0.5, 1].flatMap((far) => [0, 45, 90, 135, 180, 225, 270, 315].map((way) => ground(travel(p, way, room * far)))));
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

/** Points round a circle, for drawing it. While `within` is given, it's cut off where that ends. */
export const ringOf = (z: Zone, within?: (p: LatLng) => boolean): LatLng[] => Array.from({ length: 120 }, (_, i) => {
  let far = z.radiusM;
  if (within && !within(travel(z, i * 3, far))) {
    let near = 0;
    for (let k = 0; k < 14; k++) { const half = (near + far) / 2; if (within(travel(z, i * 3, half))) near = half; else far = half; }
  }
  return travel(z, i * 3, far);
});
/** How far the edge of the map is from a circle's middle, at most. */
export const reachOf = (edge: readonly LatLng[], z: LatLng) => Math.max(...edge.map((p) => distanceM(p, z)));
export const inZone = (z: Zone, p: LatLng) => distanceM(z, p) <= z.radiusM;
/** Somewhere to pretend to be: a fair way off, but still inside. */
export function fakeSpot(at: LatLng, inside: (p: LatLng) => boolean, random: () => number = Math.random): LatLng {
  for (let i = 0; i < 40; i++) { const p = travel(at, random() * 360, 700 + random() * 1_300 * (1 - i / 60)); if (inside(p)) return p; }
  return travel(at, random() * 360, 400);
}
