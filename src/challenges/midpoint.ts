import { challenge, distanceM, MINUTE, shuffled, type Here, type LatLng, type Place, type Run } from '../kit/challenge';

const NEAR_M = 750;
const FAR_M = 1_500;
const FOUND_M = 200;

interface State { places: Place[]; middle: LatLng; missedBy: number | null }

/** The point the same distance from all three, or null if they're in a line. */
export function equidistant(a: LatLng, b: LatLng, c: LatLng): LatLng | null {
  const k = Math.cos((a.lat * Math.PI) / 180);
  const [bx, by, cx, cy] = [(b.lng - a.lng) * k, b.lat - a.lat, (c.lng - a.lng) * k, c.lat - a.lat];
  const d = 2 * (bx * cy - by * cx);
  if (Math.abs(d) < 1e-9) return null;
  const [b2, c2] = [bx * bx + by * by, cx * cx + cy * cy];
  return { lat: a.lat + (bx * c2 - cx * b2) / d, lng: a.lng + (cy * b2 - by * c2) / d / k };
}

function choose(world: Here): State | null {
  const near = [...world.landmarks, ...world.stations].filter((p) => distanceM(p, world.at) < 1_800);
  if (near.length < 3) return null;
  for (let i = 0; i < 6_000; i++) {
    const places = shuffled(near, world.random).slice(0, 3);
    if (places.some((p, n) => places.slice(n + 1).some((q) => distanceM(p, q) < 350))) continue;
    const middle = equidistant(places[0], places[1], places[2]);
    if (!middle || distanceM(middle, places[0]) > 1_500) continue;
    const d = distanceM(middle, world.at);
    if (d < NEAR_M || d > FAR_M) continue;
    // It has to be somewhere you can stand, not in the river or a building.
    if (world.streets.some((s) => distanceM(s, middle) < 25)) return { places, middle, missedBy: null };
  }
  return null;
}

export function claim({ state, at }: Run<State>) {
  if (!at) return { say: 'Waiting for GPS…' };
  state.missedBy = distanceM(at, state.middle);
  return state.missedBy <= FOUND_M ? 'won' as const : 'lost' as const;
}

export default challenge<State>({
  title: 'Midpoint',
  icon: '<circle cx="20" cy="6" r="3.500"/><circle cx="6" cy="33" r="3.500"/><circle cx="34" cy="33" r="3.500"/><circle cx="20" cy="23" r="4" fill="currentColor"/><path d="M20 11v5M10 30l5-3M30 30l-5-3"/>',
  rules: `Stand at the point the same distance from three places, within ${FOUND_M} m. You won't see yourself on the map, and you get one try.`,
  reward: 850,
  limitMs: 30 * MINUTE,
  hides: ['me'],

  setUp: choose,

  screen(screen, run) {
    screen.sign({ over: 'Stand the same distance from', words: 'all three pins' });
    screen.button({ label: "I'm there", press: () => claim(run) });
  },
  map: (marks, { state }) => state.places.forEach((p) => marks.place(p)),

  story: ({ state }) => (state.missedBy === null ? '' : `You were ${Math.round(state.missedBy)} m from the exact spot.`),
});
