import { card, MINUTE, type Travel } from '../../kit/card';

const NO_TRAINS: Travel = { trains: { big: 'No', small: 'trains', no: true } };
const NO_BUSES: Travel = { buses: { big: 'No', small: 'buses', no: true } };

export default card<{ pair: number }>({
  title: 'Split network',
  icon: '<path d="M20 35V24M20 24L9 14V6M20 24l11-10V6"/><path d="M5 10l4-5 4 5M27 10l4-5 4 5"/>',
  zombies: false,
  scene: 'bolt',
  effect: 'Choose a pair of chasers. For 30 minutes they can only use trains, and the other pair can only use buses.',
  lastsMs: 30 * MINUTE,
  needsPairs: true,
  // With Odd or Even buses as well, one pair would have nothing left to ride.
  onePerGame: 'buses',
  choices: ({ pairs }) => [{ label: 'Who can only use trains', options: pairs.map((label, i) => ({ label, value: String(i) })) }],
  setUp: ({ chosen }) => ({ pair: Number(chosen[0]) || 0 }),
  chasers: {
    told: ({ data, team }) => (data.pair === team
      ? 'You can only use trains, and the other pair can only use buses. If you’re on a bus, get off at the next stop.'
      : 'You can only use buses, and the other pair can only use trains. If you’re on a train, get off at the next stop.'),
    travel: ({ data, team }) => (data.pair === team ? NO_BUSES : NO_TRAINS),
  },
});
