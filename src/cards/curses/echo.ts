import { card, MINUTE } from '../../kit/card';

const LATE_MS = 3 * MINUTE;

export default card({
  title: 'Echo',
  effect: 'The chasers see where you were 3 minutes ago, for 8 minutes.',
  lastsMs: 8 * MINUTE,
  chasers: {
    told: "You're seeing where the runner was 3 minutes ago.",
    hides: ['meter'],
    replacesDot: true,
    sees(_, { runnerAt, now }) {
      const then = runnerAt(now - LATE_MS);
      return then ? [{ ...then, at: then.at + LATE_MS }] : [];
    },
  },
});
