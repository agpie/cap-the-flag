import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { replay as play, type Setup } from '../src/game';
import { distanceM, travel } from '../src/geo';
import { parseBody, type Body, type Message } from '../src/net/room';
import { closeCalls, cut } from '../src/replay/cut';
import { fileName, readReplay, summaryOf, writeReplay, type Replay } from '../src/replay/file';
import { records } from '../src/replay/history-records';
import { makeReplay } from '../src/replay/make';
import { lengthM, packRoute, RouteRecorder, thin, unpackRoute, whereAt, type Step } from '../src/replay/route';
import { Timeline, zoneOf } from '../src/replay/timeline';
import { tidyUp } from '../src/storage';
import { exampleGame } from './example-game';

const MIN = 60_000, start = { lat: 51.5081, lng: -0.1248, name: 'Charing Cross' };
const HOME = 'https://agpie.github.io/cap-the-flag/';
/** Three hours of wandering, with a reading every three seconds. */
const wander = (hours: number): Step[] => {
  const out: Step[] = [{ lat: 51.51, lng: -0.12, at: 0 }];
  let way = 40;
  for (let t = 3_000; t < hours * 3_600_000; t += 3_000) { if (t % 90_000 === 0) way += Math.sin(t) * 120; out.push({ ...travel(out.at(-1)!, way, 4), at: t }); }
  return out;
};

describe('routes', () => {
  it('pack three hours into a few thousand letters, and come back within a few metres', () => {
    const real = wander(3), packed = packRoute(real), back = unpackRoute(packed);
    expect(packed.length).toBeLessThan(8_000);
    for (let t = 0; t < 3 * 3_600_000; t += 47_000) expect(distanceM(whereAt(back, t)!, whereAt(real, t)!)).toBeLessThan(12);
    expect(lengthM(back) / lengthM(real)).toBeGreaterThan(0.95);
  });
  it('skip bad readings and standing still, and know when someone vanished underground', () => {
    const r = new RouteRecorder('g');
    expect(r.add({ lat: 51.5, lng: 0, at: 0, acc: 10 })).toBe(true);
    expect(r.add({ lat: 51.5, lng: 0, at: 5_000, acc: 10 })).toBe(false);
    expect(r.add({ lat: 51.6, lng: 0, at: 6_000, acc: 900 })).toBe(false);
    r.add({ lat: 51.5001, lng: 0, at: 10_000 }); r.add({ lat: 51.52, lng: 0, at: 400_000 });
    expect(r.steps.map((s) => !!s.gap)).toEqual([false, false, true]);
    expect(unpackRoute(packRoute(r.steps)).map((s) => !!s.gap)).toEqual([false, false, true]);
    expect(whereAt(r.steps, 200_000)!.gap).toBe(true);
    expect(new RouteRecorder('g', JSON.parse(JSON.stringify(r.saved.points))).steps).toEqual(r.steps);
  });
  it('keep a straight walk as two points', () => {
    const line = Array.from({ length: 50 }, (_, i) => ({ ...travel(start, 90, i * 5), at: i * 4_000 }));
    expect(thin(line)).toHaveLength(2);
    expect(unpackRoute(packRoute([]))).toEqual([]);
  });
  it('travel as an ordinary message, and nothing odd gets through', () => {
    const ok = { type: 'route', game: 'f'.repeat(64), packed: packRoute(wander(0.1)), flags: null };
    expect(parseBody(ok)).toEqual(ok);
    expect(parseBody({ ...ok, packed: '<script>' })).toBeNull();
    expect(parseBody({ ...ok, flags: [{ name: 'x' }] })).toMatchObject({ flags: null });
    expect(() => unpackRoute('AAAA')).toThrow();
  });
});

describe('a replay', () => {
  const ex = exampleGame(), { replay: r } = ex;
  it('tells the story of a whole game of Zombies', () => {
    expect(r.result).toBe('Alex wins');
    expect(r.players.map((p) => p.name)).toEqual(['Alex', 'Sam', 'Jo', 'Priya', 'Ben', 'Mia', 'Theo', 'Zara']);
    expect(r.players.find((p) => p.name === 'Alex')).toMatchObject({ won: true, side: 'runner' });
    expect(r.players.reduce((n, p) => n + p.catches, 0), 'someone gets the credit for every catch').toBe(6);
    expect(r.moments.filter((m) => m.kind === 'caught')).toHaveLength(6);
    expect(r.zones.length).toBeGreaterThan(2);
    r.zones.forEach((z, i) => i && expect(z.r).toBeLessThan(r.zones[i - 1].r));
    for (const m of r.moments) { expect(m.at).toBeLessThanOrEqual(r.ms); expect(`${m.title} ${m.words ?? ''}`).not.toMatch(/undefined|null|Someone/); }
    expect(zoneOf(r, 0)).toBeNull();
  });
  it('is a small text file that opens again exactly as it was', () => {
    const text = writeReplay(r, HOME);
    expect(text.length).toBeLessThan(40_000);
    expect(text.split('\n')[0]).toContain(HOME);
    const back = readReplay(text)!;
    expect(back.moments).toEqual(r.moments);
    expect(back.players).toEqual(r.players);
    expect(back.zones).toEqual(r.zones);
    back.routes.forEach((route, i) => { for (let t = 0; t < r.ms; t += 5 * MIN) expect(distanceM(whereAt(route, t)!, whereAt(r.routes[i], t)!)).toBeLessThan(14); });
    expect(readReplay(text.replace(/\n/g, '\r\n'))?.result, 'after being through a Windows computer').toBe('Alex wins');
    expect(summaryOf(text)).toMatchObject({ result: 'Alex wins', game: 'zombies' });
    expect(fileName(r)).toBe('2026-10-17-1430-zombies.txt');
  });
  it('gives nothing for a file that is broken, or from the future', () => {
    const text = writeReplay(r, HOME), lines = text.split('\n');
    expect(readReplay('hello')).toBeNull();
    expect(readReplay(text.slice(0, text.length / 2))).toBeNull();
    expect(readReplay([lines[0], lines[1].replace('"v":1', '"v":99'), ...lines.slice(2)].join('\n'))).toBeNull();
    expect(readReplay([lines[0], lines[1].replace('"Alex"', '7'), ...lines.slice(2)].join('\n'))).toBeNull();
    expect(readReplay(writeReplay({ ...r, moments: [{ at: 1, kind: 'caught', who: [99], title: 'x' }] } as Replay, HOME))).toBeNull();
  });
  it('is cut down to a couple of minutes, in order, with a clip of everyone', () => {
    const shots = cut(r), line = new Timeline(r, shots, { w: 390, h: 800 });
    expect(cut(r), 'the same every time').toEqual(shots);
    expect(cut(readReplay(writeReplay(r, HOME))!).map((s) => s.title), 'and from the file').toEqual(shots.map((s) => s.title));
    expect(line.ms).toBeGreaterThan(50_000);
    expect(line.ms).toBeLessThan(160_000);
    r.players.forEach((p, i) => expect(shots.some((s) => s.who.includes(i)), `${p.name} is in it`).toBe(true));
    expect(shots.at(-1)!.kind).toBe('caught');
    let last = -Infinity;
    for (let t = 0; t <= line.ms; t += 50) {
      const now = line.gameAt(t), c = line.cameraAt(t);
      expect(now, `time never runs backwards, at ${t}`).toBeGreaterThanOrEqual(last - 1);
      last = now;
      for (const v of Object.values(c)) expect(Number.isFinite(v)).toBe(true);
      if (t) { const b = line.cameraAt(t - 50); expect(Math.abs(c.zoom - b.zoom), `the camera never jumps, at ${t}`).toBeLessThan(0.45); }
    }
    for (const p of line.pieces) if (p.shot) expect(line.gameAt(line.keyOf(p))).toBeCloseTo(p.shot.key, -2);
  });
  it('spots close calls, but not catches', () => {
    for (const c of closeCalls(r)) expect(r.moments.some((m) => m.kind === 'caught' && m.who[0] === c.who[0] && Math.abs(m.at - c.at) < 3 * MIN)).toBe(false);
  });
  it('works for the classic game too, with flags, and for someone whose route never came', () => {
    const [A, X, Y] = ['a', 'b', 'c'].map((c) => c.repeat(64)), G = 'f'.repeat(64), T = 1_800_000_000_000;
    const setup: Setup = { mode: 'full', start, startedAt: T, headStartMs: 10 * MIN, timeLimitMs: 120 * MIN, captureM: 25, captureFillMs: 15_000, runners: [A], teams: [[X, Y]] };
    const msg = (from: string, at: number, body: object, id = String(at)): Message => ({ id, from, at, body: body as Body });
    const log = [msg(A, T, { type: 'start', setup }, G), ...[[A, 'Rae'], [X, 'Kit'], [Y, 'Lou']].map(([id, name]) => msg(id, T - 5_000, { type: 'join', name, role: 'runner', phone: '' }, id)),
      msg(A, T + 30 * MIN, { type: 'flag', game: G, flag: 1, at: T + 30 * MIN }), msg(A, T + 50 * MIN, { type: 'caught', game: G, how: 'touch', at: T + 50 * MIN })];
    const path = (way: number) => Array.from({ length: 600 }, (_, i) => ({ ...travel(start, way, i * 4), at: T + i * 5_000 }));
    const made = makeReplay({ game: play(log).game!, messages: log, routes: new Map([[A, path(10)], [X, path(12)]]), flags: [0, 1, 2].map((i) => ({ ...travel(start, 10, 900 + i * 500), name: `Flag ${i}` })), photos: [{ flag: 1, jpeg: 'abcd' }], now: T + 51 * MIN });
    expect(made.result).toBe('Rae was caught');
    expect(made.players.map((p) => p.ms)).toEqual([40 * MIN, undefined, undefined]);
    const again = readReplay(writeReplay(made, HOME))!, shots = cut(again);
    expect(shots.find((s) => s.kind === 'flag')).toMatchObject({ photo: 1, title: 'Flag 1 of 3' });
    expect(new Timeline(again, shots, { w: 390, h: 800 }).ms).toBeGreaterThan(8_000);
  });
  it('keeps records by name', () => {
    const best = records([r, { ...r, players: r.players.map((p) => ({ ...p, name: p.name.toUpperCase() })) }]);
    expect(best.find((b) => b.what === 'Most wins')).toMatchObject({ value: '2', who: 'Alex' });
    expect(best.find((b) => b.what === 'Best score')).toBeUndefined();
  });
  it('has an example that opens, and so does every game that has been kept', () => {
    if (process.env.EXAMPLE) writeFileSync('public/example-replay.txt', writeReplay(r, HOME));
    expect(readReplay(readFileSync('public/example-replay.txt', 'utf8'))?.result).toBe('Alex wins');
    for (const f of existsSync('public/replays') ? readdirSync('public/replays').filter((x) => x.endsWith('.txt')) : []) if (!readReplay(readFileSync(`public/replays/${f}`, 'utf8'))) console.warn(`${f} can't be opened`);
  });
});

it('old parties are cleared off the phone, and recent ones are not', () => {
  const all = new Map<string, string>([['ctf:log:OLD', JSON.stringify([{ at: 0 }])], ['ctf:secret:OLD', '1'], ['ctf:log:NEW', JSON.stringify([{ at: 900_000_000 }])], ['ctf:name', '"x"']]);
  const area = { get length() { return all.size; }, key: (i: number) => [...all.keys()][i], getItem: (k: string) => all.get(k) ?? null, removeItem: (k: string) => void all.delete(k) } as unknown as Storage;
  tidyUp('ctf:', null, 900_000_001, () => area);
  expect([...all.keys()]).toEqual(['ctf:log:NEW', 'ctf:name']);
});
