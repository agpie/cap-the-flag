import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Signal failure',
  icon: '<rect x="12" y="3" width="16" height="34" rx="6"/><circle cx="20" cy="12" r="3.5" fill="currentColor"/><circle cx="20" cy="28" r="3"/>',
  tower: '<rect x="33" y="2" width="34" height="58" rx="11"/><circle cx="50" cy="18" r="8.500" fill="#fff"/><path d="M44 37l12 12M56 37L44 49" stroke="#fff" stroke-width="5" stroke-linecap="round"/>',
  scene: 'signal',
  effect: 'The chasers can only go one stop on each train trip for 30 minutes.',
  trap: { at: 'station', radiusM: 150 },
  lastsMs: 30 * MINUTE,
  chasers: {
    told: 'Each train trip can be one stop at most. Then leave the station.',
    travel: { trains: { big: 'One stop', small: 'per train trip' } },
  },
});
