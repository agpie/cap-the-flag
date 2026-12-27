import { bearingDeg, challenge, distanceM, MINUTE, pickOne, SECOND, streetsBetween, travel, turnBetween, type LatLng, type Run } from '../kit/challenge';

const LIMIT_MS = 8 * MINUTE;
const RADIUS_M = [90, 40];
const HARD_RADIUS_M = [70, 30];
const SPEED_MPS = 0.5;
const GRACE_MS = 12 * SECOND;

interface State { path: LatLng[]; outSince: number | null }

/** Where the circle is, and how big. */
export function circleNow({ state, elapsed, hard }: Pick<Run<State>, 'state' | 'elapsed' | 'hard'>) {
  const share = Math.max(0, Math.min(1, elapsed / LIMIT_MS));
  const [from, to] = hard ? HARD_RADIUS_M : RADIUS_M;
  let left = (SPEED_MPS * LIMIT_MS * share) / SECOND;
  let centre = state.path[0];
  for (const next of state.path.slice(1)) {
    const d = distanceM(centre, next);
    if (d >= left) { if (d) centre = travel(centre, bearingDeg(centre, next), left); break; }
    left -= d;
    centre = next;
  }
  return { centre, radius: from + (to - from) * share };
}

export default challenge<State>({
  title: 'Shrinking circle',
  rules: () => `Stay inside a circle that moves and shrinks for ${LIMIT_MS / MINUTE} minutes. If you leave it, you have ${GRACE_MS / SECOND} seconds to get back.`,
  reward: 500,
  limitMs: LIMIT_MS,

  /** The circle drifts from here towards one street point after another. */
  setUp(world) {
    const path: LatLng[] = [world.at];
    let left = (SPEED_MPS * LIMIT_MS) / SECOND, at = world.at, heading = world.random() * 360;
    while (left > 0) {
      const ahead = streetsBetween(world, at, 60, 220).filter((p) => turnBetween(bearingDeg(at, p), heading) < 80);
      const to = ahead.length ? pickOne(ahead, world.random) : travel(at, heading + (world.random() - 0.5) * 90, 120);
      heading = bearingDeg(at, to);
      const far = distanceM(at, to);
      at = left < far ? travel(at, heading, left) : { lat: to.lat, lng: to.lng };
      path.push(at);
      left -= Math.max(far, 1);
    }
    return { path, outSince: null };
  },

  tick(run) {
    const { state, at, now } = run;
    if (!at) return null; // lost GPS isn't the player's fault
    const { centre, radius } = circleNow(run);
    if (distanceM(at, centre) <= radius) { state.outSince = null; return null; }
    state.outSince ??= now;
    return now - state.outSince > GRACE_MS ? 'lost' : null;
  },
  timeUp: () => 'won',

  screen(screen, run) {
    screen.big(() => {
      const { at, now, state } = run;
      if (!at) return 'Waiting for GPS…';
      if (state.outSince !== null) return `Get back in! ${Math.max(0, Math.ceil((GRACE_MS - (now - state.outSince)) / SECOND))}`;
      const { centre, radius } = circleNow(run);
      return `${Math.max(0, Math.round(radius - distanceM(at, centre)))} m from the edge`;
    });
  },
  map(marks, run) {
    const { centre, radius } = circleNow(run);
    marks.circle(centre, radius);
  },

  story: (_, won) => (won ? 'You stayed in to the end.' : 'You were outside the circle for too long.'),
});
