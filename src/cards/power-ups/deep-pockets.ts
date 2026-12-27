import { card } from '../../kit/card';

export default card({
  title: 'Deep pockets',
  effect: 'You can hold one more card for the rest of the game.',
  forever: true,
  runner: { told: 'You can hold one more card.', extraCards: 1 },
});
