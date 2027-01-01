import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Blackout',
  icon: '<path d="M4 20C9 12 14 9 20 9s11 3 16 11c-5 8-10 11-16 11S9 28 4 20z"/><path d="M7 35L33 5"/>',
  scene: 'dark',
  effect: 'The chasers have no map for 5 minutes.',
  effectCompass: 'The chasers have no map or compass for 5 minutes.',
  lastsMs: 5 * MINUTE,
  chasers: { told: 'Your map has gone dark.', toldCompass: 'Your map and compass have gone dark.', hides: ['map', 'meter'] },
});
