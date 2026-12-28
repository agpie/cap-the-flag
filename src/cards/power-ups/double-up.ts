import { card } from '../../kit/card';

export default card({
  title: 'Double up',
  icon: '<text x="20" y="28" font-size="23">×2</text>',
  effect: 'Your next challenge pays double, but failing or vetoing it costs double the time too.',
  runner: { told: 'Your next challenge pays double, and so does its penalty.', doublesNext: true },
});
