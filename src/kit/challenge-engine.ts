/** Finds the challenge files and runs them. There are no screens here. */
import { RULES } from '../settings';
import { shuffled, type ChallengeFile, type Here, type Outcome, type Run, type World } from './challenge';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyChallenge = ChallengeFile<any>;

/** Every file in src/challenges, by file name. Nothing else lists them. */
const files = import.meta.glob<{ default: AnyChallenge }>('../challenges/*.ts', { eager: true });
export const CHALLENGES: ReadonlyMap<string, AnyChallenge> = new Map(
  Object.entries(files).map(([path, file]) => [path.replace(/^.*\/|\.ts$/g, ''), file.default]),
);

/** One challenge being played, as plain data. */
export interface Live { id: string; hard: boolean; startedAt: number; reward: number; state: unknown }

const MAX = RULES.challenge.maxReward;

export function start(id: string, world: World, hard = false, reward?: number): Live | null {
  const file = CHALLENGES.get(id);
  if (!file || !world.at) return null;
  try {
    const state = file.setUp(world as Here, hard);
    return state === null ? null : { id, hard, startedAt: world.now, reward: Math.min(MAX, reward ?? file.reward ?? 0), state };
  } catch (e) {
    // One broken file mustn't stop the game. The others can still be drawn.
    console.error(`The challenge ${id} couldn't be set up`, e);
    return null;
  }
}

/** Works through every challenge in a random order before repeating one. */
export function draw(deck: readonly string[], world: World): { live: Live; deck: string[] } | null {
  for (const pack of [deck, shuffled([...CHALLENGES.keys()], world.random)]) {
    for (const id of pack) {
      const live = start(id, world);
      if (live) return { live, deck: pack.filter((k) => k !== id) };
    }
  }
  return null;
}

/** What a challenge file is given. Asks for the world afresh each time, so a button never acts on an old position. */
export const runOf = (live: Live, world: () => World): Run<unknown> => ({
  state: live.state, hard: live.hard, startedAt: live.startedAt,
  get world() { return world(); },
  get now() { return world().now; },
  get elapsed() { return world().now - live.startedAt; },
  get at() { return world().at; },
});

/** Runs every second. */
export function tick(live: Live, world: World): Outcome {
  const file = CHALLENGES.get(live.id)!;
  const run = runOf(live, () => world);
  const outcome = file.tick?.(run) ?? null;
  if (outcome || file.limitMs === undefined || run.elapsed <= file.limitMs) return outcome;
  return file.timeUp ? file.timeUp(run) : 'lost';
}

/** Notes what was won, never more than the maximum. */
export function settle(live: Live, outcome: NonNullable<Outcome>): 'won' | 'lost' {
  if (typeof outcome === 'string') return outcome;
  live.reward = Math.min(MAX, outcome.won);
  return 'won';
}

/** Only a fixed reward can be doubled, only once, and never past the maximum. */
export const canDouble = (live: Live) =>
  !live.hard && CHALLENGES.get(live.id)?.reward !== undefined && live.reward * 2 <= MAX;
