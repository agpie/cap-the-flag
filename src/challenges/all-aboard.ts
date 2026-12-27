import { challenge, MINUTE, SECOND } from '../kit/challenge';

const LIMIT_MS = 10 * MINUTE;
/** Once time is up, having GPS for this long shows they never got on. */
const STILL_HERE_MS = 45 * SECOND;
const GIVE_UP_MS = 45 * MINUTE;

interface State { hereSince: number | null; lostSince: number | null }

export default challenge<State>({
  title: 'All aboard',
  rules: `Be on a moving train within ${LIMIT_MS / MINUTE} minutes. Any line counts, and you still pay the fare. If you go underground, you'll find out if you made it when you're back above ground.`,
  reward: 500,

  setUp: (world) => (world.stations.length && world.canRide && world.mode !== 'train' ? { hereSince: null, lostSince: null } : null),

  tick({ state, at, now, startedAt, world }) {
    // It counts from when they went underground, not when they came back up.
    const left = state.lostSince ?? now;
    if ((world.mode === 'train' || world.trains.some((t) => t.at > startedAt)) && left - startedAt <= LIMIT_MS) return 'won';
    if (!at) { state.hereSince = null; state.lostSince ??= now; return now - startedAt > GIVE_UP_MS ? 'lost' : null; }
    state.hereSince ??= now;
    if (now - state.hereSince >= STILL_HERE_MS) state.lostSince = null;
    // Being underground when time runs out is a good sign, so only give up much later.
    if (now - startedAt > GIVE_UP_MS) return 'lost';
    return now - startedAt > LIMIT_MS && now - state.hereSince >= STILL_HERE_MS ? 'lost' : null;
  },
  screen(screen, run) {
    screen.big(() => {
      const left = run.startedAt + LIMIT_MS - run.now;
      return left > 0 ? `${Math.floor(left / MINUTE)}:${String(Math.floor(left / SECOND) % 60).padStart(2, '0')} to be moving` : 'Checking whether you made it…';
    });
  },

  story: (_, won) => (won ? 'You caught it.' : "You weren't on a train in time."),
});
