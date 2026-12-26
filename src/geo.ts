export interface LatLng { lat: number; lng: number }

const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

/** Distance in metres between two points. */
export function distanceM(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Compass bearing from one point to another, in degrees. */
export function bearingDeg(a: LatLng, b: LatLng): number {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** The point `metres` from `from`, along a compass bearing in degrees. */
export function travel(from: LatLng, bearing: number, metres: number): LatLng {
  const north = metres * Math.cos(rad(bearing));
  const east = metres * Math.sin(rad(bearing));
  return {
    lat: from.lat + (north / R) * (180 / Math.PI),
    lng: from.lng + (east / (R * Math.cos(rad(from.lat)))) * (180 / Math.PI),
  };
}
