import L from 'leaflet';
import type { Map as Inner } from 'maplibre-gl';
import { blank, MAP_CREDIT, MAP_STYLE, NIGHT_STYLE } from './map-style';

let night = false;
const shown = new Map<L.Map, { inner: Inner; nameless: boolean }>();
const styleFor = (nameless: boolean) => { const style = night ? NIGHT_STYLE : MAP_STYLE; return nameless ? blank(style) : style; };

/** Turns every map dark after sunset, and light again at sunrise. */
export function setNight(on: boolean) {
  if (on === night) return;
  night = on;
  for (const [map, { inner, nameless }] of shown) {
    if (map.getContainer().isConnected) inner.setStyle(styleFor(nameless)); else shown.delete(map);
  }
}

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
export const addBasemap = (map: L.Map) => draw(map, false, () => plainMap(map));

/** The Thames, from Battersea to Tower Bridge. */
const THAMES: L.LatLngTuple[] = [
  [51.4811, -0.1726], [51.4823, -0.1668], [51.4846, -0.1575], [51.4848, -0.15], [51.4838, -0.1395], [51.4853, -0.1312], [51.4875, -0.1269],
  [51.4944, -0.1231], [51.5008, -0.1219], [51.5061, -0.1201], [51.5086, -0.1169], [51.5098, -0.1105], [51.5097, -0.1044], [51.5089, -0.0944],
  [51.5079, -0.0877], [51.5062, -0.081], [51.5055, -0.0754], [51.5045, -0.068],
];

/** A map that only names streets and stations. If ours can't load, the river alone has to do. */
export const addBlankMap = (map: L.Map) =>
  void draw(map, true, () => {
    L.polyline(THAMES, { color: '#b5d5ec', weight: 16, interactive: false }).addTo(map);
  });

async function draw(map: L.Map, nameless: boolean, fallback: () => void): Promise<void> {
  let ours: HTMLElement | null = null;
  let settled = false;
  const giveUp = (why: unknown) => {
    if (settled || !map.getContainer().isConnected) return;
    settled = true;
    console.warn('Using the standard map instead:', why);
    map.attributionControl.removeAttribution(MAP_CREDIT);
    // Hidden, not removed: the plugin breaks if taken away halfway through a zoom.
    if (ours) ours.style.display = 'none';
    fallback();
  };
  try {
    // Loaded only when needed, because it is much bigger than the rest of the app.
    const [{ setWorkerUrl }, { default: workerUrl }, { maplibreGL }] = await Promise.all([
      import('maplibre-gl'),
      import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'),
      import('@maplibre/maplibre-gl-leaflet'),
      import('maplibre-gl/dist/maplibre-gl.css'),
    ]);
    // The map may have been closed while this was loading.
    if (!map.getContainer().isConnected) return;
    setWorkerUrl(new URL(workerUrl, location.href).href);
    const layer = maplibreGL({ style: styleFor(nameless), attributionControl: false }).addTo(map);
    ours = layer.getContainer();
    map.attributionControl.addAttribution(MAP_CREDIT);
    const inner = layer.getMaplibreMap();
    shown.set(map, { inner, nameless });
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

/** A little picture of the map around a spot, as a JPEG in base64. Null if our own map isn't up. */
export function snapMap(map: L.Map, at: { lat: number; lng: number }, w: number, h: number, mark: (ctx: CanvasRenderingContext2D) => void): Promise<string | null> {
  const inner = shown.get(map)?.inner;
  if (!inner?.isStyleLoaded()) return Promise.resolve(null);
  return new Promise((done) => {
    const timer = setTimeout(() => done(null), 1_500);
    // The picture can only be read while it is being drawn.
    inner.once('render', () => {
      clearTimeout(timer);
      try {
        const from = inner.getCanvas();
        const scale = from.width / from.clientWidth;
        const { x, y } = inner.project([at.lng, at.lat]);
        const to = Object.assign(document.createElement('canvas'), { width: w, height: h });
        const ctx = to.getContext('2d')!;
        ctx.fillStyle = '#e9ebe6';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(from, (x - w / 2) * scale, (y - h / 2) * scale, w * scale, h * scale, 0, 0, w, h);
        mark(ctx);
        done(to.toDataURL('image/jpeg', 0.6).split(',')[1] ?? null);
      } catch { done(null); }
    });
    inner.triggerRepaint();
  });
}
