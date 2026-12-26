import L from 'leaflet';
import { MAP_CREDIT, MAP_STYLE } from './map-style';

function plainMap(map: L.Map) {
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
}

/**
 * Draws our own simple map. If this phone or the map service can't do that,
 * it falls back to standard OpenStreetMap pictures, so there is always a map.
 */
export async function addBasemap(map: L.Map): Promise<void> {
  let ours: HTMLElement | null = null;
  let settled = false;
  const giveUp = (why: unknown) => {
    if (settled) return;
    settled = true;
    console.warn('Using the standard map instead:', why);
    map.attributionControl.removeAttribution(MAP_CREDIT);
    // Hidden, not removed: the plugin breaks if taken away halfway through a zoom.
    if (ours) ours.style.display = 'none';
    plainMap(map);
  };
  try {
    // Loaded only when needed, because it is much bigger than the rest of the app.
    const [{ setWorkerUrl }, { default: workerUrl }, { maplibreGL }] = await Promise.all([
      import('maplibre-gl'),
      import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'),
      import('@maplibre/maplibre-gl-leaflet'),
      import('maplibre-gl/dist/maplibre-gl.css'),
    ]);
    setWorkerUrl(new URL(workerUrl, location.href).href);
    const layer = maplibreGL({ style: MAP_STYLE, attributionControl: false }).addTo(map);
    ours = layer.getContainer();
    map.attributionControl.addAttribution(MAP_CREDIT);
    const inner = layer.getMaplibreMap();
    if (import.meta.env.DEV) (window as unknown as { ourMap: unknown }).ourMap = inner;
    const timer = setTimeout(() => giveUp('took too long'), 12_000);
    inner.once('load', () => { clearTimeout(timer); settled = true; });
    // One missing tile is fine; failing to get the tile list means no map at all.
    inner.on('error', (e: { sourceId?: string; tile?: unknown; error?: unknown }) => {
      if (e.sourceId === 'map' && !e.tile) { clearTimeout(timer); giveUp(e.error); }
    });
  } catch (e) {
    giveUp(e);
  }
}
