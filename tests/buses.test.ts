import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { distanceM } from '../src/geo';
import { beside, BUS, BUS_SCALE, busParts, standStop } from '../src/replay/buses';
import { STRIDE } from '../src/replay/mesh';
import { Network } from '../src/transport';

const net = new Network(JSON.parse(readFileSync('public/transport.json', 'utf8')));
describe('bus stops in a replay', () => {
  // y is south, so this road runs east.
  const road = [{ wide: 17, line: Float32Array.from([-100, 0, 100, 0]) }], open = () => false;
  it('stand at the edge of the road, with the traffic on the left of it', () => {
    const north = standStop(5, -7, 'A', road, open)!, south = standStop(5, 7, 'B', road, open)!;
    expect(north.way[0]).toBeCloseTo(1); expect(south.way[0]).toBeCloseTo(-1);
    for (const k of [north, south]) {
      expect(Math.abs(k.y)).toBeGreaterThan(8.5); expect(k.shelter).toBe(true);
      // A bus that has stopped is on the road, on the right side of it.
      const [, y] = beside(k, 0, k.lane);
      expect(Math.sign(y)).toBe(Math.sign(k.y)); expect(Math.abs(y) + (BUS.wide / 2) * BUS_SCALE).toBeLessThan(8.5);
    }
  });
  it('have no shelter without room for one, and are never inside a building', () => {
    expect(standStop(5, -7, 'A', road, (_, y) => y < -10.5)).toMatchObject({ shelter: false });
    expect(standStop(5, -7, 'A', road, () => true)).toBeNull();
  });
  it('have a shape for every letter and number that stops and buses use', () => {
    const { where, corners, faces } = busParts();
    for (const s of net.stops) for (const c of s.letter.toUpperCase()) expect(where.has(`w${c}`), c).toBe(true);
    for (let i = 0; i < net.stops.length; i += 7) for (const r of net.routesOf(i)) for (const c of r.toUpperCase()) expect(where.has(`a${c}`), r).toBe(true);
    expect(Math.max(...faces)).toBeLessThan(corners.byteLength / STRIDE);
  });
  it('are found again from the number of a bus and roughly where someone was', () => {
    const i = net.stops.findIndex((_, k) => net.ridesFrom(k, 4).some((w) => w.length === 5)), way = net.ridesFrom(i, 4).find((w) => w.length === 5)!, off = (p: { lat: number; lng: number }) => ({ lat: p.lat + 0.0003, lng: p.lng });
    const ends = net.busEnds(way.route, off(way[0]), off(way[4]), 4)!;
    expect(distanceM(ends[0], way[0])).toBeLessThan(60); expect(distanceM(ends[1], way[4])).toBeLessThan(60);
    expect(net.busEnds('nothing', way[0], way[4], 4)).toBeNull();
  });
});
