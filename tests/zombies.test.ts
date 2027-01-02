import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clockStart, everyone, purse, replay, zombieAdvice, type Setup } from '../src/game';
import { distanceM, travel } from '../src/geo';
import { CARDS, drawCard, handSize, setZombies } from '../src/kit/card-engine';
import { parseBody, type Body, type Message } from '../src/net/room';
import { STARTS } from '../src/places';
import { ZOMBIES } from '../src/settings';
import { Network } from '../src/transport';
import { groundAt, readGround } from '../src/ground';
import { nearest, pickThing, readHunts, THINGS } from '../src/hunts';
import { Duties } from '../src/zombie-phone';
import { bonusNow, dueShowdown, fairSpot, groundFor, groupsOf, isEndgame, isHunted, nextCentre, pickTarget, radiiFor, rangeOf, ringOf, skipTo, stagesOf, sweepNow, viewAs, zoneDue, zoneNext, zoneNow } from '../src/zombies';

const net = new Network(JSON.parse(readFileSync('public/transport.json', 'utf8')));
const MIN = 60_000, start = STARTS[4], G = 'f'.repeat(64);
const id = (c: string) => c.repeat(64);
const [A, B, C, D, X] = ['a', 'b', 'c', 'd', 'e'].map(id);
const inside = (p: { lat: number; lng: number }) => net.insideZone(p);
const streets = [...net.stops, ...net.stations];
const hunts = readHunts(JSON.parse(readFileSync('public/hunts.json', 'utf8')));
const RADII = [3_600, 2_100, 1_100, 550, 250];
const setup: Setup = { mode: 'full', start, startedAt: 0, introMs: 0, headStartMs: 0, timeLimitMs: ZOMBIES.timeLimitMs, captureM: 0, captureFillMs: 1, runners: [A, B, C, D], teams: [[X]], zombies: { pace: 1, fromM: 5_000, radiiM: RADII } };
let n = 0;
const msg = (from: string, body: any): Message => ({ id: String(n++).padStart(4, '0'), from, at: Math.floor((body.at ?? body.sent ?? 0) / 1000) * 1000, body });
const z = (from: string, what: string, num: number, at: number, more = {}) => msg(from, { type: 'zombie', game: G, do: what, n: num, at, ...more });
const caught = (who: string, at: number) => msg(who, { type: 'caught', game: G, how: 'touch', at });
/** Every circle, all in the same place and chosen well ahead. */
const circles = (times = [20, 21, 22, 23, 24]) => times.map((at, n) => z(X, 'zone', n, at * MIN, { lat: start.lat, lng: start.lng, fromM: 5_000 }));
const play = (...m: Message[]) => replay([{ id: G, from: X, at: 0, body: { type: 'start', setup } as Body }, ...m]).game!;

describe('zombies', () => {
  it('turns whoever is caught into a chaser, and ends once everyone has been', () => {
    const g = play(caught(B, 10 * MIN), caught(X, 11 * MIN), caught(A, 20 * MIN));
    expect(g.runners).toEqual([C, D]);
    expect(g.teams).toEqual([[X, B, A]]);
    expect(everyone(g)).toHaveLength(5);
    expect(g.end).toBeNull();
    const done = play(caught(B, 1 * MIN), caught(A, 2 * MIN), caught(D, 3 * MIN));
    expect(done.end, 'the last one carries on').toBeNull();
    expect(play(caught(B, 1 * MIN), caught(A, 2 * MIN), caught(D, 3 * MIN), caught(C, 9 * MIN)).end).toEqual({ how: 'last', at: 9 * MIN });
    expect(done.z!.caught.map((c) => c.id)).toEqual([B, A, D]);
    // Someone going home doesn't leave the rest stuck.
    const gone = play(msg(A, { type: 'leave', at: 5 * MIN }));
    expect([gone.runners, gone.teams, gone.z!.all.length]).toEqual([[B, C, D], [[X]], 4]);
  });
  it('gives each runner their own coins and cards', () => {
    const card = (by: string, key: string, step: string, at: number, more = {}) => msg(by, { type: 'card', game: G, key, step, deck: 'curse', card: 'blackout', cost: step === 'bought' ? 400 : 0, place: null, data: null, locked: null, at, ...more });
    const all = play(msg(A, { type: 'earn', game: G, label: 'Lost', amount: 700, at: 1000 }), card(A, 'k1', 'bought', 2000), card(B, 'k2', 'bought', 2000), card(B, 'k1', 'played', 3000), card(A, 'k1', 'played', 4000, { hits: [X] }));
    const [a, b, x] = [A, B, X].map((who) => viewAs(all, who));
    expect([purse(a).coins, purse(b).coins]).toEqual([1300, 600]);
    expect([a.runners, a.cards.map((c) => c.state), b.cards.map((c) => c.key)]).toEqual([[A], ['played'], ['k2']]);
    expect(x.runners).toHaveLength(4);
    expect(x.cards.find((c) => c.key === 'k1')).toMatchObject({ hits: [X], owner: A, playedAt: 4000 });
    expect(b.z!.curses[0]).toMatchObject({ hits: [X], until: 4000 + CARDS.get('blackout')!.file.lastsMs! });
  });
  it('pays whoever was closest at a sweep once, and takes coins outside but never into debt', () => {
    const g = play(z(A, 'ping', 1, 5 * MIN, { spots: [start], near: 300, gold: false }), z(X, 'bonus', 1, 5 * MIN + 6000, { to: A }), z(C, 'bonus', 1, 5 * MIN + 6001, { to: B }),
      ...Array.from({ length: 30 }, (_, i) => z(B, 'sap', i, 6 * MIN + i * 1000)), z(B, 'sap', 3, 9 * MIN));
    expect(purse(viewAs(g, A)).coins).toBe(1000 + ZOMBIES.bonus.first);
    expect(purse(viewAs(g, B))).toEqual({ coins: 0, overspent: 0 });
  });
  it('runs races, meetings, hot potatoes and showdowns', () => {
    const place = { name: 'Bank', lat: 51.51, lng: -0.09 };
    const race = play(z(X, 'event', 0, 8 * MIN, { kind: 'race', who: [A, B], place, thing: null }), z(C, 'reach', 0, 9 * MIN), z(B, 'reach', 0, 10 * MIN), z(A, 'reach', 0, 10 * MIN + 1));
    expect(race.z!.events[0]).toMatchObject({ over: true, winner: B });
    expect(purse(viewAs(race, B)).coins).toBe(1600);
    const meet = play(z(X, 'event', 0, 8 * MIN, { kind: 'rendezvous', who: [A, B], place, thing: null }), z(B, 'reach', 0, 10 * MIN));
    expect([A, B, C].map((w) => purse(viewAs(meet, w)).coins)).toEqual([1500, 1500, 1000]);
    const potato = play(z(X, 'event', 0, 8 * MIN, { kind: 'potato', who: [A, B, C], place: null, thing: null }), z(B, 'pass', 0, 9 * MIN, { to: C }), z(A, 'pass', 0, 10 * MIN, { to: B }), z(B, 'pass', 0, 11 * MIN, { to: A }), z(B, 'pass', 0, 13 * MIN, { to: C }), z(C, 'pass', 0, 14 * MIN, { to: B }), z(C, 'pass', 0, 15 * MIN, { to: B }), z(X, 'over', 0, 12 * MIN, { to: null }), z(X, 'over', 0, 20 * MIN, { to: null }));
    expect(potato.z!.events[0], 'not back within two minutes, and not before time is up').toMatchObject({ holder: B, gave: C, heldAt: 15 * MIN, losers: [B], over: true });
    expect(purse(viewAs(potato, B)).coins).toBe(600);
    const hunt = z(X, 'event', 100, 172 * MIN, { kind: 'showdown', who: [A, B, C, D], place: null, thing: 'postbox' });
    const some = play(hunt, z(A, 'reach', 100, 173 * MIN), z(B, 'reach', 100, 174 * MIN));
    expect([some.z!.events[0].over, some.z!.revealed]).toEqual([false, {}]);
    const last = play(hunt, z(A, 'reach', 100, 173 * MIN), z(B, 'reach', 100, 174 * MIN), z(C, 'reach', 100, 175 * MIN));
    expect(last.z!.events[0]).toMatchObject({ over: true, losers: [D] });
    expect(last.z!.revealed).toEqual({ [D]: 177 * MIN });
    const slow = play(hunt, z(A, 'reach', 100, 173 * MIN), z(X, 'over', 100, 176 * MIN), z(X, 'over', 100, 177 * MIN + 4000));
    expect(slow.z!.events[0].losers, 'everyone still looking when time is up').toEqual([B, C, D]);
    expect(slow.z!.revealed[B]! - slow.z!.revealed[C]!).toBe(0);
    expect(slow.z!.revealed[B]).toBe(177 * MIN + 4_000 + 2 * MIN);
    const nobody = play(hunt, z(X, 'over', 100, 177 * MIN + 4_000));
    expect(nobody.z!.events[0].losers).toEqual([A, B, C, D]);
    expect(nobody.z!.revealed, 'only for a moment if nobody found one').toEqual(Object.fromEntries([A, B, C, D].map((id) => [id, 177 * MIN + 4_000 + 30_000])));
    // Down to one runner, there's nobody to beat, so nobody is shown.
    const alone = play(caught(C, 1 * MIN), caught(D, 2 * MIN), z(X, 'event', 100, 172 * MIN, { kind: 'showdown', who: [A, B], place: null, thing: 'pub' }), caught(A, 173 * MIN), z(X, 'over', 100, 178 * MIN));
    expect([alone.z!.events[0].over, alone.z!.events[0].losers, alone.z!.revealed]).toEqual([true, [], {}]);
    expect(play(z(X, 'event', 0, 8 * MIN, { kind: 'race', who: [A, B], place, thing: null }), caught(A, 9 * MIN)).z!.events[0].over, 'no race against someone who is out').toBe(true);
  });
  it('knows the time: sweeps, zones and events', () => {
    const g = play(...circles([24, 65, 95, 125, 155]));
    expect([sweepNow(g, clockStart(g) - 1), sweepNow(g, 0), sweepNow(g, 11 * MIN)]).toEqual([-1, 0, 2]);
    expect(stagesOf(g).at(-1)!.startAt).toBe(167 * MIN);
    expect([zoneNow(g, 30 * MIN), dueShowdown(g, 171 * MIN), dueShowdown(g, 183 * MIN)]).toEqual([null, null, 101]);
    expect([isEndgame(g, 166 * MIN), isEndgame(g, 168 * MIN)]).toEqual([false, true]);
    expect([bonusNow(g, 5 * MIN), bonusNow(g, 66 * MIN), bonusNow(g, 175 * MIN)]).toEqual([100, 130, 250]);
    expect(zoneNext(g, 175 * MIN)).toBeNull();
  });
  it('works out the circles from the size of the map and the number of players', () => {
    const wide = new Network(JSON.parse(readFileSync('public/transport-2.json', 'utf8')));
    const [one, two, many] = [radiiFor(net.edge, 7), radiiFor(wide.edge, 7), radiiFor(net.edge, 14)];
    for (const r of [one, two, many]) { expect(r).toHaveLength(5); for (let k = 1; k < 5; k++) expect(r[k]).toBeLessThan(r[k - 1] * 0.75); }
    expect([one[4], two[4], many[4]]).toEqual([250, 250, 355]);
    expect(radiiFor(net.edge, 3)[4]).toBe(250);
    expect(one[0], 'wider than the old 5 km').toBeGreaterThan(3_400);
    expect(two[0]).toBeGreaterThan(one[0] * 1.5);
    // Even from the far side of the bigger map, no circle takes more than a quarter of an hour, and it all fits in three hours.
    const g = play();
    Object.assign(g, { zombies: { pace: 1, radiiM: two, fromM: 12_000 } });
    const s = stagesOf(g);
    for (const x of s) expect(x.endAt - x.startAt).toBeLessThanOrEqual(15 * MIN);
    expect(s.map((x) => Math.round(x.startAt / MIN))).toEqual([33, 67, 100, 134, 167]);
  });
  it('lets a practice game jump to just before each circle, with everything so far that much older', () => {
    const quick = (...m: Message[]) => replay([{ id: G, from: X, at: 0, body: { type: 'start', setup: { ...setup, zombies: { pace: 0.2, fromM: 5_000, radiiM: RADII } } } as Body }, ...m]).game!;
    const log: Message[] = [caught(A, 30_000)];
    let now = 40_000;
    for (let k = 0; k < 5; k++) {
      const to = skipTo(quick(...log), now)!;
      expect(to.n).toBe(k);
      log.push(z(B, 'skip', k, now, { ms: to.ms }));
      expect(stagesOf(quick(...log))[k].startAt - (now - clockStart(quick(...log)))).toBeCloseTo(ZOMBIES.skipToMs, -2);
      now += 1000;
      expect(zoneDue(quick(...log), now)).toBe(k);
      log.push(z(B, 'zone', k, now, { lat: start.lat, lng: start.lng, fromM: 5_000 }));
      expect(skipTo(quick(...log), now + 100), 'only once it has begun').toBeNull();
      now += 12_000;
      expect(zoneNow(quick(...log), now)!.moving).toBe(true);
    }
    const g = quick(...log);
    expect(isEndgame(g, now)).toBe(true);
    expect(g.z!.caught[0].at, 'the catch is still 30 seconds in').toBe(clockStart(g) + 30_000);
    expect(play(z(B, 'skip', 0, 60_000, { ms: 1e6 })).startedAt, 'never in a real game').toBe(0);
  });
  it('chooses each circle ten minutes ahead, once the one before has finished', () => {
    expect([zoneDue(play(), 20 * MIN), zoneDue(play(), 24 * MIN)]).toEqual([null, 0]);
    const g = play(...circles([24]));
    const [first] = stagesOf(g);
    expect([zoneDue(g, 25 * MIN), zoneDue(g, first.endAt - 1), isEndgame(g, 200 * MIN)]).toEqual([null, null, false]);
    expect(zoneDue(g, 58 * MIN)).toBe(1);
    // Chosen late, it still gives warning.
    expect(stagesOf(play(...circles([50])))[0].startAt).toBe(53 * MIN);
    expect(play(z(X, 'zone', 2, 1 * MIN, { lat: 51.5, lng: 0, fromM: 5_000 })).z!.zones, 'not out of order').toEqual([]);
  });
  it('closes in smoothly, and only counts the edge of the map until the first circle', () => {
    const g = play(...circles()), [first] = stagesOf(g);
    const half = zoneNow(g, (first.startAt + first.endAt) / 2)!;
    expect(half).toMatchObject({ moving: true, first: true });
    expect(half.radiusM).toBeCloseTo((5000 + 3600) / 2, -1);
    for (const p of ringOf(half, inside)) expect(inside(p) || distanceM(p, half) < half.radiusM).toBe(true);
    expect(zoneNow(g, first.endAt + 1)).toMatchObject({ moving: false, first: false, radiusM: 3600 });
    expect(1400 / ((first.endAt - first.startAt) / 1000)).toBeCloseTo(ZOMBIES.shrinkMps);
  });
  it('speeds up as people are caught, so the last two are always in the endgame, with warning', () => {
    const plain = stagesOf(play()), one = stagesOf(play(caught(A, 10 * MIN)));
    for (let k = 0; k < 5; k++) expect(one[k].startAt).toBeLessThan(plain[k].startAt);
    expect(one.at(-1)!.endAt).toBeLessThan(75 * MIN);
    // A real spread of catches: nothing jumps, overlaps, or changes after it has begun.
    const big = (cs: number[]) => {
      const ids = Array.from({ length: 10 }, (_, i) => id((i + 1).toString(16)));
      const s = { ...setup, runners: ids };
      return replay([{ id: G, from: X, at: 0, body: { type: 'start', setup: s } as Body }, ...cs.map((at, i) => caught(ids[i], at * MIN))]).game!;
    };
    const cs = [12, 25, 31, 31.5, 50, 70, 90, 91];
    for (let i = 1; i <= cs.length; i++) {
      const before = stagesOf(big(cs.slice(0, i - 1))), after = stagesOf(big(cs.slice(0, i)));
      after.forEach((st, k) => {
        if (before[k].startAt <= cs[i - 1] * MIN) expect(st.startAt, 'already under way').toBe(before[k].startAt);
        else expect(st.startAt, 'three minutes of warning, unless it was closer than that already').toBeGreaterThanOrEqual(Math.min(before[k].startAt, (cs[i - 1] + 3) * MIN));
        expect(st.startAt).toBeLessThanOrEqual(before[k].startAt);
        if (k) expect(st.startAt).toBeGreaterThanOrEqual(after[k - 1].endAt);
      });
    }
  });
  it('makes the last circle an endgame: spare curses and traps can only be traded in', () => {
    const card = (step: string, at: number, more = {}) => msg(A, { type: 'card', game: G, key: 'k', step, deck: 'curse', card: 'blackout', cost: 0, place: null, data: null, locked: null, at, ...more });
    expect(play(card('bought', 1000), card('sold', 100 * MIN, { data: 300 })).cards[0].state).toBe('held');
    const g = play(card('bought', 1000), ...circles(), card('sold', 170 * MIN, { data: 300 }));
    expect(purse(viewAs(g, A)).coins).toBe(1300);
  });
  it('puts each circle near the middle of the runners, inside the one before, with streets', () => {
    for (let i = 0; i < Number(process.env.TIMES ?? 40); i++) {
      // Everyone off to one side, some of them right by the edge of the map.
      const people = Array.from({ length: 5 }, () => streets[Math.floor(Math.random() * streets.length)]).map((p) => ({ lat: p.lat, lng: p.lng }));
      const mid = { lat: people.reduce((s, p) => s + p.lat, 0) / 5, lng: people.reduce((s, p) => s + p.lng, 0) / 5 };
      let before: { lat: number; lng: number; radiusM: number } | null = null;
      for (let k = 0; k < 5; k++) {
        const at: { lat: number; lng: number } = nextCentre(RADII[k], before, people, streets, inside)!;
        expect(inside(at)).toBe(true);
        if (before) expect(distanceM(at, before) + RADII[k]).toBeLessThanOrEqual(before.radiusM + 1);
        if (!k) expect(distanceM(at, mid)).toBeLessThan(RADII[0] * 0.6 + 1_500);
        before = { ...at, radiusM: RADII[k] };
      }
      expect(streets.filter((s) => distanceM(s, before!) < 250).length).toBeGreaterThan(0);
    }
    expect(nextCentre(2500, null, [], streets, inside)).toBeNull();
  });
  it('puts the last circle where the streets are good, never half in the river', () => {
    const ground = readGround(JSON.parse(readFileSync('public/ground.json', 'utf8')))!;
    const at = (lat: number, lng: number) => groundAt(ground, { lat, lng });
    expect(Math.max(at(51.5058, -0.1168), at(51.5009, -0.1219), at(51.5073, -0.1657), at(51.5055, -0.0754)), 'the river and Hyde Park').toBeLessThan(ZOMBIES.goodGround);
    expect(Math.min(at(51.5136, -0.134), at(51.4893, -0.1334), at(51.5033, -0.1147)), 'Soho, Pimlico and Waterloo').toBeGreaterThanOrEqual(ZOMBIES.goodGround);
    for (const file of ['transport', 'transport-2']) {
      const map = new Network(JSON.parse(readFileSync(`public/${file}.json`, 'utf8')));
      const all = [...map.stops, ...map.stations], radii = radiiFor(map.edge, 7), within = (p: { lat: number; lng: number }) => map.insideZone(p);
      let poor = 0;
      const games = Number(process.env.TIMES ?? 40);
      for (let i = 0; i < games; i++) {
        const mid = all[Math.floor(Math.random() * all.length)];
        // Two or three left, close together.
        const people = Array.from({ length: 3 }, () => travel(mid, Math.random() * 360, Math.random() * 600));
        let before: { lat: number; lng: number; radiusM: number } | null = null;
        for (let k = 0; k < 5; k++) before = { ...nextCentre(radii[k], before, people, all, within, Math.random, groundFor(k, radii, (p) => groundAt(ground, p)))!, radiusM: radii[k] };
        // Runners can only be somewhere really bare if they've gone there themselves.
        if (groundAt(ground, before!) < 5) poor++;
      }
      expect(poor / games, file).toBeLessThan(0.15);
      if (process.env.TIMES) console.log(file, poor, games);
    }
  }, 600_000);
  it('has something fair to look for in almost any last circle', () => {
    expect(Object.keys(hunts).sort()).toEqual(Object.keys(THINGS).sort());
    let missed = 0;
    const central = streets.filter((s) => [0, 90, 180, 270].every((way) => inside(travel(s, way, 200))));
    for (let i = 0; i < 60; i++) {
      const s = central[Math.floor(Math.random() * central.length)];
      const people = [40, 160, 280].map((way) => travel(s, way, 120));
      const zone = (p: { lat: number; lng: number }) => distanceM(p, s) <= 250;
      const thing = pickThing(hunts, people, zone, ['pub']);
      if (!thing) { missed++; continue; }
      expect(thing).not.toBe('pub');
    }
    expect(missed).toBeLessThan(5);
    // With plenty to choose from, nobody is already standing beside one.
    const soho = { lat: 51.5135, lng: -0.1316 }, people = [40, 160, 280].map((way) => travel(soho, way, 120));
    for (let i = 0; i < 30; i++) {
      const thing = pickThing(hunts, people, (p) => distanceM(p, soho) <= 250, [])!;
      for (const p of people) { const { m } = nearest(hunts[thing], p); expect(m).toBeGreaterThan(35); expect(m).toBeLessThan(800); }
    }
  });
  it('reaches further with more chasers together, and holds on to one runner', () => {
    expect([1, 2, 3, 4, 5, 6, 9].map(rangeOf)).toEqual([250, 300, 350, 400, 450, 500, 500]);
    const at = (who: string, m: number) => ({ id: who, ...travel(start, 90, m) });
    expect(groupsOf([at(A, 0), at(B, 70), at(C, 140), at(D, 400)]).map((g) => g.length).sort()).toEqual([1, 3]);
    const me = [at(X, 0)];
    expect(pickTarget(me, [at(A, 260)], null, 250)).toBeNull();
    expect(pickTarget(me, [at(A, 240), at(B, 100)], null, 250)).toBe(B);
    expect(pickTarget(me, [at(A, 240), at(B, 100)], A, 250), 'it does not switch').toBe(A);
    expect(pickTarget(me, [at(A, 420), at(B, 100)], A, 250)).toBe(B);
    expect([isHunted(at(A, 280), me), isHunted(at(A, 280), [at(X, 0), at(D, 10)])]).toEqual([false, true]);
  });
  it('finds a spot about as far from everyone', () => {
    for (let i = 0; i < 10; i++) {
      const people = [travel(start, 40, 900), travel(start, 230, 900)];
      const spot = fairSpot(people, net.stops, inside)!;
      const [a, b] = people.map((p) => distanceM(p, spot));
      expect(Math.abs(a - b)).toBeLessThan(350);
      expect(Math.min(a, b)).toBeGreaterThan(150);
    }
  });
  it('only draws cards that make sense, with room for two', () => {
    setZombies(true);
    const seen = new Set(Array.from({ length: 2000 }, () => drawCard([], true, Math.random, false, true, false)!));
    expect(handSize([], 0)).toBe(2);
    setZombies(false);
    const usual = new Set(Array.from({ length: 2000 }, () => drawCard([], true, Math.random, false, true, false)!));
    expect([...seen].filter((c) => CARDS.get(c)!.file.zombies === false)).toEqual([]);
    expect([...usual].filter((c) => CARDS.get(c)!.file.zombies === 'only')).toEqual([]);
    for (const [c, { file }] of CARDS) if (file.zombies === 'only') expect(seen.has(c), c).toBe(true);
  });
  it('has each phone report sweeps, the border and events by itself', () => {
    const sent: { from: string; body: any }[] = [];
    const m = new Map<string, any>();
    const duties = new Duties({ get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) }, (body, as) => sent.push({ from: as ? B : A, body }), () => {});
    const log: Message[] = [];
    const spot = (who: string, p: { lat: number; lng: number }) => ({ id: who, lat: p.lat, lng: p.lng });
    const far = travel(start, 0, 40_000);
    let pa = start as { lat: number; lng: number };
    for (let t = 0; t <= 8 * MIN + 10_000; t += 1000) {
      const g = play(...log);
      const before = sent.length;
      duties.tick(g, t, [{ id: A, at: pa }, { id: B, at: travel(start, 90, 500), secret: [1], fakes: true }], { chasers: [spot(X, travel(start, 0, 100))], runners: [spot(A, pa), spot(B, start), spot(C, start), spot(D, start)], inside, onMap: inside, edge: net.edge, streets, ground: null, hunts, keeper: true });
      for (const s of sent.slice(before)) { expect(parseBody(s.body), JSON.stringify(s.body)).toBeTruthy(); log.push(msg(s.from, s.body)); }
      if (t === 6 * MIN) pa = far;
    }
    const kinds = (who: string, what: string) => sent.filter((s) => s.from === who && s.body.do === what);
    expect([kinds(A, 'ping').length, kinds(B, 'ping').length]).toEqual([2, 2]);
    expect(kinds(B, 'ping')[1].body.spots).toHaveLength(2);
    expect(kinds(A, 'bonus').map((s) => s.body.to)).toEqual([A]);
    expect(kinds(A, 'outside').map((s) => s.body.on)).toEqual([true]);
    expect(kinds(A, 'sap').length).toBeGreaterThanOrEqual(1);
    expect(kinds(A, 'event'), 'only showdowns begin by themselves').toHaveLength(0);
  });
  it('checks what other phones send, and advises on numbers', () => {
    expect(parseBody({ type: 'start', setup })).toMatchObject({ setup: { zombies: { pace: 1 } } });
    expect(parseBody({ type: 'start', setup: { ...setup, zombies: { pace: 0, fromM: 5, radiiM: RADII } } })).toBeNull();
    expect(parseBody({ type: 'zombie', game: G, n: 1, at: 1, do: 'ping', spots: [{ lat: 900, lng: 0 }], near: null })).toBeNull();
    expect(parseBody({ type: 'zombie', game: G, n: 1, at: 1, do: 'nonsense' })).toBeNull();
    expect([zombieAdvice(5, 2), zombieAdvice(7, 3)]).toEqual([null, null]);
    expect(zombieAdvice(2, 1)).toMatch(/test/);
  });
});
