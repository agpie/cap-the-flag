import { challenge, distanceM, MINUTE, SECOND, travel, type LatLng } from '../kit/challenge';

const RADIUS_M = 200;
const LIMIT_MS = 12 * MINUTE;
/** It only comes up when a chaser is this close, and has been seen this recently. */
const CHASER_WITHIN_M = 1_500;
const FRESH_MS = 2 * MINUTE;
/** Time to get away afterwards. */
const HIDDEN_MS = 30 * SECOND;
const GRACE_MS = 15 * SECOND;

interface State { centre: LatLng; outSince: number | null }

export default challenge<State>({
  title: 'Hideout',
  icon: '<path d="M20 6L4 34h32zM20 18l-7 16M20 18l7 16"/>',
  rules: `You vanish from the chasers' map, but they're shown a ${RADIUS_M} m circle that you're somewhere inside. Stay in it for ${LIMIT_MS / MINUTE} minutes without being caught, and you’ll stay hidden for ${HIDDEN_MS / SECOND} more seconds to get away.`,
  reward: 900,
  zombies: false,
  limitMs: LIMIT_MS,
  hiddenAfterMs: HIDDEN_MS,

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
    const back = () => (run.state.outSince === null ? null : Math.max(0, Math.ceil((GRACE_MS - (run.now - run.state.outSince)) / SECOND)));
    screen.status(() => (!run.at ? 'Finding you…' : back() !== null ? 'Outside!' : `${Math.max(0, Math.round(RADIUS_M - distanceM(run.at, run.state.centre)))} m to edge`));
    screen.sign(() => (back() === null ? null : { over: "You've left the circle", words: 'Get back in!', side: String(back()), bad: true }));
  },
  map: (marks, { state }) => marks.circle(state.centre, RADIUS_M),

  chasers: {
    told: 'The runner is hiding somewhere in this circle, and has to stay inside it. Find them!',
    toldCompass: 'The runner is hiding, and has to stay in one place. Your compass points to the middle of a circle 200 m in radius. Find them!',
    hides: ['meter'],
    replacesDot: true,
    sees: (_, { data, now }) => [{ ...data.centre, acc: RADIUS_M, at: now, areaM: RADIUS_M }],
  },

  story: (_, won) => (won ? `They never found you. You're still hidden for ${HIDDEN_MS / SECOND} seconds, so get going.` : 'You left the circle.'),
});
