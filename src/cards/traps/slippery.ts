import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Slippery',
  effect: 'The capture meter fills at half speed for 15 minutes.',
  trap: { at: 'anywhere', radiusM: 100 },
  lastsMs: 15 * MINUTE,
  chasers: { told: 'Your capture meter fills at half speed.' },
  meterSpeed: 0.5,
});
