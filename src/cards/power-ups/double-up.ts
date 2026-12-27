import { card } from '../../kit/card';

export default card({
  title: 'Double up',
  effect: 'Your next challenge pays double, but failing or vetoing it costs double the time too.',
  runner: { told: 'Your next challenge pays double, and so does its penalty.', doublesNext: true },
});
