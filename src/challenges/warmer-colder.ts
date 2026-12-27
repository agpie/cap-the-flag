import { challenge, closeEnough, distanceM, MINUTE, somewhere, type LatLng } from '../kit/challenge';

const NEAR_M = 330;
const FAR_M = 470;
const FOUND_M = 25;

interface State { target: LatLng; foundM: number; shown: number | null }

export default challenge<State>({
  title: 'Warmer, colder',
  rules: `Find a hidden spot a few streets away. All you'll see is how far it is.`,
  reward: 500,
  limitMs: 9 * MINUTE,
  hides: ['map'],

  setUp: (world) => ({ target: somewhere(world, NEAR_M, FAR_M), foundM: closeEnough(world, FOUND_M), shown: null }),

  tick({ state, at }) {
    if (!at) return null;
    const d = distanceM(at, state.target);
    if (d <= state.foundM) return 'won';
    state.shown = Math.round(d / 5) * 5;
    return null;
  },
  screen: (screen, { state }) => screen.big(() => (state.shown === null ? 'Waiting for GPS…' : `${state.shown} m`)),

  story: ({ state }, won) => (won ? 'You found it.' : `Time's up. It was ${state.shown ?? 'some'} m away.`),
});
