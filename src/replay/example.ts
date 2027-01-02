/**
 * Makes up a whole game, different every time, so a long replay can be watched
 * without playing one. People walk real streets, and everything that happens
 * goes through the real rules. Nobody in it is real, and the flags are only
 * well-known places.
 */
import { replay as play, type Game, type Setup } from '../game';
import { bearingDeg, distanceM, travel, type LatLng } from '../geo';
import { HATS } from '../hats';
import { groundAt, type Ground } from '../ground';
import { CARDS } from '../kit/card-engine';
import { CHALLENGES } from '../kit/challenge-engine';
import type { Deck } from '../kit/card';
import type { Body, Message } from '../net/room';
import type { Place } from '../places';
import type { Network } from '../transport';
import { dueShowdown, eventAllowed, groundFor, isEndgame, nextCentre, radiiFor, reachOf, stagesOf, zoneDue, zoneNext, zoneNow } from '../zombies';
import { cut } from './cut';
import { makeReplay } from './make';
import { thin, whereAt, type Step } from './route';
import { SPOTS } from './spots';
import { Streets } from './streets';
import type { Replay } from './types';

const SEC = 1000, MIN = 60 * SEC, LONG = 20 * MIN;
const NAMES = ['Alex', 'Sam', 'Priya', 'Jo', 'Theo', 'Mia', 'Ben', 'Zara', 'Kai', 'Nell', 'Omar', 'Ruby', 'Finn', 'Isla', 'Dev', 'Cleo'];
/** Metres a second: strolling, and nearly caught. */
const WALK = 1.35, HURRY = 1.75;

export interface Kit { net: Network; ground: Ground | null; walks: Record<string, [number, number][]>; thing?: (id: string) => string; near?: (p: LatLng) => string | null; things: string[]; photo?: (name: string) => string; selfie?: (people: number, dice: () => number) => string }
interface Person { name: string; id: string; node: number; t: number; steps: Step[]; chaser: boolean }

type Made = { game: Game; messages: Message[]; replay: Replay };
/** Some games are quieter than others, so it makes a few if it has to, and keeps the first good one. */
export function madeUpGame(kind: 'zombies' | 'classic', kit: Kit, random: () => number = Math.random): Made {
  let best: { made: Made; n: number } | null = null;
  for (let go = 0; go < 6; go++) {
    const made = invent(kind, kit, random), { replay: r } = made, whole = kind === 'zombies' ? r.players.filter((p) => p.side === 'runner').every((p) => p.caught !== undefined) : r.moments.filter((m) => m.kind === 'flag').length === r.flags.length;
    const n = cut(r).length + (whole ? 100 : 0);
    if (!best || n > best.n) best = { made, n };
    if (n >= 100 + (kind === 'zombies' ? 14 : 11)) break;
  }
  return best!.made;
}

function invent(kind: 'zombies' | 'classic', kit: Kit, random: () => number): Made {
  const { net } = kit, streets = new Streets(kit.walks);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
  const between = (a: number, b: number) => a + random() * (b - a);
  const shuffle = <T,>(list: readonly T[]): T[] => list.map((v) => ({ v, r: random() })).sort((a, b) => a.r - b.r).map((x) => x.v);

  // ---------- Who, where and when ----------

  const z = kind === 'zombies', HEAD = z ? 10 * MIN : LONG, starts = ['Charing Cross', 'Covent Garden', 'Holborn', 'Piccadilly Circus', 'Waterloo', 'Chancery Lane', 'Russell Square', 'Green Park'].filter((n) => SPOTS[n]);
  const startName = pick(starts), start = streets.nearest({ lat: SPOTS[startName][0], lng: SPOTS[startName][1] }), home = streets.nodes[start];
  // Any day and any light: morning, afternoon, dusk or dark.
  const day = Math.floor(Date.now() / 86_400_000) - Math.floor(between(1, 340)), began = day * 86_400_000 + Math.round(between(9, 20.5) * 60) * MIN;
  const count = z ? 7 + Math.floor(random() * 3) : pick([3, 5]), firstChasers = z ? 2 : count - 1;
  const startedAt = began - HEAD, G = 'f'.repeat(64);
  const people: Person[] = shuffle(NAMES).slice(0, count).map((name, i) => ({ name, id: (i + 1).toString(16).repeat(64), node: start, t: startedAt, steps: [{ ...home, at: startedAt }], chaser: i < firstChasers }));
  const runners = () => people.filter((p) => !p.chaser), chasers = () => people.filter((p) => p.chaser);
  for (const p of chasers()) { p.t = began; p.steps.push({ ...home, at: began }); }

  const messages: Message[] = [];
  const say = (p: Person, at: number, body: unknown) => { const n = messages.length; messages.push({ id: n ? n.toString(16).padStart(64, '0') : G, from: p.id, at: Math.floor(at / 1000) * 1000, body: body as Body }); };
  const middle = { lat: 51.5125, lng: -0.118 };
  const setup: Setup = {
    mode: 'full', start: { ...home, name: startName }, startedAt, introMs: 0, headStartMs: HEAD, timeLimitMs: (z ? 240 : 120) * MIN, captureM: z || count > 3 ? 0 : 25, captureFillMs: 15_000, startingCoins: 1000, freeCards: 1,
    runners: runners().map((p) => p.id), teams: !z && count > 3 ? [chasers().slice(0, 2).map((p) => p.id), chasers().slice(2).map((p) => p.id)] : [chasers().map((p) => p.id)],
    ...(z ? { zombies: { pace: 1, radiiM: radiiFor(net.edge, count), fromM: Math.ceil(reachOf(net.edge, middle)) } } : {}),
  };
  say(people[0], startedAt, { type: 'start', setup });
  // A few people never choose a hat.
  const hats = shuffle(Object.entries(HATS)), hatOf = (i: number) => (i < hats.length && random() < 0.85 ? { hat: hats[i][0], ink: random() < 0.6 ? hats[i][1].ink : pick(Object.values(HATS)).ink } : undefined);
  people.forEach((p, i) => say(p, startedAt - MIN, { type: 'join', name: p.name, role: p.chaser ? 'chaser' : 'runner', phone: 'made up', hat: hatOf(i) }));
  const game = (at = Infinity): Game => play(messages.filter((m) => m.body.type === 'start' || m.at <= at)).game!;

  // ---------- Walking ----------

  let now = began;
  /** Where people can be: inside the next circle, as soon as it's known. */
  let room: { lat: number; lng: number; r: number } | null = null;
  const fits = (p: LatLng, spare = 0.85) => !room || distanceM(room, p) < room.r * spare;
  /** Chasers can wait outside it. */
  const fitsFor = (p: Person, q: LatLng) => (p.chaser ? !room || distanceM(room, q) < room.r + 500 : fits(q));
  const at = (p: Person, when: number): LatLng => { const s = whereAt(p.steps, when)!; return { lat: s.lat, lng: s.lng }; };
  const stand = (p: Person, until: number) => { if (until > p.t + SEC) { p.steps.push({ ...p.steps.at(-1)!, at: until, gap: false }); p.t = until; } };
  let riding = false;
  /** Walks there, getting in at `by` if there's time, and by Tube if there isn't. */
  const go = (p: Person, to: number, by?: number, speed = WALK) => {
    if (to === p.node) { if (by) stand(p, by); return; }
    const path = streets.path(p.node, to);
    const need = path ? (path.m / speed) * SEC : Infinity;
    if (!path || (by && need > (by - p.t) * 1.35)) {
      // To a station, a train, and out at another one, if there's time.
      const [a, b] = [net.nearestStation(streets.nodes[p.node], 700), net.nearestStation(streets.nodes[to], 700)];
      if (a !== null && b !== null && a !== b && net.hasTrains(a) && net.hasTrains(b) && !riding) {
        const down = streets.nearest(net.stations[a]), up = streets.nearest(net.stations[b]), walks = [streets.path(p.node, down)?.m ?? Infinity, streets.path(up, to)?.m ?? Infinity], ride = ((net.faresFrom(a)[b]?.minutes ?? Infinity) + 2.5) * MIN, feet = ((walks[0] + walks[1]) / HURRY) * SEC;
        if (down !== up && (!by || feet + ride <= by - p.t)) {
          riding = true;
          const spare = by ? by - p.t - feet - ride : 0;
          go(p, down, undefined, HURRY); stand(p, p.t + spare * 0.6);
          const began = p.t + SEC, there = began + ride, last = p.steps.at(-1)!;
          p.steps.push({ ...last, at: began, gap: false }, { ...streets.nodes[up], at: there, gap: true });
          if (!p.chaser) say(p, there, { type: 'trip', game: G, trip: `t${messages.length}`, mode: 'train', label: `${net.stations[a].name} to ${net.stations[b].name}`, cost: net.legs(a, b).reduce((n, l) => n + l.cost, 0), undone: false, at: there, sent: there });
          p.node = up; p.t = there;
          go(p, to, by, HURRY);
          riding = false;
          return;
        }
      }
      // If not, they hurry along the streets, as if they'd caught a cab. Only as a last resort do they vanish and turn up there.
      if (!path || !by || by <= p.t || path.m / ((by - p.t) / SEC) > 7.5) {
      const arrive = by ?? p.t + 8 * MIN, leave = Math.max(p.t + 10 * SEC, arrive - Math.max(3 * MIN, (distanceM(streets.nodes[p.node], streets.nodes[to]) / 8) * SEC));
      const was = streets.nodes[p.node], there = Math.max(arrive, leave + SEC), ends = [spotName(was), spotName(streets.nodes[to])];
      p.steps.push({ ...p.steps.at(-1)!, at: leave, gap: false }, { ...streets.nodes[to], at: there, gap: true });
      if (!p.chaser && ends[0] !== ends[1]) say(p, there, { type: 'trip', game: G, trip: `t${messages.length}`, mode: 'train', label: `${ends[0]} to ${ends[1]}`, cost: 240, undone: false, at: there, sent: there });
      p.node = to; p.t = Math.max(arrive, leave + SEC);
      return;
      }
    }
    if (by && by - need > p.t) stand(p, by - need);
    const began = p.t, ms = by ? by - p.t : need;
    let gone = 0;
    path.nodes.forEach((n, i) => {
      if (!i) return;
      gone += distanceM(streets.nodes[path.nodes[i - 1]], streets.nodes[n]);
      // GPS is never quite where you are.
      p.steps.push({ lat: streets.nodes[n].lat + (random() - 0.5) * 0.00003, lng: streets.nodes[n].lng + (random() - 0.5) * 0.00005, at: began + (ms * gone) / path.m, gap: false });
    });
    p.node = to; p.t = began + ms;
  };
  /** A corner about this far away, somewhere they're allowed. Runners keep away from chasers, and chasers go looking for runners. */
  const somewhere = (from: number, least: number, most: number, like?: (p: LatLng) => number, allowed = (q: LatLng) => fits(q)): number | null => {
    const ok = streets.reach(from, most).filter(([n, m]) => m >= least && allowed(streets.nodes[n])).map(([n]) => n);
    if (!ok.length) return null;
    return like ? shuffle(ok).slice(0, 12).sort((a, b) => like(streets.nodes[b]) - like(streets.nodes[a]))[0] : pick(ok);
  };
  /** Keeps someone busy until a time, ending up at a corner if one is given. */
  const wander = (p: Person, until: number, to?: number) => {
    for (let guard = 0; p.t < until - MIN && guard < 12; guard++) {
      const left = (until - p.t) / SEC;
      const home = to !== undefined ? streets.path(p.node, to)?.m ?? Infinity : 0;
      if (to !== undefined && home / WALK > left * 0.8) break;
      const others = (p.chaser ? runners() : chasers()).map((o) => o.steps.at(-1)!);
      const like = (q: LatLng) => { const near = Math.min(3_000, ...others.map((o) => distanceM(o, q))); return p.chaser ? -Math.abs(near - 450) : near; };
      const next = somewhere(p.node, 180, Math.min(900, left * WALK * 0.6), like, (q) => fitsFor(p, q)) ?? (fitsFor(p, streets.nodes[p.node]) ? null : inward());
      if (next === null) { stand(p, Math.min(until, p.t + 2 * MIN)); continue; }
      const back = to === undefined ? 0 : distanceM(streets.nodes[next], streets.nodes[to]) * 1.35;
      if (to !== undefined && (distanceM(streets.nodes[p.node], streets.nodes[next]) * 1.3 + back) / WALK > left * 0.9) break;
      // Now and then, a few stops by bus.
      const bus = !p.chaser && !room && random() < 0.16 ? somewhere(p.node, 1_100, 2_000, like) : null;
      if (bus !== null && left > 15 * 60 && (to === undefined || distanceM(streets.nodes[bus], streets.nodes[to]) * 1.4 / WALK < left * 0.4)) {
        const from = p.t;
        go(p, bus, undefined, 3.6);
        const stops = Math.max(2, Math.round((p.t - from) / (90 * SEC)));
        say(p, p.t, { type: 'trip', game: G, trip: `b${messages.length}`, mode: 'bus', label: `Bus ${pick(['24', '38', '73', '11', '176', '59', '1', '8', '55'])}, ${stops} stops`, cost: stops * 50, undone: false, at: from, sent: p.t });
        continue;
      }
      // Nobody walks right across town to get back inside.
      if (distanceM(streets.nodes[p.node], streets.nodes[next]) > 1_000) go(p, next, Math.max(p.t + 5 * MIN, Math.min(until, p.t + 12 * MIN))); else go(p, next);
      if (random() < 0.3) stand(p, Math.min(until, p.t + between(20, 90) * SEC));
    }
    if (to !== undefined) go(p, to, until); else stand(p, until);
  };
  /** Gets to a place on foot, from a few streets away, so that nobody comes up out of the Tube just as something happens. */
  const walkUp = (p: Person, when: number, to: number) => {
    const near = somewhere(to, 130, 320, undefined, (q) => fitsFor(p, q)) ?? somewhere(to, 60, 600, undefined, () => true);
    if (near === null) { wander(p, when, to); return; }
    const need = ((streets.path(near, to)?.m ?? 300) / WALK) * SEC;
    wander(p, Math.max(p.t + 20 * SEC, when - need - 20 * SEC), near);
    riding = true; go(p, to, Math.max(when, p.t + need * 0.85)); riding = false;
  };
  /** The quickest way back inside. */
  const inward = (): number | null => {
    if (!room) return null;
    const ok = streets.nodes.map((n, i) => ({ i, m: distanceM(n, room!) })).sort((a, b) => a.m - b.m).slice(0, 30);
    return pick(ok).i;
  };
  const inside = (n: number | null, from: number): number => n ?? (room ? streets.nearest(room) : from);

  /** Gets the zone ready up to a time, the same way the players' phones would. */
  const radii = setup.zombies?.radiiM ?? [];
  const zoneTo = (until: number) => {
    for (; z && now < until; now += MIN) {
      const g = game(now), due = zoneDue(g, now);
      if (due === null || !g.runners.length) continue;
      const before = due ? g.z!.zones[due - 1] : null, alive = runners().map((p) => at(p, now));
      const c = nextCentre(radii[due], before, alive, [...net.stops, ...net.stations], (p) => net.insideZone(p), random, groundFor(due, radii, kit.ground ? (p) => groundAt(kit.ground!, p) : null));
      if (!c) continue;
      say(runners()[0], now, { type: 'zombie', game: G, n: due, at: now, do: 'zone', ...c, fromM: due ? before!.radiusM : Math.ceil(reachOf(net.edge, c)) });
      room = { ...c, r: radii[due] };
    }
    now = Math.max(now, until);
  };

  // ---------- Things that happen ----------

  let keys = 0;
  const card = (p: Person, when: number, key: string, step: string, deck: Deck, id: string, more: object = {}) => say(p, when, { type: 'card', game: G, key, step, deck, card: id, cost: 0, place: null, data: null, locked: null, at: when, bus: false, ...more });
  const files = (deck: Deck) => [...CARDS].filter(([, c]) => c.deck === deck && !c.file.needsPairs && c.file.zombies !== (z ? false : 'only')).map(([id]) => id);
  const unused = new Map((['trap', 'curse', 'power-up'] as Deck[]).map((d) => [d, shuffle(files(d))]));
  const draw = (deck: Deck) => { const list = unused.get(deck)!; const id = list.shift(); if (id) list.push(id); return id; };
  const dares = shuffle([...CHALLENGES.values()].map((c) => c.title)), set: { by: Person; key: string; card: string; node: number }[] = [];
  const zombie = (p: Person, when: number, rest: object) => say(p, when, { type: 'zombie', game: G, at: when, n: 0, ...rest });
  /** In the classic game chasers go about in pairs, so only one of each has to be told where to go. The other is a few steps behind. */
  const mates = z ? [] : chasers().filter((_, i) => i % 2), leaders = () => chasers().filter((p) => !mates.includes(p));
  const closestChaser = (p: LatLng) => leaders().sort((a, b) => distanceM(a.steps.at(-1)!, p) - distanceM(b.steps.at(-1)!, p))[0];
  const spotName = (p: LatLng) => Object.entries(SPOTS).map(([name, [lat, lng]]) => ({ name, m: distanceM({ lat, lng }, p) })).sort((a, b) => a.m - b.m)[0].name;
  /** Tries a few ways of doing something, until nobody walks past the other side by accident. */
  const apart = <T,>(who: Person[], least: number, from: number, act: () => T): T => {
    const keep = () => who.map((p) => ({ node: p.node, t: p.t, steps: [...p.steps] })), back = (to: ReturnType<typeof keep>) => who.forEach((p, i) => { Object.assign(p, { node: to[i].node, t: to[i].t, steps: [...to[i].steps] }); });
    const was = keep(), against = people.filter((o) => who.some((p) => p.chaser !== o.chaser));
    let best: { near: number; then: ReturnType<typeof keep>; more: unknown } | null = null;
    for (let go = 0; go < 9; go++) {
      if (go) back(was);
      const more = act();
      let near = Infinity;
      for (const p of who) for (let w = Math.max(from, began + 2 * MIN); w < p.t; w += 15 * SEC) { const me = at(p, w); for (const o of against) if (o.chaser !== p.chaser && o.t >= w) near = Math.min(near, distanceM(me, at(o, w))); }
      if (!best || near > best.near) best = { near, then: keep(), more };
      if (near >= least) break;
    }
    back(best!.then);
    return best!.more as T;
  };
  const others = (when: number, ...busy: Person[]) => { for (const p of people) if (!busy.includes(p) && !mates.includes(p)) apart([p], 90, p.t, () => wander(p, when)); };
  const begin = (when: number) => { zoneTo(Math.max(now, Math.min(...people.map((p) => p.t)))); return Math.max(when, ...people.filter((p) => !mates.includes(p)).map((p) => p.t + 15 * SEC)); };

  /** A chaser right behind a runner for a few streets. Either they're caught, or they just get away. */
  const chase = (when: number, r: Person, caught: boolean, done?: number) => {
    when = begin(when);
    const c = closestChaser(r.steps.at(-1)!), act = () => pursue(when, r, c, caught, done);
    const t = caught ? act() : apart([r, c], between(28, 60), Math.min(r.t, c.t), act);
    if (caught) {
      say(r, t, { type: 'caught', game: G, how: 'touch', at: t });
      if (z) { r.chaser = true; for (const p of [r, c]) stand(p, t + between(60, 120) * SEC); }
    }
    others(t, r, c);
    // There's a lot going on early in a game.
    if (z && runners().length > 2 && random() < 0.75) meanwhile(t - between(10, 130) * SEC, r);
    return t;
  };
  const pursue = (when: number, r: Person, c: Person, caught: boolean, done?: number): number => {
    const long = between(150, 210);
    const open = inside(somewhere(r.node, 120, Math.max(300, ((when - r.t) / SEC - long) * WALK * 0.7)), r.node);
    const goal = done ?? somewhere(open, long * 1.1, long * 1.6) ?? somewhere(open, 120, 420) ?? somewhere(open, 40, 700, undefined, () => true) ?? inside(null, open), far = streets.path(open, goal)?.m ?? Infinity;
    // On foot from there, so it can't be miles away.
    const end = far < 900 ? goal : somewhere(open, 60, 700, undefined, () => true) ?? open, run = streets.path(open, end), secs = (run?.m ?? 200) / (caught ? 1.25 : 1.5);
    const first = Math.max(r.t + MIN, when - secs * SEC), lag = (caught ? between(24, 38) : between(34, 52)) * SEC;
    wander(r, first, open); wander(c, Math.max(c.t + 30 * SEC, r.t + lag), open);
    // The chaser might have taken longer to get there.
    if (c.t > r.t + lag) stand(r, c.t - lag);
    go(r, end, undefined, caught ? 1.25 : 1.5);
    if (caught) {
      go(c, end, Math.max(r.t, c.t + 20 * SEC), HURRY); stand(r, c.t);
      return c.t;
    }
    const half = run ? run.nodes[Math.floor(run.nodes.length * 0.55)] : open;
    go(c, half); stand(c, c.t + between(20, 50) * SEC);
    // Away from the chaser, and not back past them.
    const clear = (n: number) => Math.min(...(streets.path(r.node, n)?.nodes ?? [half]).map((k) => distanceM(streets.nodes[k], streets.nodes[half])));
    const safe = Array.from({ length: 8 }, () => somewhere(r.node, 200, 700)).filter((n) => n !== null).map((n) => ({ n, m: clear(n) })).sort((a, b) => b.m - a.m)[0];
    if (safe && safe.m > 35) go(r, safe.n, undefined, 1.5); else stand(r, c.t);
    return Math.max(r.t, c.t);
  };
  const setTrap = (when: number, p: Person) => {
    when = begin(when);
    const id = draw('trap');
    if (!id) return;
    apart([p], 90, p.t, () => wander(p, when)); others(when, p);
    const key = `t${keys++}`, place = { ...at(p, when), name: spotName(at(p, when)) };
    card(p, when - 2 * MIN, key, 'bought', 'trap', id); card(p, when, key, 'set', 'trap', id, { place });
    set.push({ by: p, key, card: id, node: p.node });
  };
  /** A chaser walks right past a trap, and never knows. */
  const justMiss = (when: number) => {
    const trap = set.find((t) => !t.by.chaser && !CARDS.get(t.card)?.file.trap?.manual);
    if (!trap) return;
    const middle = streets.nodes[trap.node], r = CARDS.get(trap.card)?.file.trap?.radiusM ?? 100, off = (n: number) => distanceM(streets.nodes[n], middle) - r;
    /** How near the trap someone gets on their way between two corners. */
    const nearest = (a: number, b: number) => { const path = a === b ? null : streets.path(a, b); return path ? Math.min(...path.nodes.slice(1).flatMap((n, i) => { const [p, q] = [streets.nodes[path.nodes[i]], streets.nodes[n]]; return [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map((u) => distanceM(travel(p, bearingDeg(p, q), distanceM(p, q) * u), middle) - r); })) : 0; };
    const beside = shuffle(streets.reach(trap.node, 420).map(([n]) => n).filter((n) => off(n) > 6 && off(n) < 20 && fits(streets.nodes[n])));
    for (const via of beside) {
      const ways = shuffle(streets.reach(via, 260).filter(([n, m]) => m > 70 && off(n) > 25 && fits(streets.nodes[n])).map(([n]) => n)).filter((n) => nearest(n, via) > 5).slice(0, 2);
      if (ways.length < 2) continue;
      when = begin(when);
      const c = closestChaser(middle);
      walkUp(c, when, ways[0]); riding = true; go(c, via); go(c, ways[1]); riding = false; others(c.t, c);
      return;
    }
  };
  // ---------- Small stories, the sort that happen in real games ----------

  /** Someone keeps very still while a chaser goes past the end of the street. */
  const hide = (when: number, p: Person) => {
    when = begin(when);
    for (let k = 0; k < 14; k++) {
      const spot = somewhere(p.node, 60, 420) ?? p.node, here = streets.nodes[spot];
      for (const via of shuffle(streets.reach(spot, 190).filter(([n]) => { const m = distanceM(streets.nodes[n], here); return m > 32 && m < 85 && fits(streets.nodes[n]); }).map(([n]) => n)).slice(0, 5)) {
        const ways = shuffle(streets.reach(via, 300).filter(([n, m]) => m > 110 && distanceM(streets.nodes[n], here) > 130).map(([n]) => n)).filter((n) => (streets.path(n, via)?.nodes ?? [spot]).every((q) => distanceM(streets.nodes[q], here) > 28)).slice(0, 2);
        if (ways.length < 2) continue;
        apart([p], 90, p.t, () => walkUp(p, when, spot));
        const c = closestChaser(here);
        walkUp(c, Math.max(p.t + 50 * SEC, when), ways[0]); riding = true; go(c, via); go(c, ways[1]); riding = false;
        stand(p, c.t + 20 * SEC); others(c.t, p, c);
        return;
      }
    }
  };
  /** Someone walks towards a chaser, sees them, and goes back the way they came. */
  const turnBack = (when: number, p: Person) => {
    when = begin(when);
    const from = somewhere(p.node, 60, 400) ?? p.node, far = somewhere(from, 260, 420), path = far === null ? null : streets.path(from, far);
    if (!path) return;
    const turn = path.nodes.findIndex((n) => distanceM(streets.nodes[n], streets.nodes[from]) > path.m * 0.45), mid = path.nodes[Math.max(1, turn)];
    apart([p], 120, p.t, () => walkUp(p, when, from));
    const c = closestChaser(streets.nodes[path.nodes.at(-1)!]);
    riding = true; go(p, mid, undefined, 1.5);
    walkUp(c, p.t, path.nodes.at(-1)!); if (c.t > p.t + 15 * SEC) stand(p, c.t);
    go(p, from, undefined, 1.7); riding = false;
    const on = somewhere(p.node, 150, 350, (q) => distanceM(q, c.steps.at(-1)!)); if (on !== null) go(p, on, undefined, 1.5);
    stand(c, p.t); others(p.t, p, c);
  };
  /** A chaser gets to where someone was, a couple of minutes after they left. */
  const tooLate = (when: number, p: Person) => {
    when = begin(when);
    const spot = somewhere(p.node, 80, 400) ?? p.node, here = streets.nodes[spot];
    apart([p], 200, p.t, () => walkUp(p, when, spot));
    const then = p.t, c = closestChaser(here), on = somewhere(spot, 260, 480, (q) => distanceM(q, c.steps.at(-1)!));
    stand(p, p.t + 15 * SEC); if (on !== null) go(p, on, undefined, 1.5);
    walkUp(c, then + between(95, 170) * SEC, spot);
    stand(c, c.t + 30 * SEC); others(Math.max(c.t, p.t), p, c);
  };
  /** Down into the Tube with a chaser just up the road, and out again on the other side of town. */
  const getAway = (when: number, p: Person) => {
    when = begin(when);
    const a = net.nearestStation(streets.nodes[p.node], 900);
    if (a === null || !net.hasTrains(a)) return;
    const fares = net.faresFrom(a), b = shuffle(net.stations.map((s, i) => ({ s, i, m: distanceM(s, net.stations[a]) })).filter(({ s, i, m }) => i !== a && fares[i] && m > 1_300 && m < 3_200 && net.hasTrains(i) && net.insideZone(s) && fits(s)))[0];
    if (!b) return;
    const down = streets.nearest(net.stations[a]), up = streets.nearest(b.s), ride = (fares[b.i]!.minutes + 2) * MIN, c = closestChaser(net.stations[a]);
    apart([p], 120, p.t, () => walkUp(p, when, down)); stand(p, p.t + 20 * SEC);
    const near = somewhere(down, 130, 260, undefined, () => true);
    walkUp(c, p.t, near ?? down); if (c.t > p.t) stand(p, c.t);
    const left = p.t, there = left + SEC + ride, last = p.steps.at(-1)!;
    p.steps.push({ ...last, at: left + SEC, gap: false }, { ...streets.nodes[up], at: there, gap: true });
    say(p, there, { type: 'trip', game: G, trip: `v${messages.length}`, mode: 'train', label: `${net.stations[a].name} to ${b.s.name}`, cost: net.legs(a, b.i).reduce((n, l) => n + l.cost, 0), undone: false, at: there, sent: there });
    p.node = up; p.t = there;
    riding = true; go(c, down); riding = false; stand(c, c.t + 60 * SEC);
    others(there, p, c);
  };
  /** Chasers spread out round somebody, and come in from different sides. */
  const surround = (when: number, p: Person) => {
    const team = [...leaders()].sort((a, b) => distanceM(a.steps.at(-1)!, p.steps.at(-1)!) - distanceM(b.steps.at(-1)!, p.steps.at(-1)!)).slice(0, z ? 3 : 2);
    if (team.length < (z ? 3 : 2)) return;
    when = begin(when);
    const spot = somewhere(p.node, 60, 350) ?? p.node, here = streets.nodes[spot], ring = streets.reach(spot, 520).filter(([n]) => { const m = distanceM(streets.nodes[n], here); return m > 130 && m < 240; }).map(([n]) => n), turn = between(0, 360);
    apart([p], 90, p.t, () => walkUp(p, when, spot));
    const ends = team.map((_, i) => [...ring].sort((a, b) => { const off = (n: number) => Math.abs(((bearingDeg(here, streets.nodes[n]) - turn - (i * 360) / team.length + 540) % 360 + 360) % 360 - 180); return off(a) - off(b); })[0]);
    if (ends.some((n) => n === undefined)) return;
    const then = Math.max(p.t, ...team.map((c) => c.t + 2 * MIN));
    team.forEach((c, i) => walkUp(c, then, ends[i])); stand(p, then);
    others(Math.max(then, ...team.map((c) => c.t)), p, ...team);
  };
  const stories = () => shuffle([hide, turnBack, tooLate, getAway, surround, hide]);
  const springTrap = (when: number) => {
    const trap = set.find((t) => !t.by.chaser && fits(streets.nodes[t.node], 1));
    if (!trap) return false;
    set.splice(set.indexOf(trap), 1);
    when = begin(when);
    const c = closestChaser(streets.nodes[trap.node]);
    walkUp(c, when, trap.node); others(c.t, c);
    stand(c, c.t + 90 * SEC);
    return true;
  };
  const curse = (when: number, p: Person) => {
    when = begin(when);
    const id = draw('curse');
    if (!id) return;
    others(when);
    const c = closestChaser(at(p, when)), key = `c${keys++}`;
    card(p, when - MIN, key, 'bought', 'curse', id); card(p, when, key, 'played', 'curse', id, { hits: z ? [c.id] : undefined });
    // It slows them down for a while.
    stand(c, when + between(60, 150) * SEC);
  };
  /** A few stops on a real bus, out of the last circle, with a chaser just too late to stop them. */
  const hop = (when: number, p: Person) => {
    when = begin(when);
    // Their streets are for walking, so it's only somewhere that those go the same way as the road.
    const direct = (w: LatLng[]) => w.slice(1).every((s, i) => { const path = streets.path(streets.nearest(w[i]), streets.nearest(s)); return !!path && path.m < distanceM(w[i], s) * 1.35 + 30; });
    const ways = net.stops.flatMap((s, i) => (fits(s, 0.9) ? net.ridesFrom(i, 4).filter((w) => distanceM(s, w.at(-1)!) > 330 && distanceM(room!, w.at(-1)!) < room!.r + 500 && !w.route.startsWith('N') && [w[0], w.at(-1)!].every((q) => distanceM(q, streets.nodes[streets.nearest(q)]) < 60) && direct(w)) : []));
    // With stops close together, it can't stray far from the road that the real one takes.
    const gap = (w: LatLng[]) => Math.max(...w.slice(1).map((s, i) => distanceM(s, w[i]))), way = shuffle(ways).sort((a, b) => gap(a) - gap(b))[0];
    if (!way) return false;
    apart([p], 90, p.t, () => walkUp(p, when, streets.nearest(way[0])));
    stand(p, p.t + between(30, 70) * SEC);
    const from = p.t, c = closestChaser(way[0]);
    apart([c], 55, c.t, () => { const close = somewhere(streets.nearest(way[0]), 80, 190, undefined, () => true); if (close !== null) { riding = true; go(c, close, Math.max(from + 15 * SEC, c.t)); riding = false; } });
    riding = true;
    for (const stop of way.slice(1)) { go(p, streets.nearest(stop), undefined, 4.4); if (stop !== way.at(-1)) stand(p, p.t + between(10, 18) * SEC); }
    riding = false;
    const stops = way.length - 1;
    say(p, p.t, { type: 'trip', game: G, trip: `e${messages.length}`, mode: 'bus', label: `Bus ${way.route}, ${stops} ${stops === 1 ? 'stop' : 'stops'}`, cost: stops * 120, undone: false, at: from, sent: p.t });
    // Then back inside, before it costs too much.
    stand(p, p.t + 20 * SEC); go(p, inside(inward(), p.node));
    others(p.t, p);
    return true;
  };
  const power = (when: number, p: Person) => {
    when = begin(when);
    const id = draw('power-up');
    others(when);
    if (id) { const key = `p${keys++}`; card(p, when - MIN, key, 'bought', 'power-up', id); card(p, when, key, 'played', 'power-up', id); }
  };
  const dare = (when: number, p: Person) => {
    when = begin(when);
    if (!z) {
      // It takes a while, and everybody knows that it does, so the chasers get closer.
      const spot = somewhere(p.node, 80, 400) ?? p.node, label = dares.pop(), won = random() < 0.65, c = closestChaser(streets.nodes[spot]);
      apart([p], 250, p.t, () => walkUp(p, when, spot));
      const from = p.t, near = somewhere(spot, 110, 420, undefined, () => true), long = between(5, 8) * MIN;
      say(p, from, { type: 'challenge', game: G, busy: true, penaltyUntil: 0, sent: from });
      const over = from + long;
      wander(c, Math.max(over, c.t + MIN), near ?? undefined);
      const end = Math.max(over, c.t); stand(p, end);
      say(p, end, { type: 'challenge', game: G, busy: false, penaltyUntil: won ? 0 : end + 5 * MIN, sent: end });
      if (won && label) say(p, end, { type: 'earn', game: G, label, amount: 300 + Math.floor(random() * 4) * 100, at: end });
      const on = somewhere(p.node, 200, 450, (q) => distanceM(q, c.steps.at(-1)!)); if (on !== null) go(p, on, undefined, 1.5);
      others(p.t, p);
      return;
    }
    const spot = somewhere(p.node, 60, 300), label = dares.pop();
    apart([p], 90, p.t, () => wander(p, when - 3 * MIN, spot ?? undefined)); stand(p, when); others(when, p);
    if (label) say(p, p.t, { type: 'earn', game: G, label, amount: 300 + Math.floor(random() * 4) * 100, at: p.t });
  };
  /** Something good for someone else, while everyone was looking the other way. */
  const meanwhile = (when: number, ...not: Person[]) => {
    const p = shuffle(runners()).find((x) => !not.includes(x) && x.t > when), at0 = p && whereAt(p.steps, when), label = dares.pop();
    if (p && at0 && !at0.gap && label && when > began + 2 * MIN) say(p, when, { type: 'earn', game: G, label, amount: 300 + Math.floor(random() * 4) * 100, at: when });
  };
  /** Some people can't resist. */
  const SMACK = { race: ['Too slow!', 'Was that your top speed?', 'See you at the finish. Oh wait', 'I even stopped for a coffee'], rendezvous: ['We made it!', 'Nobody saw us. Probably', 'Best friends, worst hiding place'] };
  const snaps: { n: number; from: string; jpeg: string; caption: string }[] = [], snap = (n: number, p: Person, kind: keyof typeof SMACK, two = 1) => { const jpeg = kit.selfie?.(two, random); if (jpeg && random() < 0.8) snaps.push({ n, from: p.id, jpeg, caption: random() < 0.85 ? pick(SMACK[kind]) : '' }); };
  let events = 0;
  const together = (when: number, what: 'rendezvous' | 'race' | 'potato') => {
    when = begin(when);
    const two = shuffle(runners()).slice(0, 2);
    if (two.length < 2) return;
    const from = Math.max(now, when - 10 * MIN), n = events;
    others(Math.max(from, when - 8 * MIN));
    if (!eventAllowed({ ...game(from), z: { ...game(from).z!, alive: runners().map((p) => p.id) } }, from)) return;
    events++;
    const [a, b] = two, spot = inside(somewhere(a.node, 200, 800, (p) => -distanceM(p, b.steps.at(-1)!)), a.node), place = { ...streets.nodes[spot], name: spotName(streets.nodes[spot]) };
    when = Math.max(when, from + 2 * MIN);
    const who = what === 'potato' ? [a, b, ...runners().filter((p) => p !== a && p !== b)] : two;
    zombie(a, from, { do: 'event', n, kind: what, who: who.map((p) => p.id), place: what === 'potato' ? null : place, thing: null });
    apart([a], 90, a.t, () => walkUp(a, when, spot));
    const late = what === 'race' ? between(35, 70) * SEC : 0;
    apart([b], 90, b.t, () => walkUp(b, Math.max(when, a.t) + late, spot));
    if (what !== 'race') stand(a, b.t);
    // A rendezvous isn't over until they're both there.
    if (what === 'rendezvous') a.t = b.t = Math.max(a.t, b.t);
    if (a.t < from + 11.5 * MIN) zombie(a, a.t, what === 'potato' ? { do: 'pass', n, to: b.id } : { do: 'reach', n });
    if (what !== 'potato' && a.t < from + 11.5 * MIN) { snap(n, a, what, what === 'rendezvous' ? 2 : 1); if (what === 'rendezvous' && random() < 0.5) snap(n, b, what, 2); }
    if (what === 'potato') {
      // Whoever still has it when time is up pays for it.
      const over = from + 12 * MIN;
      others(Math.max(over, a.t, b.t));
      zombie(b, over + SEC, { do: 'over', n });
    } else others(Math.max(a.t, b.t), a, b);
  };

  // ---------- The story ----------

  /** The runner gets as far as they can before the chase begins: to a station, a train somewhere else, and a bus from there. */
  const setOff = (p: Person) => {
    const reachable = net.stations.map((s, i) => ({ s, i, m: distanceM(s, home) })).filter(({ s }) => net.insideZone(s));
    const a = reachable.filter(({ i }) => net.hasTrains(i)).sort((x, y) => x.m - y.m)[0];
    const fares = net.faresFrom(a.i), b = shuffle(reachable.filter(({ i, m }) => i !== a.i && fares[i] && m > 1_300 && m < 2_600 && net.hasTrains(i)))[0];
    if (!b) return;
    go(p, streets.nearest(a.s)); stand(p, p.t + between(30, 60) * SEC);
    const arrive = p.t + (fares[b.i]!.minutes * 1.1 + 2) * MIN, down = p.steps.at(-1)!, out = streets.nearest(b.s);
    p.steps.push({ ...down, at: p.t + SEC, gap: false }, { ...streets.nodes[out], at: arrive, gap: true });
    say(p, arrive, { type: 'trip', game: G, trip: 't0', mode: 'train', label: `${a.s.name} to ${b.s.name}`, cost: net.legs(a.i, b.i).reduce((n, l) => n + l.cost, 0), undone: false, at: arrive, sent: arrive });
    p.node = out; p.t = arrive;
    const stop = shuffle(net.busesFrom(b.s, 300, 12).fares.filter((f) => f.stops >= 4 && f.stops <= 7 && distanceM(net.stops[f.stop], home) > 900 && net.insideZone(net.stops[f.stop]) && !f.routes[0].startsWith('N')))[0];
    if (!stop) return;
    stand(p, p.t + between(60, 120) * SEC);
    const from = p.t;
    go(p, streets.nearest(net.stops[stop.stop]), undefined, 4.2);
    say(p, p.t, { type: 'trip', game: G, trip: 'b0', mode: 'bus', label: `Bus ${stop.routes[0]}, ${stop.stops} stops`, cost: stop.cost, undone: false, at: from, sent: p.t });
    if (p.t < began - MIN) wander(p, began);
  };
  const anyone = () => pick(runners());
  // Off they go, in different directions.
  if (!z) setOff(runners()[0]);
  runners().forEach((p, i) => { const way = (i * 360) / runners().length + between(0, 50); const to = streets.nearest(travel(home, way, between(700, 1_900))); wander(p, began + between(0, 120) * SEC, to); });
  let t = began;
  const later = (a: number, b: number) => (t = Math.max(t, now) + between(a, b) * MIN);
  let flags: Place[] = [];

  if (z) {
    const extras = shuffle(['rendezvous', 'race', 'potato'] as const), small = shuffle([curse, curse, dare, power, curse]);
    setTrap(later(4, 6), anyone());
    t = chase(later(5, 8), anyone(), random() < 0.5);
    const minutes = () => (Math.max(t, now) - began) / MIN;
    let tell = stories();
    const story = () => { if (!tell.length) tell = stories(); tell.pop()!(later(1, 3), anyone()); t = Math.max(t, ...people.map((p) => p.t)); };
    story();
    for (let round = 0; runners().length > 2; round++) {
      // If it's dragging on, get straight to the chase.
      if (minutes() > 25 + round * 24) { t = chase(later(1, 2), anyone(), true); continue; }
      if (round < 3) setTrap(later(2, 3), anyone());
      if (extras.length) together(later(6, 8), extras.pop()!);
      if (random() < 0.5) justMiss(later(2, 3));
      story(); if (minutes() < 15 + round * 24) story();
      if (random() < 0.8) springTrap(later(3, 5));
      if (random() < 0.7) small.pop()?.(later(2, 4), anyone());
      if (random() < 0.6) t = chase(later(2, 4), anyone(), false);
      t = chase(later(2, 4), anyone(), true);
    }
    // Two left. The zone does the rest.
    for (let k = 0; k < 14 && minutes() < 185 && !isEndgame(game(t), t); k++) {
      if (k % 4 === 1) t = chase(later(2, 4), anyone(), false); else if (k % 4 === 2) small.pop()?.(later(2, 3), anyone()); else story();
      t = Math.max(t, ...people.map((p) => p.t)); zoneTo(t);
    }
    // Now and then, someone pays for a bus once the last circle has closed in.
    if (isEndgame(game(t), t) && random() < 0.75 && hop(Math.max(t, began + stagesOf(game(t)).at(-1)!.endAt) + 20 * SEC, anyone())) t = Math.max(t, ...people.map((p) => p.t));
    const g = game(t), last = zoneNext(g, t) ?? zoneNow(g, t);
    if (last && isEndgame(g, t)) {
      let n: number | null = null;
      for (let w = t; w < t + 15 * MIN && n === null; w += 15 * SEC) { n = dueShowdown(game(w), w); if (n !== null) t = w; }
      if (n !== null && runners().length > 1) {
        others(t);
        const [a, b] = shuffle(runners());
        t = Math.max(t, ...people.map((p) => p.t));
        zombie(a, t, { do: 'event', n, kind: 'showdown', who: [a.id, b.id], place: null, thing: pick(kit.things) });
        // Now and then, neither of them finds one.
        if (random() < 0.2) {
          const over = t + 5 * MIN + 4 * SEC;
          for (const p of [a, b]) wander(p, over - 20 * SEC, somewhere(p.node, 60, 300) ?? undefined);
          others(over);
          zombie(a, over, { do: 'over', n });
          t = chase(Math.max(over, ...people.map((p) => p.t)) + between(1, 2) * MIN, b, true);
        } else {
        const spot = somewhere(a.node, 60, 260);
        wander(a, t + between(70, 130) * SEC, spot ?? undefined);
        zombie(a, a.t, { do: 'reach', n });
        // The other one is looking just as hard.
        const try_ = somewhere(b.node, 60, 260);
        if (try_ !== null) { riding = true; go(b, try_, Math.max(a.t, b.t + 20 * SEC), HURRY); riding = false; }
        others(Math.max(a.t, b.t), a, b);
        t = Math.max(a.t, b.t);
        t = chase(later(1.5, 3), b, true);
        }
      }
    }
    while (runners().length > 1) t = chase(later(3, 5), anyone(), true);
    if (random() < 0.7) t = chase(later(2, 4), runners()[0], false);
    t = chase(later(2, 4), runners()[0], true);
  } else {
    const r = runners()[0], far = (ps: LatLng[], p: LatLng) => Math.min(...ps.map((q) => distanceM(p, q)));
    const pool = Object.entries(SPOTS).map(([name, [lat, lng]]) => ({ name, ...streets.nodes[streets.nearest({ lat, lng })] })).filter((p) => net.insideZone(p));
    const flagAt: Place[] = [];
    for (const p of shuffle(pool)) if (flagAt.length < 3 && distanceM(p, home) < 1_700 && far([...flagAt, home], p) > 550 && distanceM(p, flagAt.at(-1) ?? home) < 1_200) flagAt.push(p);
    for (const p of pool) if (flagAt.length < 3 && !flagAt.includes(p)) flagAt.push(p);
    flags = flagAt;
    const small = shuffle([curse, power, curse]), tell = [...stories(), ...stories()];
    const story = () => { tell.pop()?.(later(0.5, 1.5), r); t = Math.max(t, r.t); };
    flags.forEach((f, i) => {
      // Each flag gets its share of the two hours, and the rest is fitted in around that.
      const spare = (share: number) => t - began < (i * 29 + share) * MIN;
      if (i < 2 && spare(20)) setTrap(later(2, 4), r);
      if (spare(13)) { dare(later(1, 2), r); t = Math.max(t, r.t); }
      if (spare(16)) story();
      if (spare(18)) small.pop()?.(later(1, 2), r);
      if (i && spare(20)) story();
      if (i && spare(22)) story();
      if (spare(23) && random() < 0.8) t = chase(later(2, 4), r, false);
      const to = streets.nearest(f), need = Math.min(13 * MIN, ((streets.path(r.node, to)?.m ?? 1_500) / WALK) * SEC);
      t = begin(Math.max(later(3, 5), r.t + need + MIN));
      wander(r, t, to); others(r.t, r);
      t = r.t;
      say(r, t, { type: 'flag', game: G, flag: i, at: t });
      const jpeg = kit.photo?.(f.name);
      if (jpeg) say(r, t + SEC, { type: 'photo', game: G, flag: i, jpeg });
      if (i < 2 && spare(40) && random() < 0.6) justMiss(later(1, 2));
      if (i < 2 && spare(50)) springTrap(later(2, 3));
    });
    // One beyond each pair of chasers, and one more, as in a real game: beyond them too, or off to the side if there are two pairs.
    const pairs = setup.teams, me = streets.nodes[r.node], exits: Place[] = [], spare_ = pool.filter((p) => !flags.includes(p) && distanceM(p, me) > 700 && distanceM(p, me) < 2_600);
    const ways = pairs.map((ids) => bearingDeg(me, people.find((p) => p.id === ids[0])!.steps.at(-1)!)), off = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
    for (const way of pairs.length > 1 ? [...ways, ((ways[0] + ways[1]) / 2 + 180) % 360] : [ways[0], ways[0]]) {
      const best = shuffle(spare_.filter((p) => !exits.includes(p))).sort((a, b) => off(bearingDeg(me, a), way) - Math.min(900, far(exits, a)) / 12 - off(bearingDeg(me, b), way) + Math.min(900, far(exits, b)) / 12)[0];
      if (best) exits.push(best);
    }
    const away = random() < 0.55;
    t = Math.max(t, r.t) + 5 * SEC;
    say(r, t, { type: 'exits', game: G, exits: exits.length ? exits : [pool[0]], at: t });
    const out = exits[0] ?? pool[0];
    // Each pair makes its own guess, and now and then the runner has to think again.
    const pair = leaders(), toward = (p: Person, e: Place, share: number) => { const path = streets.path(p.node, streets.nearest(e)); if (path && path.nodes.length > 2) go(p, path.nodes[Math.max(1, Math.floor((path.nodes.length - 1) * share))]); };
    riding = true;
    if (t - began < 100 * MIN) {
      const swap = exits.length > 1 && random() < 0.5, first = swap ? exits[1] : out;
      toward(r, first, swap ? 0.35 : 0.25);
      pair.forEach((c, i) => toward(c, pair.length > 1 ? exits[i % exits.length] : first, 0.75));
      if (swap) { stand(r, r.t + 30 * SEC); toward(r, out, 0.3); }
      const then = Math.max(r.t, ...pair.map((c) => c.t));
      stand(r, Math.min(then, r.t + 2 * MIN)); pair.forEach((c) => stand(c, Math.min(then, c.t + 3 * MIN)));
      t = Math.max(t, r.t);
    }
    riding = false;
    if (t - began < 95 * MIN && random() < 0.5) curse(later(1, 2), r);
    if (t - began < 98 * MIN) story();
    if (away) {
      // All the way there with someone right behind, and through just in time.
      const to = streets.nearest(out), path = streets.path(r.node, to)!;
      const turn = path.nodes[Math.max(0, path.nodes.findIndex((_, i) => streets.path(path.nodes[i], to)!.m < 260))];
      wander(r, r.t + (distanceM(streets.nodes[r.node], streets.nodes[turn]) * 1.4 / WALK) * SEC, turn);
      const c = closestChaser(streets.nodes[turn]);
      wander(c, Math.max(c.t + MIN, r.t + 35 * SEC), turn);
      if (c.t > r.t + 2 * MIN) stand(r, c.t - 35 * SEC);
      go(r, to, undefined, 1.6); go(c, to, Math.max(r.t + 20 * SEC, c.t + 20 * SEC), HURRY);
      t = r.t;
      say(r, t, { type: 'escaped', game: G, at: t });
      others(c.t, r, c);
    } else t = chase(later(3, 6), r, true);
  }

  // The other one of each pair goes wherever the first one does.
  mates.forEach((m, i) => { const lead = chasers().filter((p) => !mates.includes(p))[i]; if (lead) { m.steps = lead.steps.map((s, k) => (k < 2 ? s : { ...s, at: s.at + 7 * SEC })); m.t = lead.t + 7 * SEC; m.node = lead.node; } });
  // A trap goes off the moment a chaser walks into it, whoever they are and wherever they were going.
  for (const { body: b, at: when } of messages.filter((m) => m.body.type === 'card' && m.body.step === 'set')) if (b.type === 'card' && b.place) {
    const place = b.place, r = CARDS.get(b.card)?.file.trap?.radiusM ?? 100;
    const first = people.flatMap((p) => {
      const turned = messages.find((m) => m.body.type === 'caught' && m.from === p.id)?.at ?? (p.chaser ? 0 : Infinity);
      let out = false;
      for (let w = Math.max(when + 30 * SEC, turned + 5 * SEC); w < p.t; w += 2 * SEC) { const q = whereAt(p.steps, w)!, m = q.gap ? Infinity : distanceM(q, place); if (m > r) out = true; else if (out) return [{ p, w }]; }
      return [];
    }).sort((a, c) => a.w - c.w)[0];
    if (first) card(first.p, first.w, b.key, 'sprung', 'trap', b.card, { place: { ...at(first.p, first.w), name: spotName(at(first.p, first.w)) }, hits: [first.p.id] });
  }
  const over = game(), end = over.end?.at ?? t;
  const photos = messages.flatMap((m) => (m.body.type === 'photo' ? [{ flag: m.body.flag, jpeg: m.body.jpeg }] : []));
  return { game: over, messages, replay: makeReplay({ game: over, messages, routes: new Map(people.map((p) => [p.id, thin(p.steps.filter((s) => s.at <= end + MIN), 3)])), flags, photos, thing: kit.thing, near: kit.near, ends: (route, a, b, n) => net.busEnds(route, a, b, n), rail: (label, cost) => net.rail(label, cost), guess: (a, b) => net.guess(a, b), snaps, now: end + SEC }) };
}

