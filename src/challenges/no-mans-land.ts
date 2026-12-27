import { challenge, distanceM, MINUTE, type LatLng, type World } from '../kit/challenge';

const CLEAR_M = 400;
/** Streets this far away or less can be reached in time. */
const REACH_M = 700;

const nearest = (world: World, p: LatLng) =>
  world.stations.reduce((best, s) => { const d = distanceM(s, p); return d < best.d ? { name: s.name, d } : best; }, { name: '', d: Infinity });

export default challenge<Record<string, never>>({
  title: "No man's land",
  rules: `Get at least ${CLEAR_M} m from every station, with no map. You'll only see how far the nearest one is.`,
  reward: 400,
  limitMs: 14 * MINUTE,
  hides: ['map'],

  setUp(world) {
    const away = nearest(world, world.at).d;
    // It has to need some walking, and be possible.
    if (!world.stations.length || away > CLEAR_M - 60) return null;
    return world.streets.some((s) => distanceM(s, world.at) <= REACH_M && nearest(world, s).d >= CLEAR_M + 15) ? {} : null;
  },
  tick: ({ at, world }) => (at && nearest(world, at).d >= CLEAR_M ? 'won' : null),
  screen(screen, run) {
    screen.big(() => {
      if (!run.at) return 'Waiting for GPS…';
      const { name, d } = nearest(run.world, run.at);
      return `${Math.round(d)} m from ${name}`;
    });
  },

  story: (_, won) => (won ? 'Not a station in sight.' : ''),
});
