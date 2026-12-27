import { card, compassPoint, MINUTE, openDirection, progressAlong, type LatLng } from '../../kit/card';

const FAR_M = 2_000;
/** Close enough, since streets don't run dead straight. */
const DONE_M = 1_800;

interface Data { from: LatLng; bearing: number }

export default card<Data>({
  title: 'Follow the pigeon',
  effect: `A pigeon picks a random direction. You can’t use trains until you’ve gone ${FAR_M / 1000} km that way. Buses are fine.`,
  // It gives up in the end, in case the way is blocked.
  lastsMs: 40 * MINUTE,
  needsStations: true,

  setUp({ world, runner }) {
    if (!runner) return { say: 'Waiting for a good GPS signal.' };
    return { from: { lat: runner.lat, lng: runner.lng }, bearing: openDirection(world, runner, FAR_M) };
  },
  runner: {
    coins: 850,
    noTrains: true,
    told({ data, me }) {
      const left = me ? ` ${Math.max(0, Math.round((DONE_M - progressAlong(data.from, data.bearing, me)) / 10) * 10)} m to go.` : '';
      return `The pigeon went ${compassPoint(data.bearing)}. Go that way before using any trains. Buses are fine.${left}`;
    },
    until: ({ data, me }) => !!me && progressAlong(data.from, data.bearing, me) >= DONE_M,
  },
});
