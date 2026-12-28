import { card } from '../../kit/card';

export default card({
  title: 'Triple penalty',
  icon: '<text x="20" y="28" font-size="23">×3</text>',
  effect: 'For the rest of the game, failing or vetoing a challenge costs three times as long.',
  forever: true,
  runner: { coins: 800, told: 'Failing or vetoing a challenge costs three times as long.', penaltyTimes: 3 },
});
