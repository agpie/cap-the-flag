/** Stations and bus stops on the map: a sign from close up, a dot for what the runner can afford, and a cross on any that can't be used. */
import L from 'leaflet';
import { drawing, icon, type Icon } from './icons';
import type { LatLng } from './geo';

/** From how close up each kind gets its sign. Further out, only the dots show. */
export const SIGNS_FROM = { train: 14, bus: 15.5 } as const;

export interface Stop {
  key: string;
  kind: 'train' | 'bus';
  at: LatLng;
  name: string;
  /** The letter on top of a bus stop. */
  letter?: string;
  /** What it costs the runner to get there, or null if there's no telling. */
  cost: number | null;
  /** The coloured dot: affordable or not. */
  dot: 'yes' | 'no' | 'from' | null;
  /** Whether trains or buses can't be used here just now. */
  shut: boolean;
}

export class Stops {
  private layer = L.layerGroup();
  private shown = new Map<string, { look: string; pin: L.Marker }>();

  clear() {
    this.layer.clearLayers().remove();
    this.shown.clear();
  }

  /** Draws whatever is in view, and leaves alone what hasn't changed. */
  draw(map: L.Map, stops: Stop[]) {
    if (!map.hasLayer(this.layer)) this.layer.addTo(map);
    const zoom = map.getZoom();
    const view = map.getBounds().pad(0.15);
    const wanted = new Map<string, { stop: Stop; look: string }>();
    for (const stop of stops) {
      const sign = zoom >= SIGNS_FROM[stop.kind];
      if ((!sign && !stop.dot) || !view.contains([stop.at.lat, stop.at.lng])) continue;
      wanted.set(stop.key, { stop, look: `${sign}|${stop.dot}|${sign && stop.shut}|${stop.cost}` });
    }
    for (const [key, { look, pin }] of this.shown) if (wanted.get(key)?.look !== look) { pin.remove(); this.shown.delete(key); }
    for (const [key, { stop, look }] of wanted) {
      if (this.shown.has(key)) continue;
      const pin = L.marker(stop.at, {
        keyboard: false, zIndexOffset: stop.kind === 'train' ? -700 : -800,
        icon: L.divIcon({ html: this.sign(stop, zoom >= SIGNS_FROM[stop.kind]), className: '', iconSize: [30, 30], iconAnchor: [15, 15] }),
      }).bindPopup(() => this.label(stop), { closeButton: false, className: 'price-tag', offset: [0, -12], autoPanPaddingTopLeft: [12, 12], autoPanPaddingBottomRight: [72, 12] });
      this.shown.set(key, { look, pin: pin.addTo(this.layer) as L.Marker });
    }
  }

  private sign({ kind, dot, shut }: Stop, sign: boolean) {
    const el = document.createElement('div');
    el.className = `stop ${kind}${sign ? ' sign' : ''}${shut && sign ? ' shut' : ''}`;
    if (sign) {
      const b = document.createElement('b');
      b.append(icon(kind as Icon, 18));
      el.append(b);
      if (shut) el.append(icon('cross', 30));
    }
    if (dot === 'from') {
      const star = drawing('<path d="M20 3l5.100 11.200 12.200 1.400-9.100 8.300 2.500 12.100L20 30l-10.700 6 2.500-12.100-9.100-8.300 12.200-1.400z"/>', 18);
      star.classList.add('star');
      el.append(star);
    } else if (dot) el.append(Object.assign(document.createElement('i'), { className: dot }));
    return el;
  }

  /** Just the name, the price, and which stop it is. */
  private label({ name, letter, cost, dot }: Stop) {
    const el = document.createElement('div');
    el.append(Object.assign(document.createElement('strong'), { textContent: name }));
    if (letter) {
      const mark = Object.assign(document.createElement('b'), { className: 'stop-letter' });
      mark.append(Object.assign(document.createElement('span'), { className: 'unseen', textContent: 'Stop ' }), letter);
      el.append(mark);
    }
    if (cost !== null && dot !== 'from') {
      const price = Object.assign(document.createElement('span'), { textContent: cost ? String(cost) : 'Free' });
      if (cost) price.append(Object.assign(document.createElement('i'), { className: 'coin' }), Object.assign(document.createElement('span'), { className: 'unseen', textContent: ' coins' }));
      el.append(price);
    }
    return el;
  }
}
