import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Surface only',
  effect: 'The chasers can’t use trains for 20 minutes.',
  trap: { at: 'station', radiusM: 100 },
  lastsMs: 20 * MINUTE,
  chasers: { told: "No trains. Leave the station, or get off at the next stop if you're already on one." },
});
