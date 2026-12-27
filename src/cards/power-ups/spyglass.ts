import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Spyglass',
  effect: 'See the chasers live for 3 minutes.',
  lastsMs: 3 * MINUTE,
  runner: { told: 'You can see the chasers.', seesChasers: true },
});
