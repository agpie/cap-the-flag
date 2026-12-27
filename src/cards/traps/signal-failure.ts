import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Signal failure',
  effect: 'The chasers can only go two stops on each train trip for 15 minutes.',
  trap: { at: 'station', radiusM: 180 },
  lastsMs: 15 * MINUTE,
  chasers: { told: 'Each train trip can be two stops at most. Then leave the station.' },
});
