import { card, distanceM, MINUTE } from '../../kit/card';

export default card({
  title: 'U-turn',
  icon: '<path d="M10 34V16a9 9 0 0118 0v14M21 24l7 8 7-8"/>',
  zombies: false,
  scene: 'spin',
  effect: 'The chasers’ next bus or train must drop them further from you than where they got on.',
  // It gives up in the end, in case they decide to walk instead.
  lastsMs: 25 * MINUTE,
  chasers: {
    travel: { both: { big: 'Away', small: 'from the runner, next train or bus', board: 'Go away' } },
    told: 'Your next bus or train must take you further away from the runner than where you got on.',
    until: {
      done({ rides, runnerAt, now }) {
        const runner = runnerAt(now);
        return !!runner && rides.some((r) => distanceM(r.to, runner) > distanceM(r.from, runner));
      },
    },
  },
});
