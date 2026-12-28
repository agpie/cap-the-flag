import { card } from '../../kit/card';

export default card({
  title: 'Deep pockets',
  icon: '<path d="M7 7h26v14a13 13 0 01-26 0zM7 14h26M20 21v8M16 25h8"/>',
  effect: 'You can hold one more card for the rest of the game.',
  forever: true,
  runner: { told: 'You can hold one more card.', extraCards: 1 },
});
