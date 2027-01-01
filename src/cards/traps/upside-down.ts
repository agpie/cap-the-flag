import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Upside down',
  icon: '<path d="M13 6v26M6 25l7 8 7-8M27 34V8M20 15l7-8 7 8"/>',
  tower: '<rect x="33" y="4" width="34" height="26"/><path d="M23 30h54L50 60z"/><rect x="45" y="4" width="10" height="13" fill="#fff"/>',
  scene: 'flip',
  effect: 'The chasers’ map is upside down for 10 minutes.',
  trap: { at: 'anywhere', radiusM: 120 },
  lastsMs: 10 * MINUTE,
  chasers: { told: 'Your map is upside down.', turnsMapOver: true },
});
