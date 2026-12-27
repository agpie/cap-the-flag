import { bearingDeg, challenge, closeEnough, distanceM, MINUTE, somewhere, travel, type LatLng, type Place } from '../kit/challenge';

const NEAR_M = 330;
const FAR_M = 470;
const MINES = 9;
const HARD_MINES = 14;
const BLAST_M = 15;
const SENSE_M = 60;
const ARRIVE_M = 25;

interface State { target: Place; arriveM: number; mines: LatLng[]; near: number; boom: boolean }

export default challenge<State>({
  title: 'Minefield',
  rules: (hard) => `Cross to the marked spot without stepping on one of ${hard ? HARD_MINES : MINES} hidden mines. You'll only be told how many are within ${SENSE_M} m.`,
  reward: 500,
  limitMs: 9 * MINUTE,

  setUp(world, hard) {
    const { at, random } = world;
    const target = somewhere(world, NEAR_M, FAR_M);
    const far = distanceM(at, target);
    const heading = bearingDeg(at, target);
    const mines: LatLng[] = [];
    for (let i = 0; i < 4_000 && mines.length < (hard ? HARD_MINES : MINES); i++) {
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
    screen.big(() => (state.near ? `${state.near} ${state.near === 1 ? 'mine' : 'mines'} within ${SENSE_M} m` : 'All clear nearby'));
    screen.text(`Get to ${state.target.name}, marked on the map.`);
  },
  map: (marks, { state }) => marks.place(state.target, state.arriveM),

  story: ({ state }, won) => (won ? 'You made it across.' : state.boom ? 'Boom! You stepped on a mine.' : ''),
});
