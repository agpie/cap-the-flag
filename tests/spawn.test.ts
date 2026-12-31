import { describe, expect, it } from 'vitest';
import { bearingDeg, distanceM, travel, type LatLng } from '../src/geo';
import { readFileSync } from 'node:fs';
import { Network } from '../src/transport';
import { FAR_PLACES, PLACES, placesFor, STARTS } from '../src/places';
import { SPREAD } from '../src/settings';
import { pickExits, pickFlags } from '../src/spawn';

/** Repeatable randomness, so a failure can be reproduced. */
function dice(seed: number) {
  return () => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
    return seed / 2 ** 32;
  };
}
const turn = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
const closest = (ps: readonly LatLng[]) =>
  Math.min(...ps.flatMap((p, i) => ps.slice(i + 1).map((q) => distanceM(p, q))));

describe('places', () => {
  it('are all in central London, with no repeats', () => {
    expect(new Set(PLACES.map((p) => p.name)).size).toBe(PLACES.length);
    for (const p of PLACES) {
      expect(p.lat, p.name).toBeGreaterThan(51.485);
      expect(p.lat, p.name).toBeLessThan(51.537);
      expect(p.lng, p.name).toBeGreaterThan(-0.18);
      expect(p.lng, p.name).toBeLessThan(-0.07);
    }
    expect(closest(PLACES)).toBeGreaterThan(90);
  });
});

describe('flags', () => {
  it('are spread out from every start', () => {
    for (const start of STARTS) {
      for (let seed = 0; seed < 100; seed++) {
        const flags = pickFlags(start, 'full', dice(seed));
        expect(flags).toHaveLength(3);
        expect(closest(flags)).toBeGreaterThan(SPREAD.full.flagGapM * 0.8);
        for (const f of flags) expect(distanceM(f, start)).toBeGreaterThan(SPREAD.full.flagFromStartM * 0.8);
      }
    }
  });
  it('vary from game to game', () => {
    const seen = new Set<string>();
    for (let s = 0; s < 200; s++) pickFlags(STARTS[4], 'full', dice(s)).forEach((f) => seen.add(f.name));
    expect(seen.size).toBeGreaterThan(40);
  });
  it('stay within a short walk in a test, anywhere in the world', () => {
    const home = { lat: -33.86, lng: 151.2 };
    for (let s = 0; s < 100; s++) {
      const flags = pickFlags(home, 'quick', dice(s));
      expect(flags.map((f) => f.name)).toEqual(['Test flag A', 'Test flag B', 'Test flag C']);
      for (const f of flags) expect(distanceM(f, home)).toBeLessThan(230);
    }
  });
});

describe('exits', () => {
  const games = <T,>(f: (runner: LatLng, chaser: LatLng, random: () => number) => T) =>
    Array.from({ length: 500 }, (_, seed) => {
      const random = dice(seed + 1);
      const runner = PLACES[Math.floor(random() * PLACES.length)];
      const chaser = travel(runner, random() * 360, 100 + random() * 2_500);
      return f(runner, chaser, random);
    });

  it('come in the right number, apart, and never beside the chasers', () => {
    games((r, c, random) => {
      const exits = pickExits(r, [c], [r], 'full', random);
      expect(exits).toHaveLength(2);
      expect(new Set(exits.map((e) => e.name)).size).toBe(2);
      expect(closest(exits)).toBeGreaterThan(900);
      for (const e of exits) expect(distanceM(e, r)).toBeGreaterThan(SPREAD.full.exitClearM);
      return 0;
    });
  });
  it('are beyond the chasers whenever the map has room', () => {
    // From the middle of the map, there is always somewhere beyond them.
    const middle = { lat: 51.5115, lng: -0.125 };
    for (let bearing = 0; bearing < 360; bearing += 15) {
      const chaser = travel(middle, bearing, 500);
      for (const e of pickExits(middle, [chaser], [], 'full', dice(bearing))) {
        expect(distanceM(middle, e)).toBeGreaterThan(distanceM(middle, chaser));
        expect(turn(bearingDeg(middle, e), bearing)).toBeLessThanOrEqual(90);
        expect(distanceM(chaser, e)).toBeGreaterThan(340);
      }
    }
    const share = games((r, c, random) => {
      const exits = pickExits(r, [c], [r], 'full', random);
      return exits.every((e) => distanceM(r, e) > distanceM(r, c) && turn(bearingDeg(r, e), bearingDeg(r, c)) <= 90) ? 1 : 0;
    }).reduce<number>((a, b) => a + b, 0) / 500;
    console.log(`exits beyond the chasers in ${Math.round(share * 100)}% of random games`);
    expect(share).toBeGreaterThan(0.5);
  });
  it('give two pairs three exits', () => {
    games((r, c, random) => {
      const exits = pickExits(r, [c, travel(r, random() * 360, 800)], [r], 'full', random);
      expect(exits).toHaveLength(3);
      return 0;
    });
  });
  it('still work when nobody knows where the chasers are', () => {
    expect(pickExits(PLACES[0], [null], [], 'full', dice(1))).toHaveLength(2);
    expect(pickExits(PLACES[0], [null, null], [], 'full', dice(1))).toHaveLength(3);
  });
  it('fit a test game', () => {
    const home = { lat: 53.48, lng: -2.24 };
    for (let s = 0; s < 200; s++) {
      const exits = pickExits(home, [travel(home, s * 7, 20 + s)], [], 'quick', dice(s));
      expect(exits).toHaveLength(2);
      for (const e of exits) expect(distanceM(home, e)).toBeLessThan(600);
    }
  });
});

describe('the bigger map', () => {
  const wide = new Network(JSON.parse(readFileSync('public/transport-2.json', 'utf8')));
  it('has every flag place inside its edge, and none twice', () => {
    const all = placesFor('wide');
    expect(all.filter((p) => !wide.insideZone(p)).map((p) => p.name)).toEqual([]);
    expect(new Set(all.map((p) => p.name)).size).toBe(all.length);
    all.forEach((p, i) => all.slice(i + 1).forEach((q) => expect(distanceM(p, q), `${p.name} and ${q.name}`).toBeGreaterThan(40)));
  });
  it('spreads flags and exits further apart', () => {
    let far = 0;
    for (let s = 0; s < 60; s++) {
      const random = dice(s), start = STARTS[s % STARTS.length];
      const flags = pickFlags(start, 'wide', random);
      for (const f of flags) expect(distanceM(f, start)).toBeGreaterThan(2_000);
      expect(distanceM(flags[0], flags[1])).toBeGreaterThan(2_000);
      if (flags.some((f) => FAR_PLACES.includes(f))) far++;
      const exits = pickExits(flags[2], [travel(flags[2], random() * 360, 1_500), travel(flags[2], random() * 360, 2_500)], flags, 'wide', random);
      expect(exits).toHaveLength(3);
    }
    expect(far).toBeGreaterThan(40);
  });
  it('has fares between the zones, and stops with letters', () => {
    const at = (name: string) => wide.stations.findIndex((s) => s.name === name);
    for (const name of ['Brixton', 'Stratford', 'Canary Wharf', 'Hammersmith', 'London Fields', 'Camden Town', 'Bank']) expect(at(name), name).toBeGreaterThanOrEqual(0);
    expect(new Set(wide.stations.map((s) => s.name)).size).toBe(wide.stations.length);
    const f = wide.faresFrom(at('Bank'))[at('Brixton')]!;
    expect(f.minutes).toBeGreaterThan(9);
    expect(f.minutes).toBeLessThan(35);
    expect(wide.stops.filter((s) => s.letter).length).toBeGreaterThan(1_500);
  });
});
