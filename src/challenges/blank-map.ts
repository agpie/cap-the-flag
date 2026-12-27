import { average, challenge, distanceM, MINUTE, shuffled, type LatLng, type Place, type Run } from '../kit/challenge';

const LANDMARKS = 3;
const AVERAGE_M = 500;
/** Only ones most people could picture on a map. */
const FAMOUS = [
  'Trafalgar Square', 'Piccadilly Circus', 'Leicester Square', 'Tower Bridge', 'Marble Arch', 'Royal Albert Hall', 'Parliament Square',
  "St Paul's Cathedral steps", 'BT Tower', 'Covent Garden Piazza', 'London Eye', "Shakespeare's Globe", 'Borough Market', 'The Shard',
  'Natural History Museum entrance', 'Harrods', 'The Gherkin', 'Victoria Memorial, Buckingham Palace', 'Madame Tussauds',
];

interface State { places: Place[]; guesses: LatLng[] }
const misses = (s: State) => s.guesses.map((g, i) => distanceM(g, s.places[i]));

export function place({ state }: Run<State>, guess: LatLng) {
  state.guesses.push(guess);
  if (state.guesses.length < state.places.length) return null;
  return average(misses(state)) <= AVERAGE_M ? 'won' : 'lost';
}

export default challenge<State>({
  title: 'Blank map',
  rules: `Place ${LANDMARKS} landmarks on a map with no names. Your average miss must be under ${AVERAGE_M} m.`,
  reward: 400,
  limitMs: 10 * MINUTE,
  needsMap: true,

  setUp(world) {
    const known = world.landmarks.filter((p) => FAMOUS.includes(p.name));
    return known.length < LANDMARKS ? null : { places: shuffled(known, world.random).slice(0, LANDMARKS), guesses: [] };
  },

  screen(screen, run) {
    const { places, guesses } = run.state;
    screen.text(`${guesses.length + 1} of ${places.length}. Where is:`);
    screen.big(places[guesses.length].name);
    screen.pickOnMap({ blank: true, label: 'Place it here', marked: guesses, pick: (spot) => place(run, spot) });
  },

  story({ state }) {
    if (state.guesses.length < state.places.length) return '';
    const m = misses(state);
    const worst = m.indexOf(Math.max(...m));
    return `Your average miss was ${Math.round(average(m))} m. The furthest out was ${state.places[worst].name}, by ${Math.round(m[worst])} m.`;
  },
});
