import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { distanceM } from '../src/geo';
import { readGround } from '../src/ground';
import { THINGS } from '../src/hunts';
import { cut, headStart } from '../src/replay/cut';
import { madeUpGame, type Kit } from '../src/replay/example';
import { whereAt } from '../src/replay/route';
import { Network } from '../src/transport';

const json = (name: string) => JSON.parse(readFileSync(`public/${name}.json`, 'utf8'));
const kit: Kit = { net: new Network(json('transport')), ground: readGround(json('ground')), walks: json('streets'), things: Object.keys(THINGS), thing: (id) => THINGS[id]?.name ?? 'something' };
const dice = (seed: number) => { let s = seed; return () => { s = (s * 1_664_525 + 1_013_904_223) % 4_294_967_296; return s / 4_294_967_296; }; };

describe('made-up games', () => {
  for (const kind of ['zombies', 'classic'] as const) it(`${kind} games are long, eventful and finish properly`, { timeout: 90_000 }, () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { game, replay: r } = madeUpGame(kind, kit, dice(seed * 7_919));
      const kinds = r.moments.reduce<Record<string, number>>((all, m) => ({ ...all, [m.kind]: (all[m.kind] ?? 0) + 1 }), {});
      if (process.env.SAY) console.log(kind, seed, Math.round(r.ms / 60_000), 'min', r.result, JSON.stringify(kinds), 'clips', cut(r).length, 'zones', r.zones.length, 'km', r.players.map((p) => p.km).join(' '));
      expect(r.ms).toBeGreaterThan(40 * 60_000);
      expect(cut(r).length).toBeGreaterThan(9);
      for (const [i, p] of r.players.entries()) { expect(r.routes[i].length).toBeGreaterThan(20); expect(p.km).toBeGreaterThan(1); }
      if (kind === 'zombies') expect(kinds.caught).toBe(game.z!.began); else { expect(kinds.flag).toBe(3); expect(['touch', 'escaped']).toContain(game.end?.how ?? 'touch'); }
      const shots = cut(r);
      for (const dull of ['curse', 'challenge', 'power', 'handicap']) expect(shots.some((s) => s.kind === dull), dull).toBe(false);
      if (kind === 'zombies') r.players.forEach((p, i) => expect(shots.some((s) => s.who.includes(i)), `${p.name} has a clip`).toBe(true));
      else {
        expect(shots.some((s) => s.kind === 'journey'), 'nobody is shown doing nothing').toBe(false);
        const way = headStart(r)!;
        expect(shots[1]).toMatchObject({ kind: 'trek', title: `${r.players.find((p) => p.side === 'runner')!.name}’s journey` });
        expect(way.beats!.some((b) => b.mode === 'train' && /(line|DLR)$/.test(b.name) && b.stations!.length > 1)).toBe(true);
        expect(way.beats!.reduce((n, b) => n + b.ms, 0)).toBe(way.ms);
        way.beats!.forEach((b, i, all) => { if (i) expect(b.from).toBe(all[i - 1].to); });
      }
      // Nobody moves faster than a Tube train, and times only go forwards.
      for (const route of r.routes) route.forEach((s, i) => { if (i) { const was = route[i - 1]; expect(s.at).toBeGreaterThanOrEqual(was.at); if (!s.gap) expect(distanceM(was, s) / Math.max(1, (s.at - was.at) / 1000)).toBeLessThan(9); } });
      for (const m of r.moments) if (m.kind === 'caught' && m.who.length > 1) expect(distanceM(whereAt(r.routes[m.who[0]], m.at)!, whereAt(r.routes[m.who[1]], m.at)!)).toBeLessThan(80);
    }
  });
});
