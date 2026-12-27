import { card, MINUTE } from '../../kit/card';

const COINS = 100;
const MOST = 1000;

export default card({
  title: 'Vampire',
  effect: `You earn ${COINS} coins for every minute a chaser spends inside the circle, up to ${MOST}.`,
  trap: { at: 'anywhere', radiusM: 200 },
  chasers: { told: `The runner earns ${COINS} coins for every minute you spend inside the circle. It stays until it has paid ${MOST}.` },
  runner: { paysInside: { coins: COINS, everyMs: MINUTE, most: MOST } },
});
