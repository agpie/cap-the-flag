/**
 * The rules of a game, worked out from the messages everyone has sent. There
 * is no server: every phone replays the same messages and reaches the same
 * answer, so a phone that reopens after a lock is straight back in the game.
 */
import type { Wearing } from './hats';
import { distanceM, type LatLng } from './geo';
import { CARDS, deckName, takeCredit, type Held, spent } from './kit/card-engine';
import type { Fix, Message, Role } from './net/room';
import type { Place } from './places';
import { RULES, TRACKING, ZOMBIES, type Mode } from './settings';
import { isEndgame, newState, zombieCaught, zombieStep, type ZombieSetup, type ZState } from './zombies';

export interface Setup {
  mode: Mode;
  start: Place;
  /** When the head start began, in milliseconds. */
  startedAt: number;
  /** Time to read the start screens, before the head start begins. */
  introMs?: number;
  headStartMs: number;
  timeLimitMs: number;
  captureM: number;
  captureFillMs: number;
  /** Left out by older versions, which only had the usual amounts. */
  startingCoins?: number;
  freeCards?: number;
  runners: string[];
  /** Each inner list is one group of chasers who stay together. */
  teams: string[][];
  /** Set in a game of Zombies. */
  zombies?: ZombieSetup;
}

export type Ending = 'touch' | 'meter' | 'escaped' | 'survived' | 'cancelled' | /** Every runner has been caught. */ 'last';
export interface End { how: Ending; at: number }
export interface Game extends Setup {
  id: string;
  end: End | null;
  cancelVotes: string[];
  /** Which flags have been collected, in order. */
  flags: number[];
  /** When each of them was collected. */
  flagTimes: number[];
  /** Everyone sees these once the third flag is collected. */
  exits: Place[] | null;
  money: Entry[];
  /** Which runner is doing a challenge, and since when. */
  challenger: { id: string; since: number } | null;
  /** No transport or new challenges until this time, after failing or vetoing one. */
  penaltyUntil: number;
  cards: Held[];
  /** Everything else about a game of Zombies. */
  z?: ZState;
}

/** One line in the runner's accounts. */
export type Entry = { at: number; /** Whose accounts it's in, when every runner has their own. */ by?: string } & (
  | { kind: 'trip'; id: string; mode: 'train' | 'bus'; label: string; cost: number; undone: boolean; sent: number; /** Taken off by a card. */ off?: number }
  | { kind: 'card'; label: string; cost: number }
  | { kind: 'earn'; label: string; amount: number }
  /** Coins taken away, but never into debt. */
  | { kind: 'sap'; label: string; amount: number }
  | { kind: 'stray' }
);

/** Coins left, and how many were spent that the runner didn't have. */
export function purse(g: Pick<Game, 'money' | 'startingCoins'>): { coins: number; overspent: number } {
  let coins: number = g.startingCoins ?? RULES.startingCoins;
  let overspent = 0;
  for (const e of [...g.money].sort((a, b) => a.at - b.at)) {
    if (e.kind === 'earn') coins += e.amount;
    else if (e.kind === 'stray') coins = Math.min(coins, 0);
    else if (e.kind === 'sap') coins = Math.min(coins, Math.max(0, coins - e.amount));
    else if (e.kind === 'card' || !e.undone) {
      const before = Math.max(0, -coins);
      coins -= e.cost - (e.kind === 'trip' ? e.off ?? 0 : 0);
      overspent += Math.max(0, -coins) - before;
    }
  }
  return { coins, overspent };
}

export const debtPenaltyMs = (g: Pick<Game, 'money' | 'startingCoins'>) => purse(g).overspent * RULES.debtPenaltyMsPerCoin;
export interface Person { name: string; role: Role; phone: string; hat?: Wearing; /** Since when they've worn it. */ hatAt?: number }

export const everyone = (g: Setup & { z?: ZState }) => g.z?.all ?? [...g.runners, ...g.teams.flat()];
/** When the runner can set off. */
export const headStart = (g: Setup) => g.startedAt + (g.introMs ?? 0);
export const clockStart = (g: Setup) => headStart(g) + g.headStartMs;
export const clockEnd = (g: Setup) => clockStart(g) + g.timeLimitMs;

/** How the game ended, including simply running out of time. */
export function endOf(g: Game, now: number): End | null {
  if (g.end) return g.end;
  return now >= clockEnd(g) ? { how: 'survived', at: clockEnd(g) } : null;
}

export type Phase = 'lobby' | 'head' | 'run' | 'over';
export function phaseOf(g: Game | null, now: number): Phase {
  if (!g) return 'lobby';
  if (endOf(g, now)) return 'over';
  return now < clockStart(g) ? 'head' : 'run';
}

/**
 * The runner's score in milliseconds. More is always better: the time survived
 * or, after an escape, the full time limit plus whatever was left on the clock.
 * Overspending is then taken off.
 */
export function scoreOf(g: Game, now: number): number {
  const end = endOf(g, now);
  const survived = Math.max(0, Math.min((end?.at ?? now) - clockStart(g), g.timeLimitMs));
  const earned = end?.how === 'escaped' ? 2 * g.timeLimitMs - survived : survived;
  return Math.max(0, earned - debtPenaltyMs(g));
}

/**
 * Relays only record whole seconds, rounded down. Starts and catches carry
 * their exact time, and anything else counts from the end of its second.
 */
function timeOf({ at, body }: Message): number {
  if (body.type === 'start') return body.setup.startedAt;
  if (body.type === 'caught' || body.type === 'escaped' || body.type === 'flag' || body.type === 'exits' || body.type === 'card' || body.type === 'zombie') return body.at;
  if (body.type === 'trip' || body.type === 'challenge') return body.sent;
  if (body.type === 'earn' || body.type === 'stray') return body.at;
  return at + 999;
}

const sameHat = (a?: Wearing, b?: Wearing) => !!a && !!b && a.hat === b.hat && a.ink === b.ink;
export function replay(messages: readonly Message[]): { people: Map<string, Person>; game: Game | null } {
  const people = new Map<string, Person>();
  let game: Game | null = null;
  const ordered = [...messages].sort((a, b) => timeOf(a) - timeOf(b) || (a.id < b.id ? -1 : 1));
  for (const { id, from, at, body } of ordered) {
    if (body.type === 'join') {
      people.set(from, { name: body.name, role: body.role, phone: body.phone, ...(body.hat ? { hat: body.hat, hatAt: sameHat(people.get(from)?.hat, body.hat) ? people.get(from)!.hatAt : at } : {}) });
    } else if (body.type === 'leave') {
      people.delete(from);
      if (game?.z && game.zombies && !game.end) {
        zombieCaught(game as Game & { z: ZState; zombies: ZombieSetup }, from, at, false);
        // Nobody waits for them to agree to anything.
        game.z.all = game.z.all.filter((id) => id !== from);
      }
    } else if (body.type === 'start') {
      // Two people can press start together. The first one counts.
      if (!game || endOf(game, body.setup.startedAt)) game = { ...body.setup, id, end: null, cancelVotes: [], flags: [], flagTimes: [], exits: null, money: [], challenger: null, penaltyUntil: 0, cards: [], ...(body.setup.zombies ? { z: newState([...body.setup.runners, ...body.setup.teams.flat()], body.setup.runners.length) } : {}) };
    } else if (body.type === 'flag' || body.type === 'exits' || body.type === 'escaped' || body.type === 'caught') {
      if (game?.id !== body.game || !game.runners.includes(from)) continue;
      if (body.at >= clockEnd(game) || body.at < game.startedAt || game.end) continue;
      if (body.type === 'caught' && game.z) zombieCaught(game as Game & { z: ZState; zombies: ZombieSetup }, from, body.at, true);
      else if (body.type === 'caught') game.end = { how: body.how, at: body.at };
      else if (body.type === 'escaped') { if (game.exits) game.end = { how: 'escaped', at: body.at }; }
      else if (body.type === 'exits') { if (game.flags.length >= RULES.flags) game.exits ??= body.exits; }
      else if (body.flag < RULES.flags && !game.flags.includes(body.flag)) { game.flags.push(body.flag); game.flagTimes.push(body.at); }
    } else if (body.type === 'challenge') {
      if (game?.id !== body.game || !game.runners.includes(from)) continue;
      if (game.z) { game.z.penalty[from] = Math.max(game.z.penalty[from] ?? 0, body.penaltyUntil); continue; }
      if (body.busy) game.challenger = { id: from, since: body.sent };
      else if (game.challenger?.id === from) game.challenger = null;
      game.penaltyUntil = Math.max(game.penaltyUntil, body.penaltyUntil);
    } else if (body.type === 'trip' || body.type === 'earn' || body.type === 'stray') {
      if (game?.id !== body.game || !game.runners.includes(from) || body.at < game.startedAt) continue;
      if (body.at > (game.end?.at ?? clockEnd(game))) continue;
      if (body.type === 'earn') game.money.push({ by: from, kind: 'earn', at: body.at, label: body.label, amount: body.amount });
      else if (body.type === 'stray') game.money.push({ by: from, kind: 'stray', at: body.at });
      else {
        const { trip: id, mode, label, cost, undone, sent } = body;
        const old = game.money.findIndex((e) => e.kind === 'trip' && e.id === id && e.by === from);
        const before = game.money[old];
        const entry = { by: from, kind: 'trip' as const, id, mode, label, cost, undone, sent, at: before?.at ?? body.at };
        if (before) game.money[old] = entry; else game.money.push(entry);
      }
    } else if (body.type === 'card') {
      if (game?.id === body.game && body.at >= game.startedAt && body.at <= (game.end?.at ?? clockEnd(game))) cardStep(game, from, body);
    } else if (body.type === 'zombie') {
      if (game?.z && game.zombies && game.id === body.game && !game.end && body.at >= clockStart(game) - 5_000 && body.at <= clockEnd(game)) zombieStep(game as Game & { z: ZState; zombies: ZombieSetup }, from, body);
    } else if (body.type === 'cancel' && game?.id === body.game) {
      const all = everyone(game);
      if (!all.includes(from) || game.cancelVotes.includes(from) || endOf(game, at)) continue;
      game.cancelVotes.push(from);
      if (game.cancelVotes.length === all.length) game.end = { how: 'cancelled', at };
    }
  }
  if (game) {
    const trips = game.money.filter((e) => e.kind === 'trip' && !e.undone) as { by?: string; at: number; mode: string; cost: number; off: number }[];
    if (game.z) for (const id of game.z.all) takeCredit(game.cards.filter((c) => c.owner === id), trips.filter((t) => t.by === id));
    else takeCredit(game.cards, trips);
  }
  return { people, game };
}

/** Whether it's the last part of the game, when curses and traps can only be traded in: after the third flag, or in the last circle. */
export const isEscaping = (g: Game, now: number) => g.flags.length >= RULES.flags || isEndgame(g, now);

/** Moves a card on, if this player can do that to it. */
function cardStep(game: Game, from: string, body: Extract<Message['body'], { type: 'card' }>) {
  const { key, step, at } = body;
  const runner = game.runners.includes(from);
  const chaser = game.teams.some((t) => t.includes(from));
  const held = game.cards.find((c) => c.key === key);
  // In Zombies each runner has their own cards, and nobody else can touch them.
  if (game.z && runner && held && held.owner !== from) return;
  const owner = held?.owner ?? from;
  if (step === 'bought') {
    if (!runner || held) return;
    game.cards.push({ key, id: body.card, deck: body.deck, state: 'held', playedAt: 0, place: null, sprungAt: null, onBus: false, data: null, locked: null, by: from, owner: from, hits: null, freed: [], setAt: 0, firedAt: null, paid: [], changedAt: at });
    if (body.cost) game.money.push({ by: owner, kind: 'card', at, label: `${deckName(body.deck)}: ${CARDS.get(body.card)?.file.title ?? 'unknown card'}`, cost: body.cost });
    return;
  }
  if (!held) return;
  if (step === 'set' && runner && held.state === 'held' && held.deck === 'trap') {
    Object.assign(held, { state: 'set', place: body.place, setAt: at, changedAt: at });
  } else if (step === 'fired' && runner && held.state === 'set') {
    Object.assign(held, { firedAt: held.firedAt ?? at, changedAt: at });
  } else if (step === 'dropped' && runner && held.state === 'held') {
    held.state = 'done';
  } else if (step === 'sold' && runner && held.state === 'held' && isEscaping(game, at) && spent(held.id)) {
    held.state = 'done';
    // The runner's phone picks the amount, and every phone checks it's a fair one.
    const { least, most, step: by } = RULES.tradeIn, worth = Number(body.data);
    const fair = worth >= least && worth <= most && worth % by === 0;
    game.money.push({ by: owner, kind: 'earn', at, label: `Traded in: ${CARDS.get(held.id)!.file.title}`, amount: fair ? worth : least });
  } else if (step === 'paid' && chaser && held.state === 'played') {
    // Partners notice the same thing, so each payment has a name and only counts once.
    const pays = CARDS.get(held.id)?.file.runner?.paysInside;
    const which = String(body.data);
    if (!pays || held.paid.includes(which) || held.paid.length * pays.coins >= pays.most) return;
    held.paid.push(which);
    game.money.push({ by: owner, kind: 'earn', at, label: CARDS.get(held.id)!.file.title, amount: pays.coins });
    if (held.paid.length * pays.coins >= pays.most) held.state = 'done';
  } else if ((step === 'played' && runner && held.state === 'held' && held.deck !== 'trap') || (step === 'sprung' && chaser && held.state === 'set')) {
    Object.assign(held, { state: 'played', playedAt: at, data: body.data, locked: body.locked, by: from, hits: body.hits ?? null, changedAt: at });
    if (step === 'sprung') Object.assign(held, { sprungAt: body.place ?? held.place, onBus: body.bus });
    const card = CARDS.get(held.id)?.file;
    if (card?.runner?.coins) game.money.push({ by: owner, kind: 'earn', at, label: card.title, amount: card.runner.coins });
  } else if (step === 'freed' && chaser && held.state === 'played') {
    if (!held.freed.includes(from)) held.freed.push(from);
    if ((held.hits ?? game.teams.flat()).every((id) => held.freed.includes(id))) held.state = 'done';
  } else if (step === 'done' && runner && (held.state === 'played' || held.state === 'set')) {
    held.state = 'done';
  }
}

// ---------- The capture meter ----------

/** Smooths GPS jumps by averaging recent readings. Null if none can be trusted. */
export function steadyPosition(fixes: readonly Fix[], now: number): LatLng | null {
  const good = fixes.filter((f) => f.acc <= TRACKING.captureAccuracyM);
  const newest = Math.max(0, ...good.map((f) => f.at));
  if (now - newest > TRACKING.freshForMs) return null;
  let lat = 0, lng = 0, total = 0;
  for (const f of good) {
    if (newest - f.at > TRACKING.averageOverMs) continue;
    const weight = 1 / Math.max(f.acc, 3) ** 2;
    lat += f.lat * weight;
    lng += f.lng * weight;
    total += weight;
  }
  return { lat: lat / total, lng: lng / total };
}

/** Games with two pairs of chasers have compasses and no capture meter, which is saved as a capture distance of nothing. */
export const touchOnly = (g: Pick<Setup, 'captureM'>) => g.captureM === 0;

export type Closeness = 'near' | 'far' | 'unknown';

/** Near when every chaser in some group is within the capture distance. */
export function closeness(
  g: Setup,
  runner: LatLng | null,
  chaser: (id: string) => LatLng | null,
): Closeness {
  if (touchOnly(g)) return 'far';
  if (!runner) return 'unknown';
  let unsure = false;
  for (const team of g.teams) {
    const places = team.map(chaser);
    const known = places.filter((p) => p !== null);
    // One chaser who is clearly too far away settles it for this group.
    if (known.some((p) => distanceM(p, runner) > g.captureM)) continue;
    if (known.length === places.length) return 'near';
    unsure = true;
  }
  return unsure ? 'unknown' : 'far';
}

/** The meter holds milliseconds of closeness. Unknown positions pause it. */
export function stepMeter(value: number, elapsedMs: number, state: Closeness, fillMs: number): number {
  if (state === 'unknown') return value;
  const change = state === 'near' ? elapsedMs : -elapsedMs * RULES.captureDrainRate;
  return Math.min(fillMs, Math.max(0, value + change));
}

/** Chasers in the order given, split into pairs. */
export function pairUp(chasers: string[]): string[][] {
  if (chasers.length < 4) return [chasers];
  return [chasers.slice(0, 2), chasers.slice(2)];
}

/** Null when the players match the rulebook, otherwise what is different. */
export function teamAdvice(runners: number, chasers: number): string | null {
  if (!runners || !chasers) return 'You need at least one runner and one chaser.';
  if ((runners === 1 && (chasers === 2 || chasers === 4)) || (runners === 2 && (chasers === 2 || chasers === 4))) return null;
  if (runners + chasers > 6) return 'With seven or more, choose Zombies as the game.';
  if (chasers > 4 || runners > 2) return 'Up to 2 runners and 4 chasers can play.';
  return 'Fine for a test. A real game is 1 runner and 2 or 4 chasers, or 2 runners and 2 or 4 chasers.';
}

/** The same for Zombies. */
export function zombieAdvice(runners: number, chasers: number): string | null {
  const all = runners + chasers, start = all >= 10 ? 3 : 2;
  if (!runners || !chasers) return 'You need at least one chaser to start with, and two runners.';
  if (runners < 2) return 'You need at least two runners. The last one caught wins.';
  if (all > ZOMBIES.mostPlayers) return `Up to ${ZOMBIES.mostPlayers} people can play.`;
  if (all < 7) return `Fine for a test. A real game is 7 or more, with ${start} chasers to start with.`;
  return chasers === start ? null : `${all} players works best with ${start} chasers to start with.`;
}
