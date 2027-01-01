import { describe, expect, it } from 'vitest';
import { bearingDeg, distanceM, pastLine, travel } from '../src/geo';
import { isPartyCode, newPartyCode, open, partyKeys, seal, showCode, tidyCode } from '../src/net/crypto';
import { parseBody } from '../src/net/room';
import { duration, newStats, reportText } from '../src/report';

describe('distances', () => {
  it("matches the real distance from King's Cross to Waterloo", () => {
    const d = distanceM({ lat: 51.5308, lng: -0.1238 }, { lat: 51.5031, lng: -0.1132 });
    expect(d).toBeGreaterThan(3_100);
    expect(d).toBeLessThan(3_250);
  });
  it('travels the distance asked for', () => {
    const a = { lat: 51.5, lng: -0.12 };
    for (const b of [0, 77, 180, 301]) expect(distanceM(a, travel(a, b, 40))).toBeCloseTo(40, 1);
  });
});

describe('party codes', () => {
  it('survives being shown and typed back in', () => {
    for (let i = 0; i < 200; i++) {
      const code = newPartyCode();
      expect(isPartyCode(code)).toBe(true);
      expect(tidyCode(` ${showCode(code).toLowerCase()} `)).toBe(code);
    }
  });
  it('only opens messages with the right code', async () => {
    const a = await partyKeys('ABCDEFGHJK');
    const b = await partyKeys('ABCDEFGHJM');
    const sealed = await seal(a.key, { hello: 'Zoë' });
    expect(await open(a.key, sealed)).toEqual({ hello: 'Zoë' });
    expect(await open(b.key, sealed)).toBeNull();
    expect(await open(a.key, 'nonsense')).toBeNull();
    expect(a.topic).not.toBe(b.topic);
  });
});

describe('message checks', () => {
  it('refuses broken messages', () => {
    expect(parseBody(null)).toBeNull();
    const snap = { type: 'snap', game: 'a'.repeat(64), n: 1, caption: 'Too slow!', jpeg: 'aGVsbG8=' };
    expect(parseBody(snap)).toEqual(snap);
    expect(parseBody({ ...snap, caption: 'x'.repeat(61) })).toBeNull();
    expect(parseBody({ ...snap, jpeg: '<b>' })).toBeNull();
    expect(parseBody({ type: 'location', fix: { lat: 'x', lng: 0, acc: 1, at: 1 } })).toBeNull();
    expect(parseBody({ type: 'location', fix: { lat: 200, lng: 0, acc: 1, at: 1 } })).toBeNull();
    expect(parseBody({ type: 'join', name: 'a'.repeat(99), role: 'runner', phone: 'x' })).toBeNull();
    expect(parseBody({ type: 'join', name: 'A', role: 'boss', phone: 'x' })).toBeNull();
  });
});

describe('report', () => {
  it('adds up time spent locked', () => {
    const s = { ...newStats(0), pauses: [{ from: 0, to: 30_000 }, { from: 60_000, to: 150_000 }] };
    const text = reportText(s, { phone: 'iPhone', awake: true, heading: null, relays: [], unsent: 0 }, 300_000);
    expect(text).toContain('Times locked or hidden: 2 (2 min 0 s total, 1 min 30 s longest)');
    expect(duration(3_720_000)).toBe('1 h 2 min');
  });
});

describe('the part of an area past a line', () => {
  const here = { lat: 51.5, lng: -0.12 };
  const at = (east: number, north: number) => travel(travel(here, 90, east), 0, north);
  it('is cut off at the edge, even where the edge bends inwards', () => {
    const past = pastLine([at(-1000, -1000), at(1000, -1000), at(1000, 1000), at(0, 200), at(-1000, 1000)], here, 0, 600);
    expect(past.line).toHaveLength(2);
    for (const p of past.line.flat()) expect(Math.abs(distanceM(here, p) * Math.cos((bearingDeg(here, p) * Math.PI) / 180) - 600)).toBeLessThan(3);
    for (const p of past.area) expect(p.lat).toBeGreaterThan(at(0, 595).lat);
    expect(past.line.map(([a, b]) => Math.round(distanceM(a, b) / 50) * 50)).toEqual([500, 500]);
  });
  it('is empty when the line misses it', () => {
    expect(pastLine([at(-100, -100), at(100, -100), at(0, 100)], here, 0, 600)).toEqual({ area: [], line: [] });
  });
});
