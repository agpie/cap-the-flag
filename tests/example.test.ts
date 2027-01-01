import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { distanceM } from '../src/geo';
import { readGround } from '../src/ground';
import { THINGS } from '../src/hunts';
import { cut, headStart } from '../src/replay/cut';
import { madeUpGame, type Kit } from '../src/replay/example';
import { inksOf, pinsOf } from '../src/replay/atlas';
import { lapOf, recallAt, Timeline } from '../src/replay/timeline';
import { whereAt } from '../src/replay/route';
import { Network } from '../src/transport';

const json = (name: string) => JSON.parse(readFileSync(`public/${name}.json`, 'utf8'));
const kit: Kit = { net: new Network(json('transport')), ground: readGround(json('ground')), walks: json('streets'), things: Object.keys(THINGS), thing: (id) => THINGS[id]?.name ?? 'something' };
const dice = (seed: number) => { let s = seed; return () => { s = (s * 1_664_525 + 1_013_904_223) % 4_294_967_296; return s / 4_294_967_296; }; };

describe('made-up games', () => {
  it('follow a race, a long trip and the exits opening from start to finish, and show every photo', { timeout: 60_000 }, () => {
    const all = (['zombies', 'classic'] as const).flatMap((kind) => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => madeUpGame(kind, { ...kit, photo: () => 'aGVsbG8=', selfie: () => 'aGVsbG8=' }, dice(n * 7_919)).replay));
    const films = all.map((r) => ({ r, shots: cut(r) })), of = (kind: string) => films.flatMap(({ r, shots }) => shots.filter((s) => s.kind === kind).map((s) => ({ r, s })));
    for (const { r, shots } of films) {
      for (const m of r.moments) if (m.snaps) expect(shots.some((s) => s.key === m.at && s.photos === m.snaps), 'every photo is shown').toBe(true);
      const flag = shots.findIndex((s) => s.kind === 'flag' && /exits/.test(s.words));
      if (flag >= 0) expect(shots[flag + 1].kind, 'the exits come straight after the third flag').toBe('exits');
      const line = new Timeline(r, shots, { w: 390, h: 800 });
      expect(line.ms).toBeLessThan(390_000);
      // Every change to the zone is in, with something happening in between whenever anything did.
      for (const z of r.zones.filter((z) => z.begin < r.ms - 60_000)) expect(shots.some((s) => ['zone', 'endgame'].includes(s.kind) && Math.abs(s.key - z.begin) < 3_000), `the zone at ${z.begin}`).toBe(true);
      for (const p of line.pieces) if (p.shot?.setup) {
        const main = line.pieces.slice(line.pieces.indexOf(p)).find((q) => q.shot && !q.shot.setup)!;
        expect(p.to, 'a build-up is over before it happens').toBeLessThanOrEqual(main.shot!.key - 9_000);
        expect(main.hard, 'and cuts to it').toBe(true);
        expect(p.shot!.title, 'without giving it away').not.toMatch(/caught|catches|Close call|escapes/);
      }
      for (let t = 50; t < line.ms; t += 50) if (line.cameraAt(t).zoom < 17.5 && line.cutAt(t) > 0) throw new Error(`buildings are cut open from far away, at ${t}`);
      for (const p of line.pieces) if (p.style === 'reveal') {
        const path = Array.from({ length: 100 }, (_, k) => line.cameraAt(p.start + (p.ms * k) / 99)), lap = lapOf(r, p.shot!);
        for (const e of r.exits) expect(Math.min(...path.map((c) => distanceM(c, e))), 'it goes past every exit').toBeLessThan(320);
        expect(Math.min(...path.map((c) => c.zoom)), 'without going up to the flat map').toBeGreaterThan(14.56);
        expect(lap.exits.map((e) => e.i).sort()).toEqual(r.exits.map((_, k) => k));
      }
      for (const p of line.pieces) if (p.style === 'recall') {
        expect(line.gameAt(p.start + p.ms * 0.4), 'time stops').toBe(line.gameAt(p.start + p.ms * 0.95));
        expect(line.cameraAt(p.start + p.ms * 0.25).zoom, 'after a close-up').toBeGreaterThan(18);
        expect(line.cameraAt(p.start + p.ms * 0.7).zoom, 'on the flat map').toBeLessThan(14.1);
        expect(recallAt(p, p.start + p.ms * 0.5)).toBeNull();
        expect(recallAt(p, p.start + p.ms * 0.9)!.beat.mode).toBe('rest');
      }
      // Everything that gets a pin on the map of the game is somewhere, and says what it is.
      const pins = pinsOf(r);
      expect(pins.length).toBeGreaterThan(8);
      for (const x of pins) { expect(Number.isFinite(x.lat + x.lng)).toBe(true); expect(x.title).toBeTruthy(); expect(`${x.title} ${x.words}`).not.toMatch(/undefined|null|NaN|Someone/); for (const w of x.who) expect(r.players[w]).toBeTruthy(); }
      expect(pins.filter((x) => x.photos).length).toBe(r.photos.length + r.moments.filter((m) => m.snaps).length);
      expect(pins.filter((x) => x.kind === 'traps').length).toBe(r.traps.length);
      if (r.game === 'classic') expect(pins.filter((x) => x.art === 'exit').length).toBeGreaterThanOrEqual(r.exits.length);
      expect(new Set(inksOf(r)).size).toBe(r.players.length);
    }
    expect(of('race').length).toBeGreaterThan(1);
    for (const { s } of of('race')) { expect(s.from).toBeLessThan(s.key - 60_000); expect(s.fact).toMatch(/ went .*m, and .*m$/); }
    expect(of('far').length + of('ride').length).toBeGreaterThan(2);
    for (const { s } of [...of('far'), ...of('ride')]) { expect(s.beats!.at(-1)!.mode).toBe('rest'); s.beats!.forEach((b, i, list) => { if (i) expect(b.from).toBe(list[i - 1].to); }); }
    expect(of('far').some(({ s }) => s.beats!.some((b) => b.mode === 'train')), 'with the lines they took').toBe(true);
  });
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
      for (const route of r.routes) route.forEach((s, i) => { if (i) { const was = route[i - 1]; expect(s.at).toBeGreaterThanOrEqual(was.at); if (!s.gap && distanceM(was, s) > 25) expect(distanceM(was, s) / Math.max(1, (s.at - was.at) / 1000)).toBeLessThan(9); } });
      for (const m of r.moments) if (m.kind === 'caught' && m.who.length > 1) expect(distanceM(whereAt(r.routes[m.who[0]], m.at)!, whereAt(r.routes[m.who[1]], m.at)!)).toBeLessThan(80);
    }
  });
});
