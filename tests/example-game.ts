/** Plays the invented game in tools/example-plan.ts through the real rules, and makes its replay. */
import { existsSync, readFileSync } from 'node:fs';
import { clockStart, replay as play, type Game, type Setup } from '../src/game';
import { distanceM, type LatLng } from '../src/geo';
import { groundAt, readGround } from '../src/ground';
import type { Body, Message } from '../src/net/room';
import { makeReplay } from '../src/replay/make';
import { whereAt, type Step } from '../src/replay/route';
import { Network } from '../src/transport';
import { groundFor, isEndgame, nextCentre, radiiFor, reachOf, stagesOf, zoneDue } from '../src/zombies';
import { CAUGHT, PLACES, PLAN, START, type PlaceName } from '../tools/example-plan';

const MIN = 60_000;
const at = (p: PlaceName): LatLng => ({ lat: PLACES[p][0], lng: PLACES[p][1] });
/** A Saturday afternoon. */
const WHEN = Date.UTC(2026, 9, 17, 13, 30);
const HEAD = 10 * MIN;

/** Random, but the same every time. */
function dice(seed: number) { let s = seed; return () => { s = (s * 1_664_525 + 1_013_904_223) % 4_294_967_296; return s / 4_294_967_296; }; }

function walk(stops: (typeof PLAN)[number]['stops'], walks: Record<string, number[][]>, roll: () => number): Step[] {
  const out: Step[] = [{ ...at(START), at: -HEAD }];
  let from: PlaceName = START, now = -HEAD;
  for (const [minute, to, how] of stops) {
    const there = minute * MIN;
    if (from === to) continue;
    const line = how === 'tube' ? null : (walks[`${from}-${to}`]?.map(([lat, lng]) => ({ lat, lng })) ?? [at(from), at(to)]);
    if (!line) {
      // Underground: last seen going in, next seen coming out.
      const leave = Math.max(now + 20_000, there - distanceM(at(from), at(to)) / 7 - 2 * MIN);
      out.push({ ...out.at(-1)!, at: leave, gap: false }, { ...at(to), at: there, gap: true });
    } else {
      const total = line.reduce((m, p, i) => m + (i ? distanceM(line[i - 1], p) : 0), 0);
      const leave = Math.max(now, there - (total / 1.35) * 1000);
      let gone = 0;
      if (leave > now + 1000) out.push({ ...out.at(-1)!, at: leave, gap: false });
      line.forEach((p, i) => {
        gone += i ? distanceM(line[i - 1], p) : 0;
        // GPS is never quite where you are.
        out.push({ lat: p.lat + (roll() - 0.5) * 0.00004, lng: p.lng + (roll() - 0.5) * 0.00006, at: leave + ((there - leave) * gone) / Math.max(1, total) + i });
      });
    }
    from = to; now = there;
  }
  return out;
}

export function exampleGame() {
  const walks = existsSync('tools/example-walks.json') ? (JSON.parse(readFileSync('tools/example-walks.json', 'utf8')) as Record<string, number[][]>) : {};
  const net = new Network(JSON.parse(readFileSync('public/transport.json', 'utf8')));
  const ground = readGround(JSON.parse(readFileSync('public/ground.json', 'utf8')))!;
  const ids = new Map(PLAN.map((p, i) => [p.name, String(i + 1).repeat(64)]));
  const id = (name: string) => ids.get(name)!, G = 'f'.repeat(64);
  const startedAt = WHEN - HEAD, T = (minute: number) => WHEN + minute * MIN;
  const paths = new Map(PLAN.map((p, i) => [p.name, walk(p.stops, walks, dice(i + 5)).map((s) => ({ ...s, at: s.at + WHEN }))]));
  const chasers = PLAN.filter((p) => p.chaser).map((p) => id(p.name));
  const radiiM = radiiFor(net.edge, PLAN.length);
  const setup: Setup = { mode: 'full', start: { ...at(START), name: 'Charing Cross' }, startedAt, introMs: 0, headStartMs: HEAD, timeLimitMs: 240 * MIN, captureM: 0, captureFillMs: 15_000, startingCoins: 1000, freeCards: 1, runners: PLAN.filter((p) => !p.chaser).map((p) => id(p.name)), teams: [chasers], zombies: { pace: 1, radiiM, fromM: Math.ceil(reachOf(net.edge, at(START))) } };
  let n = 0;
  const messages: Message[] = [];
  const say = (name: string, when: number, body: unknown) => messages.push({ id: n ? String(n++).padStart(64, '0') : (n++, G), from: id(name), at: Math.floor(when / 1000) * 1000, body: body as Body });
  say('Alex', startedAt, { type: 'start', setup });
  messages[0].id = G;
  PLAN.forEach((p) => say(p.name, startedAt - 60_000, { type: 'join', name: p.name, role: p.chaser ? 'chaser' : 'runner', phone: 'test' }));
  const z = (name: string, when: number, rest: object) => say(name, when, { type: 'zombie', game: G, at: when, n: 0, ...rest });
  const card = (name: string, when: number, key: string, step: string, deck: string, file: string, more = {}) => say(name, when, { type: 'card', game: G, key, step, deck, card: file, cost: 0, place: null, data: null, locked: null, at: when, ...more });
  const spotOf = (name: string, when: number) => { const p = whereAt(paths.get(name)!, when)!; return { lat: p.lat, lng: p.lng }; };

  for (const [name, minute] of CAUGHT) say(name, T(minute), { type: 'caught', game: G, how: 'touch', at: T(minute) });
  card('Sam', T(5), 'a', 'bought', 'trap', 'tail'); card('Sam', T(26), 'a', 'set', 'trap', 'tail', { place: { ...at('soho'), name: 'Soho Square' } });
  card('Theo', T(23.4), 'x', 'freed', 'trap', 'tail');
  card('Mia', T(3), 'b', 'bought', 'trap', 'pickpocket'); card('Mia', T(18), 'b', 'set', 'trap', 'pickpocket', { place: { ...at('stpauls'), name: 'St Paul’s' } });
  card('Zara', T(23.6), 'b', 'sprung', 'trap', 'pickpocket', { place: { ...at('stpauls'), name: 'St Paul’s' }, hits: [id('Zara')] });
  card('Priya', T(20), 'c', 'bought', 'curse', 'static'); card('Priya', T(72), 'c', 'played', 'curse', 'static', { hits: [id('Zara')] });
  card('Alex', T(28), 'd', 'bought', 'power-up', 'sixth-sense'); card('Alex', T(40), 'd', 'played', 'power-up', 'sixth-sense');
  say('Alex', T(36), { type: 'earn', game: G, label: 'Perfect loop', amount: 500, at: T(36) });
  z('Sam', T(54), { do: 'event', n: 0, kind: 'rendezvous', who: [id('Alex'), id('Sam')], place: { ...at('russell'), name: 'Russell Square' }, thing: null });
  z('Priya', T(75.5), { do: 'event', n: 1, kind: 'potato', who: [id('Priya'), id('Sam'), id('Alex')], place: null, thing: null });
  z('Priya', T(83), { do: 'pass', n: 1, to: id('Sam') });

  const game = (until = Infinity): Game => play(messages.filter((m) => m.at <= until)).game!;
  const roll = dice(42);
  for (let t = T(0); t < T(CAUGHT.at(-1)![1]); t += 30_000) {
    const g = game(t), due = zoneDue(g, t);
    if (due === null) continue;
    const alive = PLAN.filter((p) => g.runners.includes(id(p.name))).map((p) => spotOf(p.name, t + 8 * MIN));
    const before = due ? stagesOf(g)[due - 1].to : null;
    const c = nextCentre(radiiM[due], before, alive, [...net.stops, ...net.stations], (p) => net.insideZone(p), roll, groundFor(due, radiiM, (p) => groundAt(ground, p)))!;
    z('Alex', t, { do: 'zone', n: due, ...c, fromM: due ? g.z!.zones[due - 1].radiusM : Math.ceil(reachOf(net.edge, c)) });
  }
  const g = game(), end = g.end!.at;
  const routes = new Map(PLAN.map((p) => [id(p.name), paths.get(p.name)!]));
  return { game: g, messages, routes, end, began: clockStart(g), endgame: isEndgame(g, end - 1), replay: makeReplay({ game: g, messages, routes, flags: [], photos: [], now: end + 1000 }) };
}
