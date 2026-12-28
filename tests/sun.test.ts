import { expect, it } from 'vitest';
import { isNight } from '../src/sun';

const LONDON = { lat: 51.51, lng: -0.12 };
/** The minute it gets dark, looking through one UTC day. */
const sunset = (day: string) => {
  const noon = Date.parse(`${day}T12:00:00Z`);
  for (let m = 0; m < 720; m++) if (isNight(LONDON, noon + m * 60_000)) return 720 + m;
  return -1;
};
it('gets dark at sunset in London, all year round', () => {
  // Midsummer 20:21 UTC, midwinter 15:53, and the spring equinox 18:15.
  expect(Math.abs(sunset('2026-06-21') - (20 * 60 + 21))).toBeLessThanOrEqual(3);
  expect(Math.abs(sunset('2026-12-21') - (15 * 60 + 53))).toBeLessThanOrEqual(3);
  expect(Math.abs(sunset('2026-03-20') - (18 * 60 + 15))).toBeLessThanOrEqual(3);
  expect(isNight(LONDON, Date.parse('2026-12-21T03:00:00Z'))).toBe(true);
});
