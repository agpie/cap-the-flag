/**
 * The look of the map: pale land, white streets, green parks, blue water, and
 * station names. Everything else is left out, so players stand out.
 *
 * Shapes come from OpenFreeMap, in the OpenMapTiles layout. Zooms here are one
 * lower than Leaflet's, because these tiles are twice the size.
 */
import type { ExpressionSpecification, FillLayerSpecification, FilterSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';

const DAY = {
  land: '#eceff2', block: '#e0e4ec', paved: '#f6f7f9',
  park: '#cfe5cb', wood: '#c0dcbb', pitch: '#c3dfbe', water: '#b5d5ec',
  street: '#ffffff', main: '#ffffff', edge: '#d3d9e2', mainEdge: '#bcc5d3', path: '#ffffff', rail: '#c9cfda',
  text: '#4a5268', streetText: '#4a5268', area: '#5d667c', parkText: '#3d7440', waterText: '#3f7299',
  station: '#10162b', halo: '#ffffff', stationEdge: '#ffffff',
};
/** The same map after sunset. */
const NIGHT: typeof DAY = {
  land: '#1a2135', block: '#20283f', paved: '#242d46',
  park: '#1f3a35', wood: '#234239', pitch: '#26463c', water: '#1d4566',
  street: '#323c59', main: '#3d4869', edge: '#1a2135', mainEdge: '#1a2135', path: '#2b344f', rail: '#2a3350',
  text: '#c5ccd9', streetText: '#aeb7ca', area: '#98a2b8', parkText: '#8fbf95', waterText: '#8bb9da',
  station: '#ffffff', halo: '#1a2135', stationEdge: '#10162b',
};
export const TILES = 'https://tiles.openfreemap.org';
export const MAP_CREDIT =
  '<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/">OpenMapTiles</a> ' +
  'Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

const oneOf = (field: string, ...values: string[]): ExpressionSpecification => ['match', ['get', field], values, true, false];
const notTunnel: ExpressionSpecification = ['!=', ['get', 'brunnel'], 'tunnel'];
const isLine: ExpressionSpecification = ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false];
const isArea: ExpressionSpecification = ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false];
const all = (...f: ExpressionSpecification[]) => ['all', ...f] as FilterSpecification;
/** A width that grows with zoom: pairs of zoom, pixels. */
const grow = (...stops: number[]) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops] as unknown as ExpressionSpecification;
// The plain name says "Holborn". The English one says "Holborn tube station".
const name: ExpressionSpecification = ['get', 'name'];

const fill = (id: string, layer: string, color: string, filter?: FilterSpecification, minzoom = 0): LayerSpecification => ({
  id, type: 'fill', source: 'map', 'source-layer': layer, minzoom, ...(filter && { filter }), paint: { 'fill-color': color },
});
const road = (id: string, color: string, width: ExpressionSpecification, minzoom: number, ...f: ExpressionSpecification[]): LayerSpecification => ({
  id, type: 'line', source: 'map', 'source-layer': 'transportation', minzoom,
  filter: all(isLine, notTunnel, ...f),
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: { 'line-color': color, 'line-width': width },
});

const big = oneOf('class', 'motorway', 'trunk', 'primary');
const middle = oneOf('class', 'secondary', 'tertiary');
const small = oneOf('class', 'minor');
const lane = oneOf('class', 'service', 'track', 'busway');
const walkway = all(oneOf('class', 'path'), ['==', ['get', 'subclass'], 'pedestrian']) as ExpressionSpecification;
const footpath = all(oneOf('class', 'path'), ['!=', ['get', 'subclass'], 'pedestrian']) as ExpressionSpecification;

const isStation = all(oneOf('class', 'rail', 'railway'), oneOf('subclass', 'station', 'subway'), ['has', 'name']);

const styleIn = (C: typeof DAY): StyleSpecification => {
const label = (
  id: string, layer: string, minzoom: number, filter: FilterSpecification,
  layout: Record<string, unknown>, color: string, halo = 1.6,
) => ({
  id, type: 'symbol', source: 'map', 'source-layer': layer, minzoom, filter,
  layout: { 'text-field': name, 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-max-width': 8, ...layout },
  paint: { 'text-color': color, 'text-halo-color': C.halo, 'text-halo-width': halo },
}) as LayerSpecification;

  return {
  version: 8,
  sources: { map: { type: 'vector', url: `${TILES}/planet` } },
  glyphs: `${TILES}/fonts/{fontstack}/{range}.pbf`,
  layers: [
    { id: 'land', type: 'background', paint: { 'background-color': C.land } },
    fill('grass', 'landcover', C.park, oneOf('class', 'grass')),
    fill('parks', 'park', C.park, all(isArea)),
    fill('woods', 'landcover', C.wood, oneOf('class', 'wood')),
    fill('pitches', 'landuse', C.pitch, oneOf('class', 'pitch', 'track', 'cemetery'), 13),
    fill('water', 'water', C.water, notTunnel),
    {
      id: 'streams', type: 'line', source: 'map', 'source-layer': 'waterway', filter: notTunnel,
      paint: { 'line-color': C.water, 'line-width': grow(11, 0.5, 18, 6) },
    },
    fill('paved', 'transportation', C.paved, all(isArea), 13),
    {
      id: 'buildings', type: 'fill', source: 'map', 'source-layer': 'building', minzoom: 13.5,
      paint: { 'fill-color': C.block, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13.5, 0, 14.5, 1] },
    },
    { ...road('rail', C.rail, grow(11, 0.6, 17, 2.5), 11, oneOf('class', 'rail', 'transit')), layout: {} } as LayerSpecification,

    // Edges first, then the streets, so junctions join up cleanly.
    road('lane-edge', C.edge, grow(14, 1, 18, 11), 14, lane),
    road('small-edge', C.edge, grow(12.5, 0.8, 15, 7, 18, 23), 12.5, small),
    road('middle-edge', C.edge, grow(10, 1.2, 14, 7.5, 18, 31), 10, middle),
    road('big-edge', C.mainEdge, grow(8, 1.2, 14, 9.5, 18, 37), 8, big),
    { ...road('footpath', C.path, grow(14, 0.8, 18, 5), 14, footpath), paint: { 'line-color': C.edge, 'line-width': grow(14, 0.7, 18, 3), 'line-dasharray': [2, 1.5] } } as LayerSpecification,
    road('walkway', C.path, grow(13, 1, 15, 4, 18, 15), 13, walkway),
    road('lane', C.street, grow(14, 0.5, 18, 9), 14, lane),
    road('small', C.street, grow(12.5, 0.4, 15, 5.5, 18, 20), 12.5, small),
    road('middle', C.street, grow(10, 0.7, 14, 6, 18, 28), 10, middle),
    road('big', C.main, grow(8, 0.7, 14, 7.8, 18, 34), 8, big),

    label('street-names', 'transportation_name', 14, all(isLine, ['match', ['get', 'class'], ['rail', 'transit', 'motorway'], false, true]), {
      'symbol-placement': 'line', 'symbol-spacing': 320, 'text-size': grow(14, 10.5, 17, 13),
    }, C.streetText, 1.4),
    label('water-names', 'water_name', 11, all(['!', isLine], ['has', 'name']), {
      'text-font': ['Noto Sans Italic'], 'text-letter-spacing': 0.1, 'text-size': 13,
    }, C.waterText, 0),
    label('water-line-names', 'water_name', 11, all(isLine, ['has', 'name']), {
      'text-font': ['Noto Sans Italic'], 'text-letter-spacing': 0.15, 'text-size': 13, 'symbol-placement': 'line', 'symbol-spacing': 500,
    }, C.waterText, 0),
    // Not the buried ones, such as the Fleet.
    label('river-names', 'waterway', 12, all(isLine, notTunnel, ['has', 'name']), {
      'text-font': ['Noto Sans Italic'], 'text-letter-spacing': 0.15, 'text-size': 13, 'symbol-placement': 'line', 'symbol-spacing': 500,
    }, C.waterText, 0),
    label('park-names', 'poi', 13.5, all(oneOf('class', 'park'), ['has', 'name'], ['<=', ['get', 'rank'], 12]), { 'text-size': 11.5 }, C.parkText),
    label('sights', 'poi', 14.5, all(oneOf('class', 'museum', 'castle', 'theatre', 'stadium'), ['has', 'name'], ['<=', ['get', 'rank'], 8]), {
      'text-size': 11, 'text-padding': 8,
    }, C.text),
    label('areas', 'place', 11, all(oneOf('class', 'suburb', 'quarter', 'neighbourhood', 'borough')), {
      'text-size': ['interpolate', ['linear'], ['zoom'], 11, 10, 15, 13], 'text-letter-spacing': 0.08, 'text-transform': 'uppercase', 'text-padding': 12,
    }, C.area),
    {
      id: 'station-dots', type: 'circle', source: 'map', 'source-layer': 'poi', minzoom: 12, filter: isStation,
      paint: {
        'circle-color': C.station, 'circle-stroke-color': C.stationEdge,
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 2.5, 16, 6],
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 16, 2],
      },
    },
    label('stations', 'poi', 11.9, isStation, {
      'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10, 16, 13],
      'text-anchor': 'left', 'text-justify': 'left', 'text-offset': [0.75, 0], 'text-optional': true, 'text-padding': 3,
    }, C.station, 1.8),
  ],  };
};

export const MAP_STYLE = styleIn(DAY);
export const NIGHT_STYLE = styleIn(NIGHT);

/** What the ground is made of, as light it throws back: 0 is black, 1 is white. */
const GROUND = {
  land: [0.34, 0.34, 0.32], block: [0.27, 0.265, 0.26], paved: [0.46, 0.45, 0.42], park: [0.15, 0.23, 0.07], wood: [0.1, 0.17, 0.05], pitch: [0.17, 0.27, 0.08], water: [0.06, 0.11, 0.13],
  street: [0.19, 0.195, 0.205], main: [0.15, 0.155, 0.165], edge: [0.42, 0.41, 0.39], mainEdge: [0.45, 0.44, 0.42], path: [0.5, 0.47, 0.41], rail: [0.2, 0.18, 0.17],
} as const;
/** The same map for a replay, lit by whatever the sky was doing at the time. `lit` turns what something is made of into the colour it looks. */
export function in3d(night: boolean, lit: (made: readonly [number, number, number], street: boolean) => string, sky: { top: string; horizon: string }): StyleSpecification {
  const C = { ...(night ? NIGHT : DAY) };
  for (const key of Object.keys(GROUND) as (keyof typeof GROUND)[]) C[key] = lit(GROUND[key], ['street', 'main', 'paved', 'path', 'edge', 'mainEdge'].includes(key));
  C.text = C.area = C.station = night ? '#ffffff' : '#10162b'; C.halo = night ? '#10162b' : '#ffffff';
  const style = styleIn(C);
  const layers = style.layers.filter((l) => !['street-names', 'sights', 'park-names', 'water-names', 'water-line-names', 'river-names'].includes(l.id));
  // Streets carry on getting wider as the camera comes right down to them.
  for (const l of layers) if (l.type === 'line') { const w = l.paint?.['line-width'] as unknown as number[] | undefined; if (Array.isArray(w) && w[0] as unknown === 'interpolate') w.push(20, w.at(-1)! * 4, 22, w.at(-1)! * 16); }
  // Flat shapes for anywhere too far off to be worth standing up.
  const flat = layers.find((l) => l.id === 'buildings') as FillLayerSpecification;
  flat.minzoom = 12.5; flat.paint = { 'fill-color': C.block };
  // Only used if the phone can't draw the real thing.
  layers.splice(layers.findIndex((l) => l.type === 'symbol'), 0, {
    id: 'towers', type: 'fill-extrusion', source: 'map', 'source-layer': 'building', minzoom: 13,
    paint: {
      'fill-extrusion-color': night ? '#4b5a82' : '#eef1f6',
      'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.2, ['coalesce', ['get', 'render_height'], 8]],
      'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.2, ['coalesce', ['get', 'render_min_height'], 0]],
      'fill-extrusion-opacity': 0.82, 'fill-extrusion-vertical-gradient': true,
    },
  });
  return {
    ...style, layers, transition: { duration: 450, delay: 0 }, light: { anchor: 'map', color: night ? '#b9c8ff' : '#ffffff', intensity: night ? 0.45 : 0.28, position: [1.2, 200, 38] },
    sky: { 'sky-color': sky.top, 'horizon-color': sky.horizon, 'fog-color': sky.horizon, 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.75 },
  };
}

/** The colours of the ordinary map, for the same layers, when the replay is zoomed right out. */
export function flatPaint(night: boolean): { id: string; name: string; value: unknown }[] {
  return (night ? NIGHT_STYLE : MAP_STYLE).layers.flatMap((l) => Object.entries(l.paint ?? {}).filter(([k]) => k.endsWith('-color')).map(([name, value]) => ({ id: l.id, name, value })));
}

/** What the Blank map challenge still shows. */
const KEPT = ['street-names', 'station-dots', 'stations'];
/** The same maps with only streets and stations named, for the Blank map challenge. */
export const blank = (style: StyleSpecification): StyleSpecification => ({
  ...style, layers: style.layers.filter((l) => (l.type !== 'symbol' && l.type !== 'circle') || KEPT.includes(l.id)),
});
