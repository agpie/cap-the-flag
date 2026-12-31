import { card, compassPoint, compassShort, MINUTE, openDirection, progressAlong, type LatLng } from '../../kit/card';

const FAR_M = 2_000;

interface Data { from: LatLng; bearing: number }

export default card<Data>({
  title: 'Follow the pigeon',
  icon: '<path d="M2 15L8 12.500C10 8 15 8 17.500 12L19 14.500C20 9 26 3.500 36 3C36 11.500 32.500 17.500 27 20.500L38.500 25L28.500 28.500C24.500 34.500 17.500 36 12 33.500C6.500 31 4.500 25 6 18.500Z" fill="currentColor" stroke="none"/>',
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
      const left = me ? ` ${Math.max(0, Math.round((FAR_M - progressAlong(data.from, data.bearing, me)) / 10) * 10)} m to go.` : '';
      return `The pigeon went ${compassPoint(data.bearing)}. Go that way before using any trains. Buses are fine.${left}`;
    },
    caption: ({ data }) => compassShort(data.bearing),
    beyond: ({ data }) => ({ ...data, metres: FAR_M }),
    until: ({ data, me }) => !!me && progressAlong(data.from, data.bearing, me) >= FAR_M,
  },
});
