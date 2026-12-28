import { card } from '../../kit/card';

export default card({
  title: 'Pickpocket',
  icon: '<path d="M14 12h12l6 14a7 7 0 01-7 9H15a7 7 0 01-7-9zM14 12l-3-7h18l-3 7"/>',
  effect: 'You gain 600 coins.',
  trap: { at: 'anywhere', radiusM: 100 },
  chasers: { told: 'The runner picked your pockets and gained some coins.' },
  runner: { coins: 600 },
});
