import { challenge, closeEnough, distanceM, MINUTE, somewhere, type LatLng } from '../kit/challenge';

const NEAR_M = 200;
const FAR_M = 400;
const FOUND_M = 25;

interface State { target: LatLng; foundM: number; shown: number | null }

export default challenge<State>({
  title: 'Warmer, colder',
  icon: '<path d="M15 24V8a5 5 0 0110 0v16a8 8 0 11-10 0z"/><circle cx="20" cy="29" r="3.500" fill="currentColor"/><path d="M20 28V15M31 9h5M31 16h5"/>',
  rules: `Find a hidden spot a few streets away. All you'll see is how far it is.`,
  reward: 350,
  limitMs: 8 * MINUTE,
  hides: ['map'],

  setUp: (world) => ({ target: somewhere(world, NEAR_M, FAR_M), foundM: closeEnough(world, FOUND_M), shown: null }),

  tick({ state, at }) {
    if (!at) return null;
    const d = distanceM(at, state.target);
    if (d <= state.foundM) return 'won';
    state.shown = Math.round(d / 5) * 5;
    return null;
  },
  screen(screen, { state }) {
    screen.sign(() => (state.shown === null ? { words: 'Waiting for GPS…' } : { over: 'The hidden spot is', words: `${state.shown} m away` }));
    screen.status('No map');
  },

  story: ({ state }, won) => (won ? 'You found it.' : `Time's up. It was ${state.shown ?? 'some'} m away.`),
});
