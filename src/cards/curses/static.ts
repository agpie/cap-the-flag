import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Static',
  icon: '<circle cx="20" cy="20" r="15"/><path d="M9 20h4l3-7 4 14 4-11 3 4h4"/>',
  zombies: 'only',
  scene: 'static',
  effect: 'The nearest group of chasers has no compass for 8 minutes.',
  lastsMs: 8 * MINUTE,
  chasers: { told: 'Your compass is full of static. Use the sweeps instead.', hides: ['compass'] },
});
