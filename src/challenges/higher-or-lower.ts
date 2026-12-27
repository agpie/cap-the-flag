import { capital, challenge, pickOne, SECOND, type Outcome, type Run } from '../kit/challenge';

const PER_ANSWER = 100;
const MOST = 10;
const LEAST = 2;
const ANSWER_MS = 12 * SECOND;
/** The first question allows time to read the rules. */
const FIRST_ANSWER_MS = 30 * SECOND;

interface State { topic: number; a: Fact; b: Fact; right: number; askedAt: number; used: string[] }

/** The next comparison, getting closer as it goes. */
function nextFact(topic: number, a: Fact, used: string[], right: number, random: () => number): Fact | null {
  const { facts, gap } = TOPICS[topic];
  const away = (f: Fact) => Math.abs(f.value - a.value);
  const options = facts.filter((f) => f.name !== a.name && !used.includes(f.name) && away(f) >= gap).sort((x, y) => away(x) - away(y));
  if (!options.length) return null;
  return pickOne(options.slice(0, Math.ceil(options.length * Math.max(0.25, 1 - right * 0.1))), random);
}

const bank = ({ state }: Run<State>): Outcome => (state.right < LEAST ? 'lost' : { won: state.right * PER_ANSWER });
const timeFor = (s: State) => (s.right ? ANSWER_MS : FIRST_ANSWER_MS);

export function answer(run: Run<State>, up: boolean): Outcome {
  const { state, now, world } = run;
  if (state.b.value > state.a.value !== up) return 'lost';
  state.right++;
  if (state.right >= MOST) return bank(run);
  let next = nextFact(state.topic, state.b, state.used, state.right, world.random);
  if (!next) { state.used = [state.b.name]; next = nextFact(state.topic, state.b, state.used, state.right, world.random)!; }
  state.a = state.b;
  state.b = next;
  state.used.push(next.name);
  state.askedAt = now;
  return null;
}

export default challenge<State>({
  title: 'Higher or lower',
  rules: () => `Compare facts about London for ${PER_ANSWER} coins each. One mistake loses the lot. You have ${FIRST_ANSWER_MS / SECOND} seconds for the first question and ${ANSWER_MS / SECOND} for the rest. Cash out any time after ${LEAST}.`,
  upTo: MOST * PER_ANSWER,
  hides: ['map'],

  setUp({ now, random }) {
    const topic = Math.floor(random() * TOPICS.length);
    const a = pickOne(TOPICS[topic].facts, random);
    const b = nextFact(topic, a, [a.name], 0, random);
    return b && { topic, a, b, right: 0, askedAt: now, used: [a.name, b.name] };
  },

  tick: ({ state, now }) => (now - state.askedAt > timeFor(state) ? 'lost' : null),

  screen(screen, run) {
    const { state } = run;
    const { up, down, tell, ask } = TOPICS[state.topic];
    screen.text(() => `${Math.max(0, Math.ceil((timeFor(state) - (run.now - state.askedAt)) / SECOND))} seconds`);
    screen.text(`${capital(state.a.name)} ${tell(state.a.value)}.`);
    screen.big(ask(state.b.name));
    screen.buttons({ label: down, press: () => answer(run, false) }, { label: up, press: () => answer(run, true) });
    if (state.right >= LEAST) screen.buttons({ label: `Cash out ${state.right * PER_ANSWER} coins`, press: () => bank(run) });
    else screen.text(`Right so far: ${state.right}. You can cash out after ${LEAST}.`);
  },

  story({ state }, won) {
    if (won) return `${state.right} right in a row.`;
    return `${capital(state.b.name)} ${TOPICS[state.topic].tell(state.b.value)}. You had ${state.right} right.`;
  },
});

// ---------- The facts ----------

/** Only pairs further apart than a topic's `gap` are ever asked. */
interface Fact { name: string; value: number }
interface Topic { ask: (name: string) => string; tell: (value: number) => string; up: string; down: string; gap: number; facts: Fact[] }

const f = (name: string, value: number): Fact => ({ name, value });

const TOPICS: Topic[] = [
  {
    ask: (name) => `Is ${name} taller or shorter?`, up: 'Taller', down: 'Shorter', tell: (v) => `is ${v} m tall`, gap: 12,
    facts: [
      f('The Shard', 310), f('22 Bishopsgate', 278), f('One Canada Square', 235), f('The Leadenhall Building', 225), f('The Gherkin', 180),
      f('Tower 42', 183), f('the Walkie-Talkie', 160), f('BT Tower', 177), f('the London Eye', 135), f('Centre Point', 117),
      f("St Paul's Cathedral", 111), f('Battersea Power Station', 101), f("Big Ben's tower", 96), f('Tower Bridge', 65), f('The Monument', 62),
      f("Nelson's Column", 52), f('Wembley Stadium arch', 133), f("Cleopatra's Needle", 21),
    ],
  },
  {
    ask: (name) => `Did ${name} open before or after?`, up: 'After', down: 'Before', tell: (v) => `opened in ${v}`, gap: 9,
    facts: [
      f('the British Museum', 1759), f('the National Gallery', 1824), f('Trafalgar Square', 1844), f('the V&A', 1852), f('the Royal Albert Hall', 1871),
      f('the Natural History Museum', 1881), f('Tower Bridge', 1894), f('Battersea Power Station', 1933), f('the Royal Festival Hall', 1951),
      f('the Barbican Centre', 1982), f("Shakespeare's Globe (the replica)", 1997), f('the London Eye', 2000), f('The Gherkin', 2004), f('The Shard', 2013),
      f('the Metropolitan line', 1863), f('the Central line', 1900), f('the Victoria line', 1968), f('the Jubilee line', 1979), f('the DLR', 1987),
      f('the Elizabeth line', 2022), f('Waterloo station', 1848), f('Paddington station (the current one)', 1854), f('St Pancras station', 1868),
    ],
  },
];
