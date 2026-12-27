import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Signal failure',
  effect: 'The chasers can only go one stop on each train trip for 30 minutes.',
  trap: { at: 'station', radiusM: 150 },
  lastsMs: 30 * MINUTE,
  chasers: { told: 'Each train trip can be one stop at most. Then leave the station.' },
});
