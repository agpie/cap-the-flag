import { card } from '../../kit/card';

export default card<{ drop: string[]; take: string[] }>({
  title: 'Swap',
  icon: '<path d="M6 14h26M25 6l8 8-8 8M34 28H8M15 21l-8 7 8 8"/>',
  effect: 'Throw away another card, and get two random ones.',
  secret: true,
  choices: ({ hand }) => [{ label: 'Card to throw away', options: hand.map((c) => ({ label: c.title, value: c.key, card: c.id })) }],
  setUp({ hand, chosen, draw }) {
    if (!hand.some((c) => c.key === chosen[0])) return { say: 'You need another card to throw away.' };
    return { drop: [chosen[0]], take: [draw(), draw()].filter((id) => id !== null) };
  },
  runner: { dealsCards: true },
});
