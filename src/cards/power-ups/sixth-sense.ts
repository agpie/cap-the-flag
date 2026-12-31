import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Sixth sense',
  icon: '<path d="M4 20c5-8 10-11 16-11s11 3 16 11c-5 8-10 11-16 11S9 28 4 20z"/><path d="M24 15l-3 7-7 3 3-7z" fill="currentColor"/>',
  zombies: 'only',
  needsSweeps: true,
  effect: 'For 15 minutes, you’re told whenever you’re on a chaser’s compass.',
  lastsMs: 15 * MINUTE,
  runner: {
    sensesCompass: true,
    told: ({ hunted }) => (hunted ? 'You’re on a chaser’s compass right now. Move!' : 'You’re not on any chaser’s compass.'),
    caption: ({ hunted }) => (hunted ? 'On you!' : 'Clear'),
  },
});
