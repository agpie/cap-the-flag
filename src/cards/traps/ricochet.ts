import { card, MINUTE } from '../../kit/card';

export default card<{ sprungBy: number }>({
  title: 'Ricochet',
  icon: '<path d="M5 9l14 20L33 9"/><path d="M24 9h9v9"/><path d="M8 34h22"/>',
  tower: '<path d="M22 60V40l28-24 28 24v20z"/><path d="M34 44l12 10 18-20" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>',
  zombies: false,
  scene: 'bolt',
  effect: 'When one pair of chasers sets it off, the other pair loses their map and compass for 8 minutes.',
  trap: { at: 'anywhere', radiusM: 150 },
  lastsMs: 8 * MINUTE,
  needsPairs: true,
  setUp: ({ team }) => ({ sprungBy: team }),
  chasers: {
    only: ({ data, team }) => data.sprungBy !== team,
    told: 'The other pair walked into a trap, and it hit you. You have no map or compass.',
    others: 'You set it off, but it hit the other pair. They have no map or compass for 8 minutes.',
    hides: ['map', 'meter'],
  },
});
