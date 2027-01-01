import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Radio silence',
  icon: '<path d="M6 7h28v20H19l-8 7v-7H6z"/><path d="M14 11l12 12M26 11L14 23"/>',
  zombies: false,
  scene: 'static',
  effect: 'The two pairs of chasers can’t contact each other for 10 minutes.',
  lastsMs: 10 * MINUTE,
  needsPairs: true,
  chasers: {
    told: 'Don’t contact the other pair in any way. Until this ends, messages only reach your partner.',
    silent: true,
  },
});
