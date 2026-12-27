import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TOPICS } from '../src/challenges/facts';
import {
  answerHigher, answerPuzzle, arrived, bank, callIt, canDouble, circleAt, claimMidpoint, create, draw, equidistant, finishLoop, KINDS,
  placeLandmark, pointAt, tick, type Kind, type Of, type World,
} from '../src/challenges/logic';
import { makePuzzle, sameAnswer } from '../src/challenges/puzzles';
import { bearingDeg, distanceM, travel, type LatLng } from '../src/geo';
import { PLACES, STARTS } from '../src/places';
import { CHALLENGES as C, RULES } from '../src/settings';
import { Network } from '../src/transport';

const net = new Network(JSON.parse(readFileSync('public/transport.json', 'utf8')));
let seed = 1;
const random = () => { seed = (seed * 1_664_525 + 1_013_904_223) >>> 0; return seed / 2 ** 32; };
const world = (at: LatLng, now = 0): World => ({ now, at: { lat: at.lat, lng: at.lng }, landmarks: PLACES, stations: net.stations, streets: [...net.stops, ...net.stations], hasCompass: true, random });
const make = <K extends Kind>(kind: K, w: World, hard = false) => create(kind, w, hard) as Of<K> | null;
/** Walks from one place to another at a normal pace, one tick a second. */
function walkTo(c: Parameters<typeof tick>[0], from: LatLng, to: LatLng, now: number, mps = 1.4) {
  const far = distanceM(from, to), heading = bearingDeg(from, to);
  for (let m = 0; m <= far; m += mps) {
    now += 1000;
    const o = tick(c, world(travel(from, heading, m), now));
    if (o) return { o, now };
  }
  return { o: tick(c, world(to, now)), now };
}

describe('setting up', () => {
  it('works from every start and flag for almost every kind', () => {
    const missing: Record<string, number> = {};
    for (const p of [...STARTS, ...PLACES]) for (const k of KINDS) {
      const c = create(k, world(p));
      if (!c) missing[k] = (missing[k] ?? 0) + 1;
    }
    console.log('could not be set up, out of 71 places:', missing);
    expect(Object.keys(missing).every((k) => k === 'midpoint')).toBe(true);
    expect(missing.midpoint ?? 0).toBeLessThan(5);
  });
  it('sends people to real streets at the right distance', () => {
    for (const p of PLACES) {
      const w = make('warmer', world(p))!;
      expect(distanceM(p, w.target)).toBeGreaterThanOrEqual(C.warmer.nearM * 0.7);
      expect(distanceM(p, w.target)).toBeLessThanOrEqual(C.warmer.farM * 1.35);
      expect([...net.stops, ...net.stations].some((s) => distanceM(s, w.target) < 1)).toBe(true);
    }
  });
  it('still works outside London, apart from those that need landmarks', () => {
    const away = { ...world({ lat: 53.48, lng: -2.24 }), landmarks: [], stations: [], streets: [] };
    const can = KINDS.filter((k) => create(k, away));
    expect(can.sort()).toEqual(['callShot', 'circle', 'higher', 'loop', 'mines', 'warmer', 'zone']);
  });
  it('needs a location, and goes through every kind before repeating', () => {
    expect(draw([], { ...world(STARTS[0]), at: null })).toBeNull();
    let deck: Kind[] = [];
    const seen: Kind[] = [];
    for (let i = 0; i < 10; i++) { const d = draw(deck, world(STARTS[4]))!; deck = d.deck; seen.push(d.challenge.kind); }
    expect(new Set(seen).size).toBe(10);
  });
  it('survives being saved and reloaded', () => {
    for (const k of KINDS) { const c = create(k, world(STARTS[4])); expect(JSON.parse(JSON.stringify(c))).toEqual(c); }
  });
});

describe('winning and losing', () => {
  const here = STARTS[4];
  it('warmer, colder: found, or out of time', () => {
    const c = make('warmer', world(here))!;
    const straight = walkTo(c, here, c.target, 0);
    expect(straight.o).toBe('won');
    expect(straight.now).toBeLessThan(C.warmer.limitMs * 0.75); // time to spare for wrong turns
    expect(tick(make('warmer', world(here))!, world(here, C.warmer.limitMs + 1))).toBe('lost');
  });
  it('perfect loop: judged on distance, at the start', () => {
    const loop = (side: number) => {
      const c = make('loop', world(here))!;
      let at: LatLng = here, now = 0;
      for (const h of [0, 90, 180, 270]) { const to = travel(at, h, side); now = walkTo(c, at, to, now).now; at = to; }
      return finishLoop(c, world(at, now));
    };
    expect(loop(150)).toBe('won');
    expect(loop(90)).toBe('lost');
    expect(loop(230)).toBe('lost');
    const c = make('loop', world(here))!;
    expect(finishLoop(c, world(here, 5_000))).toBeNull(); // hasn't left yet
    walkTo(c, here, travel(here, 0, 300), 0);
    expect(finishLoop(c, world(travel(here, 0, 300)))).toBeNull(); // not back yet
  });
  it('minefield: a mine loses, the far side wins', () => {
    const c = make('mines', world(here))!;
    expect(c.mines).toHaveLength(C.mines.mines);
    tick(c, world(travel(c.mines[0], 0, 40)));
    expect(c.near).toBeGreaterThan(0);
    expect(tick(c, world(travel(c.mines[0], 0, 10)))).toBe('lost');
    expect(tick(c, world(c.target))).toBe('won');
  });
  it('shrinking circle: follow it to win, with time to get back in', () => {
    const c = make('circle', world(here))!;
    for (let t = 0; t <= C.circle.limitMs; t += 1000) expect(tick(c, world(circleAt(c, t).centre, t))).toBeNull();
    expect(tick(c, world(here, C.circle.limitMs + 1000))).toBe('won');
    expect(circleAt(c, C.circle.limitMs).radius).toBe(C.circle.endM);
    const d = make('circle', world(here))!;
    const out = travel(here, 0, 300);
    expect(tick(d, world(out, 1_000))).toBeNull();
    expect(tick(d, { ...world(out, 9_000), at: null })).toBeNull(); // lost GPS doesn't lose
    expect(tick(d, world(here, 10_000))).toBeNull();
    expect(d.outSince).toBeNull();
    tick(d, world(out, 20_000));
    expect(tick(d, world(out, 33_000))).toBe('lost');
  });
  it('midpoint: the answer really is the same distance from all three', () => {
    const c = make('midpoint', world(here))!;
    const d = c.places.map((p) => distanceM(p, c.middle));
    expect(Math.max(...d) - Math.min(...d)).toBeLessThan(3);
    expect(claimMidpoint(c, world(travel(c.middle, 50, 30)))).toBe('won');
    expect(claimMidpoint(c, world(travel(c.middle, 50, 60)))).toBe('lost');
    expect(equidistant(here, here, here)).toBeNull();
  });
  it('call your shot: within ten seconds, and only once there', () => {
    const go = (tookMs: number) => {
      const c = make('callShot', world(here))!;
      callIt(c, 480_000, 1_000);
      expect(arrived(c, world(here, 5_000))).toBeNull();
      return arrived(c, world(c.target, 1_000 + tookMs));
    };
    expect(go(480_000)).toBe('won');
    expect(go(489_000)).toBe('won');
    expect(go(469_000)).toBe('lost');
  });
  it('true bearing and blank map: judged on the average miss', () => {
    const b = (off: number) => { const c = make('bearing', world(here))!; let o = null; for (const p of c.places) o = pointAt(c, (bearingDeg(here, p) + off + 360) % 360); return o; };
    expect(b(14)).toBe('won');
    expect(b(-16)).toBe('lost');
    const m = (off: number) => { const c = make('blankMap', world(here))!; let o = null; for (const p of c.places) o = placeLandmark(c, travel(p, 80, off)); return o; };
    expect(m(290)).toBe('won');
    expect(m(310)).toBe('lost');
  });
  it('hold the zone: banks what was solved, if it is enough', () => {
    const run = (solve: number) => {
      const c = make('zone', world(here))!;
      for (let i = 0; i < solve; i++) expect(answerPuzzle(c, c.puzzle.answer, world(here, i * 1000))).toBe(true);
      return { o: tick(c, world(travel(here, 0, 200), 60_000)), c };
    };
    expect(run(1).o).toBe('lost');
    expect(run(4).o).toBe('won');
    expect(run(4).c.reward).toBe(400);
    const c = make('zone', world(here))!;
    expect(answerPuzzle(c, 'nonsense', world(here, 1_000))).toBe(false);
    expect(answerPuzzle(c, c.puzzle.answer, world(here, 2_000))).toBe(false); // still locked
    expect(answerPuzzle(c, c.puzzle.answer, world(here, 10_000))).toBe(true);
  });
  it('higher or lower: pays per answer up to the maximum, and one slip loses it', () => {
    for (let game = 0; game < 200; game++) {
      const c = make('higher', world(here))!;
      const { facts, gap } = TOPICS[c.topic];
      let o = null;
      for (let i = 0; !o; i++) {
        expect(c.a).not.toBe(c.b);
        expect(Math.abs(facts[c.a].value - facts[c.b].value)).toBeGreaterThanOrEqual(gap);
        o = answerHigher(c, facts[c.b].value > facts[c.a].value, world(here, i * 1000));
      }
      expect(o).toBe('won');
      expect(c.reward).toBe(1000);
    }
    const c = make('higher', world(here))!;
    const { facts } = TOPICS[c.topic];
    expect(bank(c)).toBe('lost');
    expect(answerHigher(c, facts[c.b].value < facts[c.a].value, world(here))).toBe('lost');
    expect(tick(make('higher', world(here))!, world(here, C.higher.answerMs + 1))).toBe('lost');
  });
  it('never pays more than the maximum, even doubled', () => {
    for (const k of KINDS) {
      const c = create(k, world(here))!;
      if (canDouble(c)) expect(c.reward * 2).toBeLessThanOrEqual(RULES.challenge.maxReward);
      expect(canDouble(create(k, world(here), true, 1000)!)).toBe(false);
    }
  });
});

describe('puzzles', () => {
  it('have sensible answers at every level', () => {
    for (let level = 1; level <= 10; level++) for (let i = 0; i < 400; i++) {
      const p = makePuzzle(random, level);
      expect(p.answer, p.question).toMatch(/^(\d+|[A-Z]|\d{1,2}:\d\d)$/);
      const sum = /^(\d+) × (\d+) ([−+]) (\d+)$/.exec(p.question);
      if (sum) expect(Number(p.answer)).toBe(Number(sum[1]) * Number(sum[2]) + (sum[3] === '+' ? 1 : -1) * Number(sum[4]));
    }
  });
  it('accept answers typed in different ways', () => {
    expect(sameAnswer(' 007 ', '7')).toBe(true);
    expect(sameAnswer('3.05', '3:05')).toBe(true);
    expect(sameAnswer('b', 'B')).toBe(true);
    expect(sameAnswer('31', '13')).toBe(false);
  });
});
