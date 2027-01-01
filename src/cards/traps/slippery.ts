import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Slippery',
  icon: '<path d="M20 4c6 8 9 12 9 17a9 9 0 01-18 0c0-5 3-9 9-17z"/><path d="M6 36h28"/>',
  tower: '<path d="M50 2C62 19 70 28 70 41a20 20 0 01-40 0C30 28 38 19 50 2z"/><path d="M39 41a11 11 0 0011 11" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>',
  scene: 'ice',
  effect: 'The capture meter fills at a quarter of its speed for 15 minutes.',
  trap: { at: 'anywhere', radiusM: 100 },
  lastsMs: 15 * MINUTE,
  chasers: { told: 'Your capture meter fills at a quarter of its speed.' },
  meterSpeed: 0.25,
});
