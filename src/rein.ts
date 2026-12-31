import L from 'leaflet';
import type { LatLng } from './geo';

/** Room left around everything that has to fit, as a share of its size, and to clear what's drawn over the edges of the map. */
const SPARE = 0.25;
const CLEAR: L.PointExpression = [40, 90];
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
  map.setMinZoom(map.getBoundsZoom(zone, false, L.point(CLEAR)));
  map.setMaxBounds(zone);
}
