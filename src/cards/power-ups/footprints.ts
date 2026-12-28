import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Footprints',
  icon: '<ellipse cx="13" cy="26" rx="4.5" ry="7" fill="currentColor"/><ellipse cx="27" cy="14" rx="4.5" ry="7" fill="currentColor"/>',
  effect: 'See where the chasers went over the last 15 minutes. The trail stays on your map for 5 minutes.',
  lastsMs: 5 * MINUTE,
  runner: { told: "The dotted lines show where the chasers have been, not where they're going.", seesTrailMs: 15 * MINUTE },
});
