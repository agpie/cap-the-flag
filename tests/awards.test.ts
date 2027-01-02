import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { travel } from '../src/geo';
import { readGround } from '../src/ground';
import { THINGS } from '../src/hunts';
import { AWARDS, badgesOf, type Miss } from '../src/replay/awards';
import { archetypes } from '../src/replay/archetypes';
import { closeCalls } from '../src/replay/cut';
import { madeUpGame } from '../src/replay/example';
import type { Moment, Player, Replay } from '../src/replay/types';
import { ranking } from '../src/replay/words';
import { Network } from '../src/transport';

const MIN = 60_000, HOME = { lat: 51.51, lng: -0.12 };
/** Four players in a two-hour game of Zombies. Zed chases from the start, and everyone else stays far from everyone. */
function game(change: (p: Player[], m: Moment[], r: Replay) => void = () => {}): Replay {
  const who = (name: string, side: 'runner' | 'chaser'): Player => ({ name, side, km: 4, catches: 0, coins: 0, earned: 0, spent: 0, buses: 1, trains: 1, curses: 0, traps: 0, hiddenMs: 0, far: { m: 1_800, at: 50 * MIN }, ...(side === 'runner' ? { ms: 120 * MIN } : {}) });
  const players = [who('Ana', 'runner'), who('Bo', 'runner'), who('Cy', 'runner'), who('Zed', 'chaser')], moments: Moment[] = [{ at: 100 * MIN, kind: 'endgame', who: [], title: 'Endgame' }];
  // Too close to be ghosts, unless a test moves someone.
  const at = (m: number, bearing = 90) => Array.from({ length: 121 }, (_, k) => ({ ...travel(HOME, bearing, m), at: k * MIN, gap: false }));
  const r = { when: 0, game: 'zombies', ms: 120 * MIN, result: '', detail: '', players, headMs: 10 * MIN, start: { ...HOME, name: 'Home' }, routes: [at(100), at(120), at(140), at(0)], moments, flags: [], exits: [], traps: [], zones: [], trips: [], photos: [] } as unknown as Replay;
  change(players, moments, r);
  return r;
}
const caught = (at: number, who: number, by: number): Moment => ({ at: at * MIN, kind: 'caught', who: [who, by], title: '' });
const holder = (r: Replay, id: string, misses: Miss[] = []) => { const all = badgesOf(r, misses).map((list) => list.some((b) => b.id === id)); expect(all.filter(Boolean).length).toBeLessThan(2); return all.indexOf(true); };

describe('badges and awards', () => {
  it('gives everyone their plain numbers, and nobody an award for doing nothing much', () => {
    const all = badgesOf(game((p) => { p[0].earned = 1_500; }), []);
    expect(all.map((list) => list.map((b) => b.id))).toEqual([['km', 'coins'], ['km', 'coins'], ['km', 'coins'], ['km', 'catches']]);
    expect(all[0][1].label).toBe('1,500');
    expect(badgesOf(game((_, __, r) => { r.game = 'classic'; }), [])[3].map((b) => b.id), 'there is only one catch in the classic game').toEqual(['km', 'trail']);
  });
  it('puts a star on the most of anything, and only shares it in a tie', () => {
    const stars = (r: Replay) => badgesOf(r, []).map((list) => list.filter((b) => b.best).map((b) => b.id));
    expect(stars(game((p) => { p[0].earned = 900; p[1].earned = 900; p[3].km = 9; }))).toEqual([['coins'], ['coins'], [], ['km']]);
    expect(stars(game()), 'not when everyone is the same').toEqual([[], [], [], []]);
  });
  it('has no awards in the classic game, and chasers are measured by how long they kept close', () => {
    const r = game((p, _, x) => {
      x.game = 'classic'; p[1].side = p[2].side = 'chaser'; p[0].far.m = 5_000; p[0].spent = 9_000;
      // Bo is close for the first half, and Cy is never anywhere near.
      x.routes[1] = x.routes[1].map((s, k) => ({ ...s, ...travel(HOME, 90, k < 60 ? 200 : 2_000) })); x.routes[2] = x.routes[2].map((s) => ({ ...s, ...travel(HOME, 0, 3_000) }));
    }), all = badgesOf(r, []);
    expect(all.flat().every((b) => b.tier === 'plain')).toBe(true);
    expect(all.map((list) => list.map((b) => b.id))).toEqual([['km', 'coins'], ['km', 'trail'], ['km', 'trail'], ['km', 'trail']]);
    expect(all.slice(1).map((list) => list[1].label)).toEqual(['59 min', '0 min', '120 min']);
    expect(all[3][1].best).toBe(true);
    expect(all[0].some((b) => b.best), 'nobody else could earn coins').toBe(false);
  });
  it('only counts someone who did enough, and gives it to whoever did most', () => {
    const at = (id: string, change: Parameters<typeof game>[0], misses?: Miss[]) => holder(game(change), id, misses);
    expect(at('explorer', (p) => { p[0].far.m = 2_500; })).toBe(-1);
    expect(at('explorer', (p) => { p[0].far.m = 2_600; p[1].far.m = 3_000; })).toBe(1);
    const ride = (min: number) => ({ mode: 'train' as const, from: 0, to: min * MIN, words: 'Bank to Angel' });
    expect(at('commuter', (p) => { p[2].ride = ride(10); })).toBe(-1);
    expect(at('commuter', (p) => { p[2].ride = ride(11); })).toBe(2);
    const calls = (who: number, n: number, metres = 40): Miss[] => Array.from({ length: n }, (_, k) => ({ who: [who, 3], metres, at: k * 10 * MIN }));
    expect(at('rat', undefined, calls(0, 3))).toBe(-1);
    expect(at('rat', undefined, [...calls(0, 4), ...calls(1, 5)])).toBe(1);
    expect(at('chameleon', undefined, calls(0, 1, 25))).toBe(-1);
    expect(at('chameleon', undefined, [...calls(0, 1, 24), ...calls(2, 1, 9)])).toBe(2);
    expect(at('golden', (p) => { p[0].spent = 2_000; })).toBe(-1);
    expect(at('golden', (p) => { p[0].spent = 2_100; })).toBe(0);
    expect(at('mole', (p) => { p[3].hiddenMs = 16 * MIN; })).toBe(3);
    expect(at('purist', (p) => { p[1].trains = 0; p[1].buses = 2; })).toBe(1);
    const curse = (by: number): Moment => ({ at: 5 * MIN, kind: 'curse', who: [3], by, card: 'Blur', title: '' });
    expect(at('hexer', (_, m) => { m.push(curse(0)); })).toBe(-1);
    expect(at('hexer', (_, m) => { m.push(curse(0), curse(0)); })).toBe(0);
    expect(at('collector', (_, __, r) => { r.trips = ['Central line', 'Victoria line', 'Northern line', 'DLR'].map((name) => ({ who: 1, mode: 'train', from: 0, to: 1, cost: 240, parts: [{ name, colour: '', words: '', from: 0, to: 1 }] })); })).toBe(1);
  });
  it('is strict about the purple ones', () => {
    const at = (id: string, change: Parameters<typeof game>[0]) => holder(game(change), id);
    expect(at('venomous', (_, m) => m.push(caught(20, 0, 3), caught(35, 1, 3), caught(51, 2, 3)))).toBe(-1);
    expect(at('venomous', (_, m) => m.push(caught(20, 0, 3), caught(35, 1, 3), caught(49, 2, 3)))).toBe(3);
    const walks = (p: Player[]) => { Object.assign(p[0], { buses: 0, trains: 0, km: 6 }); };
    expect(at('natural', walks)).toBe(0);
    expect(at('natural', (p, _, r) => { walks(p); r.routes[0][30] = { ...travel(HOME, 0, 900), at: 30 * MIN, gap: false }; }), 'that was no walk').toBe(-1);
    expect(at('homebody', (p) => { p[2].far.m = 900; })).toBe(2);
    const away = (r: Replay, i: number, m: number) => { r.routes[i] = r.routes[i].map((s) => ({ ...s, ...travel(HOME, 0, m) })); };
    expect(at('ghost', (_, __, r) => away(r, 1, 190))).toBe(-1);
    expect(at('ghost', (_, __, r) => { away(r, 1, 260); away(r, 2, 900); })).toBe(2);
    expect(at('ghost', (_, m, r) => { away(r, 1, 900); m.push(caught(119, 1, 3)); }), 'nobody who was caught').toBe(-1);
  });
  it('only calls someone a turncoat if they were caught before the endgame, and were quick', () => {
    const go = (out: number, next: number) => holder(game((p, m) => { p[0].caught = out * MIN; m.push(caught(out, 0, 3), caught(next, 1, 0)); }), 'turncoat');
    expect(go(40, 54)).toBe(0);
    expect(go(40, 56)).toBe(-1);
    expect(go(101, 104), 'they reached the endgame').toBe(-1);
  });
  it('ranks runners by time and chasers by catches, with ties sharing a place', () => {
    const r = game((p) => { p[0].ms = 50 * MIN; p[0].catches = 2; p[1].ms = 90 * MIN; p[2].ms = 50 * MIN; p[3].catches = 2; }), { runners, chasers } = ranking(r);
    expect(runners.map(({ i, place }) => [i, place])).toEqual([[1, 1], [0, 2], [2, 2]]);
    expect(chasers.map(({ i, place }) => [i, place]), 'someone who was caught and then caught two people is in both').toEqual([[0, 1], [3, 1]]);
  });
  it('works for whole made-up games, one award to one person, with words that make sense', { timeout: 60_000 }, () => {
    const json = (name: string) => JSON.parse(readFileSync(`public/${name}.json`, 'utf8')), kit = { net: new Network(json('transport')), ground: readGround(json('ground')), walks: json('streets'), things: Object.keys(THINGS) };
    const seen: Record<string, number> = {};
    for (const kind of ['zombies', 'classic'] as const) for (let seed = 1; seed <= 8; seed++) {
      let s = seed * 7_919;
      const { replay: r } = madeUpGame(kind, kit, () => { s = (s * 1_664_525 + 1_013_904_223) % 4_294_967_296; return s / 4_294_967_296; }), close = closeCalls(r), all = badgesOf(r, close), won = all.flat().filter((b) => b.tier !== 'plain');
      expect(new Set(won.map((b) => b.id)).size).toBe(won.length);
      for (const b of all.flat()) { expect(`${b.label} ${b.title} ${b.words}`).not.toMatch(/undefined|null|NaN|Infinity|\.\./); expect(b.label.length).toBeLessThan(11); expect(b.words).toMatch(/\.$/); }
      if (process.env.SAY && kind === 'classic') console.log(all.map((l) => l.map((b) => b.label + (b.best ? '*' : '')).join(' ')).join(' | '));
      for (const b of won) seen[b.label] = (seen[b.label] ?? 0) + 1;
      // Nobody is called the explorer next to the person who won that award.
      const held = Object.fromEntries(all.flatMap((list, i) => list.map((b) => [b.id, i]))), kinds = archetypes(r, close, held);
      kinds.forEach((k, i) => { if (k && held[k.trait] !== undefined) expect(held[k.trait]).toBe(i); });
    }
    if (process.env.SAY) console.log(seen);
    expect(Object.keys(seen).length).toBeGreaterThan(5);
    expect(AWARDS).toHaveLength(15);
  });
});
