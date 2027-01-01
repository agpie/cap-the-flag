/** The whole game on one still map: everywhere everyone went, and a pin for everything that happened. It's made from the replay, so it goes when that does. */
import 'maplibre-gl/dist/maplibre-gl.css';
import type { GeoJSONSource, Map as Maplibre, Marker } from 'maplibre-gl';
import { distanceM, travel, type LatLng } from '../geo';
import { hatEl } from '../hats';
import { icon, type Icon } from '../icons';
import { MAP_STYLE } from '../map-style';
import { closeCalls } from './cut';
import { whereAt } from './route';
import type { MomentKind, Replay, Snap } from './types';
import { longClock } from './words';

export type PinKind = 'flags' | 'shared' | 'challenges' | 'traps' | 'catches' | 'cards' | 'close' | 'far';
export interface Pin extends LatLng { kind: PinKind; art: Icon; colour: string; at: number | null; who: number[]; title: string; words: string; photos?: Snap[] }
/** What each switch says, and whether it starts switched on. */
const KINDS: Record<PinKind, [name: string, art: Icon, colour: string, on: boolean]> = {
  flags: ['Flags and exits', 'flag', '#c2410c', true], catches: ['Catches', 'white', '#c4161c', true], shared: ['Shared challenges', 'pin', '#0f6b34', true], challenges: ['Challenges', 'deck', '#1b3fa0', true],
  traps: ['Traps', 'warn', '#8a5200', true], far: ['Furthest points', 'compass', '#10162b', true], close: ['Close calls', 'capture', '#00706b', false], cards: ['Other cards', 'deadzone', '#6b2fa0', false],
};
const OF: Partial<Record<MomentKind, [PinKind, Icon]>> = {
  caught: ['catches', 'white'], escaped: ['flags', 'exit'], stray: ['catches', 'leave'], flag: ['flags', 'flag'], challenge: ['challenges', 'deck'], meet: ['shared', 'pin'], race: ['shared', 'flag'], potato: ['shared', 'swap'], found: ['shared', 'tick'], lost: ['shared', 'help'],
  curse: ['cards', 'deadzone'], power: ['cards', 'plus'], handicap: ['cards', 'deck'],
};
/** Everything that gets a pin, in the order it happened. */
export function pinsOf(r: Replay): Pin[] {
  const out: Pin[] = [], name = (i: number) => r.players[i]?.name ?? 'Someone';
  const add = (kind: PinKind, art: Icon, p: LatLng | null | undefined, at: number | null, who: number[], title: string, words: string, photos?: Snap[]) => { if (p) out.push({ kind, art, colour: art === 'exit' ? '#0f6b34' : KINDS[kind][2], lat: p.lat, lng: p.lng, at, who, title, words, ...(photos?.length ? { photos } : {}) }); };
  for (const m of r.moments) {
    const is = OF[m.kind];
    if (!is) continue;
    const who = m.by !== undefined && !m.who.includes(m.by) ? [...m.who, m.by] : m.who, flag = m.kind === 'flag' ? r.flags.findIndex((f) => f.at === m.at) : -1, photo = flag < 0 ? undefined : r.photos.find((p) => p.flag === flag);
    // A card is played from wherever its owner was standing.
    add(...is, m.place ?? whereAt(r.routes[is[0] === 'cards' ? m.by ?? m.who[0] : m.who[0]] ?? [], m.at), m.at, who, m.title, m.words ?? '', m.snaps ?? (photo && [{ by: m.who[0] ?? 0, jpeg: photo.jpeg, caption: r.flags[flag].name }]));
  }
  for (const f of r.flags) if (f.at === null) add('flags', 'flag', f, null, [], f.name, 'A flag that was never collected');
  const out_ = r.exits.length ? r.moments.find((m) => m.kind === 'exits')?.at ?? null : null;
  for (const e of r.exits) add('flags', 'exit', e, out_, [], 'Exit', 'Opened with the third flag');
  for (const t of r.traps) add('traps', 'warn', t, t.set, [t.by, ...(t.hit === undefined ? [] : [t.hit])], t.title, `Placed by ${name(t.by)}. ${t.at === null ? 'Nobody set it off' : t.hit === undefined ? `Went off at ${longClock(t.at)}` : `${name(t.hit)} walked into it at ${longClock(t.at)}`}`);
  for (const c of closeCalls(r)) add('close', 'capture', whereAt(r.routes[c.who[0]], c.at), c.at, c.who, c.title, c.words ?? '');
  r.players.forEach((p, i) => { if (p.far.m > 300) add('far', 'compass', whereAt(r.routes[i], p.far.at), p.far.at, [i], `${p.name}’s furthest point`, `${(p.far.m / 1000).toFixed(1)} km from the start`); });
  return out.sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
}
/** One colour each. In the classic game they stay close to the colours of the two sides. */
const COLOURS = ['#d6242c', '#2b7de9', '#1f9d55', '#ff7a1a', '#7b3fc4', '#00a4a7', '#ee5a9b', '#8a5a2b', '#c79a00', '#10162b', '#6d8f00', '#6b7a99', '#a8326e', '#39b3e6'];
const SIDES = { runner: ['#e2480a', '#c79a00'], chaser: ['#1b3fa0', '#2b9de9', '#7b3fc4', '#00a4a7'] };
export const inksOf = (r: Replay): string[] => { const n = { runner: 0, chaser: 0 }; return r.players.map((p, i) => (r.game === 'classic' ? SIDES[p.side][n[p.side]++ % SIDES[p.side].length] : COLOURS[i % COLOURS.length])); };

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', words = '') => Object.assign(document.createElement(tag), { className: cls, textContent: words });

export class Atlas {
  readonly el = make('section', 'atlas');
  private stage = make('div', 'atlas-map');
  private card = make('div', 'atlas-card');
  private sheet = make('div', 'atlas-sheet');
  private map: Maplibre | null = null;
  private pins: { pin: Pin; mark: Marker; el: HTMLElement }[] = [];
  private people: Set<number>;
  private kinds: Set<PinKind>;
  private all: Pin[];
  private inks: string[];
  private zones = false;
  private dead = false;

  constructor(readonly r: Replay, private closed: () => void) {
    this.all = pinsOf(r); this.inks = inksOf(r);
    this.people = new Set(r.players.map((_, i) => i));
    this.kinds = new Set((Object.keys(KINDS) as PinKind[]).filter((k) => KINDS[k][3]));
    const top = make('header', 'bar'), shut = make('button'), fold = make('button', 'atlas-fold');
    shut.type = fold.type = 'button';
    shut.setAttribute('aria-label', 'Close the map'); shut.append(icon('cross', 24));
    shut.addEventListener('click', () => this.close());
    top.append(make('h2', '', 'The whole game'), shut);
    fold.setAttribute('aria-expanded', 'true'); fold.append(icon('menu', 22), make('span', '', 'Hide the choices'));
    fold.addEventListener('click', () => { const open = this.sheet.classList.toggle('shut'); fold.setAttribute('aria-expanded', String(!open)); fold.querySelector('span')!.textContent = open ? 'Choose what to show' : 'Hide the choices'; });
    this.sheet.append(fold, this.choices());
    this.card.hidden = true; this.card.setAttribute('role', 'status');
    this.el.setAttribute('aria-label', 'Map of the whole game'); this.el.tabIndex = -1;
    this.el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.close(); } });
    this.el.append(top, this.stage, this.card, this.sheet);
  }

  /** A switch for each player and each kind of pin. */
  private choices(): HTMLElement {
    const box = make('div', 'atlas-choices'), { r } = this;
    const chip = (on: boolean, press: (on: boolean) => void, ...inside: Node[]) => { const b = make('button', 'atlas-chip'); b.type = 'button'; b.setAttribute('aria-pressed', String(on)); b.append(...inside); b.addEventListener('click', () => { const now = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(now)); press(now); this.show(); }); return b; };
    const who = make('div', 'atlas-row'), what = make('div', 'atlas-row');
    const everyone = chip(true, (on) => { this.people = new Set(on ? r.players.map((_, i) => i) : []); who.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(on))); }, make('span', '', 'Everyone'));
    who.append(...(r.players.length > 2 ? [everyone] : []), ...r.players.map((p, i) => {
      const line = make('i', 'atlas-ink'); line.style.background = this.inks[i];
      return chip(true, (on) => { if (on) this.people.add(i); else this.people.delete(i); everyone.setAttribute('aria-pressed', String(this.people.size === r.players.length)); }, line, ...(p.hat ? [hatEl(p.hat)] : []), make('span', '', p.name));
    }));
    const counts = (k: PinKind) => this.all.filter((p) => p.kind === k).length;
    what.append(...(Object.keys(KINDS) as PinKind[]).filter(counts).map((k) => {
      const [name, art, colour, on] = KINDS[k], sign = make('i', 'atlas-sign'); sign.style.background = colour; sign.append(icon(art, 17));
      return chip(on, (yes) => { if (yes) this.kinds.add(k); else this.kinds.delete(k); }, sign, make('span', '', name), make('b', '', String(counts(k))));
    }), ...(r.zones.length ? [chip(false, (on) => { this.zones = on; }, make('i', 'atlas-ring'), make('span', '', 'Zones'))] : []));
    who.setAttribute('role', 'group'); who.setAttribute('aria-label', 'Players'); what.setAttribute('role', 'group'); what.setAttribute('aria-label', 'Pins');
    box.append(make('h3', '', 'Players'), who, make('h3', '', 'Pins'), what);
    return box;
  }

  async open() {
    document.body.append(this.el);
    this.el.focus();
    try {
      const [{ AttributionControl, Map, Marker, setWorkerUrl, LngLatBounds }, { default: workerUrl }] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url')]);
      if (this.dead) return;
      setWorkerUrl(new URL(workerUrl, location.href).href);
      const { r } = this, box = new LngLatBounds();
      for (const p of [r.start, ...r.routes.flat(), ...this.all]) box.extend([p.lng, p.lat]);
      const map = this.map = new Map({ container: this.stage, style: MAP_STYLE, bounds: box, fitBoundsOptions: { padding: { top: 60, left: 34, right: 34, bottom: 34 } }, attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, maxZoom: 19, fadeDuration: 0 });
      map.touchZoomRotate.disableRotation();
      map.addControl(new AttributionControl({ compact: false }), 'bottom-right');
      map.on('error', (e) => console.warn('Game map:', e.error?.message ?? e));
      map.on('style.load', () => this.draw());
      map.on('click', () => this.pick(null));
      const size = () => this.stage.style.setProperty('--k', String(Math.min(1, Math.max(0.62, 0.62 + (map.getZoom() - 12) * 0.14))));
      map.on('zoom', size); size();
      const beside: Pin[] = [];
      for (const pin of this.all) {
        // Anything that happened in the same spot fans out, so every pin can be pressed.
        const same = beside.filter((o) => distanceM(o, pin) < 25).length, el = make('button', `atlas-pin${pin.photos ? ' photo' : ''}`);
        beside.push(pin);
        el.type = 'button'; el.setAttribute('aria-label', `${pin.title}${pin.at === null ? '' : `, ${longClock(pin.at)}`}`);
        const face = make('span'); face.style.background = pin.colour;
        if (pin.photos) { const img = make('img'); img.alt = ''; img.src = `data:image/jpeg;base64,${pin.photos[0].jpeg}`; face.append(img); } else face.append(icon(pin.art, 20));
        el.append(face);
        el.addEventListener('click', (e) => { e.stopPropagation(); this.pick(pin); });
        this.pins.push({ pin, el, mark: new Marker({ element: el, anchor: 'bottom', offset: [(same % 2 ? 1 : -1) * Math.ceil(same / 2) * 20, 0] }).setLngLat([pin.lng, pin.lat]).addTo(map) });
      }
      const home = make('span', 'atlas-home'); home.append(icon('flag', 18)); home.title = `Start: ${r.start.name}`;
      new Marker({ element: home }).setLngLat([r.start.lng, r.start.lat]).addTo(map);
      this.show();
    } catch (e) { console.warn('No map of the game:', e); this.stage.append(make('p', 'atlas-none', 'That needs the internet. Check your connection and try again.')); }
  }

  /** Everywhere everyone went: a line each, dotted where they were underground. */
  private draw() {
    const map = this.map!, { r } = this, features: GeoJSON.Feature[] = [];
    r.routes.forEach((route, i) => {
      let run: [number, number][] = [], under = false;
      const done = () => { if (run.length > 1) features.push({ type: 'Feature', properties: { i, ink: this.inks[i], under }, geometry: { type: 'LineString', coordinates: run } }); };
      for (const s of route) { if (!!s.gap !== under) { const last = run.at(-1); done(); run = last ? [last] : []; under = !!s.gap; } run.push([s.lng, s.lat]); }
      done();
    });
    map.addSource('routes', { type: 'geojson', data: { type: 'FeatureCollection', features } });
    map.addSource('zones', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    const over = map.getStyle().layers.find((l) => l.type === 'symbol')?.id, width = ['interpolate', ['linear'], ['zoom'], 11, 2.4, 16, 5.5] as unknown as number, round = { 'line-cap': 'round', 'line-join': 'round' } as const;
    map.addLayer({ id: 'zones', type: 'line', source: 'zones', paint: { 'line-color': '#c4161c', 'line-width': 2.5, 'line-dasharray': [2, 1.5] } }, over);
    map.addLayer({ id: 'routes-edge', type: 'line', source: 'routes', filter: ['!', ['get', 'under']], layout: round, paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 4.4, 16, 9] } }, over);
    map.addLayer({ id: 'routes-line', type: 'line', source: 'routes', filter: ['!', ['get', 'under']], layout: round, paint: { 'line-color': ['get', 'ink'], 'line-width': width } }, over);
    map.addLayer({ id: 'routes-under', type: 'line', source: 'routes', filter: ['get', 'under'], layout: { 'line-join': 'round' }, paint: { 'line-color': ['get', 'ink'], 'line-width': width, 'line-dasharray': [1.2, 1.1] } }, over);
    this.show();
  }

  /** Matches the map to the switches. */
  private show() {
    const { map, people } = this;
    for (const { pin, el } of this.pins) el.hidden = !this.kinds.has(pin.kind) || (pin.who.length > 0 && !pin.who.some((i) => people.has(i)));
    if (this.chosen && this.pins.find((p) => p.pin === this.chosen)?.el.hidden) this.pick(null);
    if (!map?.getLayer('routes-line')) return;
    const mine = ['in', ['get', 'i'], ['literal', [...people]]] as never, surface = ['all', mine, ['!', ['get', 'under']]] as never;
    map.setFilter('routes-edge', surface); map.setFilter('routes-line', surface); map.setFilter('routes-under', ['all', mine, ['get', 'under']] as never);
    (map.getSource('zones') as GeoJSONSource).setData({ type: 'FeatureCollection', features: this.zones ? this.r.zones.map((z) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: Array.from({ length: 73 }, (_, k) => { const p = travel(z, k * 5, z.r); return [p.lng, p.lat]; }) } })) : [] });
  }

  private chosen: Pin | null = null;
  /** Says what happened at a pin, with its photo if there is one. */
  private pick(pin: Pin | null) {
    this.chosen = pin;
    for (const p of this.pins) p.el.classList.toggle('on', p.pin === pin);
    this.card.hidden = !pin;
    if (!pin) return;
    const shut = make('button'); shut.type = 'button'; shut.setAttribute('aria-label', 'Close'); shut.append(icon('cross', 20)); shut.addEventListener('click', () => this.pick(null));
    const words = make('div'); words.append(...(pin.at === null ? [] : [make('time', '', longClock(pin.at))]), make('strong', '', pin.title), make('span', '', pin.words));
    const photos = (pin.photos ?? []).slice(0, 2).map((s) => { const f = make('figure'), img = make('img'); img.alt = s.caption ? `Photo: ${s.caption}` : `Photo by ${this.r.players[s.by]?.name ?? 'someone'}`; img.src = `data:image/jpeg;base64,${s.jpeg}`; f.append(img, make('figcaption', '', s.caption || this.r.players[s.by]?.name || '')); return f; });
    this.card.replaceChildren(words, shut, ...photos);
    // The card covers the bottom of the map, so the pin moves up out of its way.
    const { map } = this, high = this.stage.clientHeight, free = high - this.card.offsetHeight - 24, spot = map?.project([pin.lng, pin.lat]);
    if (map && spot && (spot.y > free - 12 || spot.y < 56 || spot.x < 30 || spot.x > this.stage.clientWidth - 30)) map.easeTo({ center: [pin.lng, pin.lat], offset: [0, Math.max(60, free * 0.62) - high / 2], duration: 400 });
  }

  close() {
    if (this.dead) return;
    this.dead = true;
    this.map?.remove();
    this.el.remove();
    this.closed();
  }
}
