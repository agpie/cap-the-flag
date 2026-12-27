import { bearingDeg, challenge, compassPoint, distanceM, MINUTE, somewhere, type LatLng, type Run } from '../kit/challenge';

const NEAR_M = 420;
const FAR_M = 580;
const WITHIN_M = 60;

interface State { target: LatLng; metres: number; bearing: number; missedBy: number | null }

export function claim({ state, at }: Run<State>) {
  if (!at) return { say: 'Waiting for GPS…' };
  state.missedBy = distanceM(at, state.target);
  return state.missedBy <= WITHIN_M ? 'won' as const : 'lost' as const;
}

export default challenge<State>({
  title: 'Dead reckoning',
  rules: `Go a set distance in a set direction with no map, and stop within ${WITHIN_M} m of the right spot. The distance is in a straight line, and you get one try.`,
  reward: 500,
  limitMs: 12 * MINUTE,
  hides: ['map'],

  setUp(world) {
    const { lat, lng } = somewhere(world, NEAR_M, FAR_M);
    const target = { lat, lng };
    return { target, metres: Math.round(distanceM(world.at, target) / 10) * 10, bearing: bearingDeg(world.at, target), missedBy: null };
  },

  screen(screen, run) {
    const { metres, bearing } = run.state;
    screen.text('From where you started, go:');
    screen.big(`${metres} m ${compassPoint(bearing)} (${Math.round(bearing)}°)`);
    if (run.world.hasCompass) {
      const heading = screen.compass();
      screen.text(() => { const h = heading(); return h === null ? '' : `You're facing ${Math.round(h) % 360}°`; });
    }
    screen.buttons({ label: "I'm there", press: () => claim(run) });
  },

  story: ({ state }) => (state.missedBy === null ? '' : `You were ${Math.round(state.missedBy)} m from the right spot.`),
});
