import { card } from '../../kit/card';

const COINS = 500;

export default card({
  title: 'Free ride',
  icon: '<path d="M4 11h32v6a3 3 0 000 6v6H4v-6a3 3 0 000-6z"/><path d="M24 12v16" stroke-dasharray="3 5"/>',
  effect: `Your next train trip costs up to ${COINS} coins less.`,
  needsStations: true,
  runner: { told: `Your next train trip costs up to ${COINS} coins less.`, trainDiscount: COINS },
});
