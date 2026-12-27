import { card } from '../../kit/card';

export default card({
  title: 'Pickpocket',
  effect: 'You gain 600 coins.',
  trap: { at: 'anywhere', radiusM: 100 },
  chasers: { told: 'The runner picked your pockets and gained some coins.' },
  runner: { coins: 600 },
});
