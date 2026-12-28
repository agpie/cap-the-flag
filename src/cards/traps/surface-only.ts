import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Surface only',
  icon: '<rect x="10" y="5" width="20" height="23" rx="5"/><path d="M10 17h20M15 28l-4 6M25 28l4 6"/><path d="M5 35L35 4"/>',
  effect: 'The chasers can’t use trains for 20 minutes.',
  trap: { at: 'station', radiusM: 100 },
  lastsMs: 20 * MINUTE,
  chasers: {
    told: "No trains. Leave the station, or get off at the next stop if you're already on one.",
    travel: { trains: { big: 'No', small: 'trains', no: true } },
  },
});
