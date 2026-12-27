import { challenge, distanceM, MINUTE, type LatLng, type Run } from '../kit/challenge';

const GUESSES = 3;
const WITHIN_M = 500;
/** Chasers underground can't be placed fairly, so someone must have been seen this recently. */
const FRESH_MS = 2 * MINUTE;

interface State { guesses: LatLng[]; closest: number | null }

export function guess({ state, world }: Run<State>, spot: LatLng) {
  state.guesses.push(spot);
  const best = Math.min(...world.chasers.map((c) => distanceM(c, spot)));
  state.closest = Math.min(state.closest ?? Infinity, best);
  if (best <= WITHIN_M) return 'won' as const;
  return state.guesses.length >= GUESSES ? 'lost' as const : null;
}

export default challenge<State>({
  title: 'Locate the chasers',
  rules: `Work out where the chasers are. You have ${GUESSES} guesses on the map, and one must be within ${WITHIN_M} m of a chaser. You won't be told how close a wrong guess was.`,
  reward: 500,
  limitMs: 4 * MINUTE,
  needsMap: true,

  setUp: ({ chasers, now }) => (chasers.some((c) => now - c.at < FRESH_MS) ? { guesses: [], closest: null } : null),

  screen(screen, run) {
    const { guesses } = run.state;
    screen.text(guesses.length ? `Not there. Guess ${guesses.length + 1} of ${GUESSES}.` : `Guess 1 of ${GUESSES}.`);
    screen.pickOnMap({ label: 'Guess here', marked: guesses, pick: (spot) => guess(run, spot) });
  },

  story: ({ state }, won) =>
    (state.closest === null ? '' : won ? 'Found them!' : `Your closest guess was ${(state.closest / 1000).toFixed(1)} km away.`),
});
