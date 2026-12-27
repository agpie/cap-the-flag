import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Odd buses',
  effect: 'The chasers can only ride buses with odd numbers for 15 minutes.',
  lastsMs: 15 * MINUTE,
  chasers: { told: 'You can only ride buses whose number is odd, such as 9, 23 or N15. Trains are fine.' },
});
