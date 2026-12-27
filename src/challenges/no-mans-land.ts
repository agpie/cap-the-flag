import { challenge, distanceM, MINUTE, SECOND, type LatLng, type Run, type World } from '../kit/challenge';

const CLEAR_M = 300;
/** Half of London is already that far from a station, so it also has to be a walk away. */
const AWAY_M = 250;
/** Streets this far away or less can be reached in time. */
const REACH_M = 700;
const MEMORISE_MS = 10 * SECOND;

interface State { start: LatLng; shownAt: number | null }

const nearest = (world: World, p: LatLng) => Math.min(...world.stations.map((s) => distanceM(s, p)));
const memorising = ({ state, now }: Run<State>) => state.shownAt !== null && now - state.shownAt < MEMORISE_MS;

export default challenge<State>({
  title: "No man's land",
  rules: `Get to a spot at least ${CLEAR_M} m from every station, and at least ${AWAY_M} m from where you are now. You can study a map of the no-go circles for ${MEMORISE_MS / SECOND} seconds, and then it's gone. The app will notice when you make it.`,
  reward: 650,
  limitMs: 15 * MINUTE,
  hides: (run) => (memorising(run) ? [] : ['map']),
  needsMap: true,

  setUp(world) {
    const can = world.stations.length && world.streets.some((s) => {
      const d = distanceM(s, world.at);
      return d >= AWAY_M + 20 && d <= REACH_M && nearest(world, s) >= CLEAR_M + 10;
    });
    return can ? { start: world.at, shownAt: null } : null;
  },
  tick: ({ state, at, world }) => (state.shownAt !== null && at && distanceM(at, state.start) >= AWAY_M && nearest(world, at) >= CLEAR_M ? 'won' : null),

  screen(screen, run) {
    if (run.state.shownAt === null) {
      screen.text('The map appears as soon as you press the button. Be ready.');
      screen.buttons({ label: `Show me the map for ${MEMORISE_MS / SECOND} seconds`, press: () => { run.state.shownAt = run.now; } });
      return;
    }
    screen.big(() => {
      const left = Math.ceil((run.state.shownAt! + MEMORISE_MS - run.now) / SECOND);
      return left > 0 ? `Memorise it! ${left}` : 'Find your way out';
    });
    screen.text(() => (memorising(run) ? 'Get outside every circle.' : `Stay clear of stations. You'll hear a sound when you're ${CLEAR_M} m from all of them.`));
  },
  map(marks, run) {
    if (!memorising(run)) return;
    marks.circle(run.state.start, AWAY_M);
    for (const s of run.world.stations) if (distanceM(s, run.state.start) < REACH_M + 2 * CLEAR_M) marks.circle(s, CLEAR_M);
  },

  story: (_, won) => (won ? 'Not a station in sight.' : ''),
});
