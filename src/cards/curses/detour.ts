import { bearingDeg, card, closeEnough, distanceM, MINUTE, travel, type Active, type Place } from '../../kit/card';

const AWAY_M = 500;
const ARRIVE_M = 40;
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

/** Chosen from where this chaser is, and then kept. Partners are side by side, so they get the same spot. */
export function target({ me, notes, world, random }: Pick<Active<null>, 'me' | 'notes' | 'world' | 'random'>): Place | null {
  if (notes.target || !me) return (notes.target as Place) ?? null;
  const ideal = travel(me, random() * 360, AWAY_M);
  const near = [...world.streets]
    .filter((p) => distanceM(p, ideal) < 150 && distanceM(p, me) > 150)
    .sort((a, b) => distanceM(a, ideal) - distanceM(b, ideal))[0];
  const place = near ? { name: near.name, lat: near.lat, lng: near.lng } : { ...ideal, name: 'the detour point' };
  notes.target = place;
  return place;
}

export default card({
  title: 'Detour',
  icon: '<path d="M8 34V20a8 8 0 018-8h15M24 5l8 7-8 7"/>',
  scene: 'spin',
  effect: `The chasers lose their map until they walk to a point ${AWAY_M} m away.`,
  // It gives up in the end, in case the spot can't be reached.
  lastsMs: 25 * MINUTE,
  chasers: {
    hides: ['map'],
    guide: target,
    told(run) {
      const to = target(run);
      if (!to || !run.me) return "You'll get your map back after a detour. Waiting for GPS…";
      const way = POINTS[Math.round(bearingDeg(run.me, to) / 45) % 8];
      return `Walk to ${to.name} to get your map back: ${Math.round(distanceM(run.me, to) / 10) * 10} m ${way}.`;
    },
    until: {
      done(run) {
        const to = target(run);
        return !!to && !!run.me && distanceM(run.me, to) <= closeEnough(run.world, ARRIVE_M);
      },
    },
  },
});
