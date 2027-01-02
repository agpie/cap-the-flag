/** Turns a finished game and everyone's routes into a replay. Every phone makes the same one from the same messages. */
import { clockEnd, clockStart, endOf, everyone, headStart, scoreOf, type Game } from '../game';
import { distanceM, type LatLng } from '../geo';
import { CARDS } from '../kit/card-engine';
import { CHALLENGES } from '../kit/challenge-engine';
import type { Message } from '../net/room';
import type { Place } from '../places';
import type { Wearing } from '../hats';
import { BUS_RED, lineColour, lineName } from '../lines';
import { RULES } from '../settings';
import type { RailLeg } from '../transport';
import { shortStop } from '../transport';
import { stagesOf } from '../zombies';
import type { BusEnd, Moment, Player, Replay, Ride, Trip } from './types';
import { lengthM, markGaps, smooth, whereAt, type Step } from './route';

/** The nearest chaser gets the catch, if one was anywhere near. */
const CAUGHT_BY_M = 80;
const and = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export interface Parts {
  /** The game as it really was, not one player's view of it. */
  game: Game;
  messages: readonly Message[];
  routes: ReadonlyMap<string, readonly Step[]>;
  /** The runner's flags, which nobody else knew until now. */
  flags: readonly Place[];
  photos: { flag: number; jpeg: string }[];
  /** What to call a thing in a showdown. */
  thing?: (id: string) => string;
  /** Somewhere well known near a place, if there is anywhere. */
  near?: (p: LatLng) => string | null;
  /** Which lines a train trip took, and every station on the way. */
  rail?: (label: string, cost: number) => RailLeg[];
  /** The likeliest train between two places, for anyone who didn't pay for one. */
  guess?: (a: LatLng, b: LatLng) => RailLeg[];
  /** Which stops a bus picked someone up from and put them down at. */
  ends?: (route: string, a: LatLng, b: LatLng, stops: number) => { ends: [BusEnd, BusEnd]; sign: string } | null;
  /** Photos from shared challenges: which one, and who took it. */
  snaps?: readonly { n: number; from: string; jpeg: string; caption: string }[];
  now: number;
  /** Whose phone this is. */
  me?: string;
}

/** Going this fast, in metres a second, over this long, is a bus and not someone on foot. */
const BUS_MPS = 2.5, OVER_MS = 24_000;
/** When someone really got on a bus and off it again. The game only knows roughly when it set off, and how many stops it went. */
function busTimes(path: readonly Step[], about: number, stops: number, last: number): [from: number, to: number] {
  const guess = stops * 90_000, step = 4_000, quick = (at: number, ms: number) => { const a = whereAt(path, at), b = whereAt(path, at + ms); return !!a && !!b && !a.gap && !b.gap && distanceM(a, b) / (ms / 1_000) > BUS_MPS; };
  let from = about, to = 0;
  while (from < about + 90_000 && !quick(from, 8_000)) from += 2_000;
  if (from >= about + 90_000) from = about;
  // Traffic lights and other stops don't count as getting off.
  for (let at = from, slow = 0; at < about + guess * 2 + 240_000 && slow < 150_000; at += step) { if (quick(at, OVER_MS)) { to = at + OVER_MS; slow = 0; } else slow += step; }
  // It was already standing still for the end of that.
  if (to) while (to > from + 20_000 && !quick(to - 6_000, 6_000)) to -= 2_000;
  return [from, Math.min(last, to || about + guess)];
}

export const shortName = (name: string) => name.replace(/ \(bot\)$/, '');

export function makeReplay({ game: g, messages, routes, flags, photos, thing, near, rail, guess, ends: stopsOf, snaps = [], now, me }: Parts): Replay {
  const began = clockStart(g), end = endOf(g, now) ?? { how: 'cancelled' as const, at: now };
  const t = (at: number) => Math.round(at - began);
  const names = new Map<string, string>(), hats = new Map<string, Wearing>();
  const skips: { at: number; ms: number }[] = [];
  for (const { from, body } of messages) {
    if (body.type === 'join') { names.set(from, shortName(body.name)); if (body.hat) hats.set(from, body.hat); else hats.delete(from); }
    if (body.type === 'zombie' && body.game === g.id && body.do === 'skip') skips.push({ at: body.at, ms: body.ms });
  }
  const ids = [...new Set([...everyone(g), ...(g.z?.caught.map((c) => c.id) ?? [])])];
  // Catches come first to last, so the order is the same on every phone.
  const firstChasers = new Set((messages.find((m) => m.id === g.id)?.body as { setup?: { teams: string[][] } } | undefined)?.setup?.teams.flat() ?? g.teams.flat());
  const n = (id: string) => ids.indexOf(id);
  const nameOf = (id: string) => names.get(id) ?? 'Someone';
  // Skipping ahead in practice makes everything before it that much earlier.
  const real = (at: number) => at - skips.reduce((ms, s) => ms + (at <= s.at ? s.ms : 0), 0);
  const paths = ids.map((id) => markGaps((routes.get(id) ?? []).map((s) => ({ ...s, at: t(real(s.at)) })).filter((s) => s.at >= t(headStart(g)) && s.at <= t(end.at))));
  const at = (id: string, when: number) => whereAt(paths[n(id)] ?? [], t(when));

  const catches = new Map<string, number>();
  const catcher = (id: string, when: number, chasers: string[]): string | null => {
    const here = at(id, when);
    const near = here ? chasers.map((c) => ({ c, p: at(c, when) })).filter((x) => x.p).map(({ c, p }) => ({ c, m: distanceM(p!, here) })).sort((a, b) => a.m - b.m)[0] : null;
    if (!near || near.m > CAUGHT_BY_M) return null;
    catches.set(near.c, (catches.get(near.c) ?? 0) + 1);
    return near.c;
  };

  const moments: Moment[] = [];
  const add = (when: number, kind: Moment['kind'], who: string[], title: string, words = '', place?: LatLng | null, more: Partial<Moment> = {}) => {
    if (when > end.at) return;
    const spot = place ?? (who[0] ? at(who[0], when) : null), name = spot && near?.(spot);
    moments.push({ at: t(when), kind, who: who.map(n).filter((i) => i >= 0), title, ...(words ? { words } : {}), ...(place ? { place: { lat: place.lat, lng: place.lng } } : {}), ...(name ? { near: name } : {}), ...more });
  };
  const compass = !!g.z || g.captureM === 0;
  /** What a card did, told by someone else: "You gain 600 coins" becomes "Sam gains 600 coins". */
  const did = (file: { effect: string; effectCompass?: string }, owner: string) => {
    const words = ((compass && file.effectCompass) || file.effect).split(/(?<=\.) /).find((s) => !/^(Choose|Set) /.test(s)) ?? '';
    return words.replace(/^You (\w+)/, `${nameOf(owner)} $1s`).replace(/\byour\b/g, `${nameOf(owner)}’s`).replace(/\byou\b/g, nameOf(owner)).replace(/\.$/, '');
  };
  const runners = g.runners.map(nameOf);

  g.flagTimes.forEach((when, i) => add(when, 'flag', g.runners, `Flag ${i + 1} of ${RULES.flags}`, [flags[g.flags[i]]?.name ?? '', i === RULES.flags - 1 ? 'Now the exits open' : ''].filter(Boolean).join('. '), flags[g.flags[i]]));
  if (g.exits && g.flagTimes.length >= RULES.flags) add(g.flagTimes[RULES.flags - 1] + 1_000, 'exits', g.runners, 'Exits open', 'Now everyone knows where to go');
  for (const c of g.cards) {
    const file = CARDS.get(c.id)?.file, owner = c.owner ?? c.by;
    if (!file || !c.playedAt) continue;
    if (c.deck === 'trap') add(c.playedAt, 'trap', [c.by], `${nameOf(c.by)} walks into ${file.title}`, c.by === owner ? did(file, owner) : `${nameOf(owner)}’s trap. ${did(file, owner)}`, c.place ?? c.sprungAt, { by: n(owner), card: file.title, scene: file.scene ?? 'spin' });
    else if (c.deck === 'curse') add(c.playedAt, 'curse', c.hits ?? [...firstChasers], `${nameOf(owner)} curses ${c.hits ? and(c.hits.map(nameOf)) : 'the chasers'}`, `${file.title}. ${did(file, owner)}`, null, { by: n(owner), card: file.title });
    else if (c.deck === 'cursed') add(c.playedAt, 'handicap', [owner], file.title, `${nameOf(owner)} took the coins`, null, { card: file.title });
    else if (c.deck === 'power-up') add(c.playedAt, 'power', [owner], file.title, `Played by ${nameOf(owner)}`, null, { card: file.title });
  }
  const dares = new Set([...CHALLENGES.values()].map((c) => c.title));
  for (const e of g.money) {
    const who = e.by ?? g.runners[0];
    if (e.kind === 'earn' && dares.has(e.label)) add(e.at, 'challenge', [who], e.label, `${nameOf(who)} wins ${e.amount} coins`, at(who, e.at));
    if (e.kind === 'stray') add(e.at, 'stray', [who], 'Off the map', `${nameOf(who)} lost every coin`);
  }

  /** When each challenge began and ended, from the messages that tell everyone's phone the runner is busy. */
  const daresOf = (): NonNullable<Replay['dares']> => {
    const all: NonNullable<Replay['dares']> = [], open = new Map<string, number>();
    for (const { from, body } of messages) {
      if (body.type !== 'challenge' || body.game !== g.id || n(from) < 0) continue;
      const when = t(real(body.sent));
      if (body.busy) { if (!open.has(from)) open.set(from, when); continue; }
      const began = open.get(from);
      open.delete(from);
      if (began === undefined || when <= began) continue;
      const won = g.money.find((e) => e.kind === 'earn' && dares.has(e.label) && Math.abs(t(e.at) - when) < 20_000);
      if (won || body.penaltyUntil > body.sent) all.push({ who: n(from), from: began, to: when, won: !!won, ...(won?.kind === 'earn' ? { coins: won.amount } : {}) });
    }
    return all;
  };
  const zones: Replay['zones'] = [];
  if (g.z) {
    const stages = stagesOf(g);
    stages.forEach((s, k) => {
      if (!s.to || !s.from || s.startAt > t(end.at)) return;
      zones.push({ lat: s.to.lat, lng: s.to.lng, r: s.to.radiusM, from: { lat: s.from.lat, lng: s.from.lng, r: s.from.radiusM }, begin: Math.round(s.startAt), end: Math.round(s.endAt) });
      const last = k === stages.length - 1;
      add(began + s.startAt, last ? 'endgame' : 'zone', [], last ? 'Endgame' : 'The zone closes in', last ? 'The zone closes in for the last time' : `Down to ${s.to.radiusM * 2 < 1_000 ? `${Math.round(s.to.radiusM / 5) * 10} m` : `${(s.to.radiusM / 500).toFixed(1)} km`} across`);
    });
    const chasers = new Set(firstChasers);
    g.z.caught.forEach((c, k) => {
      const by = catcher(c.id, c.at, [...chasers]);
      chasers.add(c.id);
      const left = g.z!.began - k - 1;
      add(c.at, 'caught', by ? [c.id, by] : [c.id], left ? `${nameOf(c.id)} is caught` : `${nameOf(c.id)} is the last one caught, and wins`, [by ? `By ${nameOf(by)}` : '', left ? `${left} left` : ''].filter(Boolean).join('. '));
    });
    for (const e of g.z.events) {
      const over = e.over ? Math.min(e.until, end.at) : e.until;
      const [kind, title, words] = ({
        rendezvous: ['together', 'Two runners have to meet', `${and(e.who.map(nameOf))}, at ${e.place?.name ?? 'the same spot'}`], race: ['racing', `${nameOf(e.who[0])} against ${nameOf(e.who[1])}`, `First to ${e.place?.name ?? 'the spot'} wins`],
        potato: ['holding', `${nameOf(e.who[0])} has the hot potato`, 'Whoever has it at the end pays for it'], showdown: ['showdown', `Find ${thing?.(e.thing ?? '') ?? 'something nearby'}`, 'The last to find one is shown to the chasers'],
      } as const)[e.kind];
      add(e.at, kind, e.who, title, words, e.place);
      const ended = (from: string, what: string) => messages.find((m) => m.from === from && m.body.type === 'zombie' && m.body.game === g.id && m.body.do === what && m.body.n === e.n)?.body as { at: number } | undefined;
      const when = (from: string, what: string) => { const m = ended(from, what); return m ? real(m.at) : over; };
      const of = () => { const list = snaps.filter((s) => s.n === e.n && n(s.from) >= 0).map((s) => ({ by: n(s.from), jpeg: s.jpeg, caption: s.caption })); return list.length ? { snaps: list } : {}; }, set = { began: t(e.at) };
      if (e.kind === 'race' && e.winner) add(when(e.winner, 'reach'), 'race', [e.winner, ...e.who.filter((id) => id !== e.winner)], `${nameOf(e.winner)} wins the race`, `Against ${and(e.who.filter((id) => id !== e.winner).map(nameOf))}`, e.place, { ...set, ...of() });
      if (e.kind === 'rendezvous' && e.reached.length) add(Math.min(...e.who.map((id) => when(id, 'reach'))), 'meet', e.who, `${and(e.who.map(nameOf))} met up`, 'They both get the coins', e.place, { ...set, ...of() });
      if (e.kind === 'potato' && e.losers[0]) add(over, 'potato', [e.losers[0]], `${nameOf(e.losers[0])} is left with the hot potato`, 'And pays for it');
      // It's over as soon as only one is still looking, and not when the time runs out.
      const settled = e.reached.length && e.losers.length < 2 ? Math.min(over, Math.max(...e.reached.map((id) => when(id, 'reach')))) : over;
      if (e.kind === 'showdown' && !e.reached.length && e.losers.length > 1) add(settled, 'lost', e.losers, 'Nobody found one', `Now the chasers can see ${e.losers.length > 2 ? 'all of them' : and(e.losers.map(nameOf))}`, null, { began: t(e.at) });
      else if (e.kind === 'showdown' && e.losers.length) add(settled, 'lost', e.losers, `${and(e.losers.map(nameOf))} lost the showdown`, 'Now the chasers can see them');
      // The last one to find something is the one who decides it, so that clip follows everyone who was still looking.
      if (e.kind === 'showdown') e.reached.forEach((id, k) => { const last = k === e.reached.length - 1, rest = e.who.filter((o) => !e.reached.includes(o)); add(when(id, 'reach'), 'found', last ? [id, ...rest] : [id], `${nameOf(id)} found one`, 'Safe for now', null, last && rest.length ? { began: t(e.at) } : {}); });
    }
    for (const m of messages) if (m.body.type === 'zombie' && m.body.game === g.id && m.body.do === 'pass') add(real(m.body.at), 'pass', [m.from, m.body.to], `${nameOf(m.from)} passes it to ${nameOf(m.body.to)}`, 'Now it’s their problem');
  } else if (end.how === 'touch' || end.how === 'meter') {
    const by = catcher(g.runners[0], end.at, g.teams.flat());
    add(end.at, 'caught', by ? [...g.runners, by] : g.runners, `${and(runners)} ${runners.length > 1 ? 'are' : 'is'} caught`, end.how === 'meter' ? 'The capture meter filled up' : by ? `By ${nameOf(by)}` : '');
  }
  if (end.how === 'escaped') add(end.at, 'escaped', g.runners, `${and(runners)} escaped!`, 'Through an exit, just like that');
  if (end.how === 'survived') add(end.at, 'survived', g.runners, g.z ? 'They got away' : 'Time’s up', `${and(runners)} lasted the whole game`);

  const length0 = t(end.at), caughtAt = (id: string) => { const c = g.z?.caught.find((x) => x.id === id); return c ? t(c.at) : Infinity; };
  /** Underground trips show as a gap in the route. Buses are only known from the trips runners paid for. */
  const trips: Trip[] = [], drawn: Step[][] = [];
  const ridesOf = (id: string, i: number): { buses: number; trains: number; hiddenMs: number; ride?: Ride } => {
    const paid = g.money.filter((e) => e.kind === 'trip' && !e.undone && (e.by ?? g.runners[0]) === id) as { mode: 'train' | 'bus'; label: string; at: number; cost: number; off?: number }[];
    const made: Step[] = [];
    let hiddenMs = 0, ride: Ride | undefined;
    const longest = (r: Ride) => { if (!ride || r.to - r.from > ride.to - ride.from) ride = r; };
    paths[i].forEach((s, k) => {
      const was = paths[i][k - 1];
      if (!s.gap || !was || distanceM(was, s) < 350) return void made.push(s);
      hiddenMs += s.at - was.at;
      const trip = paid.find((p) => p.mode === 'train' && Math.abs(t(p.at) - s.at) < 3 * 60_000), ends = [near?.(was), near?.(s)];
      const long = distanceM(was, s) > 700 && distanceM(was, s) < ((s.at - was.at) / 1_000) * 22 && s.at - was.at < 40 * 60_000, known = (trip && rail?.(trip.label, trip.cost)) ?? [], legs = known.length ? known : long ? guess?.(was, s) ?? [] : [];
      if (legs.length) {
        // The phone lost touch underground, but it's known which stations they went through.
        const stops = legs.flatMap((l, n) => l.stations.slice(n ? 1 : 0)), far = [was, ...stops, s].map((p, n, all) => (n ? distanceM(all[n - 1], p) + 200 : 0)), total = far.reduce((a, b) => a + b, 0);
        let gone = 0, at = 0;
        const when = stops.map((_, n) => { gone += far[n + 1]; return Math.round(was.at + ((s.at - was.at) * gone) / total); });
        made.push(...stops.map((p, n) => ({ lat: p.lat, lng: p.lng, at: when[n], gap: true })));
        trips.push({ who: i, mode: 'train', from: was.at, to: s.at, ...(known.length ? { cost: trip!.cost - (trip!.off ?? 0) } : {}), parts: legs.map((l) => { const from = when[at]; at += l.stations.length - 1; return { name: lineName(l.name), colour: lineColour(l.line), words: `${known.length ? '' : 'Probably '}${l.stations[0].name} to ${l.stations.at(-1)!.name}`, from, to: when[at], stations: l.stations.map(({ lat, lng, name }) => ({ lat, lng, name })) }; }) });
      }
      made.push(s);
      // Long enough to be a train, and not a phone that was off for half an hour.
      if (s.at - was.at < 40 * 60_000 && distanceM(was, s) > 900) longest({ mode: 'train', from: was.at, to: s.at, words: trip?.label ?? (ends[0] && ends[1] && ends[0] !== ends[1] ? `${ends[0]} to ${ends[1]}` : `${(distanceM(was, s) / 1000).toFixed(1)} km underground`) });
    });
    for (const b of paid) if (b.mode === 'bus') { const stops = Number(/(\d+) stop/.exec(b.label)?.[1] ?? 1), [from, to] = busTimes(paths[i], t(b.at), stops, Math.min(length0, caughtAt(id) - 5_000)); if (to <= from) continue; longest({ mode: 'bus', from, to, words: b.label }); const [name, words = ''] = b.label.split(', '), route = name.replace(/^Bus /, ''), on = whereAt(paths[i], from), off = whereAt(paths[i], to), known = on && off && stopsOf?.(route, on, off, stops); trips.push({ who: i, mode: 'bus', from, to, cost: b.cost - (b.off ?? 0), route, ...(known ? { sign: known.sign, ends: known.ends.map(({ lat, lng, name: n, letter }) => ({ lat, lng, name: shortStop(n), ...(letter ? { letter } : {}) })) as [BusEnd, BusEnd] } : {}), parts: [{ name, colour: BUS_RED, words, from, to }] }); }
    drawn[i] = made;
    return { buses: paid.filter((p) => p.mode === 'bus').length, trains: paid.filter((p) => p.mode === 'train').length, hiddenMs, ...(ride ? { ride } : {}) };
  };
  const played = (deck: string, id: string) => g.cards.filter((c) => c.deck === deck && c.playedAt && (c.owner ?? c.by) === id && (deck !== 'trap' || c.by !== id)).length;
  const length = Math.max(0, Math.min(end.at, clockEnd(g)) - began);
  const furthest = (path: Step[]): Player['far'] => {
    const far = path.reduce<{ m: number; at: number; p: LatLng | null }>((best, s) => { const m = Math.round(distanceM(g.start, s)); return m > best.m ? { m, at: s.at, p: s } : best; }, { m: 0, at: 0, p: null }), name = far.p && near?.(far.p);
    return { m: far.m, at: far.at, ...(name ? { near: name } : {}) };
  };
  const players = ids.map((id, i): Player => {
    const out = g.z?.caught.find((c) => c.id === id);
    const side = firstChasers.has(id) ? 'chaser' as const : 'runner' as const;
    const won = end.how !== 'cancelled' && (g.z ? side === 'runner' && (g.runners.includes(id) || (end.how === 'last' && g.z.caught.at(-1)?.id === id)) : (side === 'runner') === (end.how === 'escaped' || end.how === 'survived'));
    return {
      name: nameOf(id), side, ...(hats.has(id) ? { hat: hats.get(id)! } : {}), km: Math.round(lengthM(paths[i]) / 100) / 10, catches: catches.get(id) ?? 0,
      coins: g.money.reduce((sum, e) => sum + (e.kind === 'earn' && dares.has(e.label) && (e.by ?? g.runners[0]) === id ? e.amount : 0), 0), curses: played('curse', id), traps: played('trap', id), ...ridesOf(id, i),
      earned: g.money.reduce((sum, e) => sum + (e.kind === 'earn' && (e.by ?? g.runners[0]) === id ? e.amount : 0), 0),
      spent: g.money.reduce((sum, e) => sum + ((e.by ?? g.runners[0]) !== id ? 0 : e.kind === 'card' ? e.cost : e.kind === 'trip' && !e.undone ? e.cost - (e.off ?? 0) : 0), 0),
      far: furthest(paths[i]),
      ...(side === 'runner' ? { ms: out ? Math.max(0, t(out.at)) : g.z ? length : scoreOf(g, now) } : {}), ...(out ? { caught: t(out.at) } : {}), ...(won ? { won } : {}),
    };
  });
  // Once the last circle has finished closing in, a bus from inside it is a real escape. Hardly anyone takes one, because that's when they cost the most.
  const final = g.z && stagesOf(g).length === zones.length ? zones.at(-1) : undefined;
  for (const x of trips) {
    const on = x.mode === 'bus' && final && x.from >= final.end && players[x.who].side === 'runner' ? whereAt(paths[x.who], x.from) : null;
    if (!on || distanceM(on, final!) > final!.r) continue;
    const [{ words }] = x.parts, who = players[x.who].name;
    moments.push({ at: x.from, kind: 'bus', who: [x.who], title: `${who} escapes on a bus`, words: [`The ${x.route}${x.sign ? ` to ${x.sign}` : ''},`, words, x.cost ? `for ${x.cost.toLocaleString('en-GB')} coins` : ''].filter(Boolean).join(' '), ...(x.ends ? { place: { lat: x.ends[0].lat, lng: x.ends[0].lng } } : {}) });
  }
  const winners = players.filter((p) => p.won && p.side === 'runner').map((p) => p.name);
  const result = end.how === 'cancelled' ? 'Game cancelled' : g.z ? (winners.length === 1 ? `${winners[0]} wins` : winners.length ? 'The runners got away' : 'Everyone was caught')
    : `${and(runners)} ${end.how === 'escaped' ? 'escaped' : end.how === 'survived' ? 'survived' : runners.length > 1 ? 'were caught' : 'was caught'}`;
  const chased = and(players.filter((p) => p.side === 'chaser').map((p) => p.name));
  return {
    when: began, game: g.z ? 'zombies' : 'classic', ms: length,
    result, detail: g.z ? `${players.length} players` : `${and(runners)} against ${chased}`, players,
    headMs: g.headStartMs, start: { lat: g.start.lat, lng: g.start.lng, name: g.start.name }, routes: drawn.map(smooth), trips: trips.sort((a, b) => a.from - b.from),
    moments: moments.sort((a, b) => a.at - b.at || (a.title < b.title ? -1 : 1)),
    flags: flags.map((f, i) => ({ lat: f.lat, lng: f.lng, name: f.name, at: g.flags.includes(i) ? t(g.flagTimes[g.flags.indexOf(i)]) : null })),
    exits: (g.exits ?? []).map(({ lat, lng }) => ({ lat, lng })), exitNames: (g.exits ?? []).map((e) => near?.(e) ?? undefined), ...(g.z ? {} : { dares: daresOf() }),
    traps: g.cards.filter((c) => c.deck === 'trap' && c.place && c.setAt).map((c) => ({ lat: c.place!.lat, lng: c.place!.lng, title: CARDS.get(c.id)?.file.title ?? 'Trap', ...(CARDS.get(c.id)?.file.icon ? { icon: CARDS.get(c.id)!.file.icon } : {}), ...(CARDS.get(c.id)?.file.trap?.manual ? { manual: true } : {}), r: CARDS.get(c.id)?.file.trap?.radiusM ?? 100, set: t(c.setAt), at: c.playedAt ? t(c.playedAt) : null, by: n(c.owner ?? c.by), ...(c.playedAt && c.owner && c.owner !== c.by ? { hit: n(c.by) } : {}) })),
    zones, photos, ...(me && n(me) >= 0 ? { me: n(me) } : {}),
  };
}
