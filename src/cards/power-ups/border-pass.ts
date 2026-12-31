import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Border pass',
  icon: '<circle cx="24" cy="20" r="12" stroke-dasharray="4 5"/><path d="M4 20h18M15 13l7 7-7 7"/>',
  zombies: 'only',
  effect: 'For 10 minutes, you can go outside the zone without being seen or losing coins.',
  lastsMs: 10 * MINUTE,
  runner: { crossesBorder: true, told: 'You can go outside the zone without being seen or losing coins.' },
});
