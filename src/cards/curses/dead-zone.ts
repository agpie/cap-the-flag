import { card, distanceM, MINUTE } from '../../kit/card';

const NEAR_M = 60;

export default card({
  title: 'Dead zone',
  icon: '<path d="M6 14a20 20 0 0128 0M12 21a12 12 0 0116 0"/><circle cx="20" cy="29" r="2.5" fill="currentColor"/><path d="M8 35L32 5"/>',
  scene: 'dark',
  effect: `The chasers have no map on trains, or within ${NEAR_M} m of a station, for 25 minutes.`,
  lastsMs: 25 * MINUTE,
  needsStations: true,
  chasers: {
    told: `Your map doesn't work on trains or within ${NEAR_M} m of a station.`,
    toldCompass: `Your map and compass don't work on trains or within ${NEAR_M} m of a station.`,
    // With no GPS, they are most likely underground.
    hides: ({ me, world }) => (!me || world.mode === 'train' || world.stations.some((s) => distanceM(s, me) <= NEAR_M) ? ['map'] : []),
  },
});
