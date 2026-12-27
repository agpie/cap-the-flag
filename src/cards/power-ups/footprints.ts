import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Footprints',
  effect: 'See where the chasers went over the last 15 minutes. The trail stays on your map for 5 minutes.',
  lastsMs: 5 * MINUTE,
  runner: { told: "The dotted lines show where the chasers have been, not where they're going.", seesTrailMs: 15 * MINUTE },
});
