import { challenge, distanceM, MINUTE, SECOND, type Run, type World } from '../kit/challenge';

const AHEAD_MS = 5 * MINUTE;
const LIMIT_MS = 10 * MINUTE;
/** Any later and there would be no time left to judge it. */
const DECIDE_MS = LIMIT_MS - AHEAD_MS;
/** The guess must be this close, or within this share of the real distance if that's more. */
const WITHIN_M = 100;
const WITHIN_SHARE = 0.1;
const FRESH_MS = 45 * SECOND;

interface State { away: number; guess: number | null; dueAt: number; real: number | null }

const nearest = (world: World) => {
  const seen = world.chasers.filter((c) => world.now - c.at < FRESH_MS);
  return world.at && seen.length ? Math.min(...seen.map((c) => distanceM(c, world.at!))) : null;
};
const show = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

export function predict({ state, now }: Run<State>, metres: number) {
  if (!(metres >= 0 && metres < 20_000)) return { say: 'Type a distance in metres.' };
  state.guess = metres;
  state.dueAt = now + AHEAD_MS;
}

export default challenge<State>({
  title: 'Next move',
  icon: '<path d="M6 9l10 11L6 31M19 9l10 11-10 11"/><circle cx="35" cy="20" r="1.500" fill="currentColor"/>',
  rules: `You'll see how far away the nearest chaser is now. Predict how far they'll be in ${AHEAD_MS / MINUTE} minutes, within ${WITHIN_M} m or ${WITHIN_SHARE * 100}%. You have ${DECIDE_MS / MINUTE} minutes to decide, and can move as much as you like.`,
  reward: 400,
  limitMs: LIMIT_MS,

  setUp(world) {
    const away = nearest(world);
    return away === null ? null : { away, guess: null, dueAt: 0, real: null };
  },

  tick({ state, now, startedAt, world }) {
    if (state.guess === null) return now - startedAt >= DECIDE_MS ? 'lost' : null;
    if (now < state.dueAt) return null;
    // If they are underground when time is up, wait until they can be seen.
    const real = nearest(world);
    if (real === null) return null;
    state.real = real;
    return Math.abs(real - state.guess) <= Math.max(WITHIN_M, real * WITHIN_SHARE) ? 'won' : 'lost';
  },
  // Nobody could see the chasers in time, which isn't the player's fault.
  timeUp: ({ state }) => (state.guess === null ? 'lost' : 'won'),

  screen(screen, run) {
    const { state } = run;
    if (state.guess === null) {
      screen.sign({ over: 'The nearest chaser was', words: `${show(state.away)} away` });
      screen.metres({ ask: `How far away will they be ${AHEAD_MS / MINUTE} minutes after you answer?`, label: "That's my guess", submit: (metres) => predict(run, metres) });
      screen.time(() => ({ left: run.startedAt + DECIDE_MS - run.now, of: DECIDE_MS }));
    } else {
      const left = () => state.dueAt - run.now;
      screen.status(() => (left() > 0 ? `You said ${show(state.guess!)}` : 'Finding them…'));
      screen.time(() => (left() > 0 ? { left: left(), of: AHEAD_MS } : null));
    }
  },

  story: ({ state }) => (state.guess === null || state.real === null ? '' : `You said ${show(state.guess)}, and they were ${show(state.real)} away.`),
});
