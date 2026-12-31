/** Made-up walks through real streets, for circles and dots that move. */
import { bearingDeg, distanceM, travel, type LatLng } from '../geo';

const turn = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** A path of about this length, from one street point to the next. It starts out along `heading`. */
export function wander(streets: readonly LatLng[], from: LatLng, metres: number, heading: number, random: () => number): LatLng[] {
  const path: LatLng[] = [{ lat: from.lat, lng: from.lng }];
  let left = metres, at = path[0], way = heading;
  while (left > 0) {
    const ahead = streets.filter((p) => { const d = distanceM(at, p); return d >= 60 && d <= 220 && turn(bearingDeg(at, p), way) < 80; });
    const to = ahead.length ? ahead[Math.floor(random() * ahead.length)] : travel(at, way + (random() - 0.5) * 90, 120);
    way = bearingDeg(at, to);
    const far = distanceM(at, to);
    at = left < far ? travel(at, way, left) : { lat: to.lat, lng: to.lng };
    path.push(at);
    left -= Math.max(far, 1);
  }
  return path;
}

/** The point this many metres along a path. */
export function along(path: readonly LatLng[], metres: number): LatLng {
  let left = Math.max(0, metres), at = path[0];
  for (const next of path.slice(1)) {
    const d = distanceM(at, next);
    if (d >= left) return d ? travel(at, bearingDeg(at, next), left) : at;
    left -= d;
    at = next;
  }
  return at;
}

/** How far someone has gone in a direction, ignoring any distance sideways. */
export const progressAlong = (from: LatLng, bearing: number, at: LatLng) =>
  Math.max(0, distanceM(from, at) * Math.cos(((bearingDeg(from, at) - bearing) * Math.PI) / 180));

/**
 * A random direction, out of eight, with streets most of the way and the end inside the map.
 * That avoids sending people across the river or out of Zone 1. There is also a street just past
 * the end, so that anyone told to go this far can really get there.
 */
export function openDirection(world: { streets: readonly LatLng[]; inside: (p: LatLng) => boolean; random: () => number }, from: LatLng, metres: number): number {
  const ways = Array.from({ length: 8 }, (_, i) => i * 45);
  const slack = Math.max(110, metres * 0.12);
  const past = (way: number) => {
    const end = travel(from, way, metres);
    return world.streets.some((s) => distanceM(s, end) < slack * 2 && progressAlong(from, way, s) >= metres && world.inside(s));
  };
  const open = ways.filter((way) => world.inside(travel(from, way, metres)) && past(way)
    && [0.3, 0.6, 1].every((share) => { const p = travel(from, way, metres * share); return world.streets.some((s) => distanceM(s, p) < slack); }));
  const pool = open.length ? open : ways.filter((way) => world.inside(travel(from, way, metres)));
  const from8 = pool.length ? pool : ways;
  return from8[Math.floor(world.random() * from8.length)];
}
