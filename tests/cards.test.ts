import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { purse, replay, type Setup } from '../src/game';
import { bearingDeg, distanceM, travel, type LatLng } from '../src/geo';
import type { Active, Dot, Table, World } from '../src/kit/card';
import { CARDS, clash, cursedLeft, drawCard, handSize, inHand, isFor, seeded, travelOf, working, wordsOf, type Held } from '../src/kit/card-engine';
import { start } from '../src/kit/challenge-engine';
import { TrapWatch } from '../src/kit/trap-watch';
import { TravelMode, type Journey } from '../src/kit/travel-mode';
import { TripSpotter } from '../src/trips';
import { parseBody, type Body, type Message } from '../src/net/room';
import { PLACES, STARTS } from '../src/places';
import { Network } from '../src/transport';

/* eslint-disable @typescript-eslint/no-explicit-any */
const net = new Network(JSON.parse(readFileSync('public/transport.json', 'utf8')));
const here = STARTS[4], MIN = 60_000;
const london: World = { now: 0, at: here, landmarks: PLACES, stations: net.stations, streets: [...net.stops, ...net.stations], hasCompass: true, random: seeded('test'), linesAt: (n) => net.linesAt(n), chasers: [], mode: 'foot', trains: [], canRide: true, noMap: false, inside: (p) => net.insideZone(p) };
const away: World = { ...london, landmarks: [], stations: [], streets: [], linesAt: () => [], inside: () => true };
const flags = PLACES.filter((p) => distanceM(p, here) > 1500).slice(0, 3).map((place, index) => ({ place, index }));
const dot = (p: LatLng, at = 0): Dot => ({ lat: p.lat, lng: p.lng, acc: 9, at });
const table = (world: World, chosen: string[] = []): Table => ({ world, runner: world.at, runnerHeading: 90, flags, chosen,
  chaserTeams: [travel(here, 90, 900)], hand: [{ key: 'k1', id: 'blur', title: 'Blur' }], pairs: ['Ash and Bea', 'Cy and Dot'], team: 0, draw: () => 'blur' });
const active = (over: Partial<Active<any>> = {}): Active<any> => ({
  data: null, now: 1000, playedAt: 0, elapsed: 1000, me: here, world: london, runnerAt: () => dot(here), rides: [], team: 0, together: false, hunted: false, left: 0, notes: {}, random: seeded('card'), ...over,
});
const set = (id: string, world = london) => {
  const { deck, file } = CARDS.get(id)!;
  // What chasers see during a challenge uses that challenge's own data.
  if (deck === 'event') return start(id.replace('during-', ''), { ...world, chasers: [dot(here)] })!.state;
  const chosen = file.choices?.(table(world)).map((c) => c.options[0]?.value) ?? [];
  return file.setUp ? file.setUp(table(world, chosen)) : null;
};

// ---------- Every file in the folders, whatever is in them ----------

describe.each([...CARDS.keys()])('card: %s', (id) => {
  const { deck, file } = CARDS.get(id)!;
  it('has everything it needs', () => {
    expect(file, 'the file must have "export default card({ ... })"').toBeTruthy();
    expect(file.title).toBeTruthy();
    expect(file.effect.length).toBeGreaterThan(10);
    expect([...CARDS.values()].filter((c) => c.file.title === file.title), 'two cards have the same title').toHaveLength(1);
    expect(file.chasers || file.runner || file.meterSpeed, 'the card does nothing').toBeTruthy();
    if (deck === 'cursed') expect(file.runner?.coins, 'a handicap must pay something').toBeGreaterThan(0);
    if (deck === 'cursed') expect(file.chasers, 'a handicap is for the runner').toBeUndefined();
    if (deck === 'curse') expect(file.chasers?.told, 'chasers must be told about a curse').toBeTruthy();
    if (deck === 'trap') {
      expect(['station', 'anywhere'], 'a trap must say where it can be set').toContain(file.trap?.at);
      expect(file.trap!.radiusM, 'GPS is only good to about 20 m').toBeGreaterThanOrEqual(30);
      expect(file.trap!.radiusM).toBeLessThanOrEqual(300);
      expect(file.chasers?.told, 'chasers must be told about a trap').toBeTruthy();
    } else expect(file.trap, 'only traps can be set').toBeUndefined();
    if (deck === 'trap') expect(file.choices, 'nobody can choose when a trap goes off').toBeUndefined();
  });
  it('can be played, sent to other phones and shown', () => {
    for (const world of file.needsStations || file.trap?.at === 'station' ? [london] : [london, away]) {
      const data = set(id, world);
      expect(data && typeof data === 'object' && 'say' in data, `refused: ${JSON.stringify(data)}`).toBeFalsy();
      expect(JSON.parse(JSON.stringify(data)), 'data must be plain').toEqual(data);
      expect(JSON.stringify(data).length, 'too much data to send').toBeLessThan(8_000);
      for (const me of [here, null]) for (const elapsed of [0, 60_000, file.lastsMs ?? 0]) {
        const a = () => active({ data, me, world, elapsed, now: elapsed });
        for (const words of [file.chasers?.told, file.runner?.told]) if (words) expect(typeof words === 'function' ? words(a()) : words).toBeTruthy();
        for (const real of [dot(here, elapsed), null]) for (const s of file.chasers?.sees?.(real, a()) ?? []) expect(Number.isFinite(s.lat + s.lng + s.acc + s.at)).toBe(true);
        file.chasers?.marks?.(a()).forEach((m) => expect(m.name).toBeTruthy());
        file.chasers?.until?.done(a());
      }
    }
  });
});

describe('the deck', () => {
  const all = [...CARDS].filter(([, c]) => ['curse', 'trap', 'power-up'].includes(c.deck) && c.file.zombies !== 'only').map(([id]) => id);
  it('holds curses, traps and power-ups together, and uses every card before repeating one', () => {
    const repeats = all.filter((id) => !CARDS.get(id)!.file.onePerGame);
    const words = new Set(all.map((id) => CARDS.get(id)!.file.onePerGame).filter(Boolean));
    const held: Held[] = [];
    for (let i = 0; i < repeats.length * 2 + words.size; i++) held.push({ id: drawCard(held, true, Math.random, false, false, true)! } as Held);
    for (const id of repeats) expect(held.filter((h) => h.id === id)).toHaveLength(2);
    for (const word of words) expect(held.filter((h) => CARDS.get(h.id)!.file.onePerGame === word), `${word} comes up once`).toHaveLength(1);
  });
  it('leaves out cards about the capture meter when there is none', () => {
    for (let i = 0; i < 300; i++) expect(CARDS.get(drawCard([], true, Math.random, false, true)!)!.file.meterSpeed).toBeUndefined();
  });
  it('leaves out cards that need stations when there are none, and all but power-ups at the end', () => {
    for (let i = 0; i < 200; i++) {
      const file = CARDS.get(drawCard([], false, Math.random)!)!.file;
      expect(!!file.needsStations || file.trap?.at === 'station').toBe(false);
      const last = CARDS.get(drawCard([], true, Math.random, true)!)!;
      expect([last.deck, !!last.file.needsFlags]).toEqual(['power-up', false]);
    }
  });
});

// ---------- Cards in a game ----------

const [R, A, B] = ['a', 'b', 'c'].map((c) => c.repeat(64));
const setup: Setup = { mode: 'full', start: here, startedAt: 0, headStartMs: 0, timeLimitMs: 120 * MIN, captureM: 40, captureFillMs: 10_000, runners: [R], teams: [[A, B]] };
const G = 'g'.repeat(64);
let n = 0;
const msg = (from: string, body: any): Message => ({ id: String(n++).padStart(4, '0'), from, at: Math.floor((body.at ?? body.sent ?? 0) / 1000) * 1000, body });
const step = (from: string, key: string, card: string, s: string, at: number, more = {}) =>
  msg(from, { type: 'card', game: G, key, step: s, deck: CARDS.get(card)?.deck ?? 'curse', card, cost: 0, place: null, data: null, locked: null, at, ...more });
const trip = (id: string, at: number, cost: number, undone = false) => msg(R, { type: 'trip', game: G, trip: id, mode: 'train', label: id, cost, undone, at, sent: at });
const play = (...m: Message[]) => replay([{ id: G, from: R, at: 0, body: { type: 'start', setup } as Body }, ...m]).game!;

/** Any card will do for the general rules, so deleting one can't break these. */
const any = (deck: string, ok = (_: any) => true) => [...CARDS].find(([, c]) => c.deck === deck && ok(c.file))?.[0] ?? '';
const CURSE = any('curse', (f) => f.lastsMs && !f.setUp);
const TRAP = any('trap', (f) => !f.setUp);

describe('cards in a game', () => {
  it.skipIf(!CURSE)('are paid for, held, played and run out', () => {
    const buy = step(R, 'k', CURSE, 'bought', 1000, { cost: 400 });
    expect(purse(play(buy)).coins).toBe(600);
    expect(play(buy).cards[0].state).toBe('held');
    const g = play(buy, step(R, 'k', CURSE, 'played', 2000));
    expect(working(g.cards, 2001)).toHaveLength(1);
    expect(working(g.cards, 2000 + CARDS.get(CURSE)!.file.lastsMs!)).toHaveLength(0);
  });
  it.skipIf(!TRAP)('only do what each side is allowed to do', () => {
    const buy = step(R, 'k', TRAP, 'bought', 1000);
    expect(play(step(A, 'k', TRAP, 'bought', 1000)).cards).toHaveLength(0);
    expect(play(buy, step(R, 'k', TRAP, 'played', 2000)).cards[0].state).toBe('held');
    const setIt = step(R, 'k', TRAP, 'set', 2000, { place: { name: 'Bank', lat: 51.51, lng: -0.09 } });
    expect(play(buy, setIt, step(R, 'k', TRAP, 'sprung', 3000)).cards[0].state).toBe('set');
    const g = play(buy, setIt, step(A, 'k', TRAP, 'sprung', 3000), step(B, 'k', TRAP, 'sprung', 3500));
    expect(g.cards[0]).toMatchObject({ state: 'played', playedAt: 3000, place: { name: 'Bank' }, sprungAt: { name: 'Bank' } });
    expect(play(buy, buy).cards).toHaveLength(1);
  });
  it.skipIf(!CARDS.has('pickpocket'))('pickpocket pays once', () => {
    const g = play(step(R, 'k', 'pickpocket', 'bought', 1000, { cost: 400 }), step(R, 'k', 'pickpocket', 'set', 2000), step(A, 'k', 'pickpocket', 'sprung', 3000), step(B, 'k', 'pickpocket', 'sprung', 3001));
    expect(purse(g).coins).toBe(1200);
  });
  it.skipIf(!CARDS.has('rail-replacement'))('rail replacement lasts until every chaser is free of it', () => {
    const base = [step(R, 'k', 'rail-replacement', 'bought', 1000), step(R, 'k', 'rail-replacement', 'set', 2000), step(A, 'k', 'rail-replacement', 'sprung', 3000)];
    expect(working(play(...base, step(A, 'k', 'rail-replacement', 'freed', 4000)).cards, 60 * MIN)).toHaveLength(1);
    expect(working(play(...base, step(A, 'k', 'rail-replacement', 'freed', 4000), step(B, 'k', 'rail-replacement', 'freed', 5000)).cards, 6000)).toHaveLength(0);
  });
  it.skipIf(!CARDS.has('free-ride'))('free ride pays for buses until its 800 coins run out, and never for trains', () => {
    const ride = [step(R, 'k', 'free-ride', 'bought', 1000), step(R, 'k', 'free-ride', 'played', 5000)];
    const bus = (id: string, sec: number, cost: number, undone = false) => { const [m] = [trip(id, sec, cost, undone)]; (m.body as { mode: string }).mode = 'bus'; return m; };
    expect(purse(play(...ride, bus('early', 4000, 300))).coins, 'before it was played').toBe(700);
    expect(purse(play(...ride, trip('t1', 6000, 300))).coins, 'a train').toBe(700);
    const some = play(...ride, bus('b1', 6000, 500), bus('b2', 7000, 200));
    expect(purse(some).coins).toBe(1000);
    expect(some.cards[0]).toMatchObject({ state: 'played', left: 100 });
    const used = play(...ride, bus('b1', 6000, 500), bus('b2', 7000, 400));
    expect(purse(used).coins, 'the last 100 is on them').toBe(900);
    expect(used.cards[0]).toMatchObject({ state: 'done', left: 0 });
    expect(purse(play(...ride, bus('b1', 6000, 700, true), bus('b2', 7000, 400))).coins, 'a trip taken back gives its share back').toBe(1000);
  });
  it('cards for two pairs only come up with two pairs, and some hit just one of them', () => {
    const paired = [...CARDS].filter(([, c]) => c.file.needsPairs).map(([id]) => id);
    const deckOf = (pairs: boolean) => { const seen = new Set<string>(); for (let i = 0; i < 1500; i++) seen.add(drawCard([], true, Math.random, false, false, pairs)!); return seen; };
    const [one, two] = [deckOf(false), deckOf(true)];
    for (const id of paired) expect([one.has(id), two.has(id)], id).toEqual([false, true]);
    for (const id of paired) {
      const { file } = CARDS.get(id)!;
      if (!file.chasers?.only) continue;
      const hit = [0, 1].filter((team) => isFor(file, active({ data: set(id), team })));
      expect(hit, id).toHaveLength(1);
      expect(file.chasers.others, `${id} must tell the other pair something`).toBeTruthy();
    }
  });
  it.skipIf(!CARDS.has('grounded'))('grounded lets a pair travel only while the other one is with them', () => {
    const { file } = CARDS.get('grounded')!;
    expect(travelOf(file, active({ data: { pair: 0 } })).trains?.no).toBe(true);
    expect(travelOf(file, active({ data: { pair: 0 }, together: true }))).toEqual({});
  });
  it.skipIf(!CARDS.has('split-network'))('split network leaves one pair trains and the other buses', () => {
    const { file } = CARDS.get('split-network')!;
    expect(Object.keys(travelOf(file, active({ data: { pair: 1 }, team: 1 })))).toEqual(['buses']);
    expect(Object.keys(travelOf(file, active({ data: { pair: 1 }, team: 0 })))).toEqual(['trains']);
  });
  it.skipIf(!CARDS.has('vampire'))('vampire pays once a minute, however many notice, up to its limit', () => {
    const base = [step(R, 'k', 'vampire', 'bought', 1000), step(R, 'k', 'vampire', 'set', 2000), step(A, 'k', 'vampire', 'sprung', 3000)];
    const pay = (from: string, n: number) => step(from, 'k', 'vampire', 'paid', 4000 + n * 10 + (from === A ? 0 : 1), { data: `0:${n}` });
    expect(purse(play(...base, pay(A, 1), pay(B, 1), pay(A, 2))).coins).toBe(1200);
    const all = play(...base, ...Array.from({ length: 12 }, (_, i) => i + 1).map((n) => pay(A, n)));
    expect(purse(all).coins).toBe(2000);
    expect(working(all.cards, 9000)).toHaveLength(0);
    expect(working(play(...base).cards, 60 * MIN)).toHaveLength(1);
  });
  it.skipIf(!CARDS.has('triple-penalty'))('handicaps pay at once and last', () => {
    const g = play(step(R, 'k', 'triple-penalty', 'bought', 1000), step(R, 'k', 'triple-penalty', 'played', 1001));
    expect(purse(g).coins).toBe(1800);
    expect(working(g.cards, 100 * MIN)).toHaveLength(1);
    expect(cursedLeft(g.cards, true)).not.toContain('triple-penalty');
    expect(inHand(play(step(R, 'k', 'triple-penalty', 'bought', 1000)).cards)).toHaveLength(0);
  });
  it.skipIf(!CARDS.has('deep-pockets'))('deep pockets makes room for one more, for good', () => {
    const g = play(step(R, 'k', 'deep-pockets', 'bought', 1000), step(R, 'k', 'deep-pockets', 'played', 2000));
    expect([handSize([], 0), handSize(g.cards, 100 * MIN)]).toEqual([3, 4]);
  });
  it.skipIf(!CARDS.has('odd-buses') || !CARDS.has('even-buses'))('odd and even buses cannot work together', () => {
    const g = play(step(R, 'k', 'odd-buses', 'bought', 1000), step(R, 'k', 'odd-buses', 'played', 2000));
    expect(clash('even-buses', g.cards, 3000)).toBe('Odd buses');
    expect([clash('even-buses', g.cards, 46 * MIN), clash('blackout', g.cards, 3000)]).toEqual([null, null]);
  });
  it('can be thrown away, and a trap that misses is used up', () => {
    expect(inHand(play(step(R, 'k', 'blur', 'bought', 1000), step(R, 'k', 'blur', 'dropped', 2000)).cards)).toHaveLength(0);
    const g = play(step(R, 'k', TRAP, 'bought', 1000), step(R, 'k', TRAP, 'set', 2000), step(R, 'k', TRAP, 'fired', 3000), step(R, 'k', TRAP, 'done', 4000));
    expect(g.cards[0]).toMatchObject({ state: 'done', firedAt: 3000, setAt: 2000 });
  });
  it('can be traded in once every flag is in, if they are no use by then', () => {
    const flags = [0, 1, 2].map((flag) => msg(R, { type: 'flag', game: G, flag, at: 3000 + flag }));
    const held = step(R, 'k', TRAP, 'bought', 1000), sold = step(R, 'k', TRAP, 'sold', 5000, { data: 290 });
    const worth = (data: unknown) => purse(play(held, ...flags, step(R, 'k', TRAP, 'sold', 5000, { data }))).coins - 1000;
    expect(purse(play(held, ...flags, sold, step(R, 'k', TRAP, 'sold', 5001, { data: 400 }))).coins).toBe(1290);
    expect([200, 400, 9000, 205, -10, null, 'x'].map(worth)).toEqual([200, 400, 200, 200, 200, 200, 200]);
    expect(inHand(play(held, ...flags, sold).cards)).toHaveLength(0);
    expect(purse(play(held, sold)).coins, 'not before the third flag').toBe(1000);
    const useful = [...CARDS].find(([, c]) => c.deck === 'power-up' && !c.file.needsFlags);
    if (useful) expect(purse(play(step(R, 'k', useful[0], 'bought', 1000), ...flags, step(R, 'k', useful[0], 'sold', 5000))).coins).toBe(1000);
  });
  it('from a newer or broken version are ignored', () => {
    const g = play(step(R, 'k', 'not-a-card', 'bought', 1000), step(R, 'k', 'not-a-card', 'played', 2000));
    expect(working(g.cards, 3000)).toHaveLength(0);
    expect(parseBody({ type: 'card', game: 'a'.repeat(64), key: 'k', step: 'stolen', deck: 'curse', card: 'blur', cost: 0, place: null, data: null, locked: null, at: 1 })).toBeNull();
  });
});

// ---------- The cards we have now. Each is skipped if its file has gone. ----------

const ride = (over: object) => ({ mode: 'bus' as const, from: here, to: here, stops: 0, station: null, at: 500, ...over });
const about = (id: string, title: string, test: (file: any) => void) => it.skipIf(!CARDS.has(id))(`${id}: ${title}`, () => test(CARDS.get(id)?.file));
describe('what they do', () => {
  about('blur', 'the runner is always in the circle, anywhere in it, and it jumps about', (f) => {
    const every = f.chasers.freshEveryMs, off: number[] = [];
    for (let i = 0; i < 600; i++) {
      const see = (elapsed = 0) => f.chasers.sees(dot(here), active({ elapsed, random: seeded(`k${i}`) }))[0];
      off.push(distanceM(see(), here) / see().areaM);
      expect(see()).toEqual(see(every - 1)); // the same for everyone until it moves
      expect(distanceM(see(), see(every))).toBeGreaterThan(0);
      expect(distanceM(see(every), here)).toBeLessThan(see().areaM);
    }
    expect(Math.max(...off)).toBeLessThan(1);
    expect(off.filter((o) => o < 0.25).length / off.length).toBeLessThan(0.12); // hardly ever near the middle
  });
  about('echo', 'shows three minutes ago', (f) => {
    const old = travel(here, 0, 200);
    const [s] = f.chasers.sees(dot(here, 500_000), active({ now: 500_000, runnerAt: (t: number) => (t === 320_000 ? dot(old, 319_000) : null) }));
    expect(distanceM(s, old)).toBeLessThan(1);
    expect(s.at).toBe(499_000);
  });
  about('detour', 'is about 500 m away, stays put, and ends on arrival', (f) => {
    for (const p of [...STARTS, ...PLACES]) for (const seed of ['a', 'b', 'c']) {
      const notes: any = {};
      const go = (me: LatLng, use = notes) => f.chasers.until.done(active({ me, notes: use, random: seeded(seed) }));
      expect(go(p)).toBe(false);
      const { target } = notes;
      expect(distanceM(target, p)).toBeGreaterThan(349);
      expect(distanceM(target, p)).toBeLessThan(651);
      expect(go(travel(p, 0, 50))).toBe(false);
      expect(notes.target).toBe(target);
      expect(go(target)).toBe(true);
    }
  });
  about('flag-swap', 'finds a closer flag', (f) => {
    const out = f.setUp(table(london, ['1']));
    expect(out.flag).toBe(1);
    expect(distanceM(out.place, here)).toBeLessThan(distanceM(flags[1].place, here) * 0.6);
  });
  about('rail-replacement', 'five stops frees them', (f) => {
    expect([4, 5].map((stops) => f.chasers.until.done(active({ rides: [ride({ stops })] })))).toEqual([false, true]);
  });
  about('u-turn', 'frees them once a ride ends further away', (f) => {
    const [near, far] = [travel(here, 0, 500), travel(here, 0, 1_500)];
    expect(f.chasers.until.done(active({ rides: [ride({ from: far, to: near })] }))).toBe(false);
    expect(f.chasers.until.done(active({ rides: [ride({ from: near, to: far })] }))).toBe(true);
  });
  about('local-lines', 'names the lines at each pair\'s nearest station', (f) => {
    const oxford = net.stations.find((s) => s.name.startsWith('Oxford Circus'))!;
    const bank = net.stations.find((s) => s.name === 'Bank')!;
    const data = f.setUp({ ...table(london), chaserTeams: [travel(oxford, 0, 60), null, travel(bank, 0, 30)] });
    expect(data.teams[0].lines).toEqual(['Bakerloo', 'Central', 'Victoria']);
    expect(f.chasers.told(active({ data, team: 0 }))).toContain('Bakerloo, Central, Victoria');
    expect(f.chasers.told(active({ data, team: 2 }))).toContain('Northern');
    expect(f.setUp({ ...table(london), chaserTeams: [null] })).toHaveProperty('say');
  });
  about('dead-zone', 'no map near stations or underground', (f) => {
    const at = (me: LatLng | null, mode = 'foot') => f.chasers.hides(active({ me, world: { ...london, mode: mode as 'foot' } }));
    const angel = net.stations.find((s) => s.name === 'Angel')!;
    expect([at(travel(angel, 0, 50)), at(travel(angel, 0, 90)), at(null), at(travel(angel, 0, 300), 'train')]).toEqual([['map'], [], ['map'], ['map']]);
  });
  about('duplicate', 'cannot copy a card that comes up once a game', (f) => {
    const hand = [{ key: 'a', id: 'odd-buses', title: 'Odd buses', once: true }, { key: 'b', id: 'blur', title: 'Blur' }];
    expect(f.choices({ ...table(london), hand })[0].options.map((o: any) => o.value)).toEqual(['blur']);
    expect(f.setUp({ ...table(london, ['odd-buses']), hand })).toHaveProperty('say');
  });
  about('short-names', 'counts letters, not brackets', (f) => {
    const ends = (station: string) => f.runner.until(active({ rides: [ride({ mode: 'train', station })] }));
    expect(['Bank', 'Victoria', "St. Paul's", 'Oxford Circus', 'Embankment'].map(ends)).toEqual([true, true, true, false, false]);
    expect(['Bank', 'Oxford Circus'].map((s) => f.runner.stations(s))).toEqual([true, false]);
  });
  about('during-hideout', 'the runner is in the circle, then nowhere for 30 seconds', (f) => {
    const data = { centre: here }, at = (elapsed: number) => f.chasers.sees(dot(here), active({ data, elapsed }));
    expect([at(1_000).length, at(12 * MIN - 1).length, at(12 * MIN).length]).toEqual([1, 1, 0]);
    expect([f.lastsMs, f.runner.fromMs]).toEqual([12.5 * MIN, 12 * MIN]);
    expect(f.chasers.told(active({ data, elapsed: 12 * MIN }))).not.toBe(f.chasers.told(active({ data })));
  });
  for (const [id, far] of [['follow-the-rat', 750], ['follow-the-pigeon', 2_000]] as const) about(id, 'the right way, from anywhere, without leaving the map', (f) => {
    for (const p of [...STARTS, ...PLACES]) {
      const data = f.setUp({ ...table(london), runner: p });
      const done = (way: number, m: number) => f.runner.until(active({ data, me: travel(p, data.bearing + way, m) }));
      expect([done(0, far - 10), done(0, far + 10), done(90, far * 2), done(180, far * 2)]).toEqual([false, true, false, false]);
      expect(net.insideZone(travel(p, data.bearing, far))).toBe(true);
      expect(f.runner.beyond(active({ data }))).toEqual({ from: data.from, bearing: data.bearing, metres: far });
      expect(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']).toContain(f.runner.caption(active({ data })));
    }
  });
  it('one broken card does not stop the game', () => expect(wordsOf(() => { throw new Error('broken on purpose'); }, active(), 'x')).toBe(''));
});

describe('springing a trap', () => {
  const angel = net.stations.find((s) => s.name.startsWith('Angel'))!;
  const nearest = (p: LatLng) => { const i = net.nearestStation(p, 400); return i === null ? null : net.stations[i].name; };
  const at = (m: number, t: number) => ({ ...travel(angel, 0, m), at: t });
  const go = (kind: 'station' | 'anywhere', radiusM: number) => (w: TrapWatch, now: number, lost = false, setAt = 0) =>
    w.touched({ key: 'k', place: angel, at: kind, radiusM, setAt }, now, lost, nearest) !== null;
  const station = go('station', 120), anywhere = go('anywhere', 50);
  /** A chaser who was well away when the trap was placed. */
  const arriving = () => { const w = new TrapWatch(); w.feed(at(900, 1)); anywhere(w, 1); return w; };
  /** Moves in a straight line past the middle, and says whether it ever went off, and where. */
  const pass = (touched: typeof station, mps: number, side = 0) => {
    const w = new TrapWatch();
    for (let m = -300; m <= 300; m += mps) {
      const t = 100_000 + ((m + 300) / mps) * 1000;
      w.feed({ ...travel(travel(angel, 90, side), 0, m), at: t });
      if (touched(w, t)) return m;
    }
    return null;
  };

  it('station: happens on going in, and on waiting beside it', () => {
    const w = arriving();
    w.feed(at(110, 1_000));
    expect(station(w, 20_000, true)).toBe(false);
    expect(station(w, 27_000, true)).toBe(true);
    const small = arriving();
    small.feed(at(110, 1_000));
    expect(go('station', 100)(small, 27_000, true)).toBe(false); // outside a smaller circle
    const v = arriving();
    v.feed(at(20, 1_000));
    expect(station(v, 5_000)).toBe(false);
    expect(station(v, 77_000)).toBe(true);
  });
  it('station: happens on a train trip to or from it', () => {
    const w = arriving();
    w.trip('Oval', angel.name, 1_000, 300_000);
    expect(station(w, 300_001)).toBe(true);
    expect(anywhere(w, 300_001)).toBe(false);
    const early = arriving();
    early.trip(angel.name, 'Oval', 1_000, 300_000);
    expect(station(early, 300_001, false, 100_000)).toBe(false); // left before it was set
  });
  it('station: does not happen on walking or riding past, or standing further off', () => {
    for (const mps of [1.1, 1.4, 6]) expect(pass(station, mps)).toBeNull();
    const s = new TrapWatch();
    s.feed(at(90, 1_000));
    expect(station(s, 600_000)).toBe(false);
  });
  it('anywhere: happens within a few seconds of walking into the circle', () => {
    expect(pass(anywhere, 1.4)).toBeGreaterThan(-51);
    expect(pass(anywhere, 1.4)).toBeLessThan(-40);
    expect(pass(go('anywhere', 100), 1.4)).toBeLessThan(-90); // a bigger circle goes off sooner
    expect(pass(anywhere, 1.4, 60)).toBeNull(); // passed 60 m to the side
  });
  it('by hand: only works with someone inside, once it is ready', () => {
    const fire = (w: TrapWatch, now: number, firedAt: number | null) => w.touched({ key: 'k', place: angel, at: 'anywhere', radiusM: 100, setAt: 0, manual: true, firedAt }, now, false, nearest) !== null;
    const w = arriving();
    w.feed(at(60, 100_000));
    expect(fire(w, 200_000, null)).toBe(false);
    expect(fire(w, 200_000, 199_000)).toBe(true);
    expect(fire(w, 220_000, 199_000)).toBe(false); // too late to say so
    expect(fire(w, 30_500, 20_000)).toBe(false); // not ready yet
    w.feed(at(140, 230_000));
    expect(fire(w, 231_000, 230_500)).toBe(false);
  });
  it('anywhere: one bad GPS reading is not enough, and it takes 30 seconds to arm', () => {
    const w = arriving();
    w.feed(at(10, 100_000));
    expect(anywhere(w, 101_000)).toBe(false);
    w.feed(at(200, 102_000));
    expect(anywhere(w, 106_000)).toBe(false);
    const v = arriving();
    v.feed(at(10, 100_000));
    expect(anywhere(v, 129_000, false, 100_000)).toBe(false);
    expect(anywhere(v, 134_000, false, 100_000)).toBe(true);
  });
});

describe('a trap placed on top of a chaser', () => {
  const spot = { ...here, name: 'x' };
  const near = () => 'x';
  const at = (m: number, t: number) => ({ ...travel(spot, 0, m), at: t });
  const run = (kind: 'station' | 'anywhere', watch = new TrapWatch()) => {
    let now = 100_000;
    return {
      watch,
      /** Stays somewhere for a while, and says whether the trap went off. */
      stay(m: number, seconds: number, lost = false) {
        for (let i = 0; i < seconds; i++) {
          now += 1000;
          if (!lost) watch.feed(at(m, now));
          if (watch.touched({ key: 'k', place: spot, at: kind, radiusM: 50, setAt: 100_000 }, now, lost && i > 2, near)) return true;
        }
        return false;
      },
    };
  };
  it('ignores them until they have been gone for 30 seconds and come back', () => {
    for (const kind of ['anywhere', 'station'] as const) {
      const c = run(kind);
      expect(c.stay(10, 300)).toBe(false);
      expect(c.stay(80, 20)).toBe(false);
      expect(c.stay(10, 200)).toBe(false); // back too soon
      expect(c.stay(80, 40)).toBe(false);
      expect(c.stay(10, 90)).toBe(true);
    }
  });
  it('ignores them going into the station they were already at', () => {
    const c = run('station');
    expect(c.stay(10, 5)).toBe(false);
    expect(c.stay(10, 120, true)).toBe(false);
  });
  it('remembers this if the page reloads', () => {
    const c = run('anywhere');
    c.stay(10, 60);
    const saved = JSON.parse(JSON.stringify(c.watch.fair));
    expect(run('anywhere', new TrapWatch(false, saved)).stay(10, 60)).toBe(false);
    const d = run('anywhere');
    d.stay(200, 5);
    // This one walked in while their phone was locked, so it still counts.
    expect(run('anywhere', new TrapWatch(false, JSON.parse(JSON.stringify(d.watch.fair)))).stay(10, 60)).toBe(true);
  });
  it('still catches someone who walks in after it is placed', () => {
    const c = run('anywhere');
    expect(c.stay(80, 5)).toBe(false);
    expect(c.stay(10, 60)).toBe(true);
  });
});

describe('chasers on the move', () => {
  const st = (name: string) => net.stations.find((s) => s.name === name || s.name.startsWith(`${name} `))!;
  const line = ['Westminster', 'Embankment', 'Temple', 'Blackfriars'].map(st);
  const nearest = (p: LatLng, within = 320) => { const i = net.nearestStation(p, within); return i === null ? null : net.stations[i].name; };
  /** A chaser's phone: one reading a second, with a little GPS wobble. */
  function phone(traps: { place: LatLng & { name: string }; at: 'station' | 'anywhere' }[]) {
    const spot = new TripSpotter(net, () => {}), mode = new TravelMode(), watch = new TrapWatch();
    const random = seeded('gps');
    const log = { sprung: [] as { name: string; mode: string; now: number }[], journeys: [] as Journey[], modes: new Set<string>() };
    let now = 1_000_000, at: LatLng = line[0], quietFor = 0;
    const step = (p: LatLng, signal: boolean) => {
      now += 1000; at = p;
      if (signal) {
        quietFor = 0;
        const fix = { ...travel(p, random() * 360, random() * 8), acc: 12, at: now };
        watch.feed(fix); spot.feed(fix);
        const j = mode.feed(fix, spot.pace);
        if (j) { log.journeys.push(j); watch.trip(nearest(j.from), nearest(j.to), j.left, j.at); }
      } else quietFor++;
      log.modes.add(mode.mode);
      traps.forEach((t, i) => {
        if (log.sprung.some((s) => s.name === t.place.name)) return;
        if (watch.touched({ key: String(i), place: t.place, at: t.at, radiusM: 120, setAt: 0 }, now, quietFor > 5, (p) => nearest(p, 400), mode.mode)) log.sprung.push({ name: t.place.name, mode: mode.mode, now });
      });
    };
    return {
      log, get now() { return now; },
      wait(s: number, signal = true) { for (let i = 0; i < s; i++) step(at, signal); },
      go(to: LatLng, mps: number, signal = true) {
        const from = at, far = distanceM(from, to), way = bearingDeg(from, to);
        for (let m = mps; m < far; m += mps) step(travel(from, way, m), signal);
        step(to, signal);
      },
      put(p: LatLng) { at = p; },
    };
  }
  const both = (p: LatLng & { name: string }) => [{ place: p, at: 'station' as const }];

  it.each([['the whole way', true, 10], ['the whole way', true, 14], ['only at stations', false, 10]])('a train with GPS %s sets off nothing at the stations it stops at (%s, %d m/s)', (_, signal, mps) => {
    const p = phone([...line.slice(1, 3).flatMap(both), { place: { ...line[1], name: 'anywhere trap' }, at: 'anywhere' }]);
    p.put(travel(line[0], 0, 150));
    p.go(line[0], 1.4);
    p.wait(40);
    for (const next of line.slice(1)) { p.go(next, mps, signal); p.wait(35); }
    expect(p.log.sprung).toEqual([]);
    expect([...p.log.modes]).toContain('train');
    p.go(travel(line[3], 0, 250), 1.4);
    expect(p.log.journeys).toHaveLength(1);
    expect(nearest(p.log.journeys[0].from)).toBe(line[0].name);
    expect(nearest(p.log.journeys[0].to)).toBe(line[3].name);
    expect(p.log.sprung).toEqual([]);
  });
  it('a long wait on a train at a station is not leaving it', () => {
    const p = phone([...both(line[2]), { place: { ...line[2], name: 'anywhere trap' }, at: 'anywhere' }]);
    p.put(line[0]); p.wait(40);
    p.go(line[1], 11); p.wait(30); p.go(line[2], 11); p.wait(300);
    expect(p.log.sprung).toEqual([]);
    p.go(line[3], 11); p.wait(30);
    expect(p.log.sprung).toEqual([]);
  });
  it('walking out of a station sets off its trap, once they are clear of the train', () => {
    const p = phone(both(line[2]));
    p.put(line[0]); p.wait(40);
    p.go(line[1], 11, false); p.wait(30); p.go(line[2], 11, false); p.wait(20);
    const arrived = p.now;
    p.go(travel(line[2], 0, 250), 1.4);
    expect(p.log.sprung.map((s) => s.mode)).toEqual(['foot']);
    expect(p.log.sprung[0].now - arrived).toBeLessThan(90_000);
  });
  it('walking in sets it off before the train leaves', () => {
    const p = phone(both(line[0]));
    p.put(travel(line[0], 0, 200));
    p.go(travel(line[0], 0, 60), 1.4);
    p.wait(40, false);
    expect(p.log.sprung.map((s) => s.mode)).toEqual(['foot']);
  });
  it('buses set off traps that go anywhere, but not station ones', () => {
    let tried = 0, went = 0;
    for (const { stops } of (net as any).data.buses.filter((b: any) => b.stops.length > 14).slice(0, 5)) {
      const path = stops.slice(0, 13).map((s: number) => net.stops[s]);
      const p = phone([{ place: { ...path[10], name: 'anywhere trap' }, at: 'anywhere' }, { place: { ...path[8], name: 'station trap' }, at: 'station' }]);
      p.put(path[0]); p.wait(30);
      for (const stop of path.slice(1)) { p.go(stop, 6); p.wait(12); }
      tried++;
      expect(p.log.sprung.map((s) => s.name)).not.toContain('station trap');
      if (p.log.sprung[0]?.mode === 'bus') went++;
    }
    expect(went).toBe(tried);
  }, 60_000);
  it('a bus rider has to get off, and only a bus rider', () => {
    const base = [step(R, 'k', TRAP, 'bought', 1000), step(R, 'k', TRAP, 'set', 2000)];
    expect(play(...base, step(A, 'k', TRAP, 'sprung', 3000, { bus: true })).cards[0].onBus).toBe(true);
    expect(play(...base, step(A, 'k', TRAP, 'sprung', 3000, { bus: false })).cards[0].onBus).toBe(false);
  });
});
