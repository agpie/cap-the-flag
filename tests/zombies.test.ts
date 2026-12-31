import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clockStart, everyone, purse, replay, zombieAdvice, type Setup } from '../src/game';
import { distanceM, travel } from '../src/geo';
import { CARDS, drawCard, handSize, setZombies } from '../src/kit/card-engine';
import { parseBody, type Body, type Message } from '../src/net/room';
import { STARTS } from '../src/places';
import { ZOMBIES } from '../src/settings';
import { Network } from '../src/transport';
import { Duties } from '../src/zombie-phone';
import { dueEvent, fairSpot, groupsOf, isHunted, makeZones, pickTarget, rangeOf, readyAt, sweepNow, viewAs, zoneNext, zoneNow } from '../src/zombies';

const net = new Network(JSON.parse(readFileSync('public/transport.json', 'utf8')));
const MIN = 60_000, start = STARTS[4], G = 'f'.repeat(64);
const id = (c: string) => c.repeat(64);
const [A, B, C, D, X] = ['a', 'b', 'c', 'd', 'e'].map(id);
const inside = (p: { lat: number; lng: number }) => net.insideZone(p);
const zones = makeZones(net.edge, [...net.stops, ...net.stations], inside, 1);
const setup: Setup = { mode: 'full', start, startedAt: 0, introMs: 0, headStartMs: 0, timeLimitMs: ZOMBIES.timeLimitMs, captureM: 0, captureFillMs: 1, runners: [A, B, C, D], teams: [[X]], zombies: { pace: 1, zones } };
let n = 0;
const msg = (from: string, body: any): Message => ({ id: String(n++).padStart(4, '0'), from, at: Math.floor((body.at ?? body.sent ?? 0) / 1000) * 1000, body });
const z = (from: string, what: string, num: number, at: number, more = {}) => msg(from, { type: 'zombie', game: G, do: what, n: num, at, ...more });
const caught = (who: string, at: number) => msg(who, { type: 'caught', game: G, how: 'touch', at });
const play = (...m: Message[]) => replay([{ id: G, from: X, at: 0, body: { type: 'start', setup } as Body }, ...m]).game!;

describe('zombies', () => {
  it('turns whoever is caught into a chaser, and ends with one runner left', () => {
    const g = play(caught(B, 10 * MIN), caught(X, 11 * MIN), caught(A, 20 * MIN));
    expect(g.runners).toEqual([C, D]);
    expect(g.teams).toEqual([[X, B, A]]);
    expect(everyone(g)).toHaveLength(5);
    expect(g.end).toBeNull();
    expect(readyAt(g, B)).toBe(12 * MIN);
    expect(readyAt(g, X)).toBe(-Infinity);
    const done = play(caught(B, 1 * MIN), caught(A, 2 * MIN), caught(D, 3 * MIN));
    expect(done.end).toEqual({ how: 'last', at: 3 * MIN });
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
    expect(purse(viewAs(g, A)).coins).toBe(1000 + ZOMBIES.bonus);
    expect(purse(viewAs(g, B))).toEqual({ coins: 0, overspent: 0 });
  });
  it('runs races, meetings, hot potatoes and showdowns', () => {
    const place = { name: 'Bank', lat: 51.51, lng: -0.09 };
    const race = play(z(X, 'event', 0, 8 * MIN, { kind: 'race', who: [A, B], place }), z(C, 'reach', 0, 9 * MIN), z(B, 'reach', 0, 10 * MIN), z(A, 'reach', 0, 10 * MIN + 1));
    expect(race.z!.events[0]).toMatchObject({ over: true, winner: B });
    expect(purse(viewAs(race, B)).coins).toBe(1600);
    const meet = play(z(X, 'event', 0, 8 * MIN, { kind: 'rendezvous', who: [A, B], place }), z(B, 'reach', 0, 10 * MIN));
    expect([A, B, C].map((w) => purse(viewAs(meet, w)).coins)).toEqual([1500, 1500, 1000]);
    const potato = play(z(X, 'event', 0, 8 * MIN, { kind: 'potato', who: [A, B, C], place: null }), z(B, 'pass', 0, 9 * MIN, { to: C }), z(A, 'pass', 0, 10 * MIN, { to: B }), z(B, 'pass', 0, 11 * MIN, { to: A }), z(X, 'over', 0, 12 * MIN, { to: null }), z(X, 'over', 0, 20 * MIN, { to: null }));
    expect(potato.z!.events[0], 'not straight back, and not before time is up').toMatchObject({ holder: B, loser: B, over: true });
    expect(purse(viewAs(potato, B)).coins).toBe(600);
    const fight = play(z(X, 'event', 100, 90 * MIN, { kind: 'showdown', who: [A, B], place }), z(A, 'mark', 100, 95 * MIN, { value: 20 }), z(B, 'mark', 100, 95 * MIN, { value: 200 }), z(X, 'over', 100, 95 * MIN + 4000, { to: B }));
    expect(fight.z!.revealed).toEqual({ [B]: 97 * MIN + 4000 });
    expect(play(z(X, 'event', 0, 8 * MIN, { kind: 'race', who: [A, B], place }), caught(A, 9 * MIN)).z!.events[0].over, 'no race against someone who is out').toBe(true);
  });
  it('knows the time: sweeps, zones and events', () => {
    const g = play();
    expect([sweepNow(g, clockStart(g) - 1), sweepNow(g, 0), sweepNow(g, 11 * MIN)]).toEqual([-1, 0, 2]);
    expect([zoneNow(g, 14 * MIN), zoneNow(g, 16 * MIN)?.radiusM, zoneNow(g, 119 * MIN)?.radiusM]).toEqual([null, 2500, 500]);
    expect([zoneNext(g, 1 * MIN)!.shown, zoneNext(g, 6 * MIN)!.shown, zoneNext(g, 80 * MIN)]).toEqual([false, true, null]);
    expect([dueEvent(g, 1), dueEvent(g, 24 * MIN), dueEvent(g, 101 * MIN)]).toEqual([null, { n: 1, showdown: false }, { n: 101, showdown: true }]);
  });
  it('puts every circle inside the one before, ending somewhere with stops', () => {
    for (let i = 0; i < 15; i++) {
      const qs = makeZones(net.edge, [...net.stops, ...net.stations], inside, 0.2);
      expect(qs.map((q) => q.radiusM)).toEqual([...ZOMBIES.radiiM]);
      for (let k = 1; k < qs.length; k++) expect(distanceM(qs[k], qs[k - 1]) + qs[k].radiusM).toBeLessThanOrEqual(qs[k - 1].radiusM + 1);
      expect(inside(qs.at(-1)!)).toBe(true);
      expect(net.stops.filter((s) => distanceM(s, qs.at(-1)!) < 500).length).toBeGreaterThan(5);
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
      duties.tick(g, t, [{ id: A, at: pa }, { id: B, at: travel(start, 90, 500), secret: [1], fakes: true }], { chasers: [spot(X, travel(start, 0, 100))], runners: [spot(A, pa), spot(B, start), spot(C, start), spot(D, start)], inside, streets: net.stops, keeper: true });
      for (const s of sent.slice(before)) { expect(parseBody(s.body), JSON.stringify(s.body)).toBeTruthy(); log.push(msg(s.from, s.body)); }
      if (t === 6 * MIN) pa = far;
    }
    const kinds = (who: string, what: string) => sent.filter((s) => s.from === who && s.body.do === what);
    expect([kinds(A, 'ping').length, kinds(B, 'ping').length]).toEqual([2, 2]);
    expect(kinds(B, 'ping')[1].body.spots).toHaveLength(2);
    expect(kinds(A, 'bonus').map((s) => s.body.to)).toEqual([A]);
    expect(kinds(A, 'outside').map((s) => s.body.on)).toEqual([true]);
    expect(kinds(A, 'sap').length).toBeGreaterThanOrEqual(1);
    expect(kinds(A, 'event')).toHaveLength(1);
  });
  it('checks what other phones send, and advises on numbers', () => {
    expect(parseBody({ type: 'start', setup })).toMatchObject({ setup: { zombies: { pace: 1 } } });
    expect(parseBody({ type: 'start', setup: { ...setup, zombies: { pace: 0, zones } } })).toBeNull();
    expect(parseBody({ type: 'zombie', game: G, n: 1, at: 1, do: 'ping', spots: [{ lat: 900, lng: 0 }], near: null })).toBeNull();
    expect(parseBody({ type: 'zombie', game: G, n: 1, at: 1, do: 'nonsense' })).toBeNull();
    expect([zombieAdvice(5, 2), zombieAdvice(7, 3)]).toEqual([null, null]);
    expect(zombieAdvice(2, 1)).toMatch(/test/);
  });
});
