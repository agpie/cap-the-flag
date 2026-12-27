import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Upside down',
  effect: 'The chasers’ map is upside down for 10 minutes.',
  trap: { at: 'anywhere', radiusM: 120 },
  lastsMs: 10 * MINUTE,
  chasers: { told: 'Your map is upside down.', turnsMapOver: true },
});
