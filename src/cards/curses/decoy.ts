import { along, card, MINUTE, SECOND, wander, type LatLng } from '../../kit/card';

const LASTS_MS = 8 * MINUTE;
const WALK_MPS = 1.3;

export default card<{ path: LatLng[] }>({
  title: 'Decoy',
  effect: 'A second dot splits off from yours and walks away for 8 minutes.',
  lastsMs: LASTS_MS,
  setUp({ runner, runnerHeading, world }) {
    if (!runner) return { say: 'Waiting for a good GPS signal.' };
    const away = runnerHeading === null ? world.random() * 360 : runnerHeading + 90 + world.random() * 180;
    return { path: wander(world.streets, runner, (WALK_MPS * LASTS_MS) / SECOND, away, world.random) };
  },
  chasers: {
    told: 'There are two dots. Only one is real.',
    hides: ['meter'],
    // The decoy only moves when the real dot is heard from, so neither gives itself away by going quiet.
    sees(real, { data, playedAt }) {
      if (!real) return [];
      const fake = { ...real, ...along(data.path, (WALK_MPS * Math.max(0, real.at - playedAt)) / SECOND) };
      return [real, fake];
    },
  },
});
