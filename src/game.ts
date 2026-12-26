/**
 * The rules of a game, worked out from the messages everyone has sent. There
 * is no server: every phone replays the same messages and reaches the same
 * answer, so a phone that reopens after a lock is straight back in the game.
 */
import { distanceM, type LatLng } from './geo';
import type { Fix, Message, Role } from './net/room';
import { RULES, TRACKING } from './settings';

export interface Setup {
  /** When the head start began, in milliseconds. */
  startedAt: number;
  headStartMs: number;
  timeLimitMs: number;
  captureM: number;
  captureFillMs: number;
  runners: string[];
  /** Each inner list is one group of chasers who stay together. */
  teams: string[][];
}

export type Ending = 'touch' | 'meter' | 'survived' | 'cancelled';
export interface End { how: Ending; at: number }
export interface Game extends Setup { id: string; end: End | null; cancelVotes: string[] }
export interface Person { name: string; role: Role; phone: string }

export const everyone = (g: Setup) => [...g.runners, ...g.teams.flat()];
export const clockStart = (g: Setup) => g.startedAt + g.headStartMs;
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

/** The runner's score in milliseconds. More is always better. */
export function scoreOf(g: Game, now: number): number {
  const end = endOf(g, now)?.at ?? now;
  return Math.max(0, Math.min(end - clockStart(g), g.timeLimitMs));
}

/**
 * Relays only record whole seconds, rounded down. Starts and catches carry
 * their exact time, and anything else counts from the end of its second.
 */
function timeOf({ at, body }: Message): number {
  if (body.type === 'start') return body.setup.startedAt;
  if (body.type === 'caught') return body.at;
  return at + 999;
}

export function replay(messages: readonly Message[]): { people: Map<string, Person>; game: Game | null } {
  const people = new Map<string, Person>();
  let game: Game | null = null;
  const ordered = [...messages].sort((a, b) => timeOf(a) - timeOf(b) || (a.id < b.id ? -1 : 1));
  for (const { id, from, at, body } of ordered) {
    if (body.type === 'join') {
      people.set(from, { name: body.name, role: body.role, phone: body.phone });
    } else if (body.type === 'leave') {
      people.delete(from);
    } else if (body.type === 'start') {
      // Two people can press start together. The first one counts.
      if (!game || endOf(game, body.setup.startedAt)) game = { ...body.setup, id, end: null, cancelVotes: [] };
    } else if (body.type === 'caught' && game?.id === body.game) {
      if (!game.runners.includes(from) || body.at >= clockEnd(game) || body.at < game.startedAt) continue;
      if (!game.end || body.at < game.end.at) game.end = { how: body.how, at: body.at };
    } else if (body.type === 'cancel' && game?.id === body.game) {
      const all = everyone(game);
      if (!all.includes(from) || game.cancelVotes.includes(from) || endOf(game, at)) continue;
      game.cancelVotes.push(from);
      if (game.cancelVotes.length === all.length) game.end = { how: 'cancelled', at };
    }
  }
  return { people, game };
}

// ---------- The capture meter ----------

/** Smooths GPS jumps by averaging recent readings. Null if none can be trusted. */
export function steadyPosition(fixes: readonly Fix[], now: number): LatLng | null {
  let lat = 0, lng = 0, total = 0;
  for (const f of fixes) {
    if (now - f.at > TRACKING.averageOverMs || f.acc > TRACKING.maxAccuracyM) continue;
    const weight = 1 / Math.max(f.acc, 3) ** 2;
    lat += f.lat * weight;
    lng += f.lng * weight;
    total += weight;
  }
  return total ? { lat: lat / total, lng: lng / total } : null;
}

export type Closeness = 'near' | 'far' | 'unknown';

/** Near when every chaser in some group is within the capture distance. */
export function closeness(
  g: Setup,
  runner: LatLng | null,
  chaser: (id: string) => LatLng | null,
): Closeness {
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
  if ((runners === 1 && (chasers === 2 || chasers === 4)) || (runners === 2 && chasers === 2)) return null;
  return 'Fine for a test. A real game is 1 runner and 2 or 4 chasers, or 2 of each.';
}
