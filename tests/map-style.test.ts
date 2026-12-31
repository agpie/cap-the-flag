import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { expect, it } from 'vitest';
import { blank, MAP_STYLE, NIGHT_STYLE } from '../src/map-style';

it('is a valid map style', () => {
  for (const style of [MAP_STYLE, NIGHT_STYLE]) expect(validateStyleMin(style).map((e) => e.message)).toEqual([]);
});

it('names only streets and stations on the blank map', () => {
  expect(blank(MAP_STYLE).layers.filter((l) => l.type === 'symbol' || l.type === 'circle').map((l) => l.id)).toEqual(['street-names', 'station-dots', 'stations']);
});
