import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { distanceM } from '../src/geo';
import { readGround } from '../src/ground';
import { THINGS } from '../src/hunts';
import { cut, DODGE_M, dodges, headStart, LEAST_MS, MOST_MS, sideAt, SPOT_MS, ZONE_APART, ZONE_FIRST, ZONES_LEAST } from '../src/replay/cut';
import { madeUpGame, type Kit } from '../src/replay/example';
import { inksOf, pinsOf } from '../src/replay/atlas';
import { figured, lapOf, recallAt, Timeline, zoneOf } from '../src/replay/timeline';
import { whereAt } from '../src/replay/route';
import { Network } from '../src/transport';

const json = (name: string) => JSON.parse(readFileSync(`public/${name}.json`, 'utf8'));
const kit: Kit = { net: new Network(json('transport')), ground: readGround(json('ground')), walks: json('streets'), things: Object.keys(THINGS), thing: (id) => THINGS[id]?.name ?? 'something' };
const dice = (seed: number) => { let s = seed; return () => { s = (s * 1_664_525 + 1_013_904_223) % 4_294_967_296; return s / 4_294_967_296; }; };

describe('made-up games', () => {
  it('follow a race, a long trip and the exits opening from start to finish, and show every photo', { timeout: 60_000 }, () => {
    const all = (['zombies', 'classic'] as const).flatMap((kind) => [1, 2, 3, 4, 5, 6, 7, 8, ...(kind === 'zombies' ? [10, 11, 12, 13] : [])].map((n) => madeUpGame(kind, { ...kit, photo: () => 'aGVsbG8=', selfie: () => 'aGVsbG8=' }, dice(n * 7_919)).replay));
    const films = all.map((r) => ({ r, shots: cut(r) })), of = (kind: string) => films.flatMap(({ r, shots }) => shots.filter((s) => s.kind === kind).map((s) => ({ r, s })));
    const lost: string[] = [], gaps: number[] = []; let ties = 0, buses = 0;
    for (const { r, shots } of films) {
      for (const m of r.moments) if (m.snaps) expect(shots.some((s) => s.key === m.at && s.photos === m.snaps), 'every photo is shown').toBe(true);
      const flag = shots.findIndex((s) => s.kind === 'flag' && /exits/.test(s.words));
      if (flag >= 0) expect(shots[flag + 1].kind, 'the exits come straight after the third flag').toBe('exits');
      const line = new Timeline(r, shots, { w: 390, h: 800 });
      if (process.env.SAY) console.log('LEN', r.game, r.players.length, Math.round(line.ms / 1000), shots.map((s) => s.kind).join(' '));
      expect(line.ms).toBeLessThan(MOST_MS + 15_000); expect(line.ms).toBeGreaterThan(LEAST_MS - 15_000);
      // The zone closing in is a break between parts of the story, so there's always enough in between. Anything left out is made up for by the next one.
      const rings = shots.flatMap((s, i) => (s.rings ? [{ s, i, n: s.rings[0] }] : []));
      if (r.zones.length === 5) { expect(rings.length).toBeGreaterThanOrEqual(ZONES_LEAST); expect(rings.at(-1)!.n).toBe(4); }
      let seen = -1;
      rings.forEach(({ s, i, n }, k) => {
        expect(n).toBeGreaterThan(seen);
        if (n > seen + 1) expect(s.was!.r).toBe(r.zones[seen + 1].from.r); else expect(s.was).toBeUndefined();
        seen = n;
        expect(s.from).toBeGreaterThanOrEqual(r.zones[n].begin); expect(s.to).toBeLessThanOrEqual(r.zones[n].end); expect(s.to - s.from, `zone ${n} has time to move`).toBeGreaterThan(20_000);
        const since = k ? i - rings[k - 1].i - 1 : i - 1;
        gaps.push(since - (k ? ZONE_APART : ZONE_FIRST));
      });
      // Every catch is in, and every showdown shows who won it and then who lost it.
      for (const m of r.moments) if (m.kind === 'caught') expect(shots.some((s) => s.kind === 'caught' && s.key === m.at && s.who[0] === m.who[0]), `${m.title} is shown`).toBe(true);
      // So is anyone who takes a bus from inside the last zone once it has closed in, from waiting for it until they're off it again. Nobody else is.
      const final = r.zones.at(-1), on = (b: (typeof r.trips)[number]) => whereAt(r.routes[b.who], b.from)!;
      for (const b of r.trips) if (b.mode === 'bus') {
        const s = shots.find((x) => x.kind === 'bus' && x.key === b.from && x.who[0] === b.who), away = r.game === 'zombies' && !!final && final.r <= 300 && b.from >= final.end && r.players[b.who].side === 'runner' && distanceM(on(b), final) <= final.r;
        expect(!!s, `${r.players[b.who].name} at ${b.from}`).toBe(away);
        if (!s) continue;
        buses++;
        expect(s.from).toBeLessThan(b.from); expect(s.to).toBeGreaterThanOrEqual(b.to); expect(b.to).toBeGreaterThan(b.from);
        expect(s.title).toMatch(/ escapes on a bus$/); expect(s.words).toMatch(/^The [A-Z]*\d+/);
      }
      for (const m of r.moments) if (m.kind === 'lost') {
        const k = shots.findIndex((s) => s.kind === 'lost' && s.who[0] === m.who[0] && Math.abs(s.key - m.at) < 10_000);
        expect(k).toBeGreaterThan(0);
        // When nobody won, one clip follows everyone.
        if (m.began !== undefined) { ties++; expect(m.who.length).toBeGreaterThan(1); expect(m.title).toBe('Nobody found one'); expect(shots[k].intro?.title).toMatch(/^Find /); continue; }
        expect(shots[k - 1]).toMatchObject({ kind: 'found' });
        // It's one continuous shot: time stands still, and the camera never goes back up to the map.
        expect(shots[k].from).toBe(shots[k - 1].to);
        const low = line.pieces.find((p) => p.join === 'low' && p.from === shots[k].from)!;
        expect(line.gameAt(low.start)).toBe(line.gameAt(low.start + low.ms - 1)); for (let t = low.start; t < low.start + low.ms; t += 100) expect(line.cameraAt(t).zoom).toBeGreaterThan(14.6);
        expect(shots[k - 1].who[0]).not.toBe(m.who[0]);
      }
      // Nobody it's about is ever lost from a close-up, however they turn.
      for (const p of line.pieces) if (p.shot?.who.length && !p.shot.beats && !['snap', 'above', 'duel', 'hunter'].includes(p.style)) for (let t = p.start + 200; t < p.start + p.ms - 100; t += 100) {
        const c = line.cameraAt(t), who = whereAt(r.routes[p.shot.who[p.style === 'stalk' ? 1 : 0]], line.gameAt(t));
        if (figured(c.zoom) < 1 || !who || who.gap) continue;
        // They fade in and out as they come up from the Tube or go down.
        if ([-200, 200].some((d) => whereAt(r.routes[p.shot!.who[p.style === 'stalk' ? 1 : 0]], line.gameAt(Math.min(p.start + p.ms - 1, Math.max(p.start, t + d))))?.gap)) continue;
        const RAD = Math.PI / 180, metres = (78_271.517 * Math.cos(c.lat * RAD)) / 2 ** c.zoom, away = 1_200 * metres, dx = (who.lng - c.lng) * Math.cos(c.lat * RAD) * 111_195, dy = (who.lat - c.lat) * 111_195, turn = c.bearing * RAD, tilt = c.pitch * RAD;
        const across = dx * Math.cos(turn) - dy * Math.sin(turn), ahead = dx * Math.sin(turn) + dy * Math.cos(turn), depth = away + ahead * Math.sin(tilt), x = (across * away) / depth / metres, y = (ahead * Math.cos(tilt) * away) / depth / metres;
        if (Math.abs(x) > 390 * 0.42 || Math.abs(y) > 800 * 0.42) lost.push(`${p.shot.kind} ${p.style} ${Math.round(t - p.start)}/${p.ms} ${Math.round(x)},${Math.round(y)}`);
      }
      // Once it says who was caught or how many are left, it never goes back to before that.
      shots.forEach((s, i) => { const said = Math.max(...shots.slice(0, i).filter((o) => ['caught', 'alone'].includes(o.kind)).map((o) => o.key), -Infinity); if (!s.beats && !s.rings) expect(s.key, `${s.kind} goes back too far`).toBeGreaterThanOrEqual(said); });
      // A race, a meeting and a showdown all say what they are before anyone moves, and aren't shown starting on their own as well.
      for (const p of line.pieces) if (p.shot?.began !== undefined && p.shot.kind !== 'dare') {
        expect(p.shot.intro?.title, p.shot.kind).toBeTruthy();
        expect(line.gameAt(p.start + 2_000)).toBe(line.gameAt(p.start));
        expect(shots.some((s) => ['together', 'racing', 'showdown'].includes(s.kind) && s.key === p.shot!.began)).toBe(false);
        // Nobody can tell who will win a showdown until just before they do.
        if (p.shot.kind === 'found') { expect(p.shot.who.length).toBeGreaterThan(1); expect(line.cameraAt(line.keyOf(p) - 2_600).zoom).toBeLessThan(17.5); }
      }
      // However many close in, it's one circle that only ever shrinks.
      for (const p of line.pieces) if (p.shot?.rings) {
        const sizes = Array.from({ length: 60 }, (_, k) => line.wallAt(p.start + ((p.ms - 1) * k) / 59));
        sizes.forEach((w, k) => { if (k) expect(w.now!.r).toBeLessThanOrEqual(sizes[k - 1].now!.r); });
        if (p.shot.was) { expect(sizes[0].now!.r).toBeCloseTo(p.shot.was.r, -2); expect(new Set(sizes.map((w) => w.aim!.r)).size, 'straight to the last one').toBe(1); expect(sizes[59].now!.r).toBeCloseTo(zoneOf(r, p.shot.to)!.r, -1); }
      }
      for (const p of line.pieces) if (p.shot?.setup) {
        const main = line.pieces.slice(line.pieces.indexOf(p)).find((q) => q.shot && !q.shot.setup)!;
        expect(p.to, 'a build-up is over before it happens').toBeLessThanOrEqual(main.shot!.key - 9_000);
        expect(main.hard, 'and cuts to it').toBe(true);
        expect(p.shot!.title, 'without giving it away').not.toMatch(/caught|catches|Close call|escape|trap|flag|exit/);
      }
      for (let t = 50; t < line.ms; t += 50) if (line.cameraAt(t).zoom < 17.5 && line.cutsAt(t).length) throw new Error(`buildings are cut open from far away, at ${t}`);
      // Nobody turns back into a dot after a build-up, and the camera is there before anything happens.
      for (const p of line.pieces) if (p.shot && !p.shot.setup) {
        if (p.hard && p.style !== 'snap') expect(figured(line.cameraAt(p.start + 200).zoom), `${p.shot.kind} ${p.style} starts close up`).toBeGreaterThan(0.95);
        if (['caught', 'close', 'trap', 'found', 'lost', 'race', 'meet', 'pass', 'escaped'].includes(p.shot.kind) && p.shot.key > p.shot.from && !(['found', 'lost'].includes(p.shot.kind) && p.shot.began !== undefined)) expect(figured(line.cameraAt(line.keyOf(p) - 1_600).zoom), `${p.shot.kind} ${p.style} gets there early`).toBeGreaterThan(0.95);
      }
      for (const p of line.pieces) if (p.style === 'reveal') {
        const path = Array.from({ length: 100 }, (_, k) => line.cameraAt(p.start + ((p.ms - 120) * k) / 99)), lap = lapOf(r, p.shot!);
        for (const e of r.exits) expect(Math.min(...path.map((c) => distanceM(c, e))), 'it goes past every exit').toBeLessThan(345);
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
    expect(lost).toEqual([]);
    expect(gaps.filter((g) => g < 0).length / gaps.length, 'the zone hardly ever closes in too soon after the last time').toBeLessThan(0.15);
    // Following somebody goes up to the flat map, and a fade is a cut in the dark.
    const joins = films.flatMap(({ r, shots }) => { const line = new Timeline(r, shots, { w: 390, h: 800 }); return line.pieces.filter((p) => p.join).map((p) => ({ line, p })); });
    for (const join of ['follow', 'fade', 'glide'] as const) expect(joins.some(({ p }) => p.join === join), join).toBe(true);
    for (const { line, p } of joins) { if (p.join === 'fade') expect(line.cuts).toContain(p.start + p.ms / 2); if (p.join === 'follow') { const c = line.cameraAt(p.start + p.ms / 2); expect(c.pitch).toBeLessThan(4); expect(c.zoom).toBeLessThan(16.2); } }
    // A near miss is a chaser who came close to a trap that was still set, and never went in.
    const misses = films.flatMap(({ r }) => dodges(r).map((m) => ({ r, m })));
    expect(misses.length).toBeGreaterThan(1); expect(of('dodge').length).toBeGreaterThan(0);
    for (const { r, m } of misses) {
      const trap = r.traps[m.trap], [who] = m.who;
      expect(trap.manual).toBeFalsy(); expect(sideAt(r, who, m.at)).toBe('chaser');
      expect(m.metres).toBeGreaterThan(0); expect(m.metres).toBeLessThanOrEqual(DODGE_M);
      expect(m.at).toBeGreaterThan(trap.set); expect(m.at).toBeLessThan(trap.at ?? Infinity);
      if (trap.hit === who) expect(trap.at! - m.at).toBeGreaterThanOrEqual(180_000);
      expect(m.title).toBe(`${r.players[who].name} just misses a trap`);
    }
    // Which zone it is only matters to the game, so no number is ever shown. And there's one exit more than there are pairs of chasers.
    for (const { r, shots } of films) { for (const x of [...shots, ...r.moments]) expect(x.title).not.toMatch(/^Zones? \d/); if (r.game === 'classic') expect(r.exits).toHaveLength(r.players.length > 3 ? 3 : 2); }
    // Every trap is drawn with its own sign, and one only goes off at its edge.
    for (const { r } of films) for (const t of r.traps) { expect(t.icon, t.title).toBeTruthy(); if (t.at !== null && t.hit !== undefined && !t.manual) expect(distanceM(whereAt(r.routes[t.hit], t.at)!, t)).toBeLessThan(t.r + 15); }
    // A race or a rendezvous starts at the place itself, goes up to the flat map, and comes down for the end.
    for (const { r, shots } of films) { const line = new Timeline(r, shots, { w: 390, h: 800 }); for (const p of line.pieces) if (p.style === 'duel' && p.shot?.place && ['race', 'meet'].includes(p.shot.kind) && !p.shot.setup) {
      const first = line.cameraAt(p.start + SPOT_MS * 0.6), high = line.cameraAt(p.start + SPOT_MS * 1.5);
      expect(distanceM(first, p.shot.place)).toBeLessThan(60); expect(first.zoom).toBeGreaterThan(17.5); expect(first.pitch).toBeGreaterThan(45);
      expect(high.pitch).toBeLessThan(5); expect(high.zoom).toBeLessThan(first.zoom - 1); expect(line.cameraAt(line.keyOf(p)).zoom).toBeGreaterThan(18);
      expect(line.gameAt(p.start + SPOT_MS), 'nobody moves yet').toBe(line.gameAt(p.start));
    } }
    expect(ties, 'nobody wins a showdown now and then').toBeGreaterThan(0);
    expect(buses, 'someone takes one').toBeGreaterThan(0);
    expect(of('race').length).toBeGreaterThan(1);
    for (const { s } of of('race')) { expect(s.from).toBeLessThan(s.key - 60_000); expect(s.fact).toMatch(/ went .*m, and .*m$/); }
    expect(of('far').length + of('ride').length).toBeGreaterThan(1);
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
      for (const dull of ['challenge', 'power', 'handicap', ...(kind === 'zombies' ? ['curse'] : [])]) expect(shots.some((s) => s.kind === dull), dull).toBe(false);
      if (kind === 'zombies') r.players.forEach((p, i) => expect(shots.some((s) => s.who.includes(i)), `${p.name} has a clip`).toBe(true));
      else {
        if (shots.some((s) => s.kind === 'journey')) expect(new Timeline(r, shots, { w: 390, h: 800 }).ms, 'only a quiet game checks in on people').toBeLessThan(LEAST_MS + 45_000);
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
