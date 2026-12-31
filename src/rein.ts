import L from 'leaflet';
import type { LatLng } from './geo';

/** Room left around the play zone, as a share of its size. */
const SPARE = 0.12;
const done = new WeakMap<L.Map, string>();

/**
 * Keeps a map on the play zone. Drag it too far and it glides back; zoom out
 * too far and it springs in again. `points` are everything that must fit.
 */
export function reinIn(map: L.Map, points: readonly LatLng[]) {
  const size = map.getSize();
  if (!points.length || !size.x || !size.y) return;
  const zone = L.latLngBounds(points.map((p) => [p.lat, p.lng])).pad(SPARE);
  // Players outside the zone move the limits, but not for every step they take.
  const key = `${zone.toBBoxString().replace(/(\.\d{3})\d*/g, '$1')}|${size.x}|${size.y}`;
  if (done.get(map) === key) return;
  done.set(map, key);
  // Leaflet never suggests a zoom below the current limit, so lift that first.
  map.options.minZoom = 0;
  map.setMinZoom(map.getBoundsZoom(zone));
  map.setMaxBounds(zone);
}
