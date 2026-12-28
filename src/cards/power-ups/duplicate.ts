import { card } from '../../kit/card';

export default card<{ drop: string[]; take: string[] }>({
  title: 'Duplicate',
  icon: '<rect x="5" y="5" width="20" height="22" rx="3"/><path d="M31 14h4v21H16v-3"/>',
  effect: 'Turns into a copy of another card in your hand.',
  secret: true,
  choices: ({ hand }) => [{ label: 'Card to copy', options: hand.filter((c) => !c.once).map((c) => ({ label: c.title, value: c.id, card: c.id })) }],
  setUp: ({ hand, chosen }) => (hand.some((c) => c.id === chosen[0] && !c.once) ? { drop: [], take: [chosen[0]] } : { say: 'You need another card to copy. Bus curses can’t be copied.' }),
  runner: { dealsCards: true },
});
