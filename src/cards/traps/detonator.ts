import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Detonator',
  effect: 'Set it off yourself. If a chaser is inside, they lose their map for 5 minutes and you can see them. If not, it’s wasted.',
  trap: { at: 'anywhere', radiusM: 150, manual: true },
  lastsMs: 5 * MINUTE,
  chasers: { told: 'Boom! You have no map, and the runner can see you.', hides: ['map', 'meter'] },
  runner: { seesChasers: true },
});
