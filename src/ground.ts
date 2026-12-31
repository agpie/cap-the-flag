import type { LatLng } from './geo';

/** How far apart the places are that have been scored. */
export const STEP_M = 100;
/** How good a last circle would be all over the map, from 0 to 9, a row at a time from the south-west corner. */
export interface Ground { south: number; west: number; dLat: number; dLng: number; rows: string[] }
interface Measured { south: number; west: number; dLat: number; dLng: number; across: number; down: number; cover: number[]; joined: number[]; corners: number[] }

const share = (v: number, none: number, full: number) => Math.max(0, Math.min(1, (v - none) / (full - none)));
/** Turns what was measured into one score. Whatever is worst about a place counts the most: little ground to walk on, streets that don't join up, or few corners. */
export function packGround(m: Measured): Ground {
  const rows = Array.from({ length: m.down }, (_, j) => Array.from({ length: m.across }, (_, i) => {
    const k = j * m.across + i;
    const parts = [share(m.cover[k], 35, 75), share(m.joined[k], 40, 95), share(m.corners[k], 15, 70)];
    return Math.round(9 * (0.7 * Math.min(...parts) + (0.3 * (parts[0] + parts[1] + parts[2])) / 3));
  }).join(''));
  return { south: m.south, west: m.west, dLat: m.dLat, dLng: m.dLng, rows };
}
export function readGround(d: unknown): Ground | null {
  const g = d as Ground | null;
  return g && [g.south, g.west, g.dLat, g.dLng].every(Number.isFinite) && Array.isArray(g.rows) && g.rows.every((r) => typeof r === 'string') ? g : null;
}
/** How good a last circle would be here, from 0 to 9. */
export const groundAt = (g: Ground, p: LatLng) => Number(g.rows[Math.round((p.lat - g.south) / g.dLat)]?.[Math.round((p.lng - g.west) / g.dLng)] ?? 0);
