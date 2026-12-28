import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Tail',
  icon: '<path d="M4 20C9 12 14 9 20 9s11 3 16 11c-5 8-10 11-16 11S9 28 4 20z"/><circle cx="20" cy="20" r="4.5" fill="currentColor"/>',
  effect: 'You see the chasers live for 10 minutes.',
  trap: { at: 'station', radiusM: 100 },
  lastsMs: 10 * MINUTE,
  chasers: { told: 'The runner can see you.' },
  runner: { told: 'You can see the chasers.', seesChasers: true },
});
