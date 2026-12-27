import { bearingDeg, card, compassPoint, distanceM, MINUTE, travel, type LatLng } from '../../kit/card';

const FAR_M = 500;
/** Close enough, since streets don't run dead straight. */
const DONE_M = 450;

interface Data { from: LatLng; bearing: number }
/** How far they've gone in the right direction. */
export const progress = ({ from, bearing }: Data, at: LatLng) =>
  Math.max(0, distanceM(from, at) * Math.cos(((bearingDeg(from, at) - bearing) * Math.PI) / 180));

export default card<Data>({
  title: 'Follow the rat',
  effect: `A rat picks a random direction. You can’t use transport until you’ve gone ${FAR_M} m that way.`,
  // It gives up in the end, in case the way is blocked.
  lastsMs: 30 * MINUTE,

  setUp({ world, runner }) {
    if (!runner) return { say: 'Waiting for a good GPS signal.' };
    // Skip ways with no streets to walk along, such as across the river.
    const ways = Array.from({ length: 8 }, (_, i) => i * 45);
    const open = ways.filter((way) => [150, 300, FAR_M].every((m) => { const p = travel(runner, way, m); return world.streets.some((s) => distanceM(s, p) < 110); }));
    const pool = open.length ? open : ways;
    return { from: { lat: runner.lat, lng: runner.lng }, bearing: pool[Math.floor(world.random() * pool.length)] };
  },
  runner: {
    coins: 500,
    noTransport: true,
    told({ data, me }) {
      const left = me ? ` ${Math.max(0, Math.round((DONE_M - progress(data, me)) / 10) * 10)} m to go.` : '';
      return `The rat went ${compassPoint(data.bearing)}. Walk that way before using any transport.${left}`;
    },
    until: ({ data, me }) => !!me && progress(data, me) >= DONE_M,
  },
});
