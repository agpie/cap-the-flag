/** Finds the challenge files and runs them. There are no screens here. */
import { shuffled, type ChallengeFile, type Here, type Outcome, type Run, type World } from './challenge';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyChallenge = ChallengeFile<any>;

/** Every file in src/challenges, by file name. Nothing else lists them. */
const files = import.meta.glob<{ default: AnyChallenge }>('../challenges/*.ts', { eager: true });
export const CHALLENGES: ReadonlyMap<string, AnyChallenge> = new Map(
  Object.entries(files).map(([path, file]) => [path.replace(/^.*\/|\.ts$/g, ''), file.default]),
);

/** One challenge being played, as plain data. */
export interface Live {
  id: string;
  startedAt: number;
  reward: number;
  state: unknown;
  /** The Double up card this is using, if any. */
  double?: string;
}

export function start(id: string, world: World): Live | null {
  const file = CHALLENGES.get(id);
  if (!file || !world.at || (world.zombies && file.zombies === false) || (world.noMap && (file.needsMap || file.map))) return null;
  try {
    const state = file.setUp(world as Here);
    return state === null ? null : { id, startedAt: world.now, reward: file.reward ?? 0, state };
  } catch (e) {
    // One broken file mustn't stop the game. The others can still be drawn.
    console.error(`The challenge ${id} couldn't be set up`, e);
    return null;
  }
}

/** In the deck, handicaps that can be accepted for coins look like this. Their files are in src/cards/cursed. */
export const CURSED = 'cursed:';

/** Works through every challenge, and every handicap on offer, in a random order before repeating one. */
export function draw(deck: readonly string[], world: World, cursed: readonly string[] = []): { live: Live | null; cursed: string | null; deck: string[] } | null {
  const offers = cursed.map((id) => CURSED + id);
  for (const pack of [deck, shuffled([...CHALLENGES.keys(), ...offers], world.random)]) {
    for (const id of pack) {
      const rest = pack.filter((k) => k !== id);
      if (offers.includes(id)) return { live: null, cursed: id.slice(CURSED.length), deck: rest };
      const live = start(id, world);
      if (live) return { live, cursed: null, deck: rest };
    }
  }
  return null;
}

/** What a challenge file is given. Asks for the world afresh each time, so a button never acts on an old position. */
export const runOf = (live: Live, world: () => World): Run<unknown> => ({
  state: live.state, startedAt: live.startedAt,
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

/** Notes what was won, doubled if a card says so. */
export function settle(live: Live, outcome: NonNullable<Outcome>): 'won' | 'lost' {
  if (outcome === 'lost') return 'lost';
  if (outcome !== 'won') live.reward = outcome.won;
  if (live.double) live.reward *= 2;
  return 'won';
}
