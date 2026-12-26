import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { expect, it } from 'vitest';
import { MAP_STYLE } from '../src/map-style';

it('is a valid map style', () => {
  expect(validateStyleMin(MAP_STYLE).map((e) => e.message)).toEqual([]);
});
