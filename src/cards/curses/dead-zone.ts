import { card, distanceM, MINUTE } from '../../kit/card';

const NEAR_M = 60;

export default card({
  title: 'Dead zone',
  effect: `The chasers have no map on trains, or within ${NEAR_M} m of a station, for 15 minutes.`,
  lastsMs: 15 * MINUTE,
  needsStations: true,
  chasers: {
    told: `Your map doesn't work on trains or within ${NEAR_M} m of a station.`,
    // With no GPS, they are most likely underground.
    hides: ({ me, world }) => (!me || world.mode === 'train' || world.stations.some((s) => distanceM(s, me) <= NEAR_M) ? ['map'] : []),
  },
});
