import { describe, expect, it } from 'vitest';
import { clockStart, closeness, endOf, headStart, pairUp, phaseOf, purse, replay, scoreOf, steadyPosition, stepMeter, teamAdvice, type Setup } from '../src/game';
import { travel } from '../src/geo';
import { parseBody, type Body, type Message } from '../src/net/room';
import { STARTS } from '../src/places';
import { balance, LENGTHS, RULES } from '../src/settings';

const id = (c: string) => c.repeat(64);
const [R, A, B, C, D] = ['1', 'a', 'b', 'c', 'd'].map(id);
const T0 = 1_000_000;
const MIN = 60_000;
const setup: Setup = {
  mode: 'full', start: STARTS[0], startedAt: T0, ...LENGTHS.full, captureM: RULES.captureDistanceM, runners: [R], teams: [[A, B]],
};
let n = 0;
const msg = (from: string, at: number, body: Body): Message => ({ id: (++n).toString(16).padStart(64, '0'), from, at, body });
const start = (s = setup, from = A) => msg(from, s.startedAt, { type: 'start', setup: s });

describe('a game', () => {
  it('runs through head start, chase and survival', () => {
    const { game } = replay([start()]);
    expect(phaseOf(null, T0)).toBe('lobby');
    expect(phaseOf(game, T0 + 10 * MIN - 1)).toBe('head');
    expect(phaseOf(game, T0 + 10 * MIN)).toBe('run');
    expect(phaseOf(game, T0 + 130 * MIN - 1)).toBe('run');
    expect(endOf(game!, T0 + 130 * MIN)?.how).toBe('survived');
    expect(scoreOf(game!, T0 + 500 * MIN)).toBe(120 * MIN);
  });
  it('gives everyone time to read before the head start', () => {
    const { game } = replay([start({ ...setup, introMs: 15_000 })]);
    expect([headStart(game!), clockStart(game!)]).toEqual([T0 + 15_000, T0 + 10 * MIN + 15_000]);
    expect(phaseOf(game, T0 + 10 * MIN)).toBe('head');
    expect(scoreOf(game!, T0 + 500 * MIN)).toBe(120 * MIN);
    const sent = parseBody({ type: 'start', setup: { ...setup, introMs: 15_000 } });
    expect(sent).toMatchObject({ setup: { introMs: 15_000 } });
    expect(parseBody({ type: 'start', setup: { ...setup, introMs: -1 } })).toBeNull();
  });
  it('scores the time survived when caught', () => {
    const s = start();
    const { game } = replay([s, msg(R, T0 + 80 * MIN, { type: 'caught', game: s.id, how: 'meter', at: T0 + 80 * MIN })]);
    expect(phaseOf(game, T0 + 80 * MIN)).toBe('over');
    expect(scoreOf(game!, T0 + 999 * MIN)).toBe(70 * MIN);
  });
  it('scores zero for a catch in the head start', () => {
    const s = start();
    const { game } = replay([s, msg(R, T0 + MIN, { type: 'caught', game: s.id, how: 'touch', at: T0 + MIN })]);
    expect(scoreOf(game!, T0 + MIN)).toBe(0);
  });
  it('only believes a catch from the runner, in time, for this game', () => {
    const s = start();
    const at = T0 + 20 * MIN;
    const { game } = replay([
      s,
      msg(A, at, { type: 'caught', game: s.id, how: 'touch', at }),
      msg(R, at, { type: 'caught', game: id('9'), how: 'touch', at }),
      msg(R, T0 + 200 * MIN, { type: 'caught', game: s.id, how: 'touch', at: T0 + 200 * MIN }),
    ]);
    expect(game!.end).toBeNull();
  });
  it('gives every phone the same answer whatever order messages arrive in', () => {
    const s = start();
    const all = [
      msg(A, T0 - 5, { type: 'join', name: 'A', role: 'chaser', phone: '' }), s,
      msg(R, T0 + 30 * MIN, { type: 'caught', game: s.id, how: 'touch', at: T0 + 30 * MIN }),
      start({ ...setup, startedAt: T0 + 5 }, B),
    ];
    expect(replay([...all].reverse())).toEqual(replay(all));
    expect(replay(all).game!.id).toBe(s.id); // the first start counts
  });
  it('starts a new game once the last one is over', () => {
    const s = start();
    const next = start({ ...setup, startedAt: T0 + 40 * MIN });
    const caught = msg(R, T0 + 30 * MIN, { type: 'caught', game: s.id, how: 'touch', at: T0 + 30 * MIN });
    expect(replay([s, next]).game!.id).toBe(s.id);
    expect(replay([s, caught, next]).game!.id).toBe(next.id);
  });
  it('sorts out a catch and a new start in the same second', () => {
    const s = start();
    const end = T0 + 30 * MIN + 200;
    const next = { ...start({ ...setup, startedAt: end + 300 }), at: T0 + 30 * MIN, id: '0'.repeat(64) };
    const caught = msg(R, T0 + 30 * MIN, { type: 'caught', game: s.id, how: 'touch', at: end });
    expect(replay([next, caught, s]).game!.id).toBe(next.id);
  });
  it('cancels only when everyone agrees', () => {
    const s = start();
    const vote = (from: string) => msg(from, T0 + 20 * MIN, { type: 'cancel', game: s.id });
    expect(replay([s, vote(R), vote(A), vote(A), vote(D)]).game!.end).toBeNull();
    expect(replay([s, vote(R), vote(A), vote(B)]).game!.end?.how).toBe('cancelled');
  });
});

describe('flags and escaping', () => {
  const run = (s: Message, ...after: [string, number, Body][]) => replay([s, ...after.map(([f, m, b]) => msg(f, T0 + m * MIN, b))]).game!;
  const flag = (g: string, n: number, m: number): Body => ({ type: 'flag', game: g, flag: n, at: T0 + m * MIN });
  const exits = (g: string, m: number): Body => ({ type: 'exits', game: g, exits: [...STARTS.slice(0, 2)], at: T0 + m * MIN });

  it('adds the time left when the runner escapes', () => {
    const s = start();
    const g = run(s, [R, 30, flag(s.id, 0, 30)], [R, 50, flag(s.id, 2, 50)], [R, 70, flag(s.id, 1, 70)], [R, 71, exits(s.id, 71)],
      [R, 100, { type: 'escaped', game: s.id, at: T0 + 100 * MIN }]);
    expect(g.flags).toEqual([0, 2, 1]);
    // 1 h 30 on the clock leaves 30 minutes: 2 h 30 in total.
    expect(scoreOf(g, T0 + 999 * MIN)).toBe(150 * MIN);
  });
  it('needs three different flags before exits open or an escape counts', () => {
    const s = start();
    const g = run(s, [R, 20, flag(s.id, 0, 20)], [R, 21, flag(s.id, 0, 21)], [R, 22, flag(s.id, 1, 22)], [R, 23, exits(s.id, 23)],
      [R, 24, { type: 'escaped', game: s.id, at: T0 + 24 * MIN }]);
    expect(g.flags).toEqual([0, 1]);
    expect(g.exits).toBeNull();
    expect(g.end).toBeNull();
  });
  it('ignores flags from chasers, and anything after a catch', () => {
    const s = start();
    const g = run(s, [A, 20, flag(s.id, 0, 20)], [R, 30, { type: 'caught', game: s.id, how: 'touch', at: T0 + 30 * MIN }], [R, 31, flag(s.id, 1, 31)]);
    expect(g.flags).toEqual([]);
    expect(g.end?.how).toBe('touch');
  });
  it('can still be caught, or survive, on the way out', () => {
    const s = start();
    const out: [string, number, Body][] = [[R, 20, flag(s.id, 0, 20)], [R, 30, flag(s.id, 1, 30)], [R, 40, flag(s.id, 2, 40)], [R, 41, exits(s.id, 41)]];
    expect(scoreOf(run(s, ...out), T0 + 200 * MIN)).toBe(120 * MIN);
    const caught = run(s, ...out, [R, 60, { type: 'caught', game: s.id, how: 'meter', at: T0 + 60 * MIN }]);
    expect(scoreOf(caught, T0 + 200 * MIN)).toBe(50 * MIN);
  });
});

describe('the capture meter', () => {
  const here = { lat: 51.51, lng: -0.12 };
  const at = (m: number, bearing = 0) => travel(here, bearing, m);
  const near = (g: Setup, places: Record<string, ReturnType<typeof at> | null>) => closeness(g, here, (c) => places[c] ?? null);

  it('needs both chasers in a pair within the capture distance', () => {
    expect(near(setup, { [A]: at(24), [B]: at(24, 180) })).toBe('near');
    expect(near(setup, { [A]: at(5), [B]: at(26) })).toBe('far');
  });
  it('does not mix chasers from different pairs', () => {
    const five = { ...setup, teams: [[A, B], [C, D]] };
    expect(near(five, { [A]: at(5), [B]: at(200), [C]: at(5), [D]: at(200) })).toBe('far');
    expect(near(five, { [A]: at(300), [B]: at(300), [C]: at(5), [D]: at(10) })).toBe('near');
  });
  it('is unsure only when a missing location could matter', () => {
    expect(near(setup, { [A]: at(5), [B]: null })).toBe('unknown');
    expect(near(setup, { [A]: at(500), [B]: null })).toBe('far');
    expect(closeness(setup, null, () => here)).toBe('unknown');
  });
  it('fills in fifteen seconds, drains four times slower, and pauses', () => {
    const fill = RULES.captureFillMs;
    let v = 0;
    for (let i = 0; i < 14; i++) v = stepMeter(v, 1000, 'near', fill);
    expect(v).toBeLessThan(fill);
    v = stepMeter(v, 1000, 'near', fill);
    expect(v).toBe(fill);
    for (let i = 0; i < 40; i++) v = stepMeter(v, 1000, 'far', fill);
    expect(v).toBe(5_000);
    expect(stepMeter(v, 9_000, 'unknown', fill)).toBe(5_000);
    expect(stepMeter(100, 9_000, 'far', fill)).toBe(0);
  });
  it('averages out GPS jumps and ignores old or poor readings', () => {
    const now = 100_000;
    const fix = (m: number, acc: number, age: number) => ({ ...at(m), acc, at: now - age });
    expect(steadyPosition([fix(0, 10, 25_000)], now)).toBeNull();
    expect(steadyPosition([fix(0, 90, 0)], now)).toBeNull();
    // Someone who has just walked 100 m is judged by where they are now.
    const moved = steadyPosition([fix(100, 5, 15_000), fix(0, 5, 0)], now)!;
    expect(Math.abs(moved.lat - here.lat) * 111_000).toBeLessThan(1);
    const p = steadyPosition([fix(0, 5, 0), fix(0, 5, 4_000), fix(60, 30, 2_000)], now)!;
    expect(Math.abs(p.lat - here.lat) * 111_000).toBeLessThan(2);
  });
});

describe('teams', () => {
  it('splits four chasers into pairs', () => {
    expect(pairUp([A, B])).toEqual([[A, B]]);
    expect(pairUp([A, B, C, D])).toEqual([[A, B], [C, D]]);
  });
  it('knows which line-ups match the rulebook', () => {
    for (const [r, c] of [[1, 2], [2, 2], [1, 4], [2, 4]]) expect(teamAdvice(r, c)).toBeNull();
    for (const [r, c] of [[1, 1], [0, 2], [2, 3], [1, 3]]) expect(teamAdvice(r, c)).toBeTruthy();
  });
  it('changes the balance for two pairs, and for the bigger map', () => {
    expect(balance(1, 'full')).toEqual({ headStartMs: 10 * MIN, startingCoins: 1000, freeCards: 0, touchOnly: false });
    expect(balance(2, 'full')).toEqual({ headStartMs: 15 * MIN, startingCoins: 1000, freeCards: 1, touchOnly: true });
    expect(balance(1, 'wide')).toEqual({ headStartMs: 15 * MIN, startingCoins: 1500, freeCards: 0, touchOnly: false });
  });
  it('with nothing for a capture distance, can only be ended by a touch', () => {
    expect(closeness({ ...setup, captureM: 0 }, STARTS[0], () => STARTS[0])).toBe('far');
    const { game } = replay([start({ ...setup, captureM: 0, startingCoins: 1500 })]);
    expect(purse(game!).coins).toBe(1500);
    expect(parseBody({ type: 'start', setup: { ...setup, startingCoins: 1500, freeCards: 1 } })).toMatchObject({ setup: { startingCoins: 1500, freeCards: 1 } });
    expect(parseBody({ type: 'start', setup: { ...setup, startingCoins: -1 } })).toBeNull();
  });
  it('refuses a broken game', () => {
    expect(parseBody({ type: 'start', setup })).toBeTruthy();
    expect(parseBody({ type: 'start', setup: { ...setup, runners: [A] } })).toBeNull(); // on both sides
    expect(parseBody({ type: 'start', setup: { ...setup, teams: [] } })).toBeNull();
    expect(parseBody({ type: 'start', setup: { ...setup, headStartMs: 'x' } })).toBeNull();
  });
});
