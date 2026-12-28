import { bearingDeg, challenge, compassPoint, distanceM, MINUTE, somewhere, type LatLng, type Run } from '../kit/challenge';

const NEAR_M = 400;
const FAR_M = 600;
const WITHIN_M = 50;

interface State { target: LatLng; metres: number; bearing: number; missedBy: number | null }

export function claim({ state, at }: Run<State>) {
  if (!at) return { say: 'Waiting for GPS…' };
  state.missedBy = distanceM(at, state.target);
  return state.missedBy <= WITHIN_M ? 'won' as const : 'lost' as const;
}

export default challenge<State>({
  title: 'Dead reckoning',
  icon: '<circle cx="20" cy="20" r="15"/><path d="M26 14l-4 8-8 4 4-8z" fill="currentColor"/>',
  rules: `Go a set distance in a set direction with no map, and stop within ${WITHIN_M} m of the right spot. The distance is in a straight line, and you get one try.`,
  reward: 350,
  limitMs: 15 * MINUTE,
  hides: ['map'],

  setUp(world) {
    const { lat, lng } = somewhere(world, NEAR_M, FAR_M);
    const target = { lat, lng };
    return { target, metres: Math.round(distanceM(world.at, target) / 10) * 10, bearing: bearingDeg(world.at, target), missedBy: null };
  },

  screen(screen, run) {
    const { metres, bearing } = run.state;
    screen.sign({ over: 'From where you started, go', words: `${metres} m ${compassPoint(bearing)}`, side: `${Math.round(bearing)}°` });
    if (run.world.hasCompass) screen.compass();
    screen.button({ label: "I'm there", press: () => claim(run) });
  },

  story: ({ state }) => (state.missedBy === null ? '' : `You were ${Math.round(state.missedBy)} m from the right spot.`),
});
