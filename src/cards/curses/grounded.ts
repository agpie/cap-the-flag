import { card, MINUTE } from '../../kit/card';

export default card<{ pair: number }>({
  title: 'Grounded',
  icon: '<circle cx="12" cy="9" r="4"/><circle cx="28" cy="9" r="4"/><path d="M12 13v10M28 13v10M12 23l-4 11M12 23l4 11M28 23l-4 11M28 23l4 11M12 17h16"/>',
  zombies: false,
  scene: 'barrier',
  effect: 'Choose a pair of chasers. For 15 minutes, they can only use transport when the other pair is with them.',
  lastsMs: 15 * MINUTE,
  needsPairs: true,
  choices: ({ pairs }) => [{ label: 'Who to ground', options: pairs.map((label, i) => ({ label, value: String(i) })) }],
  setUp: ({ chosen }) => ({ pair: Number(chosen[0]) || 0 }),
  chasers: {
    only: ({ data, team }) => data.pair === team,
    told: ({ together }) => (together
      ? 'The other pair is with you, so you can travel as a group of four. Stay together.'
      : 'No trains or buses unless the other pair is with you. If you’re on one now, get off at the next stop.'),
    others: 'The other pair can only use transport with you beside them, for 15 minutes.',
    travel: ({ together }) => (together ? {} : { trains: { big: 'No', small: 'trains', board: 'Not alone', no: true }, buses: { big: 'No', small: 'buses', board: 'Not alone', no: true } }),
  },
});
