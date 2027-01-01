/** Turns a finished game and everyone's routes into a replay. Every phone makes the same one from the same messages. */
import { clockEnd, clockStart, endOf, everyone, headStart, scoreOf, type Game } from '../game';
import { distanceM, type LatLng } from '../geo';
import { CARDS } from '../kit/card-engine';
import { CHALLENGES } from '../kit/challenge-engine';
import type { Message } from '../net/room';
import type { Place } from '../places';
import { RULES } from '../settings';
import { stagesOf } from '../zombies';
import { VERSION, type Moment, type Player, type Replay } from './file';
import { lengthM, markGaps, whereAt, type Step } from './route';

/** The nearest chaser gets the catch, if one was anywhere near. */
const CAUGHT_BY_M = 80;
const EVENT_NAMES = { rendezvous: 'Rendezvous', race: 'Race', potato: 'Hot potato', showdown: 'Showdown' } as const;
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
  now: number;
}

export const shortName = (name: string) => name.replace(/ \(bot\)$/, '');

export function makeReplay({ game: g, messages, routes, flags, photos, thing, now }: Parts): Replay {
  const began = clockStart(g), end = endOf(g, now) ?? { how: 'cancelled' as const, at: now };
  const t = (at: number) => Math.round(at - began);
  const names = new Map<string, string>();
  const skips: { at: number; ms: number }[] = [];
  for (const { from, body } of messages) {
    if (body.type === 'join') names.set(from, shortName(body.name));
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
  const add = (when: number, kind: Moment['kind'], who: string[], title: string, words = '', place?: LatLng | null) => {
    if (when > end.at) return;
    moments.push({ at: t(when), kind, who: who.map(n).filter((i) => i >= 0), title, ...(words ? { words } : {}), ...(place ? { place: { lat: place.lat, lng: place.lng } } : {}) });
  };
  const runners = g.runners.map(nameOf);

  g.flagTimes.forEach((when, i) => add(when, 'flag', g.runners, `Flag ${i + 1} of ${RULES.flags}`, flags[g.flags[i]]?.name ?? '', flags[g.flags[i]]));
  if (g.exits && g.flagTimes.length >= RULES.flags) add(g.flagTimes[RULES.flags - 1] + 1_000, 'exits', g.runners, 'Exits open', 'Now everyone knows where to go');
  for (const c of g.cards) {
    const file = CARDS.get(c.id)?.file, owner = c.owner ?? c.by;
    if (!file || !c.playedAt) continue;
    if (c.deck === 'trap') add(c.playedAt, 'trap', [c.by, owner], file.title, `${nameOf(c.by)} set off ${nameOf(owner)}’s trap`, c.sprungAt ?? c.place);
    else if (c.deck === 'curse') add(c.playedAt, 'curse', [owner, ...(c.hits ?? g.teams.flat())], file.title, `${nameOf(owner)} cursed ${c.hits ? and(c.hits.map(nameOf)) : 'the chasers'}`);
    else if (c.deck === 'cursed') add(c.playedAt, 'handicap', [owner], file.title, `${nameOf(owner)} took the coins`);
    else if (c.deck === 'power-up') add(c.playedAt, 'power', [owner], file.title, `Played by ${nameOf(owner)}`);
  }
  const dares = new Set([...CHALLENGES.values()].map((c) => c.title));
  for (const e of g.money) {
    const who = e.by ?? g.runners[0];
    if (e.kind === 'earn' && dares.has(e.label)) add(e.at, 'challenge', [who], e.label, `${nameOf(who)} won ${e.amount} coins`);
    if (e.kind === 'stray') add(e.at, 'stray', [who], 'Off the map', `${nameOf(who)} lost every coin`);
  }

  const zones: Replay['zones'] = [];
  if (g.z) {
    const stages = stagesOf(g);
    stages.forEach((s, k) => {
      if (!s.to || !s.from || s.startAt > t(end.at)) return;
      zones.push({ lat: s.to.lat, lng: s.to.lng, r: s.to.radiusM, from: { lat: s.from.lat, lng: s.from.lng, r: s.from.radiusM }, begin: Math.round(s.startAt), end: Math.round(s.endAt) });
      const last = k === stages.length - 1;
      add(began + s.startAt, last ? 'endgame' : 'zone', [], last ? 'Endgame' : `Zone ${k + 1}`, last ? 'The last zone starts closing in' : 'The zone starts closing in');
    });
    const chasers = new Set(firstChasers);
    g.z.caught.forEach((c, k) => {
      const by = catcher(c.id, c.at, [...chasers]);
      chasers.add(c.id);
      const left = g.z!.began - k - 1;
      add(c.at, 'caught', by ? [c.id, by] : [c.id], left ? `${nameOf(c.id)} is caught` : 'The last one is caught', [by ? `By ${nameOf(by)}` : '', left ? `${left} left` : ''].filter(Boolean).join('. '));
    });
    for (const e of g.z.events) {
      const over = e.over ? Math.min(e.until, end.at) : e.until;
      add(e.at, 'meet', e.who, EVENT_NAMES[e.kind], e.kind === 'showdown' ? `Find ${thing?.(e.thing ?? '') ?? 'something nearby'}` : e.kind === 'potato' ? `${nameOf(e.who[0])} has it` : `${and(e.who.map(nameOf))}, at ${e.place?.name ?? 'the same spot'}`, e.place);
      const ended = (from: string, what: string) => messages.find((m) => m.from === from && m.body.type === 'zombie' && m.body.game === g.id && m.body.do === what && m.body.n === e.n)?.body as { at: number } | undefined;
      const when = (from: string, what: string) => { const m = ended(from, what); return m ? real(m.at) : over; };
      if (e.kind === 'race' && e.winner) add(when(e.winner, 'reach'), 'race', e.who, `${nameOf(e.winner)} wins the race`, '', e.place);
      if (e.kind === 'rendezvous' && e.reached.length) add(Math.min(...e.who.map((id) => when(id, 'reach'))), 'meet', e.who, 'They met up', and(e.who.map(nameOf)), e.place);
      if (e.kind === 'potato' && e.losers[0]) add(over, 'potato', [e.losers[0]], 'Left with the hot potato', nameOf(e.losers[0]));
      if (e.kind === 'showdown' && e.losers.length) add(over, 'lost', e.losers, `${and(e.losers.map(nameOf))} lost the showdown`, 'Now the chasers can see them');
      if (e.kind === 'showdown') for (const id of e.reached) add(when(id, 'reach'), 'found', [id], `${nameOf(id)} found one`, 'Safe for now');
    }
    for (const m of messages) if (m.body.type === 'zombie' && m.body.game === g.id && m.body.do === 'pass') add(real(m.body.at), 'pass', [m.from, m.body.to], 'Hot potato', `${nameOf(m.from)} gives it to ${nameOf(m.body.to)}`);
  } else if (end.how === 'touch' || end.how === 'meter') {
    const by = catcher(g.runners[0], end.at, g.teams.flat());
    add(end.at, 'caught', by ? [...g.runners, by] : g.runners, `${and(runners)} ${runners.length > 1 ? 'are' : 'is'} caught`, end.how === 'meter' ? 'The capture meter filled up' : by ? `By ${nameOf(by)}` : '');
  }
  if (end.how === 'escaped') add(end.at, 'escaped', g.runners, `${and(runners)} escaped!`, 'Through an exit, just like that');
  if (end.how === 'survived') add(end.at, 'survived', g.runners, g.z ? 'They got away' : 'Time’s up', `${and(runners)} lasted the whole game`);

  const length = Math.max(0, Math.min(end.at, clockEnd(g)) - began);
  const players = ids.map((id, i): Player => {
    const out = g.z?.caught.find((c) => c.id === id);
    const side = firstChasers.has(id) ? 'chaser' as const : 'runner' as const;
    const won = end.how !== 'cancelled' && (g.z ? side === 'runner' && (g.runners.includes(id) || (end.how === 'last' && g.z.caught.at(-1)?.id === id)) : (side === 'runner') === (end.how === 'escaped' || end.how === 'survived'));
    return {
      name: nameOf(id), side, km: Math.round(lengthM(paths[i]) / 100) / 10, catches: catches.get(id) ?? 0,
      ...(side === 'runner' ? { ms: out ? Math.max(0, t(out.at)) : g.z ? length : scoreOf(g, now) } : {}), ...(out ? { caught: t(out.at) } : {}), ...(won ? { won } : {}),
    };
  });
  const winners = players.filter((p) => p.won && p.side === 'runner').map((p) => p.name);
  const result = end.how === 'cancelled' ? 'Game cancelled' : g.z ? (winners.length === 1 ? `${winners[0]} wins` : winners.length ? 'The runners got away' : 'Everyone was caught')
    : `${and(runners)} ${end.how === 'escaped' ? 'escaped' : end.how === 'survived' ? 'survived' : runners.length > 1 ? 'were caught' : 'was caught'}`;
  const chased = and(players.filter((p) => p.side === 'chaser').map((p) => p.name));
  return {
    v: VERSION, when: began, game: g.z ? 'zombies' : 'classic', map: g.mode === 'wide' ? 'zones12' : g.mode === 'quick' ? 'test' : 'zone1', ms: length,
    result, detail: g.z ? `${players.length} players` : `${and(runners)} against ${chased}`, players,
    headMs: g.headStartMs, start: { lat: g.start.lat, lng: g.start.lng, name: g.start.name }, routes: paths,
    moments: moments.sort((a, b) => a.at - b.at || (a.title < b.title ? -1 : 1)),
    flags: flags.map((f, i) => ({ lat: f.lat, lng: f.lng, name: f.name, at: g.flags.includes(i) ? t(g.flagTimes[g.flags.indexOf(i)]) : null })),
    exits: (g.exits ?? []).map(({ lat, lng }) => ({ lat, lng })),
    traps: g.cards.filter((c) => c.deck === 'trap' && c.place && c.setAt).map((c) => ({ lat: c.place!.lat, lng: c.place!.lng, title: CARDS.get(c.id)?.file.title ?? 'Trap', r: CARDS.get(c.id)?.file.trap?.radiusM ?? 100, set: t(c.setAt), at: c.playedAt ? t(c.playedAt) : null })),
    zones, photos,
  };
}
