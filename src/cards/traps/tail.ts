import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Tail',
  icon: '<path d="M4 20C9 12 14 9 20 9s11 3 16 11c-5 8-10 11-16 11S9 28 4 20z"/><circle cx="20" cy="20" r="4.5" fill="currentColor"/>',
  tower: '<path d="M14 34C24 16 37 9 50 9s26 7 36 25C76 52 63 59 50 59S24 52 14 34z"/><circle cx="50" cy="34" r="15" fill="#fff"/><circle cx="50" cy="34" r="7"/>',
  scene: 'eye',
  effect: 'You see the chasers live for 10 minutes.',
  trap: { at: 'station', radiusM: 100 },
  lastsMs: 10 * MINUTE,
  chasers: { told: 'The runner can see you.' },
  runner: { told: 'You can see the chasers.', seesChasers: true },
});
