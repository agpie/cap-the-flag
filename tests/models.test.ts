import { describe, expect, it } from 'vitest';
import { distanceM, travel } from '../src/geo';
import { HATS, readHat } from '../src/hats';
import { models, roadAt, underBridge } from '../src/replay/models';
import { props } from '../src/replay/props';
import { UNIT } from '../src/replay/mesh';

describe('bridges and landmarks', () => {
  it('builds every one, small enough for its numbers to fit', () => {
    const all = models();
    expect(all.length).toBeGreaterThan(20);
    for (const m of all) { expect(m.half, m.name).toBeLessThan(32_000 * UNIT); expect(m.faces.length % 3).toBe(0); expect(Math.max(...m.faces), m.name).toBeLessThan(m.corners.byteLength / 20); }
    // All of them would fit in one city tile or two.
    expect(all.reduce((n, m) => n + m.faces.length / 3, 0)).toBeLessThan(150_000);
  });
  it('counts landmarks as buildings, and not bridges', () => {
    const solid = (name: string) => models().find((m) => m.name === name)!.solid, paul = solid('St Paul’s')!;
    expect(Math.max(...paul.high)).toBeGreaterThan(90);
    expect(paul.high[(paul.n / 2) * paul.n + paul.n / 2]).toBeGreaterThan(20);
    expect(paul.high[0], 'but not the ground beside it').toBe(0);
    expect(solid('Tower Bridge')).toBeUndefined();
  });
  it('knows how high the road is', () => {
    const tower = { lat: 51.505505, lng: -0.07537 };
    expect(roadAt(tower)).toBeGreaterThan(5);
    expect(roadAt(travel(tower, 60, 300))).toBe(0);
    expect(roadAt({ lat: 51.515, lng: -0.1 })).toBe(0);
    expect(underBridge({ lat: 51.50974, lng: -0.10324 })).toBe(true);
    expect(distanceM(tower, models().find((m) => m.name === 'Tower Bridge')!.middle)).toBeLessThan(10);
  });
});
describe('hats', () => {
  it('has a shape for every hat', () => { const { where } = props(); for (const hat of Object.keys(HATS)) expect(where.get(hat as keyof typeof HATS)?.[1], hat).toBeGreaterThan(50); });
  it('only takes real ones from other phones', () => {
    expect(readHat({ hat: 'duck', ink: '#FFC21A' })).toEqual({ hat: 'duck', ink: '#ffc21a' });
    for (const bad of [null, 7, {}, { hat: 'toString', ink: '#ffffff' }, { hat: 'duck', ink: 'red' }, { hat: 'duck', ink: '#fff;x' }]) expect(readHat(bad)).toBeNull();
  });
});
