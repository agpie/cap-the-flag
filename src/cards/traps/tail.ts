import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Tail',
  effect: 'You see the chasers live for 10 minutes.',
  lastsMs: 10 * MINUTE,
  chasers: { told: 'The runner can see you.' },
  runner: { told: 'You can see the chasers.', seesChasers: true },
});
