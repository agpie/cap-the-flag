import { describe, expect, it } from 'vitest';
import { replay as play, type Setup } from '../src/game';
import { bearingDeg, distanceM, travel } from '../src/geo';
import { parseBody, type Body, type Message } from '../src/net/room';
import { archetypes } from '../src/replay/archetypes';
import { act, limbs } from '../src/replay/scenes';
import { closeCalls, cut } from '../src/replay/cut';
import { makeReplay } from '../src/replay/make';
import { lengthM, packRoute, RouteRecorder, seenAt, smooth, thin, unpackRoute, whereAt, type Step } from '../src/replay/route';
import { readFileSync } from 'node:fs';
import { buildMesh, STRIDE, UNIT } from '../src/replay/mesh';
import { Timeline, zoneOf } from '../src/replay/timeline';
import { sunAt } from '../src/sun';
import { tidyUp } from '../src/storage';
import { exampleGame } from './example-game';

const MIN = 60_000, start = { lat: 51.5081, lng: -0.1248, name: 'Charing Cross' };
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
    expect(new RouteRecorder('g', (JSON.parse(JSON.stringify(r)) as { points: number[] }).points).steps).toEqual(r.steps);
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
  it('is cut down to a few minutes, nearly in order, with a clip of everyone', () => {
    const shots = cut(r), line = new Timeline(r, shots, { w: 390, h: 800 });
    expect(cut(r), 'the same every time').toEqual(shots);
    // Every phone uses the routes as they were sent, in whatever order they came.
    const sent = [...ex.routes].map(([id, s]) => [id, unpackRoute(packRoute(s))] as const);
    const onPhone = (routes: typeof sent, now: number) => cut(makeReplay({ game: ex.game, messages: ex.messages, routes: new Map(routes), flags: [], photos: [], now }));
    expect(onPhone([...sent].reverse(), ex.end + 90_000), 'and on every phone').toEqual(onPhone(sent, ex.end + 5));
    expect(line.ms).toBeGreaterThan(50_000);
    expect(line.ms).toBeLessThan(360_000);
    r.players.forEach((p, i) => expect(shots.some((s) => s.who.includes(i)), `${p.name} is in it`).toBe(true));
    expect(shots.at(-1)!.kind).toBe('caught');
    let last = -Infinity;
    for (let t = 0; t <= line.ms; t += 50) {
      const now = line.gameAt(t), c = line.cameraAt(t);
      if (line.pieceAt(t).shot) expect(now, `time never runs backwards in a clip, at ${t}`).toBeGreaterThanOrEqual(t && line.pieceAt(t) === line.pieceAt(t - 50) ? last - 1 : last - 9 * MIN);
      last = now;
      for (const v of Object.values(c)) expect(Number.isFinite(v)).toBe(true);
      if (t && !(line.pieceAt(t).hard && line.pieceAt(t) !== line.pieceAt(t - 50))) { const b = line.cameraAt(t - 50); expect(Math.abs(c.zoom - b.zoom), `the camera never jumps, at ${t}`).toBeLessThan(0.45); }
    }
    for (const p of line.pieces) if (p.shot) expect(line.gameAt(line.keyOf(p))).toBeCloseTo(p.shot.key, -2);
  });
  it('is filmed in lots of ways, never the same one twice running, and differently for every game', () => {
    const styles = (x: typeof r) => new Timeline(x, cut(x), { w: 390, h: 800 }).pieces.filter((p) => p.shot).map((p) => p.style);
    const mine = styles(r);
    expect(styles(r), 'the same on every phone').toEqual(mine);
    expect(new Set(mine).size).toBeGreaterThan(5);
    mine.forEach((s, i) => i && s !== 'map' && expect(s).not.toBe(mine[i - 1]));
    expect(mine.at(-1)).toBe('finale');
    expect(styles({ ...r, when: r.when + 86_400_000 })).not.toEqual(mine);
  });
  it('says what really happened, and something different about each catch', () => {
    const shots = cut(r), starts = r.moments.filter((m) => ['together', 'racing', 'holding', 'showdown'].includes(m.kind));
    expect(starts.length, 'a race starting is not two people meeting').toBeGreaterThan(0);
    expect(shots.some((s) => s.kind === 'power' || s.kind === 'handicap'), 'no clips of just a card being played').toBe(false);
    const curse = r.moments.find((m) => m.kind === 'curse');
    // Any card can be deleted, including the ones in this game.
    if (curse) expect(curse.title).toBe('Priya curses Zara');
    if (curse) expect(curse.who.map((i) => r.players[i].name), 'a curse shows who it hit').toEqual(['Zara']);
    if (curse) expect(curse.words).toMatch(/^Static\. The nearest group of chasers has no compass/);
    for (const m of r.moments) if (m.kind === 'trap') expect(m.words).not.toMatch(/\byou\b/i);
    const facts = shots.filter((s) => s.kind === 'caught').map((s) => s.fact);
    expect(facts.every(Boolean)).toBe(true);
    expect(new Set(facts).size).toBe(facts.length);
  });
  it('gives everyone a kind of player to be, and never the same one twice', () => {
    const kinds = archetypes(r, closeCalls(r));
    expect(kinds.every(Boolean)).toBe(true);
    expect(new Set(kinds.map((k) => k!.trait)).size).toBe(r.players.length);
    for (const k of kinds) expect(`${k!.title} ${k!.words}`).not.toMatch(/undefined|NaN/);
    expect(kinds[r.players.findIndex((p) => p.won)]!.trait).toBe('survivor');
  });
  it('can go back a little to follow someone else, but not for catches, and never for the ending', () => {
    for (let n = 0; n < 6; n++) {
      // The same game, with a few more things happening to different people at once.
      const busy = { ...r, moments: [...r.moments, ...[0, 1, 2, 3, 4].map((i) => ({ at: (12 + i * 1.4 + n) * MIN, kind: 'challenge' as const, who: [i % 3], title: `Dare ${i}`, words: '' }))].sort((a, b) => a.at - b.at) };
      const shots = cut(busy), caught = shots.filter((s) => s.kind === 'caught').map((s) => s.key);
      expect(caught).toEqual([...caught].sort((a, b) => a - b));
      shots.forEach((s, i) => { if (!s.rings) expect(s.key, 'never to before a catch that has been shown').toBeGreaterThanOrEqual(Math.max(-Infinity, ...shots.slice(0, i).filter((o) => o.kind === 'caught').map((o) => o.key))); });
      expect(shots.at(-1)!.key).toBe(Math.max(...shots.map((s) => s.key)));
      shots.forEach((s, i) => { if (i && s.key < shots[i - 1].key) { expect(s.meanwhile).toBe(true); expect(shots[i - 1].key - s.key).toBeLessThan(6 * MIN + 1); } });
    }
  });
  it('rounds off routes without moving where they start and end, or joining up gaps', () => {
    const at = (m: number, n: number) => travel(travel(start, 90, m), 0, n), steps = [[0, 0], [100, 0], [100, 100], [200, 100]].map(([x, y], i) => ({ ...at(x, y), at: i * 70_000 }));
    const gone = [{ ...at(900, 900), at: 600_000, gap: true }, { ...at(950, 900), at: 640_000 }, { ...at(950, 950), at: 680_000 }], all = smooth([...steps, ...gone]);
    expect(all[0]).toMatchObject(steps[0]);
    expect(all.filter((s) => s.gap)).toEqual([gone[0]]);
    expect(distanceM(all.at(-1)!, gone.at(-1)!)).toBeLessThan(0.1);
    const corner = whereAt(all, 70_000)!;
    expect(distanceM(corner, steps[1]), 'cuts the corner').toBeGreaterThan(1);
    expect(distanceM(corner, steps[1]), 'but only just').toBeLessThan(10);
    const turns: number[] = [];
    for (let t = 20_000; t < 190_000; t += 2_000) { const [a, b, c] = [-2_000, 0, 2_000].map((d) => whereAt(all, t + d)!); turns.push(Math.abs(((bearingDeg(b, c) - bearingDeg(a, b) + 540) % 360) - 180)); }
    expect(Math.max(...turns), 'never a sharp turn').toBeLessThan(40);
    expect(seenAt(all, 300_000)).toBeNull();
    expect(seenAt(all, 598_000)!.solid).toBeGreaterThan(0.5);
    expect(seenAt(all, 620_000)!.solid).toBe(1);
  });
  it('has scenes where the figures never fall apart', () => {
    for (const s of ['coins', 'drain', 'blast', 'barrier', 'signal', 'bolt', 'ice', 'eye', 'flip', 'launch', 'dark', 'fog', 'static', 'spin', 'caught', 'won', 'surprise'] as const) for (let t = 0; t < 7; t += 0.13) {
      const { pose } = act(s, t), { from, to } = limbs({ arms: 0, gait: 0, stride: 0, ...pose });
      for (const v of [...Object.values(pose), ...from, ...to]) expect(Number.isFinite(v)).toBe(true);
      expect([from.length, to.length]).toEqual([40, 30]);
      expect(pose.lift ?? 0).toBeGreaterThan(-1.3);
    }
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
    const shots = cut(made);
    expect(shots.find((s) => s.kind === 'flag')).toMatchObject({ photos: [{ caption: expect.any(String) }], title: 'Flag 1 of 3' });
    expect(new Timeline(made, shots, { w: 390, h: 800 }).ms).toBeGreaterThan(8_000);
  });
});

it('old parties are cleared off the phone, and recent ones are not', () => {
  const all = new Map<string, string>([['ctf:log:OLD', JSON.stringify([{ at: 0 }])], ['ctf:secret:OLD', '1'], ['ctf:log:NEW', JSON.stringify([{ at: 900_000_000 }])], ['ctf:name', '"x"']]);
  const area = { get length() { return all.size; }, key: (i: number) => [...all.keys()][i], getItem: (k: string) => all.get(k) ?? null, removeItem: (k: string) => void all.delete(k) } as unknown as Storage;
  tidyUp('ctf:', null, 900_000_001, () => area);
  expect([...all.keys()]).toEqual(['ctf:log:NEW', 'ctf:name']);
});

describe('the city', () => {
  const tile = readFileSync('tests/tile.pbf'), across = 1_522, mesh = buildMesh(tile.buffer.slice(tile.byteOffset, tile.byteOffset + tile.length) as ArrayBuffer, across);
  it('stands up, with every wall joined to real corners', () => {
    expect(mesh.count).toBeGreaterThan(5_000);
    expect(mesh.corners.byteLength).toBeGreaterThanOrEqual(mesh.count * STRIDE);
    expect(mesh.faces.length % 3).toBe(0);
    expect(mesh.faces.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(mesh.count);
    const at = new Int16Array(mesh.corners), high = new Uint16Array(mesh.corners);
    for (let i = 0; i < mesh.count; i++) {
      const k = (i * STRIDE) / 2;
      expect(Math.abs(at[k] * UNIT - across / 2)).toBeLessThan(across / 2 + 60);
      if (at[k + 2] > high[k + 4] || high[k + 4] * UNIT > 330) throw new Error('taller than it should be');
    }
  });
  it('has the sun where it really is', () => {
    const noon = sunAt({ lat: 51.5, lng: -0.12 }, Date.UTC(2026, 5, 21, 12)), morning = sunAt({ lat: 51.5, lng: -0.12 }, Date.UTC(2026, 5, 21, 5)), evening = sunAt({ lat: 51.5, lng: -0.12 }, Date.UTC(2026, 5, 21, 19));
    expect(noon.height).toBeCloseTo(61.9, 0); expect(Math.abs(noon.bearing - 180)).toBeLessThan(4);
    expect(morning.bearing).toBeGreaterThan(50); expect(morning.bearing).toBeLessThan(90);
    expect(evening.bearing).toBeGreaterThan(280); expect(evening.bearing).toBeLessThan(320);
  });
});
