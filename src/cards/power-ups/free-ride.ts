import { card } from '../../kit/card';

const COINS = 800;

export default card({
  title: 'Free ride',
  icon: '<path d="M4 11h32v6a3 3 0 000 6v6H4v-6a3 3 0 000-6z"/><path d="M24 12v16" stroke-dasharray="3 5"/>',
  effect: `Buses are free until you’ve used ${COINS} coins’ worth of rides.`,
  needsStations: true,
  runner: {
    busCredit: COINS,
    told: ({ left }) => `Buses are free until you’ve used another ${left} coins’ worth of rides.`,
    caption: ({ left }) => String(left),
  },
});
