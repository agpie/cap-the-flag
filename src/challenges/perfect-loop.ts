import { challenge, distanceM, MINUTE, type LatLng, type Run } from '../kit/challenge';

// GPS reads a 600 m walk as anything from about 550 to 750 m, so the margin is wide.
const TARGET_M = 600;
const PASS_M = [480, 750];
const HARD_PASS_M = [540, 690];
const HOME_M = 35;
/** Shorter moves are ignored, because a phone standing still seems to wander. */
const STEP_M = 20;

interface State { start: LatLng; last: LatLng; metres: number; furthest: number; done: boolean }

export function finish({ state, at, hard }: Run<State>) {
  if (state.furthest < 80) return { say: 'You have barely left yet.' };
  if (!at || distanceM(at, state.start) > HOME_M) return { say: "You're not back at the start yet." };
  state.metres += distanceM(at, state.last);
  state.done = true;
  const [min, max] = hard ? HARD_PASS_M : PASS_M;
  return state.metres >= min && state.metres <= max ? 'won' as const : 'lost' as const;
}

export default challenge<State>({
  title: 'Perfect loop',
  rules(hard) {
    const [min, max] = hard ? HARD_PASS_M : PASS_M;
    return `Walk a loop of about ${TARGET_M} m and finish where you started. You won't be told how far you've gone. Anything that measures ${min} to ${max} m passes.`;
  },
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
    screen.text('Walk your loop, then press the button where you started.');
    screen.buttons({ label: "I'm back", press: () => finish(run) });
  },

  story: ({ state }) => (state.done ? `Your loop measured about ${Math.round(state.metres)} m.` : ''),
});
