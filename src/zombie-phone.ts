/** What a runner's phone does by itself in Zombies, and what one phone does for everyone. Also run for bots. */
import type { Game } from './game';
import { distanceM, type LatLng } from './geo';
import { FOUND_M, nearest, pickThing, type Hunts } from './hunts';
import type { Body, RoomStorage } from './net/room';
import { ZOMBIES as Z } from './settings';
import { dueShowdown, fakeSpot, isEndgame, groundFor, nextCentre, reachOf, stagesOf, zoneDue, mayPass, paced, sweepAt, sweepNow, type Spotted, type ZEvent, type ZombieBody } from './zombies';

export interface Player {
  id: string;
  /** Their last known place. */
  at: LatLng | null;
  /** For a bot. */
  secret?: readonly number[];
  skips?: boolean;
  fakes?: boolean;
  crosses?: boolean;
}
export interface Around {
  chasers: Spotted[];
  runners: Spotted[];
  inside: (p: LatLng) => boolean;
  /** Whether a place is on the map at all, whatever the zone is doing. */
  onMap: (p: LatLng) => boolean;
  edge: readonly LatLng[];
  streets: readonly LatLng[];
  /** How good the streets are for a last circle, from 0 to 9. Null until it has loaded. */
  ground: ((p: LatLng) => number) | null;
  hunts: Hunts;
  /** Whether this phone is the one that acts for everyone. */
  keeper: boolean;
}
type Without<T> = T extends unknown ? Omit<T, 'type' | 'game' | 'at'> : never;

export class Duties {
  private done: { game: string; keys: string[] };
  /** When each player first stepped outside, before it counts. */
  private outAt = new Map<string, number>();
  constructor(private store: RoomStorage, private send: (body: Body, as?: readonly number[]) => void, private swept: (id: string) => void) {
    this.done = store.get('z-done') ?? { game: '', keys: [] };
  }
  /** Things are done once, even after a reload. */
  private once(g: Game, key: string, act: () => void) {
    if (this.done.game !== g.id) this.done = { game: g.id, keys: [] };
    if (this.done.keys.includes(key)) return;
    this.done.keys.push(key);
    this.store.set('z-done', this.done);
    act();
  }

  tick(g: Game, now: number, players: Player[], env: Around) {
    const say = (body: Without<ZombieBody>, p?: Player) => this.send({ type: 'zombie', game: g.id, at: now, ...body } as Body, p?.secret);
    for (const p of players) if (g.runners.includes(p.id) && p.at) this.runner(g, now, p as Player & { at: LatLng }, env, (b) => say(b, p));
    if (env.keeper) this.keeper(g, now, env, (b) => say(b));
  }

  private runner(g: Game, now: number, p: Player & { at: LatLng }, env: Around, say: (b: Without<ZombieBody>) => void) {
    const z = g.z!;
    const n = sweepNow(g, now);
    const mine = z.events.find((e) => !e.over && e.holder === p.id);
    if (n >= 0 && !isEndgame(g, now)) this.once(g, `ping${n}${p.id}`, () => {
      const near = env.chasers.length ? Math.round(Math.min(...env.chasers.map((c) => distanceM(c, p.at)))) : null;
      const { lat, lng } = p.at;
      say({ do: 'ping', n, near, gold: !!mine, spots: [...(p.skips ? [] : [{ lat, lng }]), ...(p.fakes ? [fakeSpot(p.at, env.inside)] : [])] });
      this.swept(p.id);
    });

    const out = !env.inside(p.at) && !p.crosses;
    if (!out) this.outAt.delete(p.id); else if (!this.outAt.has(p.id)) this.outAt.set(p.id, now);
    const counts = out && now - this.outAt.get(p.id)! >= paced(g, Z.border.graceMs);
    if (!!z.outside[p.id] !== counts && (counts || !out)) say({ do: 'outside', n: 0, on: counts });
    if (counts) {
      const minute = Math.floor((now - g.startedAt) / paced(g, Z.border.everyMs));
      this.once(g, `sap${minute}${p.id}`, () => say({ do: 'sap', n: minute }));
    }
    for (const e of z.events) if (!e.over && e.who.includes(p.id)) this.event(g, now, e, p, env, say);
  }

  private event(g: Game, now: number, e: ZEvent, p: Player & { at: LatLng }, env: Around, say: (b: Without<ZombieBody>) => void) {
    const others = env.runners.filter((r) => r.id !== p.id && g.runners.includes(r.id));
    const there = (at: LatLng) => !!e.place && distanceM(at, e.place) <= Z.pairs.reachM;
    if (e.kind === 'race' && there(p.at) && now <= e.until) this.once(g, `reach${e.n}${p.id}`, () => say({ do: 'reach', n: e.n }));
    if (e.kind === 'rendezvous' && there(p.at) && now <= e.until && others.some((o) => e.who.includes(o.id) && there(o))) this.once(g, `reach${e.n}${p.id}`, () => say({ do: 'reach', n: e.n }));
    // Everyone standing together can't throw it round in circles.
    if (e.kind === 'potato' && e.holder === p.id && now < e.until && now - e.heldAt >= paced(g, Z.potato.holdMs)) {
      const to = others.filter((o) => mayPass(g, e, o.id, now) && distanceM(o, p.at) <= Z.potato.passM).sort((a, b) => distanceM(a, p.at) - distanceM(b, p.at))[0];
      if (to) this.once(g, `pass${e.n}${p.id}${e.heldAt}`, () => say({ do: 'pass', n: e.n, to: to.id }));
    }
    // People say when they've found one. Bots can only go by the map.
    if (e.kind === 'showdown' && p.secret && e.thing && now < e.until && !e.reached.includes(p.id) && nearest(env.hunts[e.thing], p.at).m <= FOUND_M / 2) this.once(g, `reach${e.n}${p.id}`, () => say({ do: 'reach', n: e.n }));
  }

  private keeper(g: Game, now: number, env: Around, say: (b: Without<ZombieBody>) => void) {
    const z = g.z!;
    const n = sweepNow(g, now);
    // Give everyone's phones a few seconds to report. The first sweep is at the start line, so it pays nothing.
    if (n >= 1 && g.runners.length >= 2 && !z.bonus[n] && now - sweepAt(g, n) > 6_000) {
      const best = z.pings.filter((p) => p.n === n && p.near !== null && g.runners.includes(p.by)).sort((a, b) => a.near! - b.near!)[0];
      if (best) this.once(g, `bonus${n}`, () => say({ do: 'bonus', n, to: best.by }));
    }
    const zone = zoneDue(g, now);
    if (zone !== null) {
      const centre = nextCentre(g.zombies!.radiiM[zone], zone ? stagesOf(g)[zone - 1].to : null, env.runners, env.streets, env.onMap, Math.random, groundFor(zone, g.zombies!.radiiM, env.ground));
      if (centre) this.once(g, `zone${zone}`, () => say({ do: 'zone', n: zone, ...centre, fromM: zone ? g.z!.zones[zone - 1].radiusM : Math.ceil(reachOf(env.edge, centre)) }));
    }
    const due = dueShowdown(g, now);
    if (due !== null && g.runners.length >= 2 && !z.events.some((e) => e.n === due || !e.over)) {
      const thing = pickThing(env.hunts, env.runners, env.inside, z.events.flatMap((e) => e.thing ?? []));
      if (thing) this.once(g, `event${due}`, () => say({ do: 'event', n: due, kind: 'showdown', who: [...g.runners], place: null, thing }));
    }
    for (const e of z.events) if (!e.over && now >= e.until + 4_000) this.once(g, `over${e.n}`, () => say({ do: 'over', n: e.n }));
  }
}
