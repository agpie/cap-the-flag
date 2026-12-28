/** The screen around every challenge: starting, vetoing, winning and losing. */
import L from 'leaflet';
import { addBasemap, addBlankMap } from '../basemap';
import { duration } from '../report';
import type { Hide, LatLng, Marks, Place, Result, Screen, World } from './challenge';
import { travel } from '../geo';
import { CARDS } from './card-engine';
import { CHALLENGES, CURSED, draw, runOf, settle, start, tick, type Live } from './challenge-engine';

/** A challenge being played or just finished, or a handicap on offer. */
export type Saved = { game: string } & ({ stage: 'active' | 'won' | 'lost'; live: Live } | { stage: 'offer'; cursed: string });
type Playing = Extract<Saved, { live: Live }>;

export interface Host {
  world(): World;
  heading(): number | null;
  /** Stops a map being dragged or zoomed away from the play zone. */
  limit(map: L.Map): void;
  save(saved: Saved | null, deck: string[]): void;
  /** Tells the other runner's phone, and starts a penalty if there is one. */
  announce(busy: boolean, penalty: boolean, doubled: boolean): void;
  /** How long a penalty would be, in words. */
  penalty(doubled: boolean): string;
  /** Handicaps not yet used in this game. */
  offers(): string[];
  accept(cursed: string): void;
  /** The Double up card waiting to be used, if any, and what to do once it has been. */
  double(): string | undefined;
  doubled(key: string): void;
  /** Starts or ends whatever the chasers see during this challenge. */
  showChasers(live: Live, on: boolean): void;
  earn(label: string, coins: number): void;
  sound(good: boolean): void;
  /** Practice mode can pick challenges, and fake a compass. */
  practice: boolean;
}

const coins = (n: number) => `${n.toLocaleString('en-GB')} coins`;

export class ChallengePanel {
  private saved: Saved | null = null;
  private shown = '';
  /** Goes up after every button press, so the screen is built again. */
  private presses = 0;
  private live: (() => void)[] = [];
  private layer = L.layerGroup();
  private drawn = '';
  private framed = 0;
  private blank: L.Map | null = null;
  private guesses = L.layerGroup();
  private usesBlank = false;
  private map: L.Map | null = null;

  constructor(private el: HTMLElement, private over: HTMLElement, private host: Host, private deck: string[]) {}

  get busy() { return this.saved !== null; }

  /** Picks up a challenge after a reload, unless its file has gone since. */
  restore(saved: Saved | null, game: string) {
    if (this.saved || saved?.game !== game) return;
    if (saved.stage === 'offer' ? CARDS.has(saved.cursed) : saved.live && CHALLENGES.has(saved.live.id)) this.saved = saved;
  }

  /** What the player mustn't see right now. */
  hidden(): Set<Hide> {
    const s = this.saved;
    if (s?.stage !== 'active') return new Set();
    const { hides } = CHALLENGES.get(s.live.id)!;
    const out = new Set(typeof hides === 'function' ? hides(runOf(s.live, this.host.world)) : hides);
    if (this.blank) out.add('map');
    return out;
  }

  /** Starts a random challenge straight away, or a chosen one in practice. */
  request(game: string, id?: string): boolean {
    const world = this.host.world();
    const offers = this.host.offers();
    const cursed = id?.startsWith(CURSED) ? id.slice(CURSED.length) : null;
    const live = id && !cursed ? start(id, world) : null;
    const got = !id ? draw(this.deck, world, offers)
      : cursed ? (offers.includes(cursed) ? { live, cursed, deck: this.deck } : null)
      : live && { live, cursed: null, deck: this.deck };
    if (!got) return false;
    this.deck = got.deck;
    if (got.cursed) this.set({ game, stage: 'offer', cursed: got.cursed });
    else if (got.live) {
      got.live.double = this.host.double();
      if (got.live.double) this.host.doubled(got.live.double);
      this.set({ game, stage: 'active', live: got.live });
      this.host.showChasers(got.live, true);
    }
    this.host.announce(true, false, false);
    return true;
  }

  /** Forgets everything, such as when a game ends. */
  clear() {
    if (this.saved?.stage === 'active') this.host.showChasers(this.saved.live, false);
    this.saved = null;
    this.shown = '';
    this.live = [];
    this.el.replaceChildren();
    this.layer.remove();
    this.drawn = '';
    this.closeBlank();
  }

  private set(saved: Saved | null) {
    this.saved = saved;
    this.host.save(saved, this.deck);
  }

  /** Handles whatever a button or a tick gave back. */
  private after(result: Result) {
    const s = this.saved;
    if (s?.stage !== 'active' || !result || (typeof result === 'object' && 'say' in result)) return;
    const stage = settle(s.live, result);
    this.host.sound(stage === 'won');
    this.set({ ...s, stage });
    this.host.showChasers(s.live, false);
    if (stage === 'lost') this.host.announce(false, true, !!s.live.double);
  }

  private leave(penalty: boolean, doubled = false) {
    if (this.saved?.stage === 'active') this.host.showChasers(this.saved.live, false);
    this.set(null);
    this.host.announce(false, penalty, doubled);
  }

  /** Runs every second, and after every tap. */
  update(map: L.Map | null) {
    this.map = map;
    if (this.saved?.stage === 'active') {
      this.after(tick(this.saved.live, this.host.world()));
      this.host.save(this.saved, this.deck);
    }
    const s = this.saved;
    if (!s) { if (this.shown) this.clear(); return; }
    const what = s.stage === 'offer' ? `offer|${s.cursed}|` : `${s.stage}|${s.live.id}|${s.live.startedAt}|`;
    const key = what + this.presses;
    if (key !== this.shown) {
      const fresh = !this.shown.startsWith(what);
      this.shown = key;
      this.live = [];
      this.usesBlank = false;
      this.el.replaceChildren();
      if (s.stage === 'offer') this.drawOffer(s.cursed);
      else if (s.stage === 'active') this.drawActive(s.live, fresh);
      else if (s.stage === 'won') this.drawWon(s);
      else this.drawLost(s.live);
      if (!this.usesBlank) this.closeBlank();
      this.el.scrollTo({ top: 0 });
    }
    for (const f of this.live) f();
    this.drawOnMap(map);
  }

  // ---------- The three screens ----------

  /** A veto takes two taps, because it costs time. */
  private vetoButton(doubled: boolean, note: string) {
    let sure = 0;
    const veto = this.button('Veto', () => {
      if (Date.now() - sure < 4_000) return this.leave(true, doubled);
      sure = Date.now();
      veto.textContent = 'Tap again to veto';
      setTimeout(() => { veto.textContent = 'Veto'; }, 4_000);
    }, 'wide');
    this.el.append(veto);
    this.add('p', `${note} It costs ${this.host.penalty(doubled)}, the same as failing.`, 'small');
  }

  private drawOffer(id: string) {
    const { file } = CARDS.get(id)!;
    this.add('h2', `Cursed! ${file.title}`);
    this.add('p', `Take ${coins(file.runner?.coins ?? 0)} now, in return for this:`);
    this.add('p', file.effect, 'curse-effect');
    this.el.append(this.button(`Accept for ${coins(file.runner?.coins ?? 0)}`, () => {
      this.host.accept(id);
      this.leave(false);
    }, 'main wide'));
    this.vetoButton(false, 'You can veto it instead.');
  }

  private drawActive(live: Live, fresh: boolean) {
    const file = CHALLENGES.get(live.id)!;
    this.add('h2', file.title);
    const worth = file.reward === undefined ? `Up to ${coins((file.upTo ?? 0) * (live.double ? 2 : 1))}` : coins(live.reward * (live.double ? 2 : 1));
    this.words('p', () => {
      const left = file.limitMs === undefined || this.hidden().has('clock') ? '' : `${duration(Math.max(0, file.limitMs - (this.host.world().now - live.startedAt)))} left, `;
      return left + worth + (live.double ? ' (doubled)' : '');
    }, 'worth');
    // The rules are open at first, then fold away to leave room.
    const rules = this.add('details', '', 'rules') as HTMLDetailsElement;
    rules.open = fresh;
    rules.append(this.make('summary', 'How it works'), this.make('p', file.rules));

    file.screen(this.screen(), runOf(live, this.host.world));

    this.vetoButton(!!live.double, 'You can veto at any time.');
  }

  private drawWon({ live }: Playing) {
    const file = CHALLENGES.get(live.id)!;
    this.add('h2', 'You did it!');
    this.add('p', file.story?.(runOf(live, this.host.world), true) ?? '');
    this.el.append(this.button(`Take ${coins(live.reward)}`, () => {
      this.host.earn(file.title, live.reward);
      this.leave(false);
    }, 'main wide'));
  }

  private drawLost(live: Live) {
    const story = CHALLENGES.get(live.id)!.story?.(runOf(live, this.host.world), false);
    this.add('h2', 'Not this time');
    this.add('p', story || 'You ran out of time.');
    this.add('p', `The penalty is ${this.host.penalty(!!live.double)}.`);
    this.el.append(this.button('OK', () => this.set(null), 'main wide'));
  }

  // ---------- Pieces that challenge files can use ----------

  private make(tag: string, words = '', cls = '') {
    const e = document.createElement(tag);
    e.textContent = words;
    e.className = cls;
    return e;
  }
  private add(tag: string, words = '', cls = '') {
    const e = this.make(tag, words, cls);
    this.el.append(e);
    return e;
  }
  private words(tag: string, words: string | (() => string), cls = '') {
    if (typeof words === 'string') return this.add(tag, words, cls);
    const e = this.add(tag, words(), cls);
    this.live.push(() => { const now = words(); if (e.textContent !== now) e.textContent = now; });
    return e;
  }
  private button(label: string, press: () => void, cls = '') {
    const b = this.make('button', label, cls) as HTMLButtonElement;
    b.type = 'button';
    b.addEventListener('click', press);
    return b;
  }

  private screen(): Screen {
    const note = this.make('p', '', 'note');
    /** Runs a press, then shows its message or builds the screen again. */
    const run = (act: () => Result) => {
      const result = act();
      if (result && typeof result === 'object' && 'say' in result) { note.textContent = result.say; return; }
      this.presses++;
      this.after(result);
      if (this.saved) this.host.save(this.saved, this.deck);
      // Straight away, so a quick second tap can't land on the old screen.
      this.update(this.map);
    };
    const row = (...items: HTMLElement[]) => {
      const r = this.make('div', '', 'row actions');
      r.append(...items);
      this.el.append(note, r);
      return r;
    };
    const input = (label: string, numeric: boolean, value = '') => {
      const i = this.make('input') as HTMLInputElement;
      i.autocomplete = 'off';
      i.value = value;
      if (numeric) i.inputMode = 'numeric';
      i.setAttribute('aria-label', label);
      return i;
    };

    return {
      text: (words) => void this.words('p', words),
      big: (words) => void this.words('p', words, 'big'),
      buttons: (...buttons) => void row(...buttons.map((b) => this.button(b.label, () => run(b.press), 'main'))),
      answer: ({ numeric = false, submit, locked }) => {
        const form = this.make('form', '', 'answer') as HTMLFormElement;
        const box = input('Your answer', numeric);
        const go = this.make('button', 'Answer', 'main') as HTMLButtonElement;
        form.append(box, go);
        form.addEventListener('submit', (e) => { e.preventDefault(); if (box.value.trim()) run(() => submit(box.value)); });
        this.el.append(form, note);
        if (locked) this.live.push(() => { box.disabled = go.disabled = locked(); });
        if (!this.host.practice) setTimeout(() => box.focus(), 50);
      },
      duration: ({ label, submit }) => {
        const [m, s] = [input('Minutes', true), input('Seconds', true, '0')];
        const time = this.add('div', '', 'row actions guess');
        time.append(m, this.make('span', 'min'), s, this.make('span', 'sec'));
        row(this.button(label, () => run(() => submit((Number(m.value) * 60 + Number(s.value)) * 1000)), 'main'));
      },
      compass: () => {
        const dial = this.add('div', '', 'needle');
        dial.append(document.createElement('i'));
        let read = this.host.heading;
        if (this.host.practice && read() === null) {
          const fake = this.add('input') as HTMLInputElement;
          Object.assign(fake, { type: 'range', min: '0', max: '359' });
          fake.setAttribute('aria-label', 'Pretend compass');
          read = () => Number(fake.value);
        }
        this.live.push(() => { dial.style.transform = `rotate(${-(read() ?? 0)}deg)`; });
        return read;
      },
      pickOnMap: ({ blank = false, label, marked, pick }) => {
        const map = this.openBlank(marked, blank);
        let pin: L.Marker | null = null;
        const place = this.button('Tap the map first', () => { if (pin) { const { lat, lng } = pin.getLatLng(); run(() => pick({ lat, lng })); } }, 'main');
        place.disabled = true;
        map.off('click').on('click', (e) => {
          pin ??= L.marker(e.latlng, { icon: L.divIcon({ html: '<div class="pin runner"><b></b></div>', className: '', iconSize: [22, 22], iconAnchor: [11, 11] }) }).addTo(this.guesses);
          pin.setLatLng(e.latlng);
          place.disabled = false;
          place.textContent = label;
        });
        row(place);
      },
    };
  }

  // ---------- Maps ----------

  private openBlank(marked: LatLng[], nameless: boolean): L.Map {
    this.usesBlank = true;
    this.over.hidden = false;
    if (!this.blank) {
      const box = this.make('div', '', 'blank-map');
      this.over.replaceChildren(box);
      const map = this.blank = L.map(box, { maxZoom: 17, minZoom: 11 }).setView([51.5105, -0.125], 12);
      if (nameless) addBlankMap(map); else void addBasemap(map);
      this.guesses.addTo(map);
      setTimeout(() => { if (this.blank === map) { map.invalidateSize(); this.host.limit(map); } }, 60);
    }
    this.guesses.clearLayers();
    for (const m of marked) L.circleMarker(m, { radius: 5, color: '#fff', weight: 2, fillColor: '#55607a', fillOpacity: 1, interactive: false }).addTo(this.guesses);
    return this.blank;
  }
  private closeBlank() {
    if (!this.blank) return;
    this.guesses.remove();
    this.blank.remove();
    this.blank = null;
    this.over.replaceChildren();
    this.over.hidden = true;
  }

  private drawOnMap(map: L.Map | null) {
    if (!map) return;
    const s = this.saved;
    const places: { place: Place; radiusM: number }[] = [];
    const circles: { centre: LatLng; radiusM: number }[] = [];
    const views: { centre: LatLng; radiusM: number }[] = [];
    if (s?.stage === 'active') {
      const marks: Marks = {
        place: (place, radiusM = 0) => { places.push({ place, radiusM }); },
        circle: (centre, radiusM) => { circles.push({ centre, radiusM }); },
        view: (centre, radiusM) => { views.push({ centre, radiusM }); },
      };
      CHALLENGES.get(s.live.id)!.map?.(marks, runOf(s.live, this.host.world));
    }
    const key = JSON.stringify([places, circles, views]);
    if (key === this.drawn) return;
    this.drawn = key;
    this.layer.clearLayers().addTo(map);
    const ring = (at: LatLng, radius: number) =>
      L.circle(at, { radius, color: '#10162b', weight: 2.5, dashArray: '7 6', fillOpacity: 0.12, interactive: false }).addTo(this.layer);
    for (const { place, radiusM } of places) {
      const el = this.make('div', '', 'pin goal');
      el.append(document.createElement('b'), this.make('span', place.name));
      L.marker(place, { icon: L.divIcon({ html: el, className: '', iconSize: [120, 44], iconAnchor: [60, 11] }), interactive: false, keyboard: false }).addTo(this.layer);
      if (radiusM) ring(place, radiusM);
    }
    for (const c of circles) ring(c.centre, c.radiusM);

    // Frame the challenge once, when it starts.
    if (!s || s.stage === 'offer' || this.framed === s.live.startedAt || !(places.length + circles.length + views.length)) return;
    this.framed = s.live.startedAt;
    const me = this.host.world().at;
    const points = [...places.map((p) => p.place), ...views.flatMap((v) => [0, 90, 180, 270].map((way) => travel(v.centre, way, v.radiusM))), ...(me && !this.hidden().has('me') ? [me] : [])];
    if (points.length) map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])), { paddingTopLeft: [60, 40], paddingBottomRight: [60, 70], maxZoom: 17 });
  }
}
