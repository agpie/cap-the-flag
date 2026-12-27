import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Early warning',
  effect: 'Get one alert if the chasers come within 200 m in the next 20 minutes.',
  lastsMs: 20 * MINUTE,
  runner: { told: "You'll hear an alert if they come within 200 m.", warnsWithinM: 200 },
});
