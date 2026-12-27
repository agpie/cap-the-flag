import { challenge, closeEnough, distanceM, MINUTE, SECOND, somewhere, type LatLng } from '../kit/challenge';

const NEAR_M = 330;
const FAR_M = 470;
const FOUND_M = 25;
const HARD_EVERY_MS = 15 * SECOND;

interface State { target: LatLng; foundM: number; shown: number | null; shownAt: number }

export default challenge<State>({
  title: 'Warmer, colder',
  rules: (hard) => `Find a hidden spot a few streets away. All you'll see is how far it is${hard ? `, and only every ${HARD_EVERY_MS / SECOND} seconds` : ''}.`,
  reward: 500,
  limitMs: 9 * MINUTE,
  hides: ['map'],

  setUp: (world) => ({ target: somewhere(world, NEAR_M, FAR_M), foundM: closeEnough(world, FOUND_M), shown: null, shownAt: 0 }),

  tick({ state, at, hard, now }) {
    if (!at) return null;
    const d = distanceM(at, state.target);
    if (d <= state.foundM) return 'won';
    if (!hard || now - state.shownAt >= HARD_EVERY_MS) { state.shown = Math.round(d / 5) * 5; state.shownAt = now; }
    return null;
  },
  screen: (screen, { state }) => screen.big(() => (state.shown === null ? 'Waiting for GPS…' : `${state.shown} m`)),

  story: ({ state }, won) => (won ? 'You found it.' : `Time's up. It was ${state.shown ?? 'some'} m away.`),
});
