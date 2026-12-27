import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Surface only',
  effect: 'The chasers can’t use trains for 6 minutes.',
  lastsMs: 6 * MINUTE,
  needsStations: true,
  chasers: { told: "No trains. If you're on one, get off at the next stop." },
});
