import { challenge, distanceM, MINUTE, type LatLng, type Run } from '../kit/challenge';

// GPS tends to read a walk as a little longer than it was.
const TARGET_M = 500;
const PASS_M = [400, 750];
const HOME_M = 40;
/** Shorter moves are ignored, because a phone standing still seems to wander. */
const STEP_M = 20;

interface State { start: LatLng; last: LatLng; metres: number; furthest: number; done: boolean }

export function finish({ state, at }: Run<State>) {
  if (state.furthest < 80) return { say: 'You have barely left yet.' };
  if (!at || distanceM(at, state.start) > HOME_M) return { say: "You're not back at the start yet." };
  state.metres += distanceM(at, state.last);
  state.done = true;
  const [min, max] = PASS_M;
  return state.metres >= min && state.metres <= max ? 'won' as const : 'lost' as const;
}

export default challenge<State>({
  title: 'Perfect loop',
  icon: '<path d="M33 17a14 14 0 10-2 12M34 7v10H24"/><circle cx="20" cy="20" r="2.500" fill="currentColor"/>',
  rules: `Walk a loop of about ${TARGET_M} m and finish where you started. You won't be told how far you've gone. Anything that measures ${PASS_M[0]} to ${PASS_M[1]} m passes.`,
  reward: 500,
  limitMs: 15 * MINUTE,
  hides: ['map'],

  setUp: ({ at }) => ({ start: at, last: at, metres: 0, furthest: 0, done: false }),

  tick({ state, at }) {
    if (!at) return null;
    const step = distanceM(at, state.last);
    if (step >= STEP_M) { state.metres += step; state.last = at; }
    state.furthest = Math.max(state.furthest, distanceM(at, state.start));
    return null;
  },
  screen(screen, run) {
    screen.sign({ over: 'Walk a loop back to where you started', words: `About ${TARGET_M} m` });
    screen.button({ label: "I'm back", press: () => finish(run) });
  },

  story: ({ state }) => (state.done ? `Your loop measured about ${Math.round(state.metres)} m.` : ''),
});
