import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Surface only',
  effect: 'The chasers can’t use trains for 10 minutes.',
  trap: { at: 'station', radiusM: 150 },
  lastsMs: 10 * MINUTE,
  chasers: { told: "No trains. Leave the station, or get off at the next stop if you're already on one." },
});
