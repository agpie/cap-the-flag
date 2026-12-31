import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clockEnd, purse, replay, scoreOf, type Setup } from '../src/game';
import { distanceM, travel, type LatLng } from '../src/geo';
import type { Body, Fix, Message } from '../src/net/room';
import { PLACES, STARTS } from '../src/places';
import { LENGTHS, RULES, TRANSPORT } from '../src/settings';
import { Network, type TransportData } from '../src/transport';
import { TripSpotter, type SpotterState, type Trip } from '../src/trips';

const net = new Network(JSON.parse(readFileSync('public/transport.json', 'utf8')) as TransportData);
const data = JSON.parse(readFileSync('public/transport.json', 'utf8')) as TransportData;
const find = (name: string) => {
  const i = net.stations.findIndex((s) => s.name === name);
  if (i < 0) throw new Error(`no station called ${name}`);
  return i;
};
const at = (name: string) => net.stations[find(name)];
const fare = (a: string, b: string) => net.faresFrom(find(a))[find(b)]!;

describe('the transport data', () => {
  it('has every start, and puts every flag inside the map', () => {
    for (const s of STARTS) expect(net.nearestStation(s, 250), s.name).not.toBeNull();
    for (const p of PLACES) {
      expect(net.insideZone(p), p.name).toBe(true);
      expect(net.nearestStation(p, TRANSPORT.fareMapStationM), p.name).not.toBeNull();
    }
    expect(net.insideZone({ lat: 51.5416, lng: -0.0033 })).toBe(false); // Stratford
    expect(net.insideZone({ lat: 51.4613, lng: -0.1156 })).toBe(false); // Brixton
  });
  it('gives sensible prices', () => {
    for (const [a, b] of [['Holborn', 'Bank'], ["King's Cross St. Pancras", 'Victoria'], ['Waterloo', 'Oxford Circus']]) {
      const f = fare(a, b);
      expect(f.minutes, `${a} to ${b}`).toBeGreaterThan(2);
      expect(f.minutes, `${a} to ${b}`).toBeLessThan(16);
      expect(f.cost).toBeLessThanOrEqual(Math.ceil(f.minutes * RULES.fares.deepPerMin));
      expect(f.cost).toBeGreaterThanOrEqual(Math.floor(f.minutes * RULES.fares.subsurfacePerMin));
      expect(fare(b, a).cost).toBe(f.cost);
    }
    // One stop on the Circle and District lines, at the cheaper rate.
    const f = fare('Temple', 'Embankment');
    expect(f.cost).toBe(Math.round(f.minutes * RULES.fares.subsurfacePerMin));
  });
  it('can reach nearly every station from every start', () => {
    const lonely = net.faresFrom(find('Oxford Circus')).flatMap((f, i) => (f ? [] : [net.stations[i].name]));
    console.log('not reachable inside Zone 1:', lonely.join(', ') || 'none');
    expect(lonely.length).toBeLessThan(8);
  });
});

/** Fixes along a route at a steady speed. */
function walk(points: LatLng[], mps: number, from: number, every = 3): Fix[] {
  const out: Fix[] = [];
  let t = from;
  for (let i = 1; i < points.length; i++) {
    const d = distanceM(points[i - 1], points[i]);
    for (let m = 0; m < d; m += mps * every) {
      const k = m / d;
      out.push({ lat: points[i - 1].lat + (points[i].lat - points[i - 1].lat) * k, lng: points[i - 1].lng + (points[i].lng - points[i - 1].lng) * k, acc: 10, at: t });
      t += every * 1000;
    }
  }
  return out;
}
const stand = (p: LatLng, from: number, seconds: number) =>
  Array.from({ length: Math.floor(seconds / 3) }, (_, i) => ({ ...travel(p, i * 77, 4), acc: 10, at: from + i * 3000 }));
function spot(fixes: Fix[], reloadAt = -1): Trip[] {
  const trips = new Map<string, Trip>();
  let s = new TripSpotter(net, (t) => trips.set(t.id, t));
  fixes.forEach((f, i) => {
    if (i === reloadAt) s = new TripSpotter(net, (t) => trips.set(t.id, t), JSON.parse(JSON.stringify(s.state)) as SpotterState);
    s.feed(f);
  });
  return [...trips.values()];
}

describe('the journey behind a fare', () => {
  it('adds up, joins up, and never lists a line twice in a row', () => {
    const used = net.stations.flatMap((_, i) => (net.hasTrains(i) ? [i] : []));
    for (const top of [false, true]) for (const a of used) for (const b of used) {
      const f = net.faresFrom(a, top)[b];
      if (!f || a === b) continue;
      const legs = net.legs(a, b, top);
      const name = `${net.stations[a].name} to ${net.stations[b].name}`;
      expect(legs.reduce((n, l) => n + l.cost, 0), name).toBe(f.cost);
      expect([legs[0].from, legs.at(-1)!.to].join(' to ')).toBe(name);
      legs.slice(1).forEach((l, i) => { expect(l.from).toBe(legs[i].to); expect(l.line).not.toBe(legs[i].line); });
      expect(net.legsOf(name, f.cost).length, name).toBeGreaterThan(0);
    }
    expect(net.legsOf('Bank to Nowhere', 100)).toEqual([]);
    expect(net.legs(find('Bank'), find('Holborn')).map((l) => l.name)).toEqual(['Central']);
  });
});

describe('spotting trips', () => {
  it('charges for a Tube trip when GPS vanishes and returns', () => {
    const trips = spot([...stand(at('Holborn'), 0, 60), ...stand(travel(at('Bank'), 40, 120), 9 * 60_000, 60)]);
    expect(trips).toHaveLength(1);
    expect(trips[0]).toMatchObject({ mode: 'train', label: 'Holborn to Bank', cost: fare('Holborn', 'Bank').cost });
  });
  it('charges the same if GPS flickers on at a station along the way', () => {
    const parts = spot([...stand(at('Holborn'), 0, 60), ...stand(at("St. Paul's"), 5 * 60_000, 9), ...stand(at('Bank'), 7.5 * 60_000, 60)]);
    expect(parts.reduce((t, p) => t + p.cost, 0)).toBe(fare('Holborn', "St. Paul's").cost + fare("St. Paul's", 'Bank').cost);
  });
  it('does not charge for walking, waiting in a station, or losing signal on foot', () => {
    const [a, b] = [at('Covent Garden'), at('Holborn')];
    expect(spot(walk([a, b, at('Chancery Lane')], 1.5, 0))).toEqual([]);
    expect(spot([...stand(a, 0, 30), ...stand(a, 10 * 60_000, 30)])).toEqual([]);
    expect(spot([...stand(a, 0, 30), ...stand(b, 10 * 60_000, 30)])).toEqual([]);
  });
  it('notices a trip even if the phone kept repeating its last location underground', () => {
    const stuck = stand(at('Holborn'), 0, 5 * 60);
    const trips = spot([...stuck, ...stand(at('Bank'), 5 * 60_000 + 4_000, 60)]);
    expect(trips.map((t) => t.label)).toEqual(['Holborn to Bank']);
  });
  it('ignores a wild GPS reading', () => {
    const p = at('Holborn');
    expect(spot([...stand(p, 0, 60), { ...at('Bank'), acc: 400, at: 61_000 }, ...stand(p, 63_000, 60)])).toEqual([]);
  });

  const rides = data.buses.filter((b) => b.stops.length > 14 && !b.route.startsWith('N')).filter((_, i) => i % 9 === 0);
  const path = (b: { stops: number[] }, from: number, to: number) => b.stops.slice(from, to + 1).map((s) => net.stops[s]);
  it('counts stops on real bus routes', () => {
    let right = 0;
    for (const b of rides) {
      const p = path(b, 3, 9);
      const end = walk(p, 6, 0);
      const trips = spot([...end, ...walk([p.at(-1)!, travel(p.at(-1)!, 90, 300)], 1.4, end.at(-1)!.at + 3000)]).filter((t) => t.mode === 'bus');
      if (trips.length === 1 && Math.abs(trips[0].cost - 6 * RULES.fares.busPerStop) <= RULES.fares.busPerStop) right++;
    }
    console.log(`bus trips priced within one stop: ${right} of ${rides.length}`);
    expect(right / rides.length).toBeGreaterThan(0.85);
  });
  it('carries on counting after the page is reloaded mid-ride', () => {
    const fixes = walk(path(rides[0], 3, 9), 6, 0);
    const whole = spot(fixes);
    expect(spot(fixes, Math.floor(fixes.length / 2))).toEqual(whole);
  });
  it('is quick enough to run on every GPS reading', () => {
    const fixes = walk(path(rides[0], 0, 12), 6, 0);
    const started = performance.now();
    spot(fixes);
    expect((performance.now() - started) / fixes.length).toBeLessThan(25);
  });
});

describe('the fare map', () => {
  it('prices buses by the stop, from stops nearby', () => {
    const { fares } = net.busesFrom(STARTS[4], TRANSPORT.fareMapStopM, 14);
    expect(fares.length).toBeGreaterThan(50);
    for (const f of fares) expect(f.cost).toBe(f.stops * RULES.fares.busPerStop);
    expect(fares.every((f) => f.routes.every((r) => !/^N\d/.test(r)))).toBe(true);
  });
});

describe('coins', () => {
  const [R, A] = ['1', 'a'].map((c) => c.repeat(64));
  const setup: Setup = { mode: 'full', start: STARTS[0], startedAt: 1e6, ...LENGTHS.full, captureM: 40, runners: [R], teams: [[A]] };
  let n = 0;
  const msg = (from: string, t: number, body: Body): Message => ({ id: (++n).toString(16).padStart(64, '0'), from, at: t, body });
  const play = (...bodies: ((game: string) => Body & { at: number })[]) => {
    const s = msg(A, 1e6, { type: 'start', setup });
    return replay([s, ...bodies.map((b) => { const body = b(s.id); return msg(R, body.at, body); })]).game!;
  };
  const trip = (id: string, cost: number, t: number, undone = false) => (game: string) =>
    ({ type: 'trip' as const, game, trip: id, mode: 'bus' as const, label: id, cost, undone, at: 1e6 + t, sent: 1e6 + t });
  const earn = (amount: number, t: number) => (game: string) => ({ type: 'earn' as const, game, label: 'x', amount, at: 1e6 + t });
  const stray = (t: number) => (game: string) => ({ type: 'stray' as const, game, at: 1e6 + t });

  it('start at 1,000 and pay for trips once each', () => {
    expect(purse(play())).toEqual({ coins: 1000, overspent: 0 });
    // A bus fare grows as the ride goes on, and is not charged twice.
    expect(purse(play(trip('a', 35, 1), trip('a', 70, 2), trip('a', 105, 3), trip('b', 200, 4))).coins).toBe(695);
  });
  it('count every coin overspent, even once it is paid back', () => {
    const g = play(trip('a', 1100, 1), earn(500, 2), trip('b', 600, 3));
    expect(purse(g)).toEqual({ coins: -200, overspent: 300 });
    expect(scoreOf(g, clockEnd(g) + 1)).toBe(120 * 60_000 - 300 * 10_000);
  });
  it('never take the score below zero', () => {
    const g = play(trip('a', 5000, 1));
    expect(scoreOf(g, clockEnd(g) + 1)).toBe(0);
  });
  it('forgive a trip marked as wrong, including its penalty', () => {
    expect(purse(play(trip('a', 1500, 1), trip('a', 1500, 2000, true)))).toEqual({ coins: 1000, overspent: 0 });
  });
  it('believe the newest version of a trip, whatever order it arrives in', () => {
    const s = msg(A, 1e6, { type: 'start', setup });
    const [paid, wrong] = [trip('a', 400, 10)(s.id), trip('a', 400, 90, true)(s.id)].map((b) => msg(R, 1e6, b));
    expect(purse(replay([s, wrong, paid]).game!).coins).toBe(1000);
    expect(purse(replay([paid, s, wrong]).game!).coins).toBe(1000);
  });
  it('are lost by leaving the map, but debts are not', () => {
    expect(purse(play(trip('a', 300, 1), stray(2), earn(100, 3))).coins).toBe(100);
    expect(purse(play(trip('a', 1300, 1), stray(2))).coins).toBe(-300);
  });
});

describe('the highest rate', () => {
  it('charges the deep rate on every line, and names the lines at a station', () => {
    const net = new Network(JSON.parse(readFileSync('public/transport.json', 'utf8')));
    const [normal, top] = [net.faresFrom(0), net.faresFrom(0, true)];
    normal.forEach((f, i) => { if (f && top[i]) { expect(top[i]!.cost).toBeGreaterThanOrEqual(f.cost); expect(top[i]!.cost).toBe(Math.round(top[i]!.minutes * RULES.fares.deepPerMin)); } });
    expect(net.linesAt('Nowhere')).toEqual([]);
  });
});
