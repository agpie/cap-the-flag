import { card, MINUTE } from '../../kit/card';

const LATE_MS = 3 * MINUTE;

export default card({
  title: 'Echo',
  icon: '<circle cx="11" cy="20" r="3" fill="currentColor"/><path d="M19 12a11 11 0 010 16M26 7a18 18 0 010 26"/>',
  zombies: false,
  scene: 'fog',
  effect: 'The chasers see where you were 3 minutes ago, for 8 minutes.',
  effectCompass: 'The chasers’ compasses point to where you were 3 minutes ago, for 8 minutes.',
  lastsMs: 8 * MINUTE,
  chasers: {
    told: "You're seeing where the runner was 3 minutes ago.",
    toldCompass: 'Your compass points to where the runner was 3 minutes ago.',
    hides: ['meter'],
    replacesDot: true,
    sees(_, { runnerAt, now }) {
      const then = runnerAt(now - LATE_MS);
      return then ? [{ ...then, at: then.at + LATE_MS }] : [];
    },
  },
});
