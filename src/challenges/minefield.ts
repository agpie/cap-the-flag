import { bearingDeg, challenge, closeEnough, distanceM, MINUTE, somewhere, travel, type LatLng, type Place } from '../kit/challenge';

const NEAR_M = 300;
const FAR_M = 500;
const MINES = 9;
const BLAST_M = 20;
const SENSE_M = 60;
const ARRIVE_M = 25;

interface State { target: Place; arriveM: number; mines: LatLng[]; near: number; boom: boolean }

export default challenge<State>({
  title: 'Minefield',
  icon: '<circle cx="20" cy="22" r="9" fill="currentColor"/><path d="M20 6v6M20 32v5M5 22h6M29 22h6M9 11l4 4M31 11l-4 4M9 33l4-4M31 33l-4-4"/>',
  rules: `Cross to the marked spot without stepping on one of ${MINES} hidden mines. You'll only be told how many are within ${SENSE_M} m, which is the circle around you.`,
  reward: 450,
  limitMs: 15 * MINUTE,

  setUp(world) {
    const { at, random } = world;
    const target = somewhere(world, NEAR_M, FAR_M);
    const far = distanceM(at, target);
    const heading = bearingDeg(at, target);
    const mines: LatLng[] = [];
    for (let i = 0; i < 4_000 && mines.length < MINES; i++) {
      const m = travel(travel(at, heading, random() * far), heading + 90, (random() - 0.5) * far * 0.9);
      if (distanceM(m, at) > 70 && distanceM(m, target) > 55 && mines.every((o) => distanceM(o, m) > 55)) mines.push(m);
    }
    return { target, arriveM: closeEnough(world, ARRIVE_M), mines, near: 0, boom: false };
  },

  tick({ state, at }) {
    if (!at) return null;
    const away = state.mines.map((m) => distanceM(m, at));
    if (away.some((d) => d <= BLAST_M)) { state.boom = true; return 'lost'; }
    state.near = away.filter((d) => d <= SENSE_M).length;
    return distanceM(at, state.target) <= state.arriveM ? 'won' : null;
  },
  screen(screen, { state }) {
    screen.status(() => (state.near ? `${state.near} ${state.near === 1 ? 'mine' : 'mines'} near` : 'No mines near'));
  },
  map(marks, { state }) {
    marks.place(state.target, state.arriveM);
    marks.lineTo(state.target);
    marks.around(SENSE_M);
  },

  story: ({ state }, won) => (won ? 'You made it across.' : state.boom ? 'Boom! You stepped on a mine.' : ''),
});
