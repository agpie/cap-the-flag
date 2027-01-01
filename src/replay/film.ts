/** Plays a replay: a tilted map of London with everyone moving on it. Whatever is shown depends only on the time, so it can be dragged to any point. */
import 'maplibre-gl/dist/maplibre-gl.css';
import type { GeoJSONSource, Map as Maplibre } from 'maplibre-gl';
import { CHIMES, KeepAwake, type Sounds } from '../device';
import { travel, type LatLng } from '../geo';
import { drawing, ICONS, icon, type Icon } from '../icons';
import { in3d, TILES } from '../map-style';
import { City, paint, type Lit } from './city';
import { closeCalls, cut, sideAt, type Shot } from './cut';
import type { Replay } from './types';
import { whereAt } from './route';
import { Timeline, zoneOf, type Piece } from './timeline';
import { awards, dayOf, longClock as clock, titleOf } from './words';

const make = (tag: string, cls = '', words = '') => Object.assign(document.createElement(tag), { className: cls, textContent: words });
const LOOK: Record<Shot['kind'], [colour: string, art: Icon, label: string]> = {
  start: ['#1b3fa0', 'flag', 'Go!'], caught: ['#c4161c', 'white', 'Caught'], escaped: ['#0f6b34', 'exit', 'Escaped'], survived: ['#0f6b34', 'clock', 'Survived'], flag: ['#c2410c', 'flag', 'Flag'],
  exits: ['#0f6b34', 'exit', 'Exits'], trap: ['#8a5200', 'warn', 'Trap'], curse: ['#6b2fa0', 'deadzone', 'Curse'], handicap: ['#c4161c', 'deck', 'Cursed challenge'], power: ['#00706b', 'plus', 'Power-up'],
  zone: ['#c4161c', 'zone', 'Zone'], endgame: ['#c4161c', 'zone', 'The end is near'], together: ['#00706b', 'pin', 'Rendezvous'], meet: ['#00706b', 'pin', 'Rendezvous'], racing: ['#0f6b34', 'flag', 'Race'], holding: ['#8a5200', 'swap', 'Hot potato'], race: ['#0f6b34', 'flag', 'Race'], potato: ['#8a5200', 'swap', 'Hot potato'], pass: ['#8a5200', 'swap', 'Hot potato'],
  showdown: ['#0f6b34', 'help', 'Showdown'], found: ['#0f6b34', 'tick', 'Showdown'], lost: ['#c4161c', 'help', 'Showdown'], challenge: ['#1b3fa0', 'deck', 'Challenge'], stray: ['#c4161c', 'leave', 'Off the map'],
  close: ['#ffc21a', 'capture', 'So close'], journey: ['#10162b', 'map', 'Meanwhile'],
};
/** Saying these any earlier would give them away. */
const SURPRISE: ReadonlySet<Shot['kind']> = new Set(['caught', 'escaped', 'survived', 'trap', 'lost', 'potato', 'race', 'found', 'pass', 'close', 'meet', 'curse']);
const SOUND: Partial<Record<Shot['kind'], keyof typeof CHIMES>> = { caught: 'caught', escaped: 'away', survived: 'away', flag: 'flag', trap: 'trap', curse: 'curse', exits: 'exits', endgame: 'exits', zone: 'careful', close: 'near', lost: 'failed', found: 'coins', race: 'coins' };
const TITLE_MS = 2_800;
const TINT: Partial<Record<Shot['kind'], [number, number, number]>> = { start: [0.25, 0.45, 1], challenge: [0.25, 0.45, 1], race: [0.1, 1, 0.4], meet: [0.1, 0.85, 0.75], caught: [1, 0.1, 0.06], escaped: [0.1, 1, 0.4] };

export interface FilmHost { sounds: Sounds; closed(): void }

export class Film {
  readonly el = make('section', 'film');
  private map: Maplibre | null = null;
  private city: City | null = null;
  private glow = Object.assign(make('canvas', 'film-glow') as HTMLCanvasElement, { ariaHidden: 'true', width: 96, height: 192 });
  private slow = { ms: 0, n: 0 };
  private stage = make('div', 'film-map');
  private over = Object.assign(make('canvas', 'film-over') as HTMLCanvasElement, { ariaHidden: 'true' });
  private time = make('strong', 'film-clock');
  private card = make('div', 'film-card');
  private photo = make('img', 'film-photo') as HTMLImageElement;
  private intro = make('div', 'film-intro');
  private wait = make('div', 'film-wait');
  private end = make('div', 'film-end');
  private bar = make('div', 'film-bar');
  private play_ = make('button', 'film-play') as HTMLButtonElement;
  private back = make('button', 'film-back', 'Back to the film') as HTMLButtonElement;
  private slide = Object.assign(make('input', 'film-slide') as HTMLInputElement, { type: 'range', min: '0', step: '10', value: '0' });
  private line: Timeline;
  private at = -TITLE_MS;
  private playing = false;
  /** Someone has moved the map themselves, so the camera leaves it alone. */
  private free = false;
  private quiet = false;
  private dead = false;
  private last = 0;
  private busyUntil = 0;
  private shown = '';
  private zoneSaid = '';
  private chimed = -1;
  private awake = new KeepAwake(() => {});
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private watch: ResizeObserver;

  constructor(readonly r: Replay, private host: FilmHost) {
    this.line = new Timeline(r, cut(r), { w: innerWidth, h: innerHeight }, this.calm);
    this.el.setAttribute('aria-label', 'Replay');
    this.build();
    this.watch = new ResizeObserver(() => this.resize());
    this.watch.observe(this.el);
  }

  private build() {
    const { r } = this;
    const top = make('header', 'film-top'), shut = make('button', 'film-x') as HTMLButtonElement, mute = make('button', 'film-mute') as HTMLButtonElement;
    for (const [b, label, art] of [[shut, 'Close the replay', 'cross'], [mute, 'Sound', 'earlywarning']] as const) { b.type = 'button'; b.setAttribute('aria-label', label); b.append(icon(art, 24)); }
    mute.setAttribute('aria-pressed', 'true');
    shut.addEventListener('click', () => this.close());
    mute.addEventListener('click', () => { this.quiet = !this.quiet; mute.setAttribute('aria-pressed', String(!this.quiet)); this.wake(); });
    top.append(this.time, mute, shut);

    this.card.append(make('b'), make('div'));
    this.card.lastElementChild!.append(make('small'), make('strong'), make('span'), make('em'));
    this.card.setAttribute('role', 'status');
    this.photo.alt = 'Photo of the flag';
    this.intro.append(make('small', '', dayOf(r.when)), make('h2', '', titleOf(r.when)), make('p', '', `${r.game === 'zombies' ? 'Zombies' : 'Cap the Flag'}, from ${r.start.name}. ${r.detail}`));
    this.wait.append(make('p', '', 'Getting the replay ready'), make('i'));

    for (const b of [this.play_, this.back]) b.type = 'button';
    this.play_.addEventListener('click', () => (this.playing ? this.pause() : this.play()));
    this.back.hidden = true;
    this.back.addEventListener('click', () => { this.free = false; this.back.hidden = true; });
    this.slide.max = String(this.line.ms);
    this.slide.setAttribute('aria-label', 'Place in the replay');
    this.slide.addEventListener('input', () => { this.pause(); this.end.hidden = true; this.seek(Number(this.slide.value)); });
    const track = make('div', 'film-track');
    track.append(this.slide, ...this.line.pieces.filter((p) => p.shot).map((p) => {
      const mark = make('i');
      mark.style.left = `${(this.line.keyOf(p) / this.line.ms) * 100}%`;
      mark.style.background = LOOK[p.shot!.kind]?.[0] ?? '#fff';
      return mark;
    }));
    this.bar.append(this.play_, track);
    this.buildEnd();
    this.el.append(this.stage, this.glow, this.over, top, this.photo, this.card, this.back, this.bar, this.intro, this.end, this.wait);
    this.photo.hidden = this.card.hidden = this.end.hidden = true;
    this.stage.addEventListener('pointerdown', () => this.wake());
    this.el.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.close(); if (e.key === ' ' && e.target === this.el) { e.preventDefault(); this.play_.click(); } });
    this.el.tabIndex = -1;
    this.drawPlay();
  }

  private buildEnd() {
    const { r } = this, box = make('div');
    const rows = r.players.map((p, i) => ({ p, i })).sort((a, b) => Number(!!b.p.won) - Number(!!a.p.won) || (b.p.ms ?? -1) - (a.p.ms ?? -1));
    const list = make('ol');
    for (const { p } of rows) {
      const li = make('li', p.side);
      li.append(icon(p.won ? 'flag' : p.side, 22), make('strong', '', p.name), make('span', '', [p.ms !== undefined ? clock(p.ms) : '', p.catches ? `${p.catches} ${p.catches === 1 ? 'catch' : 'catches'}` : '', `${p.km.toFixed(1)} km`].filter(Boolean).join(' · ')));
      list.append(li);
    }
    const notes = make('ul', 'film-notes');
    notes.append(...awards(r, closeCalls(r)).map((w) => make('li', '', w)));
    const again = make('button', 'main wide', 'Watch again') as HTMLButtonElement, done = make('button', 'wide', 'Close') as HTMLButtonElement;
    for (const b of [again, done]) b.type = 'button';
    again.addEventListener('click', () => { this.seek(0); this.play(); });
    done.addEventListener('click', () => this.close());
    box.append(make('small', '', `${dayOf(r.when)}, ${clock(r.ms)}`), make('h2', '', r.result), list, notes, again, done);
    this.end.append(box);
  }

  /** Loads the map, looks at every place it will need, then starts. */
  async open() {
    document.body.append(this.el);
    this.el.focus();
    this.resize();
    this.frame();
    try {
      const [{ AttributionControl, Map, setWorkerUrl }, { default: workerUrl }] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url')]);
      if (this.dead) return;
      setWorkerUrl(new URL(workerUrl, location.href).href);
      const c = this.line.cameraAt(0), look = paint(this.line.middle, this.r.when + this.r.ms / 2);
      this.el.classList.toggle('dark', look.night);
      const map = this.map = new Map({
        container: this.stage, style: in3d(look.night, look.lit, look.sky), center: [c.lng, c.lat], zoom: c.zoom, pitch: c.pitch, bearing: c.bearing,
        attributionControl: false, maxPitch: 85, fadeDuration: 0, maxTileCacheSize: 400, pixelRatio: Math.min(2, devicePixelRatio || 1),
      });
      map.addControl(new AttributionControl({ compact: false }), 'top-left');
      map.on('error', (e) => console.warn('Replay map:', e.error?.message ?? e));
      const middle = this.line.middle, where = fetch(`${TILES}/planet`).then((got) => got.json() as Promise<{ tiles: string[] }>).then((j) => j.tiles[0]);
      where.catch(() => {});
      this.city = new City(middle, this.r.when + this.r.ms / 2, async (z, x, y) => {
        const got = await fetch((await where).replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)));
        if (!got.ok) throw new Error(String(got.status));
        return got.arrayBuffer();
      });
      map.on('style.load', () => { this.addCity(); this.addZone(); });
      map.on('render', () => this.draw());
      for (const what of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'] as const) map.on(what, (e: { originalEvent?: unknown }) => { if (e.originalEvent) { this.free = true; this.back.hidden = false; } });
      await this.warmUp(map);
    } catch (e) { console.warn('No map for the replay:', e); }
    if (this.dead) return;
    this.wait.hidden = true;
    this.at = -TITLE_MS;
    this.play();
  }

  private async warmUp(map: Maplibre) {
    const until = Date.now() + 9_000, line = this.wait.querySelector('i')!;
    const idle = (ms: number) => new Promise<void>((done) => { const t = setTimeout(done, ms); map.once('idle', () => { clearTimeout(t); done(); }); });
    await idle(6_000);
    if (!map.isStyleLoaded()) return;
    const stops = this.line.pieces.map((p) => (p.shot ? this.line.keyOf(p) : p.start + p.ms / 2));
    for (const [i, at] of stops.entries()) {
      if (this.dead || Date.now() > until) return;
      const c = this.line.cameraAt(at);
      map.jumpTo({ center: [c.lng, c.lat], zoom: c.zoom, pitch: c.pitch, bearing: c.bearing });
      await Promise.race([this.city?.prepare(c, 900), new Promise((done) => setTimeout(done, 1_500))]);
      line.style.width = `${((i + 1) / stops.length) * 100}%`;
      await idle(1_200);
    }
  }

  private play() {
    if (this.at >= this.line.ms) this.at = 0;
    this.end.hidden = true;
    this.playing = true;
    this.last = performance.now();
    this.awake.start();
    this.wake();
    this.drawPlay();
  }
  private pause() { this.playing = false; this.awake.stop(); this.el.classList.remove('idle'); this.drawPlay(); }
  private seek(film: number) { this.at = film; this.chimed = film; this.step(); }
  private drawPlay() {
    this.play_.replaceChildren(this.playing ? drawing('<path d="M14 9v22M26 9v22" stroke-width="6"/>', 26) : drawing('<path d="M13 7l20 13-20 13z" fill="currentColor"/>', 26));
    this.play_.setAttribute('aria-label', this.playing ? 'Pause' : 'Play');
  }
  /** Shows the buttons for a moment. */
  private wake() { this.busyUntil = performance.now() + 2_600; this.el.classList.remove('idle'); }

  private resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight, k = Math.min(2, devicePixelRatio || 1);
    if (!w || !h) return;
    Object.assign(this.over, { width: w * k, height: h * k });
    this.line.frame({ w, h });
    this.map?.resize();
  }

  private frame = () => {
    if (this.dead) return;
    const now = performance.now();
    if (this.playing) {
      this.pace(now - this.last);
      // A phone that was busy or asleep carries on from where it was.
      this.at += Math.min(100, now - this.last);
      if (this.at >= this.line.ms) { this.at = this.line.ms; this.pause(); this.end.hidden = false; this.shown = ''; this.card.hidden = true; }
      if (now > this.busyUntil) this.el.classList.add('idle');
    }
    this.last = now;
    if (this.wait.hidden) this.step();
    requestAnimationFrame(this.frame);
  };

  private step() {
    const film = Math.max(0, this.at);
    this.stageCity(film);
    if (this.map && !this.free) {
      const c = this.line.cameraAt(film);
      this.map.jumpTo({ center: [c.lng, c.lat], zoom: c.zoom, pitch: c.pitch, bearing: c.bearing });
    }
    this.map?.triggerRepaint();
    if (!this.map) this.draw();
    this.words(film);
  }

  private stageCity(film: number) {
    const { city } = this;
    if (!city) return;
    const at = this.line.gameAt(film), x = this.line.pieceAt(film), c = this.line.cameraAt(film);
    city.time = film / 1000 + 20;
    // It rises as the title plays.
    city.grow = this.calm ? 1 : Math.min(1, Math.max(0, (this.at + TITLE_MS) / (TITLE_MS + 400)));
    city.watching = c; city.cut = x.shot ? 1 : 0;
    city.places = this.lights(film, at);
    city.wall = zoneOf(this.r, at);
  }
  /** Draws less if the phone can't keep up. */
  private pace(ms: number) {
    const { city, slow } = this;
    if (!city || ms > 400) return;
    slow.ms += ms; slow.n++;
    if (slow.n < 45) return;
    if (slow.ms / slow.n > 42) { if (city.detail > 0) city.detail--; else if (this.map!.getPixelRatio() > 1) this.map!.setPixelRatio(1); }
    slow.ms = slow.n = 0;
  }

  private words(film: number) {
    const x = this.line.pieceAt(film), { shot } = x, key = this.line.keyOf(x);
    const on = !!shot && this.at >= 0 && (!SURPRISE.has(shot.kind) || shot.key <= shot.from || film >= key - 120);
    const name = on ? `${x.start}` : '';
    this.intro.hidden = this.at >= 0;
    this.time.textContent = clock(this.line.gameAt(film));
    this.slide.value = String(film);
    this.slide.style.setProperty('--done', `${(film / this.line.ms) * 100}%`);
    if (!this.end.hidden) return;
    if (this.shown === name) return;
    this.shown = name;
    this.card.hidden = !on;
    this.photo.hidden = true;
    if (!shot || !on) return;
    const [colour, art, label] = LOOK[shot.kind] ?? LOOK.power;
    this.card.style.setProperty('--tone', colour);
    this.card.classList.toggle('light', colour === '#ffc21a');
    this.card.firstElementChild!.replaceChildren(drawing(ICONS[art], 34));
    const [small, strong, span, em] = this.card.lastElementChild!.children;
    small.textContent = label; strong.textContent = shot.title; span.textContent = shot.words; em.textContent = shot.fact;
    const jpeg = this.r.photos.find((p) => p.flag === shot.photo)?.jpeg;
    if (jpeg) { this.photo.src = `data:image/jpeg;base64,${jpeg}`; this.photo.hidden = false; }
    if (this.playing && !this.quiet && this.chimed !== x.start) {
      this.chimed = x.start;
      const tune = SOUND[shot.kind];
      if (tune) this.host.sounds.play(CHIMES[tune], []);
    }
  }

  // ---------- Drawing ----------

  /** Buildings with windows and real light, in place of the map's own plain blocks. */
  private addCity() {
    const map = this.map!, city = this.city!;
    map.addLayer(city, 'towers');
    if (city.broken) { map.removeLayer('city'); this.city = null; } else map.setLayoutProperty('towers', 'visibility', 'none');
  }
  /** What to light up right now: flags, traps, exits, and wherever this clip is about. */
  private lights(film: number, at: number): Lit[] {
    const { r } = this, x = this.line.pieceAt(film), { shot } = x, key = this.line.keyOf(x), out: Lit[] = [];
    // Swells towards the moment, then fades slowly.
    const swell = film < key ? Math.max(0, 1 - (key - film) / 1_800) * 0.7 : Math.max(0.25, 1 - (film - key) / 2_600);
    const near = (p: LatLng) => shot?.place && Math.abs(shot.place.lat - p.lat) < 1e-4 && Math.abs(shot.place.lng - p.lng) < 1e-4;
    for (const f of r.flags) { const got = f.at !== null && at >= f.at; out.push({ ...f, r: 55, colour: got ? [0.1, 0.9, 0.35] : [1, 0.42, 0.08], power: shot?.kind === 'flag' && near(f) ? swell : 0.16, flag: got ? [0.03, 0.42, 0.13] : [0.78, 0.14, 0.02], beam: shot?.kind === 'flag' && !!near(f) }); }
    for (const t of r.traps) if (t.set <= at && (t.at === null || at < t.at + 180_000)) { const sprung = t.at !== null && at >= t.at; out.push({ ...t, r: t.r, colour: sprung ? [1, 0.1, 0.06] : [1, 0.6, 0.08], power: near(t) ? Math.max(0.35, swell) : 0.3, dome: true }); }
    const opened = r.moments.find((m) => m.kind === 'exits')?.at ?? Infinity;
    if (at >= opened) for (const e of r.exits) out.push({ ...e, r: 60, colour: [0.1, 1, 0.4], power: 0.6, beam: true });
    if (shot?.place && !['flag', 'trap'].includes(shot.kind)) out.push({ ...shot.place, r: 60, colour: TINT[shot.kind] ?? [0.1, 0.75, 0.7], power: shot.kind === 'start' ? 0.5 : swell, beam: shot.kind !== 'start' });
    return out;
  }
  /** Bright things spill light, and a low sun throws rays. It's done small and blurred, so it costs very little. */
  private bloom() {
    const from = this.map?.getCanvas(), { glow } = this, c = glow.getContext('2d');
    if (!from || !c || !this.city || this.city.detail < 1) { glow.hidden = true; return; }
    const { width: w, height: h } = glow;
    glow.hidden = false;
    c.globalCompositeOperation = 'copy'; c.globalAlpha = 1; c.drawImage(from, 0, 0, w, h);
    // Multiplied by itself, so that only the brightest parts are left.
    c.globalCompositeOperation = 'multiply'; for (let i = 0; i < 3; i++) c.drawImage(glow, 0, 0);
    const sun = this.city.sunOnScreen(w, h);
    if (sun) { c.globalCompositeOperation = 'lighter'; for (let i = 1; i <= 5; i++) { const k = 1 + i * 0.16; c.globalAlpha = (0.34 * sun.strength) / i; c.drawImage(glow, sun.x - sun.x * k, sun.y - sun.y * k, w * k, h * k); } }
  }

  /** The zone is part of the map itself, so buildings stand in front of it. */
  private addZone() {
    const map = this.map!, empty = { type: 'FeatureCollection' as const, features: [] };
    map.addSource('zone', { type: 'geojson', data: empty });
    map.addSource('ring', { type: 'geojson', data: empty });
    map.addLayer({ id: 'zone', type: 'fill', source: 'zone', paint: { 'fill-color': '#c4161c', 'fill-opacity': 0.13 } }, map.getLayer('city') ? 'city' : 'towers');
    map.addLayer({ id: 'ring', type: 'line', source: 'ring', paint: { 'line-color': '#ff4a3d', 'line-width': 5 } }, map.getLayer('city') ? 'city' : undefined);
    this.zoneSaid = '';
  }
  private drawZone(at: number) {
    const source = this.map?.getSource('zone') as GeoJSONSource | undefined;
    if (!source) return;
    const z = zoneOf(this.r, at), said = z ? `${z.lat.toFixed(5)},${z.lng.toFixed(5)},${Math.round(z.r)}` : '';
    if (said === this.zoneSaid) return;
    this.zoneSaid = said;
    const ring = z ? Array.from({ length: 97 }, (_, i) => { const p = travel(z, -i * 3.75, z.r); return [p.lng, p.lat]; }) : null;
    source.setData({ type: 'FeatureCollection', features: ring ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-1, 51.1], [0.8, 51.1], [0.8, 51.9], [-1, 51.9], [-1, 51.1]], ring] } }] : [] });
    (this.map!.getSource('ring') as GeoJSONSource).setData({ type: 'FeatureCollection', features: ring ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring } }] : [] });
  }

  private draw() {
    if (this.dead) return;
    const film = Math.max(0, this.at), at = this.line.gameAt(film), x = this.line.pieceAt(film);
    this.drawZone(at);
    this.bloom();
    const k = Math.min(2, devicePixelRatio || 1), w = this.over.width / k, h = this.over.height / k;
    const c = this.over.getContext('2d')!;
    c.setTransform(k, 0, 0, k, 0, 0);
    c.clearRect(0, 0, w, h);
    const see = this.lens(w, h);
    const { r } = this, shot = x.shot;

    const mark = (p: LatLng, colour: string, art: Icon, big = 1) => {
      const s = see(p);
      if (!s || s.x < -40 || s.y < -40 || s.x > w + 40 || s.y > h + 40) return;
      c.fillStyle = colour; c.strokeStyle = '#fff'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x, s.y - 26 * big); c.stroke();
      c.beginPath(); c.roundRect(s.x - 15 * big, s.y - 50 * big, 30 * big, 30 * big, 7); c.fill(); c.stroke();
      this.picture(c, art, s.x, s.y - 35 * big, 20 * big);
    };
    const circle = (p: LatLng, metres: number, colour: string) => {
      const pts = Array.from({ length: 36 }, (_, i) => see(travel(p, i * 10, metres)));
      if (pts.some((q) => !q)) return;
      c.beginPath(); pts.forEach((q, i) => (i ? c.lineTo(q!.x, q!.y) : c.moveTo(q!.x, q!.y))); c.closePath();
      c.globalAlpha = this.city ? 0 : 0.25; c.fillStyle = colour; c.fill(); c.globalAlpha = 1; c.strokeStyle = colour; c.lineWidth = 2.5; c.stroke();
    };
    for (const t of r.traps) if (t.set <= at && (t.at === null || at < t.at + 180_000)) { circle(t, t.r, t.at !== null && at >= t.at ? '#c4161c' : '#ffc21a'); mark(t, t.at !== null && at >= t.at ? '#c4161c' : '#8a5200', 'warn', 0.85); }
    // With the real city, flags are flags.
    if (!this.city) r.flags.forEach((f) => mark(f, f.at !== null && at >= f.at ? '#0f6b34' : '#c2410c', f.at !== null && at >= f.at ? 'tick' : 'flag'));
    const opened = r.moments.find((m) => m.kind === 'exits')?.at ?? Infinity;
    if (at >= opened) r.exits.forEach((e) => mark(e, '#0f6b34', 'exit'));
    if (at < 60_000) mark(r.start, '#1b3fa0', 'flag');
    if (shot?.place && !['flag', 'start', 'trap'].includes(shot.kind)) mark(shot.place, LOOK[shot.kind]?.[0] ?? '#00706b', 'pin');

    // Trails: where everyone was over the last few seconds of film, fading out behind them.
    const people = r.players.map((p, i) => ({ p, i, now: whereAt(r.routes[i], at), side: sideAt(r, i, at), star: !shot || shot.who.includes(i) || !shot.who.length }));
    const back = this.line.gameAt(Math.max(0, film - 2_600));
    for (const { i, side, now, star } of people) {
      if (!now) continue;
      const colour = side === 'runner' ? '#ff6a1f' : '#3f6fff';
      const from = Math.min(back, at - 60_000), pts: { x: number; y: number; gap: boolean; at: number }[] = [];
      const push = (q: LatLng, gap: boolean, when: number) => { const s = see(q); if (s) pts.push({ ...s, gap, at: when }); else pts.length = 0; };
      const first = whereAt(r.routes[i], from);
      if (first) push(first, false, from);
      for (const s of r.routes[i]) if (s.at > from && s.at < at) push(s, !!s.gap, s.at);
      push(now, now.gap, at);
      c.lineCap = 'round'; c.lineJoin = 'round';
      for (let j = 1; j < pts.length; j++) {
        const a = pts[j - 1], b = pts[j], age = (b.at - from) / Math.max(1, at - from);
        c.globalAlpha = (star ? 0.95 : 0.45) * (0.15 + 0.85 * age);
        c.setLineDash(b.gap ? [2, 10] : []);
        c.strokeStyle = '#fff'; c.lineWidth = (star ? 9 : 6) * (0.4 + 0.6 * age); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
        c.strokeStyle = colour; c.lineWidth = (star ? 5.5 : 3.5) * (0.4 + 0.6 * age); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
      }
      c.setLineDash([]); c.globalAlpha = 1;
    }

    // A ring bursts out from the moment itself.
    if (shot && shot.kind !== 'start') {
      const since = film - this.line.keyOf(x), from = shot.who.length ? people[shot.who[0]]?.now : shot.place;
      const s = from && see(from);
      if (s && since >= 0 && since < 1_300) for (const late of [0, 220]) {
        const p = (since - late) / 1_000;
        if (p <= 0 || p >= 1) continue;
        c.globalAlpha = 1 - p; c.strokeStyle = LOOK[shot.kind]?.[0] ?? '#fff'; c.lineWidth = 7 * (1 - p) + 1;
        c.beginPath(); c.ellipse(s.x, s.y, 20 + 110 * p, (20 + 110 * p) * 0.6, 0, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1;
      }
    }

    // Whoever it's about goes on top.
    const names: { x: number; y: number; words: string; colour: string }[] = [], spots: { x: number; y: number }[] = [];
    for (const { p, side, now, star } of [...people].sort((a, b) => Number(a.star) - Number(b.star))) {
      const s = now && see(now);
      // Side by side rather than on top of each other, such as when someone is caught.
      if (s && star) { while (spots.some((o) => Math.hypot(o.x - s.x, o.y - s.y) < 26)) s.x += 27; spots.push({ x: s.x, y: s.y }); }
      if (!s || s.x < -30 || s.y < -30 || s.x > w + 30 || s.y > h + 30) continue;
      const size = star ? 11 : 7.5, colour = side === 'runner' ? '#c2410c' : '#1b3fa0';
      c.globalAlpha = star ? 1 : 0.8;
      c.shadowColor = '#0006'; c.shadowBlur = 8; c.shadowOffsetY = 3;
      c.fillStyle = '#fff'; c.beginPath();
      if (side === 'runner') c.roundRect(s.x - size - 3, s.y - size - 3, size * 2 + 6, size * 2 + 6, 7); else c.arc(s.x, s.y, size + 3, 0, Math.PI * 2);
      c.fill(); c.shadowColor = 'transparent';
      c.fillStyle = colour; c.beginPath();
      if (side === 'runner') c.roundRect(s.x - size, s.y - size, size * 2, size * 2, 4.5); else c.arc(s.x, s.y, size, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(s.x, s.y, size * 0.34, 0, Math.PI * 2); c.fill();
      c.globalAlpha = 1;
      if (star && (shot ? people.length <= 5 || shot.who.length > 0 : people.length <= 5)) names.push({ x: s.x, y: s.y + size + 8, words: p.name, colour });
    }
    c.font = '900 15px Overpass, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'top';
    const taken: { x: number; y: number; w: number }[] = [];
    for (const t of names.reverse()) {
      const wide = c.measureText(t.words).width + 14;
      // Push names down until they don't sit on each other.
      while (taken.some((o) => Math.abs(o.x - t.x) < (o.w + wide) / 2 && Math.abs(o.y - t.y) < 23)) t.y += 23;
      taken.push({ x: t.x, y: t.y, w: wide });
      c.fillStyle = t.colour; c.beginPath(); c.roundRect(t.x - wide / 2, t.y, wide, 21, 5); c.fill();
      c.fillStyle = '#fff'; c.fillText(t.words, t.x, t.y + 4);
    }
  }

  private art = new Map<string, HTMLImageElement>();
  private picture(c: CanvasRenderingContext2D, name: Icon, x: number, y: number, size: number) {
    let img = this.art.get(name);
    if (!img) {
      img = new Image();
      img.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 40 40" color="#fff" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`)}`;
      this.art.set(name, img);
    }
    if (img.complete) c.drawImage(img, x - size / 2, y - size / 2, size, size);
  }

  /** Where a place is on the screen, or null if it's behind the camera or nowhere near. */
  private lens(w: number, h: number): (p: LatLng) => { x: number; y: number } | null {
    const map = this.map;
    const cam = map ? { ...map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() } : this.line.cameraAt(Math.max(0, this.at));
    const mid = map ? { lat: map.getCenter().lat, lng: map.getCenter().lng } : { lat: cam.lat, lng: cam.lng };
    const metres = (78_271.517 * Math.cos((mid.lat * Math.PI) / 180)) / 2 ** cam.zoom, turn = (cam.bearing * Math.PI) / 180, tilt = (cam.pitch * Math.PI) / 180;
    const away = 1.5 * h, flat = Math.cos((mid.lat * Math.PI) / 180) * 111_195;
    return (p) => {
      const east = ((p.lng - mid.lng) * flat) / metres, north = ((p.lat - mid.lat) * 111_195) / metres;
      const side = east * Math.cos(turn) - north * Math.sin(turn), ahead = east * Math.sin(turn) + north * Math.cos(turn);
      const depth = away + ahead * Math.sin(tilt);
      if (depth < away * 0.25 || depth > away * 7) return null;
      if (map) { const s = map.project([p.lng, p.lat]); return { x: s.x, y: s.y }; }
      return { x: w / 2 + (side * away) / depth, y: h / 2 - (ahead * Math.cos(tilt) * away) / depth };
    };
  }

  /** For tests, and for pictures of a single moment. */
  show(film: number) { this.wait.hidden = true; this.pause(); this.seek(film); this.draw(); }
  get length() { return this.line.ms; }
  get pieces(): readonly Piece[] { return this.line.pieces; }

  close() {
    if (this.dead) return;
    this.dead = true;
    this.awake.stop();
    this.watch.disconnect();
    this.map?.remove();
    this.el.remove();
    this.host.closed();
  }
}
