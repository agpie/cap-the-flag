import { card } from '../../kit/card';

export default card<{ drop: string[]; take: string[] }>({
  title: 'Swap',
  effect: 'Throw away another card, and get two random ones from any deck.',
  secret: true,
  choices: ({ hand }) => [{ label: 'Card to throw away', options: hand.map((c) => ({ label: c.title, value: c.key })) }],
  setUp({ hand, chosen, draw }) {
    if (!hand.some((c) => c.key === chosen[0])) return { say: 'You need another card to throw away.' };
    return { drop: [chosen[0]], take: [draw(), draw()].filter((id) => id !== null) };
  },
  runner: { dealsCards: true },
});
