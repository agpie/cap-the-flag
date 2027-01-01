import { card } from '../../kit/card';

export default card({
  title: 'Pickpocket',
  icon: '<path d="M14 12h12l6 14a7 7 0 01-7 9H15a7 7 0 01-7-9zM14 12l-3-7h18l-3 7"/>',
  tower: '<path d="M35 6h30l-7 12c17 9 21 42 3 42H39c-18 0-14-33 3-42z"/><circle cx="50" cy="40" r="8" fill="#fff"/>',
  scene: 'coins',
  effect: 'You gain 600 coins.',
  trap: { at: 'anywhere', radiusM: 100 },
  chasers: { told: 'The runner picked your pockets and gained some coins.' },
  runner: { coins: 600 },
});
