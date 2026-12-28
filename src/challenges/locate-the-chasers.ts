import { challenge, distanceM, MINUTE, type LatLng, type Run } from '../kit/challenge';

const GUESSES = 3;
const WITHIN_M = 500;
/** Chasers underground can't be placed fairly, so someone must have been seen this recently. */
const FRESH_MS = 2 * MINUTE;

interface State { guesses: LatLng[]; missed: number[] }
const km = (m: number) => `${(m / 1000).toFixed(1)} km`;

export function guess({ state, world }: Run<State>, spot: LatLng) {
  state.guesses.push(spot);
  const best = Math.min(...world.chasers.map((c) => distanceM(c, spot)));
  if (best <= WITHIN_M) return 'won' as const;
  state.missed.push(best);
  return state.guesses.length >= GUESSES ? 'lost' as const : null;
}

export default challenge<State>({
  title: 'Locate the chasers',
  icon: '<circle cx="20" cy="20" r="12"/><path d="M20 3v10M20 27v10M3 20h10M27 20h10"/>',
  rules: `Work out where the chasers are. You have ${GUESSES} guesses on the map, and one must be within ${WITHIN_M} m of a chaser. After a wrong guess, you'll be told how far it was from the nearest one, so use it to work out the next.`,
  reward: 400,
  limitMs: 5 * MINUTE,
  needsMap: true,

  setUp: ({ chasers, now }) => (chasers.some((c) => now - c.at < FRESH_MS) ? { guesses: [], missed: [] } : null),

  screen(screen, run) {
    const { guesses, missed } = run.state;
    screen.sign({ over: 'Tap where they are', words: `Guess ${guesses.length + 1} of ${GUESSES}` });
    screen.pickOnMap({ label: 'Guess here', marked: guesses.map((g, i) => ({ ...g, words: `${km(missed[i])} off` })), pick: (spot) => guess(run, spot) });
  },

  story: ({ state }, won) =>
    (won ? 'Found them!' : state.missed.length ? `Your closest guess was ${km(Math.min(...state.missed))} away.` : ''),
});
