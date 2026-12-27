import { card } from '../../kit/card';

const STOPS = 3;

export default card({
  title: 'Rail replacement',
  effect: `The chasers can’t take a train until they have ridden a bus for ${STOPS} stops.`,
  chasers: {
    told: ({ busStops }) => `No trains until you've ridden a bus for at least ${STOPS} stops.${busStops ? ` So far: ${busStops}.` : ''}`,
    until: { done: ({ busStops }) => busStops >= STOPS, button: `We've ridden ${STOPS} stops` },
  },
});
