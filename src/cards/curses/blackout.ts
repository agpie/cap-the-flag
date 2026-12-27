import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Blackout',
  effect: 'The chasers have no map for 5 minutes.',
  lastsMs: 5 * MINUTE,
  chasers: { told: 'Your map has gone dark.', hides: ['map', 'meter'] },
});
