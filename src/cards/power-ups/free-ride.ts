import { card } from '../../kit/card';

const COINS = 750;

export default card({
  title: 'Free ride',
  effect: `Your next train trip costs up to ${COINS} coins less.`,
  needsStations: true,
  runner: { told: `Your next train trip costs up to ${COINS} coins less.`, trainDiscount: COINS },
});
