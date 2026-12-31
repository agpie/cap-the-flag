import { card, compassPoint, compassShort, MINUTE, openDirection, progressAlong, type LatLng } from '../../kit/card';

const FAR_M = 750;

interface Data { from: LatLng; bearing: number }

export default card<Data>({
  title: 'Follow the rat',
  icon: '<path d="M5 28c0-10 8-15 16-15 9 0 14 7 15 13-3 3-7 3-11 3H5zM25 14c0-5 6-7 8-3s-2 6-4 6M5 28c-3 0-3 6 2 6h14"/><circle cx="29" cy="22" r="1.300" fill="currentColor"/>',
  effect: `A rat picks a random direction. You can’t use any transport until you’ve gone ${FAR_M} m that way.`,
  // It gives up in the end, in case the way is blocked.
  lastsMs: 25 * MINUTE,

  setUp({ world, runner }) {
    if (!runner) return { say: 'Waiting for a good GPS signal.' };
    return { from: { lat: runner.lat, lng: runner.lng }, bearing: openDirection(world, runner, FAR_M) };
  },
  runner: {
    coins: 500,
    noTransport: true,
    told({ data, me }) {
      const left = me ? ` ${Math.max(0, Math.round((FAR_M - progressAlong(data.from, data.bearing, me)) / 10) * 10)} m to go.` : '';
      return `The rat went ${compassPoint(data.bearing)}. Walk that way before using any transport.${left}`;
    },
    caption: ({ data }) => compassShort(data.bearing),
    beyond: ({ data }) => ({ ...data, metres: FAR_M }),
    until: ({ data, me }) => !!me && progressAlong(data.from, data.bearing, me) >= FAR_M,
  },
});
