import { challenge, distanceM, MINUTE, pickOne, SECOND, type LatLng, type Outcome, type Run } from '../kit/challenge';

const PER_PUZZLE = 100;
const MOST = 10;
const LEAST = 2;
const ZONE_M = 80;
const WRONG_MS = 8 * SECOND;

interface State { centre: LatLng; solved: number; puzzle: Puzzle; lockedUntil: number }

/** Takes what has been earned so far, if it's enough to count. */
const bank = ({ state }: Run<State>): Outcome => (state.solved < LEAST ? 'lost' : { won: state.solved * PER_PUZZLE });

export function answer(run: Run<State>, typed: string) {
  const { state, now, world } = run;
  if (now < state.lockedUntil) return null;
  if (sameAnswer(typed, state.puzzle.answer)) state.solved++;
  else state.lockedUntil = now + WRONG_MS;
  state.puzzle = makePuzzle(world.random, state.solved + 1, state.puzzle.question);
  return state.solved >= MOST ? bank(run) : null;
}

export default challenge<State>({
  title: 'Hold the zone',
  rules: () => `Stay within ${ZONE_M} m of here and solve puzzles for ${PER_PUZZLE} coins each. They get harder. Leave whenever you dare, but you need at least ${LEAST}.`,
  upTo: MOST * PER_PUZZLE,
  limitMs: 8 * MINUTE,

  setUp: ({ at, random }) => ({ centre: at, solved: 0, puzzle: makePuzzle(random, 1), lockedUntil: 0 }),

  tick: (run) => (run.at && distanceM(run.at, run.state.centre) > ZONE_M + 15 ? bank(run) : null),
  timeUp: bank,

  screen(screen, run) {
    const { state } = run;
    screen.text(`Solved: ${state.solved}. Worth ${state.solved * PER_PUZZLE} coins.`);
    screen.big(state.puzzle.question);
    screen.answer({ numeric: /^\d+$/.test(state.puzzle.answer), submit: (typed) => answer(run, typed), locked: () => run.now < state.lockedUntil });
    screen.text(() => {
      const wait = Math.ceil((state.lockedUntil - run.now) / SECOND);
      if (wait > 0) return `Wrong. Next one in ${wait}…`;
      return run.at ? `${Math.max(0, Math.round(ZONE_M - distanceM(run.at, state.centre)))} m from the edge` : '';
    });
    if (state.solved >= LEAST) screen.buttons({ label: `Leave with ${state.solved * PER_PUZZLE} coins`, press: () => bank(run) });
  },
  map: (marks, { state }) => marks.circle(state.centre, ZONE_M),

  story: ({ state }, won) => `You solved ${state.solved}.${won ? '' : ` You needed at least ${LEAST}.`}`,
});

// ---------- The puzzles ----------

export interface Puzzle { question: string; answer: string }
type Random = () => number;

const int = (r: Random, from: number, to: number) => from + Math.floor(r() * (to - from + 1));
const pick = <T>(r: Random, items: readonly T[]) => pickOne(items, r);
const WORDS = ['PICCADILLY', 'EMBANKMENT', 'FARRINGDON', 'BLACKFRIARS', 'MARYLEBONE', 'WESTMINSTER', 'KENSINGTON', 'WHITECHAPEL', 'PADDINGTON', 'SHOREDITCH'];

const makers: ((r: Random, level: number) => Puzzle)[] = [
  (r, level) => {
    const [a, b, c] = [int(r, 6 + level * 2, 12 + level * 4), int(r, 3, 6 + level), int(r, 5, 20 + level * 8)];
    // Never a negative answer.
    if (c >= a * b) return { question: `${a} × ${b} + ${c}`, answer: String(a * b + c) };
    return r() < 0.5 ? { question: `${a} × ${b} − ${c}`, answer: String(a * b - c) } : { question: `${a} × ${b} + ${c}`, answer: String(a * b + c) };
  },
  (r, level) => {
    const start = int(r, 2, 12), step = int(r, 3, 6 + level);
    const kind = level < 3 ? 0 : int(r, 0, 2);
    const terms = [start];
    for (let i = 1; i < 6; i++) {
      const prev = terms[i - 1];
      terms.push(kind === 0 ? prev + step : kind === 1 ? prev + step * i : i < 2 ? prev + step : prev + terms[i - 2]);
    }
    return { question: `What comes next? ${terms.slice(0, 5).join(', ')}, …`, answer: String(terms[5]) };
  },
  (r, level) => {
    const word = pick(r, WORDS);
    if (level < 4) {
      const n = int(r, 3, word.length - 1);
      return { question: `What is letter ${n} from the end of ${word}?`, answer: word[word.length - n] };
    }
    const letters = [...word].sort();
    return { question: `Put the letters of ${word} in alphabetical order. Which is number ${level}?`, answer: letters[level - 1] };
  },
  (r, level) => {
    const h = int(r, 1, 12), m = int(r, 0, 11) * 5, add = int(r, 5 + level, 15 + level * 3) * 5;
    const total = (h * 60 + m + add) % 720;
    const show = (t: number) => `${Math.floor(t / 60) || 12}:${String(t % 60).padStart(2, '0')}`;
    return { question: `It is ${show((h % 12) * 60 + m)}. What time is it in ${add} minutes?`, answer: show(total) };
  },
  (r, level) => {
    const price = int(r, 11, 30 + level * 15) * 5, n = int(r, 2, 4);
    return { question: `${n} tickets cost ${price}p each. How many pence change from £${Math.ceil((price * n) / 1000) * 10}?`, answer: String(Math.ceil((price * n) / 1000) * 1000 - price * n) };
  },
];

export function makePuzzle(r: Random, level: number, last?: string): Puzzle {
  for (;;) {
    const p = pick(r, makers)(r, level);
    if (p.question !== last) return p;
  }
}

export const sameAnswer = (given: string, right: string) => {
  const tidy = (s: string) => s.toUpperCase().replace(/[^0-9A-Z-]/g, '').replace(/^0+(?=\d)/, '');
  return tidy(given) === tidy(right);
};
