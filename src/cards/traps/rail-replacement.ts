import { card, type Ride } from '../../kit/card';

const STOPS = 5;
const longest = (rides: Ride[]) => Math.max(0, ...rides.filter((r) => r.mode === 'bus').map((r) => r.stops));

export default card({
  title: 'Rail replacement',
  icon: '<rect x="5" y="8" width="30" height="22" rx="4"/><path d="M11 30v4M29 30v4"/><path d="M13 19h13M21 14l5 5-5 5"/>',
  effect: `The chasers can’t take a train until they have ridden a bus for ${STOPS} stops.`,
  trap: { at: 'station', radiusM: 100 },
  chasers: {
    travel: { trains: { big: 'No', small: 'trains', no: true } },
    told: ({ rides }) => `No trains until you've ridden a bus for at least ${STOPS} stops.${longest(rides) ? ` So far: ${longest(rides)}.` : ''}`,
    until: { done: ({ rides }) => longest(rides) >= STOPS, button: `We've ridden ${STOPS} stops` },
  },
});
