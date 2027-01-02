import { describe, expect, it } from 'vitest';
import { distanceM, travel, type LatLng } from '../src/geo';
import { barAt, LEAST_MS, MOST_MS, sideAt, USUAL_MS } from '../src/replay/cut';
import type { Step } from '../src/replay/route';
import { HIDE_M, tales } from '../src/replay/tales';
import type { Replay } from '../src/replay/types';

const START = { lat: 51.5125, lng: -0.118, name: 'the start' }, MIN = 60_000;
/** Walks between places given as metres east and north of the start, at times in minutes. */
const walk = (...stops: [min: number, east: number, north: number, gap?: boolean][]): Step[] => stops.map(([min, e, n, gap]) => ({ ...travel(travel(START, 90, e), 0, n), at: min * MIN, ...(gap ? { gap } : {}) }));
const game = (kind: 'classic' | 'zombies', routes: Step[][], more: Partial<Replay> = {}): Replay => ({
  when: 0, game: kind, ms: 40 * MIN, result: '', detail: '', headMs: 0, start: START, routes, moments: [], flags: [], exits: [], traps: [], zones: [], trips: [], photos: [],
  players: routes.map((_, i) => ({ name: ['Ann', 'Bob', 'Cat', 'Dan', 'Eve'][i], side: i ? 'chaser' : 'runner', km: 1, catches: 0, coins: 0, buses: 0, trains: 0, curses: 0, traps: 0, earned: 0, spent: 0, hiddenMs: 0, far: { m: 0, at: 0 } })), ...more,
});
const kinds = (r: Replay) => tales(r, sideAt).map((x) => x.kind);

describe('small stories', () => {
  it('notices somebody keeping still while a chaser goes by', () => {
    const r = game('classic', [walk([0, 0, 0], [8, 500, 0], [16, 500, 0], [40, 2_000, 0]), walk([0, 0, 0], [8, 200, 60], [16, 800, 60], [40, 3_000, 900])]), [x] = tales(r, sideAt).filter((t) => t.kind === 'hide');
    expect(x).toMatchObject({ who: [0, 1], title: 'Ann keeps still' });
    const gap = distanceM(at(r, 0, x.at), at(r, 1, x.at));
    expect(gap).toBeLessThan(HIDE_M); expect(gap).toBeGreaterThan(50);
  });
  it('but not if the chaser is standing there too', () => {
    expect(kinds(game('classic', [walk([0, 0, 0], [8, 500, 0], [40, 500, 0]), walk([0, 0, 0], [8, 540, 60], [40, 540, 60])]))).not.toContain('hide');
  });
  it('notices somebody doubling back because of a chaser up ahead', () => {
    const r = game('classic', [walk([0, 0, 0], [10, 600, 0], [20, 0, 0], [40, -900, 0]), walk([0, 900, 0], [10, 720, 0], [40, 720, 0])]);
    expect(tales(r, sideAt).find((x) => x.kind === 'uturn')).toMatchObject({ title: 'Ann turns back', words: 'Bob was 120 m ahead' });
    expect(kinds(game('classic', [r.routes[0], walk([0, -900, 0], [40, -2_900, 0])])), 'nobody was there').not.toContain('uturn');
  });
  it('notices a chaser getting there two minutes too late', () => {
    const r = game('classic', [walk([0, 0, 0], [10, 800, 0], [30, 800, 2_400], [40, 800, 2_600]), walk([0, 0, -500], [7, 600, -400], [12, 800, 0], [40, 800, -900])]), x = tales(r, sideAt).find((t) => t.kind === 'late')!;
    expect(x.title).toMatch(/^Bob is (two|three|a) minutes? too late$/); expect(x.more!.lead![0].who).toEqual([0]);
  });
  it('follows a challenge from start to finish, and says how near they got', () => {
    const r = game('classic', [walk([0, 0, 0], [10, 800, 0], [18, 800, 0], [40, 2_500, 0]), walk([0, 0, 0], [10, 0, 0], [18, 650, 0], [40, 600, 0])], { dares: [{ who: 0, from: 10 * MIN, to: 18 * MIN, won: true, coins: 600 }] });
    expect(tales(r, sideAt).find((x) => x.kind === 'dare')).toMatchObject({ title: 'Ann wins 600 coins', words: 'Bob got within 150 m', at: 18 * MIN });
    r.dares![0].won = false;
    expect(tales(r, sideAt).find((x) => x.kind === 'dare')!.title).toBe('Ann fails the challenge');
  });
  it('notices chasers closing in from different sides', () => {
    const r = game('classic', [walk([0, 0, 0], [8, 900, 0], [40, 900, 0]), walk([0, 0, 0], [8, 500, 0], [14, 800, 0], [40, 500, 0]), walk([0, 0, 0], [8, 1_300, 0], [14, 1_000, 0], [40, 1_300, 0])]);
    expect(tales(r, sideAt).find((x) => x.kind === 'pack')?.title).toBe('They come at Ann from both sides');
  });
  it('notices somebody getting away by Tube', () => {
    const r = game('classic', [walk([0, 0, 0], [10, 500, 0], [18, 3_000, 0, true], [40, 3_400, 0]), walk([0, 0, 0], [10, 300, 0], [13, 500, 0], [40, 500, 0])]);
    expect(tales(r, sideAt).find((x) => x.kind === 'vanish')).toMatchObject({ title: 'Ann gets away by Tube', who: [0, 1] });
  });
  it('makes it harder to get in as the film gets longer, and stops at ten minutes', () => {
    expect(barAt(0)).toBe(0); expect(barAt(LEAST_MS - 1)).toBe(0);
    expect(barAt(USUAL_MS)).toBeGreaterThan(barAt(LEAST_MS)); expect(barAt(MOST_MS - 1)).toBeGreaterThan(barAt(USUAL_MS) * 2);
    expect(barAt(MOST_MS)).toBe(Infinity); expect([LEAST_MS, USUAL_MS, MOST_MS]).toEqual([5 * MIN, 7.5 * MIN, 10 * MIN]);
  });
});
function at(r: Replay, i: number, t: number): LatLng { const s = r.routes[i], k = s.findIndex((x) => x.at >= t), [a, b] = [s[Math.max(0, k - 1)], s[k]], p = (t - a.at) / Math.max(1, b.at - a.at); return { lat: a.lat + (b.lat - a.lat) * p, lng: a.lng + (b.lng - a.lng) * p }; }
