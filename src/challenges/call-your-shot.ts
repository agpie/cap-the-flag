import { challenge, distanceM, duration, MINUTE, SECOND, somewhere, type Place, type Run } from '../kit/challenge';

const NEAR_M = 400;
const FAR_M = 800;
const ARRIVE_M = 25;
const WITHIN_MS = 10 * SECOND;

interface State { target: Place; guessMs: number | null; leftAt: number; tookMs: number | null }

export function setOff({ state, now }: Run<State>, guessMs: number) {
  if (!(guessMs >= 2 * MINUTE && guessMs < 20 * MINUTE)) return { say: 'Guess between 2 and 19 minutes.' };
  state.guessMs = guessMs;
  state.leftAt = now;
}
export function arrive({ state, at, now }: Run<State>) {
  if (state.guessMs === null || !at || distanceM(at, state.target) > ARRIVE_M) return { say: `You're not within ${ARRIVE_M} m yet.` };
  state.tookMs = now - state.leftAt;
  return Math.abs(state.tookMs - state.guessMs) <= WITHIN_MS ? 'won' as const : 'lost' as const;
}

export default challenge<State>({
  title: 'Call your shot',
  icon: '<circle cx="20" cy="23" r="13"/><path d="M20 15v8l5 3M16 4h8M20 4v6M31 10l3 3"/>',
  rules: `Predict how long it will take you to walk somewhere, then arrive within ${WITHIN_MS / SECOND} seconds of your guess. No looking at a clock.`,
  reward: 250,
  limitMs: 20 * MINUTE,
  hides: ({ state }) => (state.guessMs === null ? [] : ['clock']),

  setUp: (world) => ({ target: somewhere(world, NEAR_M, FAR_M), guessMs: null, leftAt: 0, tookMs: null }),

  screen(screen, run) {
    const { target, guessMs } = run.state;
    if (guessMs === null) {
      screen.sign({ over: run.at ? `Walk ${Math.round(distanceM(run.at, target) / 10) * 10} m, in a straight line, to` : 'Walk to', words: target.name });
      screen.duration({ ask: 'How long will it take you? No clock once you set off.', label: 'Set off', submit: (ms) => setOff(run, ms) });
    } else {
      screen.sign({ over: `You said ${duration(guessMs)}. Go to`, words: target.name });
      screen.button({ label: "I'm here", press: () => arrive(run) });
    }
  },
  map: (marks, { state }) => marks.place(state.target, ARRIVE_M),

  story: ({ state }) => (state.tookMs === null || state.guessMs === null ? '' : `You guessed ${duration(state.guessMs)} and took ${duration(state.tookMs)}.`),
});
