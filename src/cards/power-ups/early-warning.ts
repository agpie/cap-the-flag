import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Early warning',
  icon: '<path d="M8 28h24c-3-3-3-6-3-11a9 9 0 00-18 0c0 5 0 8-3 11zM17 33a3.5 3.5 0 006 0"/>',
  zombies: false,
  effect: 'Get one alert if the chasers come within 250 m in the next 20 minutes.',
  lastsMs: 20 * MINUTE,
  runner: { told: "You'll hear an alert if they come within 250 m.", warnsWithinM: 250 },
});
