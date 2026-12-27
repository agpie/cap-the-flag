import { average, challenge, distanceM, MINUTE, shuffled, type LatLng, type Place, type Run } from '../kit/challenge';

const LANDMARKS = 8;
const AVERAGE_M = 300;
const HARD_AVERAGE_M = 200;

interface State { places: Place[]; guesses: LatLng[] }
const misses = (s: State) => s.guesses.map((g, i) => distanceM(g, s.places[i]));

export function place({ state, hard }: Run<State>, guess: LatLng) {
  state.guesses.push(guess);
  if (state.guesses.length < state.places.length) return null;
  return average(misses(state)) <= (hard ? HARD_AVERAGE_M : AVERAGE_M) ? 'won' : 'lost';
}

export default challenge<State>({
  title: 'Blank map',
  rules: (hard) => `Place ${LANDMARKS} landmarks on a map with no names. Your average miss must be under ${hard ? HARD_AVERAGE_M : AVERAGE_M} m.`,
  reward: 300,
  limitMs: 6 * MINUTE,

  setUp: (world) => (world.landmarks.length < 30 ? null : { places: shuffled(world.landmarks, world.random).slice(0, LANDMARKS), guesses: [] }),

  screen(screen, run) {
    const { places, guesses } = run.state;
    screen.text(`${guesses.length + 1} of ${places.length}. Where is:`);
    screen.big(places[guesses.length].name);
    screen.pickOnBlankMap({ label: 'Place it here', marked: guesses, pick: (spot) => place(run, spot) });
  },

  story({ state }) {
    if (state.guesses.length < state.places.length) return '';
    const m = misses(state);
    const worst = m.indexOf(Math.max(...m));
    return `Your average miss was ${Math.round(average(m))} m. The furthest out was ${state.places[worst].name}, by ${Math.round(m[worst])} m.`;
  },
});
