import { challenge, distanceM, MINUTE, pickOne, upTo, type Place } from '../kit/challenge';

const NEAR_M = 400;
const FAR_M = 800;
const FOUND_M = 25;

interface State { target: Place }

export default challenge<State>({
  title: 'Lost',
  icon: '<path d="M20 36C12 27 7 22 7 15a13 13 0 0126 0c0 7-5 12-13 21z"/><path d="M16 12.500a4 4 0 117 2.500c-2 1.500-3 2-3 4"/><circle cx="20" cy="23.500" r=".8" fill="currentColor"/>',
  rules: `Find a landmark with no map. Use street signs, bus stops and memory. Get within ${FOUND_M} m of the outside of it, and the app will notice when you get there. No other map apps.`,
  reward: 700,
  limitMs: 20 * MINUTE,
  hides: ['map'],

  setUp(world) {
    const options = world.landmarks.filter((p) => { const d = distanceM(p, world.at); return d >= NEAR_M && d <= FAR_M; });
    return options.length ? { target: pickOne(options, world.random) } : null;
  },
  tick: ({ state, at }) => (at && distanceM(at, state.target) <= upTo(state.target, FOUND_M) ? 'won' : null),
  screen(screen, { state }) {
    screen.sign({ over: 'Find your way to', words: state.target.name });
    screen.status('No map');
  },

  story: ({ state }, won) => (won ? `You found ${state.target.name}.` : `You ran out of time before reaching ${state.target.name}.`),
});
