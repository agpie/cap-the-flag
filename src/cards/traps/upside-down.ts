import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Upside down',
  icon: '<path d="M13 6v26M6 25l7 8 7-8M27 34V8M20 15l7-8 7 8"/>',
  effect: 'The chasers’ map is upside down for 10 minutes.',
  trap: { at: 'anywhere', radiusM: 120 },
  lastsMs: 10 * MINUTE,
  chasers: { told: 'Your map is upside down.', turnsMapOver: true },
});
