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
  icon: '<path d="M4 9l10-4 12 4 10-4v26l-10 4-12-4-10 4zM14 5v26M26 9v26"/>',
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
    screen.sign({ over: 'Tap where this is', words: places[guesses.length].name, side: `${guesses.length + 1} of ${places.length}` });
    screen.pickOnMap({ blank: true, label: 'Place it here', marked: guesses, pick: (spot) => place(run, spot) });
  },

  story({ state }) {
    if (state.guesses.length < state.places.length) return '';
    const m = misses(state);
    const worst = m.indexOf(Math.max(...m));
    return `Your average miss was ${Math.round(average(m))} m. The furthest out was ${state.places[worst].name}, by ${Math.round(m[worst])} m.`;
  },
});
