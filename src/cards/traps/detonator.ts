import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Detonator',
  icon: '<circle cx="17" cy="25" r="11" fill="currentColor"/><path d="M25 16l4-5M29 11c2-4 5-4 7-3"/>',
  tower: '<circle cx="48" cy="40" r="21"/><path d="M60 20l7-9 9 4" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M37 38a11 11 0 0110-9" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>',
  scene: 'blast',
  effect: 'Set it off yourself. If a chaser is inside, they lose their map for 5 minutes and you can see them. If not, it’s wasted.',
  trap: { at: 'anywhere', radiusM: 150, manual: true },
  lastsMs: 5 * MINUTE,
  chasers: { told: 'Boom! You have no map, and the runner can see you.', toldCompass: 'Boom! You have no map or compass, and the runner can see you.', hides: ['map', 'meter'] },
  runner: { seesChasers: true },
});
