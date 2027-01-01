import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Lone wolf',
  icon: '<path d="M8 6l7 6h10l7-6v14c0 8-6 14-12 14S8 28 8 20z"/><path d="M15 20h.1M25 20h.1M20 27v2" stroke-width="5"/>',
  zombies: 'only',
  scene: 'static',
  effect: 'For 12 minutes, staying together doesn’t help the nearest group of chasers. Their compass only reaches 250 m.',
  lastsMs: 12 * MINUTE,
  chasers: { told: 'Staying together doesn’t help your compass. It only reaches 250 m.', alone: true },
});
