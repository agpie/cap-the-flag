import { card, MINUTE } from '../../kit/card';

const COINS = 100;
const MOST = 1000;

export default card({
  title: 'Vampire',
  icon: '<path d="M5 10c9 5 21 5 30 0-1 8-3 11-5 13H10C8 21 6 18 5 10zM13 23l3 10 3-10M21 23l3 10 3-10"/>',
  effect: `You earn ${COINS} coins for every minute a chaser spends inside the circle, up to ${MOST}.`,
  trap: { at: 'anywhere', radiusM: 200 },
  chasers: { told: `The runner earns ${COINS} coins for every minute you spend inside the circle. It stays until it has paid ${MOST}.` },
  runner: { paysInside: { coins: COINS, everyMs: MINUTE, most: MOST } },
});
