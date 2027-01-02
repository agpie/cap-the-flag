/** A small map in the corner of the film, with street names, for when the camera is too close to tell where it is. North is always up. */
import type { LatLng } from '../geo';
import type { City } from './city';

/** How much ground it shows, in metres, and how much is drawn at a time so that it only needs drawing again now and then. */
export const SPAN_M = 250;
const SHEET_M = 520;
/** How wide each kind of street is, in metres. They're a little wider than real ones, so they can be seen. */
export const STREETS: Record<string, number> = { motorway: 20, trunk: 18, primary: 17, secondary: 15, tertiary: 13, minor: 10, busway: 10, service: 5.5, path: 3.5, track: 3.5 };
export interface Dot extends LatLng { runner: boolean; star: boolean; trail: LatLng[] }

const ink = { ground: '#eef1f5', block: '#d3dae4', grass: '#cfe6bd', water: '#a9cdea', edge: '#c3ccd8', road: '#ffffff', words: '#10162b' };

export class Inset {
  readonly el = Object.assign(document.createElement('div'), { className: 'film-inset' });
  private canvas = Object.assign(document.createElement('canvas'), { ariaHidden: 'true' });
  private sheet = document.createElement('canvas');
  /** Street names, on their own, because they're too small to read when the whole thing shrinks. */
  private words = document.createElement('canvas');
  private tiny = 0;
  /** The middle of what's been drawn, and how many tiles it was drawn from. */
  private at: [number, number] | null = null;
  private drawn = 0;
  constructor() { this.el.append(this.canvas); }

  hide() { this.el.classList.remove('on'); }

  show(city: City, middle: LatLng, eye: { bearing: number; away: number }, dots: readonly Dot[], small = false) {
    const size = this.el.clientWidth || 124, k = Math.min(2, devicePixelRatio || 1), scale = (size * k) / SPAN_M, [x, y] = city.local(middle);
    if (!city.roads(x, y, SPAN_M / 2).length) return this.hide();
    this.el.classList.add('on');
    if (this.canvas.width !== Math.round(size * k)) { this.canvas.width = this.canvas.height = Math.round(size * k); this.at = null; }
    const ready = city.ready(x, y, SHEET_M / 2);
    if (!this.at || ready !== this.drawn || Math.max(Math.abs(x - this.at[0]), Math.abs(y - this.at[1])) > (SHEET_M - SPAN_M) / 2 - 10) { this.at = [x, y]; this.drawn = ready; this.paint(city, scale); }
    const c = this.canvas.getContext('2d')!, px = (v: number) => v * k, to = (p: LatLng) => { const [a, b] = city.local(p); return { x: (a - x + SPAN_M / 2) * scale, y: (b - y + SPAN_M / 2) * scale }; };
    c.globalAlpha = 1;
    c.drawImage(this.sheet, (this.at[0] - x - (SHEET_M - SPAN_M) / 2) * scale, (this.at[1] - y - (SHEET_M - SPAN_M) / 2) * scale);
    // Bigger dots make up for it being smaller.
    this.tiny += ((small ? 1 : 0) - this.tiny) * 0.08;
    c.globalAlpha = 1 - this.tiny; c.drawImage(this.words, (this.at[0] - x - (SHEET_M - SPAN_M) / 2) * scale, (this.at[1] - y - (SHEET_M - SPAN_M) / 2) * scale); c.globalAlpha = 1;
    const big = 1 + 0.9 * this.tiny;
    // What the camera can see.
    const turn = (eye.bearing * Math.PI) / 180, back = Math.min(90, eye.away), from = { x: (SPAN_M / 2 - Math.sin(turn) * back) * scale, y: (SPAN_M / 2 + Math.cos(turn) * back) * scale }, long = (back + 70) * scale;
    const cone = c.createRadialGradient(from.x, from.y, 0, from.x, from.y, long);
    cone.addColorStop(0, '#10162b55'); cone.addColorStop(1, '#10162b00');
    c.fillStyle = cone; c.beginPath(); c.moveTo(from.x, from.y); c.arc(from.x, from.y, long, turn - Math.PI / 2 - 0.24, turn - Math.PI / 2 + 0.24); c.closePath(); c.fill();
    c.lineCap = c.lineJoin = 'round';
    for (const d of [...dots].sort((a, b) => Number(a.star) - Number(b.star))) {
      const p = to(d), r = px(d.star ? 5 : 3.5) * big, colour = d.runner ? '#c2410c' : '#1b3fa0';
      if (p.x < -r || p.y < -r || p.x > this.canvas.width + r || p.y > this.canvas.height + r) continue;
      if (d.star && d.trail.length > 1) { c.globalAlpha = 0.6; c.strokeStyle = colour; c.lineWidth = px(3) * big; c.beginPath(); d.trail.forEach((q, i) => { const s = to(q); if (i) c.lineTo(s.x, s.y); else c.moveTo(s.x, s.y); }); c.stroke(); }
      c.globalAlpha = d.star ? 1 : 0.75;
      const shape = (w: number) => { c.beginPath(); if (d.runner) c.roundRect(p.x - w, p.y - w, w * 2, w * 2, w * 0.45); else c.arc(p.x, p.y, w, 0, Math.PI * 2); c.fill(); };
      c.fillStyle = '#fff'; shape(r + px(1.8) * big); c.fillStyle = colour; shape(r);
    }
    c.globalAlpha = 1;
  }

  /** Draws everything that doesn't move, over a bigger area than is ever showing. */
  private paint(city: City, scale: number) {
    const { sheet, words } = this, [mx, my] = this.at!, n = Math.round(SHEET_M * scale), c = sheet.getContext('2d')!, x0 = mx - SHEET_M / 2, y0 = my - SHEET_M / 2, px = (this.canvas.width / (this.el.clientWidth || 124));
    sheet.width = sheet.height = n;
    c.fillStyle = ink.ground; c.fillRect(0, 0, n, n);
    const fill = (flat: Float32Array, cx: number, cy: number, colour: string) => { c.fillStyle = c.strokeStyle = colour; c.lineWidth = 1; c.beginPath(); for (let i = 0; i < flat.length; i += 6) { const at = (j: number) => [(flat[i + j] + cx - x0) * scale, (flat[i + j + 1] + cy - y0) * scale] as const, [a, b, d] = [at(0), at(2), at(4)]; if (Math.max(a[0], b[0], d[0]) < 0 || Math.min(a[0], b[0], d[0]) > n || Math.max(a[1], b[1], d[1]) < 0 || Math.min(a[1], b[1], d[1]) > n) continue; c.moveTo(...a); c.lineTo(...b); c.lineTo(...d); c.closePath(); } c.fill(); c.stroke(); };
    const grounds = city.grounds(mx, my, SHEET_M / 2);
    for (const g of grounds) fill(g.grass, ...g.corner, ink.grass);
    for (const g of grounds) fill(g.water, ...g.corner, ink.water);
    // Buildings, a square and a half at a time.
    const CELL = 1.5;
    c.fillStyle = ink.block;
    for (let j = 0; j < SHEET_M; j += CELL) for (let i = 0, from = -1; i <= SHEET_M; i += CELL) { const on = i < SHEET_M && city.isWall(x0 + i + CELL / 2, y0 + j + CELL / 2); if (on && from < 0) from = i; if (!on && from >= 0) { c.fillRect(from * scale, j * scale, (i - from) * scale, CELL * scale + 0.6); from = -1; } }
    const roads = city.roads(mx, my, SHEET_M / 2).sort((a, b) => a.wide - b.wide);
    c.lineCap = c.lineJoin = 'round';
    for (const edge of [true, false]) for (const r of roads) {
      c.strokeStyle = edge ? ink.edge : ink.road; c.lineWidth = r.wide * scale + (edge ? px * 1.4 : 0);
      c.beginPath(); for (let i = 0; i < r.line.length; i += 2) { const p = [(r.line[i] - x0) * scale, (r.line[i + 1] - y0) * scale] as const; if (i) c.lineTo(...p); else c.moveTo(...p); } c.stroke();
    }
    // Names go along their streets, every so often, wherever there's room.
    const taken: { x: number; y: number; r: number }[] = [], t = words.getContext('2d')!;
    words.width = words.height = n;
    this.label(t, city, { mx, my, x0, y0, n, px, scale }, taken);
  }
  private label(c: CanvasRenderingContext2D, city: City, { mx, my, x0, y0, n, px, scale }: Record<'mx' | 'my' | 'x0' | 'y0' | 'n' | 'px' | 'scale', number>, taken: { x: number; y: number; r: number }[]) {
    c.font = `900 ${9 * px}px Overpass, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3 * px;
    for (const { name, line, wide } of city.names(mx, my, SHEET_M / 2).sort((a, b) => b.wide - a.wide)) {
      if (wide < 9) continue;
      const long = c.measureText(name).width, pts: [number, number][] = [];
      for (let i = 0; i < line.length; i += 2) pts.push([(line[i] - x0) * scale, (line[i + 1] - y0) * scale]);
      const far = [0]; pts.slice(1).forEach((p, i) => far.push(far[i] + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])));
      const all = far.at(-1)!, spot = (d: number): [number, number] => { let i = 0; while (i < pts.length - 2 && far[i + 1] < d) i++; const t = far[i + 1] - far[i] ? (d - far[i]) / (far[i + 1] - far[i]) : 0; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t]; };
      if (all < long * 0.8) continue;
      for (let d = Math.min(all / 2, long * 0.7); d <= all - Math.min(all / 2, long * 0.45); d += 105 * scale) {
        const [a, m, b] = [spot(Math.max(0, d - long / 2)), spot(d), spot(Math.min(all, d + long / 2))], flat = Math.hypot(b[0] - a[0], b[1] - a[1]);
        // Not round a corner, and not on top of another.
        if (flat < Math.min(all, long) * 0.94 || m[0] < 0 || m[1] < 0 || m[0] > n || m[1] > n) continue;
        const spots = [-0.4, -0.2, 0, 0.2, 0.4].map((t) => ({ x: m[0] + (b[0] - a[0]) * t * (long / flat), y: m[1] + (b[1] - a[1]) * t * (long / flat), r: long * 0.11 + 5 * px }));
        if (spots.some((s) => taken.some((o) => Math.hypot(o.x - s.x, o.y - s.y) < o.r + s.r))) continue;
        taken.push(...spots);
        let way = Math.atan2(b[1] - a[1], b[0] - a[0]);
        if (Math.abs(way) > Math.PI / 2) way += Math.PI;
        c.save(); c.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); c.rotate(way); c.strokeStyle = '#fff'; c.strokeText(name, 0, 0.5 * px); c.fillStyle = ink.words; c.fillText(name, 0, 0.5 * px); c.restore();
      }
    }
  }
}
