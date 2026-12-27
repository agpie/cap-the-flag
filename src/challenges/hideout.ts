import { challenge, distanceM, MINUTE, SECOND, travel, type LatLng } from '../kit/challenge';

const RADIUS_M = 300;
const LIMIT_MS = 10 * MINUTE;
/** It only comes up when a chaser is this close, and has been seen this recently. */
const CHASER_WITHIN_M = 1_000;
const FRESH_MS = 2 * MINUTE;
const GRACE_MS = 15 * SECOND;

interface State { centre: LatLng; outSince: number | null }

export default challenge<State>({
  title: 'Hideout',
  rules: `You vanish from the chasers' map, but they're shown a ${RADIUS_M} m circle that you're somewhere inside. Stay in it for ${LIMIT_MS / MINUTE} minutes without being caught.`,
  reward: 1000,
  limitMs: LIMIT_MS,

  // Hiding from someone far away is no challenge. You begin somewhere inside the circle, not at the middle.
  setUp: ({ at, now, chasers, random }) => (chasers.some((c) => now - c.at < FRESH_MS && distanceM(c, at) <= CHASER_WITHIN_M) ? { centre: travel(at, random() * 360, Math.sqrt(random()) * RADIUS_M * 0.6), outSince: null } : null),

  tick({ state, at, now }) {
    if (!at) return null;
    if (distanceM(at, state.centre) <= RADIUS_M) { state.outSince = null; return null; }
    state.outSince ??= now;
    return now - state.outSince > GRACE_MS ? 'lost' : null;
  },
  timeUp: () => 'won',

  screen(screen, run) {
    screen.big(() => {
      const { at, now, state } = run;
      if (!at) return 'Waiting for GPS…';
      if (state.outSince !== null) return `Get back in! ${Math.max(0, Math.ceil((GRACE_MS - (now - state.outSince)) / SECOND))}`;
      return `${Math.max(0, Math.round(RADIUS_M - distanceM(at, state.centre)))} m from the edge`;
    });
  },
  map: (marks, { state }) => marks.circle(state.centre, RADIUS_M),

  chasers: {
    told: 'The runner is hiding somewhere in this circle, and has to stay inside it. Find them!',
    hides: ['meter'],
    replacesDot: true,
    sees: (_, { data, now }) => [{ ...data.centre, acc: RADIUS_M, at: now, areaM: RADIUS_M }],
  },

  story: (_, won) => (won ? 'They never found you.' : 'You left the circle.'),
});
