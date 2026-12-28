import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Spyglass',
  icon: '<circle cx="17" cy="17" r="11"/><path d="M25 25l10 10"/>',
  effect: 'See the chasers live for 3 minutes.',
  lastsMs: 3 * MINUTE,
  runner: { told: 'You can see the chasers.', seesChasers: true },
});
