import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Slippery',
  icon: '<path d="M20 4c6 8 9 12 9 17a9 9 0 01-18 0c0-5 3-9 9-17z"/><path d="M6 36h28"/>',
  effect: 'The capture meter fills at a quarter of its speed for 15 minutes.',
  trap: { at: 'anywhere', radiusM: 100 },
  lastsMs: 15 * MINUTE,
  chasers: { told: 'Your capture meter fills at a quarter of its speed.' },
  meterSpeed: 0.25,
});
