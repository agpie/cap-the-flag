import { card, MINUTE, travel } from '../../kit/card';

const RADIUS_M = 400;
/** Between moves the circle stays still. If it followed the runner, its path would give away the streets they took. */
const MOVES_EVERY_MS = 2 * MINUTE;

export default card({
  title: 'Blur',
  effect: `The chasers see a circle ${RADIUS_M * 2} m wide instead of your dot for 10 minutes. It only moves every ${MOVES_EVERY_MS / MINUTE} minutes.`,
  lastsMs: 10 * MINUTE,
  chasers: {
    told: `The runner was somewhere inside the circle when it last moved, and could be right at the edge. It moves every ${MOVES_EVERY_MS / MINUTE} minutes.`,
    hides: ['meter'],
    freshEveryMs: MOVES_EVERY_MS,
    // Somewhere new each time it moves, but the same for every chaser.
    sees(real, { random, elapsed }) {
      if (!real) return [];
      for (let i = Math.floor(elapsed / MOVES_EVERY_MS); i > 0; i--) { random(); random(); }
      return [{ ...real, ...travel(real, random() * 360, Math.sqrt(random()) * RADIUS_M * 0.95), areaM: RADIUS_M }];
    },
  },
});
