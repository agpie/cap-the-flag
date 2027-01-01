/** When it's dark outside, so the map can go dark too. */
import type { LatLng } from './geo';

const RAD = Math.PI / 180;

/** How high the sun is above the horizon, in degrees. Good to about a tenth of a degree. */
export function sunHeight(at: LatLng, when: number): number {
  const days = when / 86_400_000 - 10_957.5; // since noon on 1 January 2000
  const g = (357.529 + 0.98560028 * days) * RAD;
  const long = (280.459 + 0.98564736 * days + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const tilt = (23.439 - 0.00000036 * days) * RAD;
  const up = Math.asin(Math.sin(tilt) * Math.sin(long));
  const across = Math.atan2(Math.cos(tilt) * Math.sin(long), Math.cos(long));
  const turn = (280.46061837 + 360.98564736629 * days + at.lng) * RAD - across;
  return Math.asin(Math.sin(at.lat * RAD) * Math.sin(up) + Math.cos(at.lat * RAD) * Math.cos(up) * Math.cos(turn)) / RAD;
}

/** From sunset to sunrise. The sun looks a little higher than it is, and has some width. */
export const isNight = (at: LatLng, when: number) => sunHeight(at, when) < -0.833;

/** Which way the sun is, in degrees clockwise from north, as well as how high. */
export function sunAt(at: LatLng, when: number): { height: number; bearing: number } {
  // Its height a minute either side says whether it's rising, and the rest follows from that.
  const height = sunHeight(at, when), rising = sunHeight(at, when + 60_000) > sunHeight(at, when - 60_000);
  const days = when / 86_400_000 - 10_957.5, g = (357.529 + 0.98560028 * days) * RAD;
  const long = (280.459 + 0.98564736 * days + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const up = Math.asin(Math.sin(23.439 * RAD) * Math.sin(long));
  const c = (Math.sin(up) - Math.sin(at.lat * RAD) * Math.sin(height * RAD)) / (Math.cos(at.lat * RAD) * Math.cos(height * RAD));
  const turn = Math.acos(Math.max(-1, Math.min(1, c))) / RAD;
  return { height, bearing: rising ? turn : 360 - turn };
}
