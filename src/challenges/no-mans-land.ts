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
  icon: '<path d="M14 11h12v12H14zM14 16.500h12M17 23l-2.500 4M23 23l2.500 4" stroke-width="3"/><circle cx="20" cy="19" r="17.500" stroke-dasharray="5 5"/>',
  rules: `Get to a spot at least ${CLEAR_M} m from every station, and at least ${AWAY_M} m from where you are now. You can study the map for ${MEMORISE_MS / SECOND} seconds, and then it's gone. The app will notice when you make it.`,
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
      screen.sign({ over: "When you're ready, you get", words: `${MEMORISE_MS / SECOND} seconds of map` });
      screen.button({ label: 'Show the map', press: () => { run.state.shownAt = run.now; } });
      return;
    }
    const left = () => Math.ceil((run.state.shownAt! + MEMORISE_MS - run.now) / SECOND);
    screen.sign(() => (left() > 0
      ? { over: `Get ${CLEAR_M} m from every station`, words: 'Memorise it!', side: String(left()) }
      : { over: 'Get away from every station', words: `At least ${CLEAR_M} m` }));
    screen.status(() => (left() > 0 ? 'Map goes soon' : 'No map'));
  },
  map(marks, run) {
    if (!memorising(run)) return;
    // Just the ordinary map. Working out where is safe is the challenge.
    marks.view(run.state.start, REACH_M);
  },

  story: (_, won) => (won ? 'Not a station in sight.' : ''),
});
