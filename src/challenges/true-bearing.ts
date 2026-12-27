import { average, bearingDeg, challenge, distanceM, MINUTE, shuffled, turnBetween, type LatLng, type Place, type Run } from '../kit/challenge';

const LANDMARKS = 5;
const AVERAGE_DEG = 15;
const HARD_AVERAGE_DEG = 9;

interface State { from: LatLng; places: Place[]; misses: number[] }

export function point({ state, hard }: Run<State>, heading: number) {
  state.misses.push(turnBetween(heading, bearingDeg(state.from, state.places[state.misses.length])));
  if (state.misses.length < state.places.length) return null;
  return average(state.misses) <= (hard ? HARD_AVERAGE_DEG : AVERAGE_DEG) ? 'won' : 'lost';
}

export default challenge<State>({
  title: 'True bearing',
  rules: (hard) => `Point your phone at ${LANDMARKS} landmarks you can't see. Your average miss must be under ${hard ? HARD_AVERAGE_DEG : AVERAGE_DEG}°.`,
  reward: 300,
  limitMs: 5 * MINUTE,
  hides: ['map'],

  setUp(world) {
    const far = world.landmarks.filter((p) => { const d = distanceM(p, world.at); return d > 700 && d < 5_000; });
    if (!world.hasCompass || far.length < LANDMARKS) return null;
    return { from: world.at, places: shuffled(far, world.random).slice(0, LANDMARKS), misses: [] };
  },

  screen(screen, run) {
    const { places, misses } = run.state;
    screen.text(`${misses.length + 1} of ${places.length}. Hold your phone flat and point the top at:`);
    screen.big(places[misses.length].name);
    const heading = screen.compass();
    screen.buttons({
      label: 'Lock it in',
      press: () => { const h = heading(); return h === null ? { say: 'Waiting for your compass…' } : point(run, h); },
    });
  },

  story: ({ state }) => (state.misses.length < state.places.length ? '' : `Your average miss was ${Math.round(average(state.misses))}°.`),
});
