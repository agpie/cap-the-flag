import { card } from '../../kit/card';

export default card({
  title: 'Silent running',
  icon: '<path d="M5 22h24a6 6 0 010 12H11a6 6 0 01-6-6zM14 22v-6h8v6M18 16V9h5"/><path d="M6 5l28 30"/>',
  zombies: 'only',
  needsSweeps: true,
  effect: 'You don’t show up in the next sweep.',
  runner: { skipsSweep: true, told: 'You won’t show up in the next sweep.', caption: 'Hidden' },
});
