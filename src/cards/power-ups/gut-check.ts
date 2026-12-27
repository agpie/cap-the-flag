import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Gut check',
  effect: 'See the capture meter for 10 minutes.',
  lastsMs: 10 * MINUTE,
  runner: { seesMeter: true },
});
