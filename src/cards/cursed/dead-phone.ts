import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Dead phone',
  effect: 'Your map disappears for 15 minutes, prices included. You can still see your coins.',
  lastsMs: 15 * MINUTE,
  runner: { coins: 700, told: 'You have no map. Watch your coins so you know when to get off.', hidesMap: true },
});
