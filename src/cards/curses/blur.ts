import { card, MINUTE, travel } from '../../kit/card';

/** The circle is 500 m across. */
const RADIUS_M = 250;

export default card({
  title: 'Blur',
  effect: 'The chasers see a 500 m wide circle instead of your dot for 8 minutes.',
  lastsMs: 8 * MINUTE,
  chasers: {
    told: 'The runner is somewhere inside the circle.',
    hides: ['meter'],
    // The runner is never in the middle, but every chaser sees the same circle.
    sees: (real, { random }) => (real ? [{ ...real, ...travel(real, random() * 360, Math.sqrt(random()) * RADIUS_M * 0.95), areaM: RADIUS_M }] : []),
  },
});
