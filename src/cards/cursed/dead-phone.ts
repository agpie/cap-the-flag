import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Dead phone',
  icon: '<rect x="11" y="3" width="18" height="34" rx="4"/><path d="M16 15l8 8M24 15l-8 8"/>',
  effect: 'Your map disappears for 15 minutes, prices included. You can still see your coins.',
  lastsMs: 15 * MINUTE,
  runner: { coins: 700, told: 'You have no map. Watch your coins so you know when to get off.', hidesMap: true },
});
