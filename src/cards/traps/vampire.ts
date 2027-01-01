import { card, MINUTE } from '../../kit/card';

const COINS = 100;
const MOST = 1000;

export default card({
  title: 'Vampire',
  icon: '<path d="M5 10c9 5 21 5 30 0-1 8-3 11-5 13H10C8 21 6 18 5 10zM13 23l3 10 3-10M21 23l3 10 3-10"/>',
  tower: '<path d="M22 8h11v8h11V8h12v8h11V8h11v50H22z"/><path d="M33 28h14l-7 21zM53 28h14l-7 21z" fill="#fff"/>',
  scene: 'drain',
  effect: `You earn ${COINS} coins for every minute a chaser spends inside the circle, up to ${MOST.toLocaleString('en-GB')}.`,
  trap: { at: 'anywhere', radiusM: 200 },
  chasers: { told: `The runner earns ${COINS} coins for every minute you spend inside the circle. It stays until it has paid ${MOST.toLocaleString('en-GB')}.` },
  runner: { paysInside: { coins: COINS, everyMs: MINUTE, most: MOST } },
});
