import { card, MINUTE } from '../../kit/card';

export default card<{ pair: number }>({
  title: 'Cut off',
  icon: '<circle cx="20" cy="20" r="15"/><path d="M26 14l-4 8-8 4 4-8z" fill="currentColor"/><path d="M6 34L34 6"/>',
  zombies: false,
  scene: 'static',
  effect: 'Choose a pair of chasers. Their compass stops working for 10 minutes.',
  lastsMs: 10 * MINUTE,
  needsPairs: true,
  choices: ({ pairs }) => [{ label: 'Who to cut off', options: pairs.map((label, i) => ({ label, value: String(i) })) }],
  setUp: ({ chosen }) => ({ pair: Number(chosen[0]) || 0 }),
  chasers: {
    only: ({ data, team }) => data.pair === team,
    told: 'Your compass has stopped working. Ask the other pair which way to go.',
    others: 'The other pair’s compass has stopped working for 10 minutes. They need your directions.',
    hides: ['compass'],
  },
});
