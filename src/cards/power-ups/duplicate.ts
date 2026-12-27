import { card } from '../../kit/card';

export default card<{ drop: string[]; take: string[] }>({
  title: 'Duplicate',
  effect: 'Turns into a copy of another card in your hand.',
  secret: true,
  choices: ({ hand }) => [{ label: 'Card to copy', options: hand.map((c) => ({ label: c.title, value: c.id })) }],
  setUp: ({ hand, chosen }) => (hand.some((c) => c.id === chosen[0]) ? { drop: [], take: [chosen[0]] } : { say: 'You need another card to copy.' }),
  runner: { dealsCards: true },
});
