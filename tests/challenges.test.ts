import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bearingDeg, distanceM, travel, type LatLng } from '../src/geo';
import type { Marks, Outcome, Run, Screen, World } from '../src/kit/challenge';
import { CHALLENGES, CURSED, draw, runOf, settle, start, tick, type Live } from '../src/kit/challenge-engine';
import { PLACES, STARTS } from '../src/places';
import { Network } from '../src/transport';

/* eslint-disable @typescript-eslint/no-explicit-any */
const net = new Network(JSON.parse(readFileSync('public/transport.json', 'utf8')));
let seed = 1;
const random = () => { seed = (seed * 1_664_525 + 1_013_904_223) >>> 0; return seed / 2 ** 32; };
const world = (at: LatLng, now = 0): World => ({ now, at: { lat: at.lat, lng: at.lng }, landmarks: PLACES, stations: net.stations, streets: [...net.stops, ...net.stations], hasCompass: true, random, linesAt: (n) => net.linesAt(n),
  chasers: [{ ...travel(at, 90, 1_500), at: now }], mode: 'foot', trains: [], canRide: true, noMap: false });
const ids = [...CHALLENGES.keys()];
/** Somewhere every challenge can be played. Some need a landmark or a quiet street within reach. */
const here = [...STARTS, ...PLACES].find((p) => ids.every((id) => start(id, world(p)))) ?? STARTS[4];

/** Draws a challenge's screen without a real page, and returns every button. */
function show(live: Live, w: World) {
  const presses: { label: string; press: () => unknown }[] = [];
  const words: string[] = [];
  const say = (t: string | (() => string)) => { words.push(typeof t === 'string' ? t : t()); };
  const screen: Screen = {
    text: say, big: say,
    buttons: (...b) => { presses.push(...b); },
    answer: ({ submit, locked }) => { locked?.(); presses.push({ label: 'Answer', press: () => submit('?') }); },
    duration: ({ label, submit }) => { presses.push({ label, press: () => submit(300_000) }); },
    compass: () => () => 90,
    pickOnMap: ({ label, pick }) => { presses.push({ label, press: () => pick(here) }); },
  };
  CHALLENGES.get(live.id)!.screen(screen, runOf(live, () => w));
  return { presses, words };
}
const marks: Marks = { place: (p) => expect(p.name && Number.isFinite(p.lat + p.lng)).toBeTruthy(), circle: (c, r) => expect(Number.isFinite(c.lat + c.lng + r)).toBe(true) };

// ---------- Every file in the folder, whatever is in it ----------

describe.each(ids)('src/challenges/%s.ts', (id) => {
  const file = CHALLENGES.get(id)!;
  it('has everything it needs', () => {
    expect(file, 'the file must have "export default challenge({ ... })"').toBeTruthy();
    expect(file.title).toBeTruthy();
    expect(file.rules.length).toBeGreaterThan(20);
    expect([file.reward, file.upTo].filter((n) => n !== undefined), 'set either reward or upTo, not both').toHaveLength(1);
    const most = file.reward ?? file.upTo!;
    expect(most).toBeGreaterThan(0);
    expect([...CHALLENGES.values()].filter((f) => f.title === file.title), 'two challenges have the same title').toHaveLength(1);
  });
  it('can be played from almost anywhere, saved and drawn', () => {
    const spots = [...STARTS, ...PLACES];
    let failed = 0;
    for (const spot of spots) {
      const live = start(id, world(spot));
      if (!live) { failed++; continue; }
      const back = JSON.parse(JSON.stringify(live)) as Live;
      expect(back, 'state must be plain data').toEqual(live);
      const w = world(spot, 1_000);
      tick(back, w);
      const { presses, words } = show(back, w);
      expect(presses.length + words.length, 'the screen is empty').toBeGreaterThan(0);
      file.map?.(marks, runOf(back, () => w));
      if (typeof file.hides === 'function') file.hides(runOf(back, () => w));
      for (const won of [true, false]) expect(typeof (file.story?.(runOf(back, () => w), won) ?? '')).toBe('string');
    }
    if (failed) console.log(`${id} can't be set up in ${failed} of ${spots.length} places`);
    expect(failed / spots.length, 'too many places where it can’t be set up').toBeLessThan(0.75);
  });
  it('copes without a location, and with every button', () => {
    const live = start(id, world(here))!;
    const lost = { ...world(here, 2_000), at: null };
    tick(live, lost);
    for (const { press } of show(live, lost).presses) press();
  });
  it('ends by itself if it has a time limit', () => {
    if (file.limitMs === undefined) return;
    expect(tick(start(id, world(here))!, world(here, file.limitMs + 1))).not.toBeNull();
  });
});

describe('the deck', () => {
  it('goes through every challenge before repeating, and ignores ones that have gone', () => {
    let deck = ['deleted-last-week'];
    const seen: string[] = [];
    for (let i = 0; i < ids.length; i++) { const d = draw(deck, world(here))!; deck = d.deck; seen.push(d.live!.id); }
    expect([...seen].sort()).toEqual([...ids].sort());
    expect(start('deleted-last-week', world(here))).toBeNull();
  });
  it('needs a location', () => expect(draw([], { ...world(here), at: null })).toBeNull());
  it('offers each handicap, and nothing that needs a map when there is none', () => {
    let deck: string[] = [];
    const seen: string[] = [];
    const cursed = ['one', 'two'];
    for (let i = 0; i < ids.length + 2; i++) { const d = draw(deck, world(here), cursed)!; deck = d.deck; seen.push(d.cursed ?? d.live!.id); }
    expect([...seen].sort()).toEqual([...ids, ...cursed].sort());
    expect(draw([`${CURSED}gone`], world(here), [])!.cursed).toBeNull();
    const dark = { ...world(here), noMap: true };
    for (const id of ids) if (CHALLENGES.get(id)!.map || CHALLENGES.get(id)!.needsMap) expect(start(id, dark)).toBeNull();
  });
  it('doubles the coins when a card says so', () => {
    const live = start(ids[0], world(here))!;
    live.reward = 500; live.double = 'a-card';
    settle(live, 'won');
    expect(live.reward).toBe(1000);
    settle(live, { won: 700 });
    expect(live.reward).toBe(1400);
  });
});

// ---------- The challenges we have now. Each is skipped if its file has gone. ----------

const modules = import.meta.glob<any>('../src/challenges/*.ts', { eager: true });
/** Tests one challenge, given its file and a way to start it. */
function about(id: string, title: string, test: (file: any, make: (over?: Partial<World>) => { live: Live; s: any; run: (at: LatLng | null, now: number, more?: Partial<World>) => Run<any>; tick: (at: LatLng | null, now: number, more?: Partial<World>) => Outcome }) => void) {
  it.skipIf(!CHALLENGES.has(id))(`${id}: ${title}`, () => {
    test(modules[`../src/challenges/${id}.ts`], (over = {}) => {
      const live = start(id, { ...world(here), ...over })!;
      const at = (p: LatLng | null, now: number) => ({ ...world(p ?? here, now), at: p });
      return { live, s: live.state, run: (p, now, more) => runOf(live, () => ({ ...at(p, now), ...more })), tick: (p, now, more) => tick(live, { ...at(p, now), ...more }) };
    });
  });
}
/** Walks somewhere at a normal pace, with one tick a second. */
function walk(game: { tick: (at: LatLng, now: number) => Outcome }, from: LatLng, to: LatLng, now: number) {
  const far = distanceM(from, to), heading = bearingDeg(from, to);
  for (let m = 0; m <= far; m += 1.4) {
    now += 1000;
    const o = game.tick(travel(from, heading, m), now);
    if (o) return { o, now };
  }
  return { o: game.tick(to, now), now };
}

describe('winning and losing', () => {
  about('warmer-colder', 'found with time to spare', (_, make) => {
    const g = make();
    const end = walk(g, here, g.s.target, 0);
    expect(end.o).toBe('won');
    expect(end.now).toBeLessThan(9 * 60_000 * 0.75);
  });
  about('perfect-loop', 'judged on distance, back at the start', (file, make) => {
    const loop = (side: number) => {
      const g = make();
      let at: LatLng = here, now = 0;
      for (const h of [0, 90, 180, 270]) { const to = travel(at, h, side); now = walk(g, at, to, now).now; at = to; }
      return file.finish(g.run(at, now));
    };
    expect(loop(150)).toBe('won');
    expect(loop(90)).toBe('lost');
    expect(loop(230)).toBe('lost');
    const g = make();
    expect(file.finish(g.run(here, 5_000))).toHaveProperty('say');
    walk(g, here, travel(here, 0, 300), 0);
    expect(file.finish(g.run(travel(here, 0, 300), 300_000))).toHaveProperty('say');
  });
  about('minefield', 'a mine loses, the far side wins', (_, make) => {
    const g = make();
    expect(g.s.mines).toHaveLength(9);
    g.tick(travel(g.s.mines[0], 0, 40), 1);
    expect(g.s.near).toBeGreaterThan(0);
    expect(g.tick(travel(g.s.mines[0], 0, 10), 2)).toBe('lost');
    expect(g.tick(g.s.target, 3)).toBe('won');
  });
  about('midpoint', 'the answer is the same distance from all three', (file, make) => {
    const g = make();
    const d = g.s.places.map((p: LatLng) => distanceM(p, g.s.middle));
    expect(Math.max(...d) - Math.min(...d)).toBeLessThan(3);
    expect(file.claim(g.run(travel(g.s.middle, 50, 30), 1))).toBe('won');
    expect(file.claim(g.run(travel(g.s.middle, 50, 60), 1))).toBe('lost');
    expect(file.equidistant(here, here, here)).toBeNull();
  });
  about('call-your-shot', 'within ten seconds, and only once there', (file, make) => {
    const go = (tookMs: number) => {
      const g = make();
      expect(file.setOff(g.run(here, 0), 30_000)).toHaveProperty('say');
      file.setOff(g.run(here, 1_000), 480_000);
      expect(file.arrive(g.run(here, 5_000))).toHaveProperty('say');
      return file.arrive(g.run(g.s.target, 1_000 + tookMs));
    };
    expect([go(480_000), go(489_000), go(469_000)]).toEqual(['won', 'won', 'lost']);
  });
  about('blank-map', 'judged on the average miss', (file, make) => {
    const go = (off: number) => { const g = make(); return g.s.places.map((p: LatLng) => file.place(g.run(here, 1), travel(p, 80, off))).at(-1); };
    expect([go(290), go(310)]).toEqual(['won', 'lost']);
  });
  about('hold-the-zone', 'banks what was solved, if it is enough', (file, make) => {
    const solve = (n: number) => {
      const g = make();
      let last: Outcome = null;
      for (let i = 0; i < n; i++) last = file.answer(g.run(here, i * 1000), g.s.puzzle.answer);
      return last ?? g.tick(travel(here, 0, 200), 60_000);
    };
    expect([solve(1), solve(4), solve(10)]).toEqual(['lost', { won: 400 }, { won: 1000 }]);
    const g = make();
    for (const [typed, now, solved] of [['nonsense', 1_000, 0], [null, 2_000, 0], [null, 10_000, 1]] as const) {
      file.answer(g.run(here, now), typed ?? g.s.puzzle.answer);
      expect(g.s.solved).toBe(solved);
    }
  });
  about('hold-the-zone', 'puzzles have sensible answers', (file) => {
    for (let level = 1; level <= 10; level++) for (let i = 0; i < 400; i++) {
      const p = file.makePuzzle(random, level);
      expect(p.answer, p.question).toMatch(/^(\d+|[A-Z]|\d{1,2}:\d\d)$/);
      const sum = /^(\d+) × (\d+) ([−+]) (\d+)$/.exec(p.question);
      if (sum) expect(Number(p.answer)).toBe(Number(sum[1]) * Number(sum[2]) + (sum[3] === '+' ? 1 : -1) * Number(sum[4]));
    }
    expect([file.sameAnswer(' 007 ', '7'), file.sameAnswer('3.05', '3:05'), file.sameAnswer('b', 'B'), file.sameAnswer('31', '13')]).toEqual([true, true, true, false]);
  });
  about('hold-your-ground', 'stay in for 8 minutes, with time to get back', (_, make) => {
    const g = make(), edge = travel(here, 0, 190), out = travel(here, 0, 230);
    for (let t = 0; t <= 480_000; t += 1000) expect(g.tick(edge, t)).toBeNull();
    expect(g.tick(edge, 481_000)).toBe('won');
    const d = make();
    d.tick(out, 1_000);
    expect(d.tick(null, 60_000)).toBeNull();
    d.tick(here, 61_000);
    expect(d.s.outSince).toBeNull();
    d.tick(out, 70_000);
    expect(d.tick(out, 86_000)).toBe('lost');
  });
  about('hideout', 'needs the chase to have started, and staying inside', (_, make) => {
    for (let i = 0; i < 50; i++) expect(distanceM(make().s.centre, here)).toBeLessThan(200);
    expect(start('hideout', { ...world(here), chasers: [] })).toBeNull();
    const g = make();
    expect(g.tick(g.s.centre, 601_000)).toBe('won');
    const d = make(), out = travel(d.s.centre, 0, 340);
    d.tick(out, 1_000);
    expect(d.tick(out, 17_000)).toBe('lost');
  });
  about('locate-the-chasers', 'three guesses, within 500 m', (file, make) => {
    const there = travel(here, 90, 1_500);
    const g = make();
    expect(file.guess(g.run(here, 1), travel(there, 0, 600))).toBeNull();
    expect(file.guess(g.run(here, 1), travel(there, 0, 450))).toBe('won');
    const d = make();
    expect([1, 2, 3].map(() => file.guess(d.run(here, 1), here))).toEqual([null, null, 'lost']);
    expect(d.s.closest).toBeCloseTo(1_500, -1);
    expect(start('locate-the-chasers', { ...world(here, 500_000), chasers: [{ ...here, at: 0 }] })).toBeNull();
  });
  about('next-move', 'judged 3 minutes later, and waits for chasers underground', (file, make) => {
    const at = (m: number, now: number) => ({ chasers: [{ ...travel(here, 90, m), at: now }] });
    const play = (guess: number, real: number) => { const g = make(); file.predict(g.run(here, 0), guess); expect(g.tick(here, 179_000, at(real, 179_000))).toBeNull(); return g.tick(here, 181_000, at(real, 181_000)); };
    expect([play(1000, 1100), play(1000, 1300), play(5000, 5900), play(5000, 6500)]).toEqual(['won', 'lost', 'won', 'lost']);
    const g = make();
    expect(file.predict(g.run(here, 0), NaN)).toHaveProperty('say');
    file.predict(g.run(here, 0), 1000);
    expect(g.tick(here, 181_000, at(1000, 60_000))).toBeNull();
    expect(g.tick(here, 240_000, at(1000, 239_000))).toBe('won');
  });
  about('dead-reckoning', 'one try, within 60 m', (file, make) => {
    const g = make();
    expect(distanceM(here, g.s.target)).toBeGreaterThan(290);
    expect(distanceM(travel(here, g.s.bearing, g.s.metres), g.s.target)).toBeLessThan(10);
    expect(file.claim(g.run(null, 1))).toHaveProperty('say');
    expect(file.claim(g.run(travel(g.s.target, 0, 55), 1))).toBe('won');
    expect(file.claim(g.run(travel(g.s.target, 0, 65), 1))).toBe('lost');
  });
  about('lost', 'reaching the landmark wins, with time to spare', (_, make) => {
    const g = make();
    const end = walk(g, here, g.s.target, 0);
    expect(end.o).toBe('won');
    expect(end.now).toBeLessThan(14 * 60_000 * 0.75);
  });
  about('no-mans-land', 'far from every station', (_, make) => {
    const g = make();
    expect(g.tick(here, 1_000)).toBeNull();
    const far = net.stops.find((s) => net.stations.every((t) => distanceM(s, t) >= 401))!;
    expect(g.tick(far, 2_000)).toBe('won');
  });
  about('all-aboard', 'counts from going underground', (_, make) => {
    const play = (downAt: number, upAt: number, trained: boolean) => {
      const g = make();
      for (let t = 0; t < 40 * 60_000; t += 1000) {
        const under = t >= downAt && t < upAt;
        const o = g.tick(under ? null : here, t, trained && t >= upAt ? { trains: [{ at: upAt }] } : {});
        if (o) return [o, t >= upAt];
      }
      return ['nothing', false];
    };
    expect(play(400_000, 1_200_000, true)).toEqual(['won', true]);
    expect(play(400_000, 1_200_000, false)).toEqual(['lost', true]); // went in, but never travelled
    expect(play(530_000, 1_200_000, true)).toEqual(['lost', false]); // went in too late
    const g = make();
    expect(g.tick(here, 300_000, { mode: 'train' })).toBe('won');
    expect(start('all-aboard', { ...world(here), canRide: false })).toBeNull();
  });
});
