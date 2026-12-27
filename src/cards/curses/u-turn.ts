import { card, distanceM, MINUTE } from '../../kit/card';

export default card({
  title: 'U-turn',
  effect: 'The chasers’ next bus or train must drop them further from you than where they got on.',
  // It gives up in the end, in case they decide to walk instead.
  lastsMs: 20 * MINUTE,
  chasers: {
    told: 'Your next bus or train must take you further away from the runner than where you got on.',
    until: {
      button: "We've done it",
      done({ rides, runnerAt, now }) {
        const runner = runnerAt(now);
        return !!runner && rides.some((r) => distanceM(r.to, runner) > distanceM(r.from, runner));
      },
    },
  },
});
