import { along, card, MINUTE, SECOND, wander, type LatLng } from '../../kit/card';

const LASTS_MS = 4 * MINUTE;
const WALK_MPS = 1.4;

export default card<{ path: LatLng[] | null }>({
  title: 'False trail',
  effect: 'The chasers see a fake dot heading the wrong way for 4 minutes, instead of yours.',
  trap: { at: 'anywhere', radiusM: 50 },
  lastsMs: LASTS_MS,
  setUp({ runner, runnerHeading, world }) {
    if (!runner) return { path: null };
    const wrongWay = runnerHeading === null ? world.random() * 360 : runnerHeading + 180;
    return { path: wander(world.streets, runner, (WALK_MPS * LASTS_MS) / SECOND, wrongWay, world.random) };
  },
  chasers: {
    told: "Don't trust everything you see.",
    hides: ['meter'],
    replacesDot: true,
    sees: (_, { data, elapsed, now }) => (data.path ? [{ ...along(data.path, (WALK_MPS * elapsed) / SECOND), acc: 12, at: now }] : []),
  },
});
