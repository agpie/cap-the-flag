import { card } from '../../kit/card';

export default card({
  title: 'Decoy',
  icon: '<circle cx="12" cy="24" r="7" fill="currentColor"/><circle cx="28" cy="14" r="7" stroke-dasharray="3 4.300"/>',
  zombies: 'only',
  needsSweeps: true,
  effect: 'The next sweep also shows a fake dot of you, somewhere else in the zone.',
  runner: { fakesSweep: true, told: 'The next sweep will show a fake dot of you as well.', caption: 'Ready' },
});
