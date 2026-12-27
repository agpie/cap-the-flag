/**
 * The look of the map: pale land, white streets, green parks, blue water, and
 * station names. Everything else is left out, so players stand out.
 *
 * Shapes come from OpenFreeMap, in the OpenMapTiles layout. Zooms here are one
 * lower than Leaflet's, because these tiles are twice the size.
 */
import type { ExpressionSpecification, FilterSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';

const C = {
  land: '#f4f3ef', block: '#ebe9e3', paved: '#faf9f7',
  park: '#cde9c3', wood: '#bfe0b4', pitch: '#bfe3b6', water: '#a5d4f1',
  street: '#ffffff', main: '#ffeeb8', edge: '#dcd9d1', mainEdge: '#e9cf86', path: '#ffffff', rail: '#d2cfc7',
  text: '#5d6473', streetText: '#7b7f88', area: '#8b909b', parkText: '#4b8a45', waterText: '#4a86ad',
  station: '#33415f', halo: '#ffffff',
};
const TILES = 'https://tiles.openfreemap.org';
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

const label = (
  id: string, layer: string, minzoom: number, filter: FilterSpecification,
  layout: Record<string, unknown>, color: string, halo = 1.6,
) => ({
  id, type: 'symbol', source: 'map', 'source-layer': layer, minzoom, filter,
  layout: { 'text-field': name, 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-max-width': 8, ...layout },
  paint: { 'text-color': color, 'text-halo-color': C.halo, 'text-halo-width': halo },
}) as LayerSpecification;

const isStation = all(oneOf('class', 'rail', 'railway'), oneOf('subclass', 'station', 'subway'), ['has', 'name']);

export const MAP_STYLE: StyleSpecification = {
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
        'circle-color': C.station, 'circle-stroke-color': '#ffffff',
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 2.5, 16, 6],
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 16, 2],
      },
    },
    label('stations', 'poi', 11.9, isStation, {
      'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10, 16, 13],
      'text-anchor': 'left', 'text-justify': 'left', 'text-offset': [0.75, 0], 'text-optional': true, 'text-padding': 3,
    }, C.station, 1.8),
  ],
};

/** The same map with every name and station taken off, for the Blank map challenge. */
export const BLANK_STYLE: StyleSpecification = {
  ...MAP_STYLE,
  layers: MAP_STYLE.layers.filter((l) => l.type !== 'symbol' && l.type !== 'circle'),
};
