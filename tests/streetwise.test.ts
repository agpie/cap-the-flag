import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildMesh, WALLS } from '../src/replay/mesh';
import { keepOut, nearestOpen, wayRound, type Wall } from '../src/replay/streetwise';

/** A block 30 m by 20 m, with its corner at the middle. */
const block: Wall = (x, y) => x > 0 && x < 30 && y > 0 && y < 20;
const walk = (pts: [number, number][], n = 20) => pts.slice(1).flatMap(([x, y], i) => Array.from({ length: n }, (_, k) => ({ x: pts[i][0] + ((x - pts[i][0]) * k) / n, y: pts[i][1] + ((y - pts[i][1]) * k) / n }))).concat([{ x: pts.at(-1)![0], y: pts.at(-1)![1] }]).map((p, i) => ({ ...p, at: i * 1_000 }));
/** Whether any of it is indoors, checking between the points too. */
const clips = (path: { x: number; y: number }[], wall: Wall) => path.some((p, i) => i > 0 && [0, 0.25, 0.5, 0.75, 1].some((t) => wall(path[i - 1].x + (p.x - path[i - 1].x) * t, path[i - 1].y + (p.y - path[i - 1].y) * t)));

describe('keeping people out of buildings', () => {
  it('goes round a corner it would have cut', () => {
    const path = walk([[-10, 10], [3, 3], [15, -8]]), out = keepOut(path, block);
    expect(clips(path, block)).toBe(true);
    expect(clips(out, block)).toBe(false);
    expect(out.map((p) => p.at), 'at the same times').toEqual(path.map((p) => p.at));
    expect(out[0]).toEqual(path[0]); expect(out.at(-1)).toEqual(path.at(-1));
    expect(Math.max(...out.map((p, i) => Math.hypot(p.x - path[i].x, p.y - path[i].y))), 'without moving far').toBeLessThan(8);
  });
  it('goes round a whole building instead of through it', () => {
    const out = keepOut(walk([[-8, 10], [38, 10]], 40), block);
    expect(clips(out, block)).toBe(false);
    out.slice(1).forEach((p, i) => expect(Math.hypot(p.x - out[i].x, p.y - out[i].y), 'without jumping').toBeLessThan(4));
  });
  it('brings out someone who starts or stops inside', () => {
    const out = keepOut(walk([[5, 5], [5, -15]]), block);
    expect(clips(out, block)).toBe(false);
    expect(nearestOpen(block, 3, 10)!.x).toBeLessThan(0);
  });
  it('leaves everyone else alone, and anyone who is really indoors', () => {
    const path = walk([[-10, -10], [40, -10]]);
    expect(keepOut(path, block)).toEqual(path);
    const everywhere: Wall = () => true, inside = walk([[0, 0], [9, 9]]);
    expect(keepOut(inside, everywhere)).toEqual(inside);
    expect(wayRound((x) => x > 0 && x < 3, { x: -5, y: 0 }, { x: 8, y: 0 }), 'a wall with no end').toBeNull();
  });
  it('knows where the walls and the streets are from a real tile', () => {
    const tile = readFileSync('tests/tile.pbf'), across = 1_522, mesh = buildMesh(tile.buffer.slice(tile.byteOffset, tile.byteOffset + tile.length) as ArrayBuffer, across), k = WALLS / across;
    const wall: Wall = (x, y) => { const n = Math.floor(y * k) * WALLS + Math.floor(x * k); return (mesh.walls[n >> 3] & (1 << (n & 7))) !== 0; };
    let solid = 0;
    for (let x = 5; x < 1_500; x += 7) for (let y = 5; y < 1_500; y += 7) solid += Number(wall(x, y));
    expect(solid / 214 ** 2).toBeGreaterThan(0.15); expect(solid / 214 ** 2).toBeLessThan(0.75);
    const streets = mesh.roads.filter((r) => !r.name), names = new Set(mesh.roads.flatMap((r) => r.name ?? []));
    expect(streets.length).toBeGreaterThan(50); expect(names.size).toBeGreaterThan(20);
    // Real streets hardly ever go through buildings.
    let inside = 0, all = 0;
    for (const { line, kind } of streets) if (['primary', 'secondary', 'tertiary', 'minor'].includes(kind)) for (let i = 0; i < line.length; i += 2) if (line[i] > 0 && line[i] < across && line[i + 1] > 0 && line[i + 1] < across) { all++; inside += Number(wall(line[i], line[i + 1])); }
    expect(inside / all).toBeLessThan(0.05);
  });
});
