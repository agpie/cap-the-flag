import { challenge, distanceM, duration, MINUTE, SECOND, somewhere, type Place, type Run } from '../kit/challenge';

const NEAR_M = 500;
const FAR_M = 800;
const ARRIVE_M = 40;
const WITHIN_MS = 10 * SECOND;
const HARD_WITHIN_MS = 5 * SECOND;

interface State { target: Place; guessMs: number | null; leftAt: number; tookMs: number | null }

export function setOff({ state, now }: Run<State>, guessMs: number) {
  if (!(guessMs >= 2 * MINUTE && guessMs < 20 * MINUTE)) return { say: 'Guess between 2 and 19 minutes.' };
  state.guessMs = guessMs;
  state.leftAt = now;
}
export function arrive({ state, hard, at, now }: Run<State>) {
  if (state.guessMs === null || !at || distanceM(at, state.target) > ARRIVE_M) return { say: `You're not within ${ARRIVE_M} m yet.` };
  state.tookMs = now - state.leftAt;
  return Math.abs(state.tookMs - state.guessMs) <= (hard ? HARD_WITHIN_MS : WITHIN_MS) ? 'won' as const : 'lost' as const;
}

export default challenge<State>({
  title: 'Call your shot',
  rules: (hard) => `Predict how long it will take you to walk somewhere, then arrive within ${(hard ? HARD_WITHIN_MS : WITHIN_MS) / SECOND} seconds of your guess. No looking at a clock.`,
  reward: 400,
  limitMs: 25 * MINUTE,
  hides: ({ state }) => (state.guessMs === null ? [] : ['clock']),

  setUp: (world) => ({ target: somewhere(world, NEAR_M, FAR_M), guessMs: null, leftAt: 0, tookMs: null }),

  screen(screen, run) {
    const { target, guessMs } = run.state;
    if (guessMs === null) {
      const far = run.at ? `${Math.round(distanceM(run.at, target) / 10) * 10} m away in a straight line` : 'marked on the map';
      screen.text(`Walk to ${target.name}, ${far}. How long will it take?`);
      screen.duration({ label: 'Set off', submit: (ms) => setOff(run, ms) });
    } else {
      screen.text(`You said ${duration(guessMs)}. Go to ${target.name} and press the button at the right moment.`);
      screen.buttons({ label: "I'm here", press: () => arrive(run) });
    }
  },
  map: (marks, { state }) => marks.place(state.target, ARRIVE_M),

  story: ({ state }) => (state.tookMs === null || state.guessMs === null ? '' : `You guessed ${duration(state.guessMs)} and took ${duration(state.tookMs)}.`),
});
