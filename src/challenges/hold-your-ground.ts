import { challenge, distanceM, MINUTE, SECOND, type LatLng } from '../kit/challenge';

const RADIUS_M = 500;
const LIMIT_MS = 10 * MINUTE;
const GRACE_MS = 15 * SECOND;

interface State { centre: LatLng; outSince: number | null }

export default challenge<State>({
  title: 'Hold your ground',
  icon: '<circle cx="20" cy="8" r="4"/><path d="M20 12v23M12 18h16M5 23c1 8 7 12 15 12s14-4 15-12"/>',
  rules: `Stay within ${RADIUS_M} m of here for ${LIMIT_MS / MINUTE} minutes. If you leave the circle, you have ${GRACE_MS / SECOND} seconds to get back.`,
  reward: 500,
  limitMs: LIMIT_MS,

  setUp: ({ at }) => ({ centre: at, outSince: null }),

  tick({ state, at, now }) {
    if (!at) return null; // lost GPS isn't the player's fault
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

  story: (_, won) => (won ? 'You held on to the end.' : 'You were outside the circle for too long.'),
});
