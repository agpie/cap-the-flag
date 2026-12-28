import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { expect, it } from 'vitest';
import { MAP_STYLE, NIGHT_STYLE } from '../src/map-style';

it('is a valid map style', () => {
  for (const style of [MAP_STYLE, NIGHT_STYLE]) expect(validateStyleMin(style).map((e) => e.message)).toEqual([]);
});
