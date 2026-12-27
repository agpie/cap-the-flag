import { challenge, distanceM, MINUTE, pickOne, type Place } from '../kit/challenge';

const NEAR_M = 400;
const FAR_M = 850;
const FOUND_M = 75;

interface State { target: Place }

export default challenge<State>({
  title: 'Lost',
  rules: `Find a landmark with no map. Use street signs, bus stops and memory. Anywhere within ${FOUND_M} m counts, and the app will notice when you get there. No other map apps.`,
  reward: 500,
  limitMs: 14 * MINUTE,
  hides: ['map'],

  setUp(world) {
    const options = world.landmarks.filter((p) => { const d = distanceM(p, world.at); return d >= NEAR_M && d <= FAR_M; });
    return options.length ? { target: pickOne(options, world.random) } : null;
  },
  tick: ({ state, at }) => (at && distanceM(at, state.target) <= FOUND_M ? 'won' : null),
  screen(screen, { state }) {
    screen.text('Find your way to:');
    screen.big(state.target.name);
  },

  story: ({ state }, won) => (won ? `You found ${state.target.name}.` : `You ran out of time before reaching ${state.target.name}.`),
});
