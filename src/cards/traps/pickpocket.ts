import { card } from '../../kit/card';

export default card({
  title: 'Pickpocket',
  effect: 'You gain 400 coins.',
  trap: { at: 'anywhere', radiusM: 50 },
  chasers: { told: 'The runner picked your pockets and gained some coins.' },
  runner: { coins: 400 },
});
