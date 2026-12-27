import { challenge, distanceM, MINUTE, shuffled, type Here, type LatLng, type Place, type Run } from '../kit/challenge';

const NEAR_M = 130;
const FAR_M = 480;
const FOUND_M = 40;
const HARD_FOUND_M = 25;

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

export function claim({ state, at, hard }: Run<State>) {
  if (!at) return { say: 'Waiting for GPS…' };
  state.missedBy = distanceM(at, state.middle);
  return state.missedBy <= (hard ? HARD_FOUND_M : FOUND_M) ? 'won' as const : 'lost' as const;
}

export default challenge<State>({
  title: 'Midpoint',
  rules: (hard) => `Stand at the point the same distance from three places, within ${hard ? HARD_FOUND_M : FOUND_M} m. You won't see yourself on the map, and you get one try.`,
  reward: 500,
  limitMs: 10 * MINUTE,
  hides: ['me'],

  setUp: choose,

  screen(screen, run) {
    screen.text(`Find the point the same distance from ${run.state.places.map((p) => p.name).join(', ')}.`);
    screen.buttons({ label: "I'm at the midpoint", press: () => claim(run) });
  },
  map: (marks, { state }) => state.places.forEach((p) => marks.place(p)),

  story: ({ state }) => (state.missedBy === null ? '' : `You were ${Math.round(state.missedBy)} m from the exact spot.`),
});
