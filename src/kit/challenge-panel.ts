/** The screen around every challenge: starting, vetoing, winning and losing. */
import L from 'leaflet';
import { addBasemap, addBlankMap } from '../basemap';
import { drawing, icon, ICONS } from '../icons';
import { duration } from '../report';
import { sure, twice } from './card-panel';
import type { Hide, LatLng, Marks, Place, Result, Screen, Sign, World } from './challenge';
import { distanceM, travel } from '../geo';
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
  /** Shows a short message. */
  say(words: string): void;
  /** Takes away the last message, once it no longer matters. */
  hush(): void;
  /** Told when the box over the map opens, so others can close. */
  opened(): void;
  /** Practice mode can pick challenges, and fake a compass. */
  practice: boolean;
}

/** The parts of the page this draws in. */
export interface Places {
  /** The box over the map: a new challenge, its rules, or how it went. */
  box: HTMLElement;
  /** Covers the map when it's hidden. */
  over: HTMLElement;
  /** Big words at the top of the map. */
  sign: HTMLElement;
  /** Number keys. */
  pad: HTMLElement;
  /** Takes the place of the cards. */
  bar: HTMLElement;
  veto: HTMLElement;
}

const number = (n: number) => n.toLocaleString('en-GB');
const clock = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** "15 min", without any seconds. */
const mins = (ms: number) => duration(ms).replace(/ 0 s$/, '');
const setText = (e: Element, words: string) => { if (e.textContent !== words) e.textContent = words; };
type Big = { band: string; kind: string; icon?: string; title: string; words: string; note?: string; facts?: (HTMLElement | string)[]; buttons: HTMLElement[] };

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
  /** What the box over the map shows while playing. */
  private box: 'new' | 'rules' | null = null;
  private boxed = '';
  /** What's been typed on the number keys, and whether they're showing. */
  private typed = '';
  private padOpen = true;
  private over: HTMLElement;

  constructor(private at: Places, private host: Host, private deck: string[]) {
    this.over = at.over;
    at.veto.append(this.make('span', 'Veto this challenge', 'unseen'), icon('veto', 34), this.make('span', 'Tap again', 'sure'));
    sure(at.veto, () => { if (this.saved?.stage === 'active') { this.host.hush(); this.leave(true, !!this.saved.live.double); this.update(this.map); } },
      () => this.host.say(`Veto? Tap again. It costs ${this.host.penalty(this.saved?.stage === 'active' && !!this.saved.live.double)}.`));
  }

  get busy() { return this.saved !== null; }
  /** True while there's one to play, so its bar takes the place of the cards. */
  get playing() { return this.saved?.stage === 'active'; }
  /** Shuts the rules, if they're open. */
  close() { if (this.box === 'rules') { this.box = null; this.drawBox(); } }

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
      this.box = 'new';
      this.host.opened();
      this.host.showChasers(got.live, true);
    }
    this.host.announce(true, false, false);
    return true;
  }

  /** Forgets everything, such as when a game ends. */
  clear() {
    if (this.saved?.stage === 'active') this.host.showChasers(this.saved.live, false);
    this.saved = null;
    this.reset();
    this.shown = this.boxed = '';
    this.box = null;
    this.at.box.replaceChildren();
    this.at.box.hidden = true;
    this.layer.remove();
    this.drawn = '';
    this.closeBlank();
  }

  /** Empties everything a challenge draws while it's being played. */
  private reset() {
    this.live = [];
    this.at.bar.replaceChildren();
    this.at.sign.replaceChildren();
    this.at.pad.replaceChildren();
    this.at.sign.hidden = this.at.pad.hidden = true;
    if (this.over.querySelector('.compass')) this.over.replaceChildren();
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
    this.box = null;
    this.host.opened();
    // Some keep the runner hidden for a little longer, and end by themselves.
    if (stage === 'lost' || !CHALLENGES.get(s.live.id)!.hiddenAfterMs) this.host.showChasers(s.live, false);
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
    const key = `${what}${this.presses}|${this.padOpen}`;
    if (key !== this.shown) {
      if (!this.shown.startsWith(what)) { this.typed = ''; this.padOpen = true; }
      this.shown = `${what}${this.presses}|${this.padOpen}`;
      this.reset();
      this.usesBlank = false;
      if (s.stage === 'active') this.drawActive(s.live);
      if (!this.usesBlank) this.closeBlank();
    }
    for (const f of this.live) f();
    this.drawBox();
    this.drawOnMap(map);
  }

  // ---------- The box over the map ----------

  private drawBox() {
    const s = this.saved;
    const key = !s ? '' : s.stage === 'offer' ? `offer|${s.cursed}` : `${s.stage}|${s.live.startedAt}|${s.stage === 'active' ? this.box : ''}`;
    if (key === this.boxed) return;
    this.boxed = key;
    const { box } = this.at;
    box.replaceChildren();
    const big = !!s && (s.stage !== 'active' || this.box === 'new');
    box.classList.toggle('centre', big);
    box.hidden = !s || (s.stage === 'active' && !this.box);
    if (!s) return;
    if (s.stage === 'offer') this.drawOffer(s.cursed);
    else if (s.stage === 'won') this.drawWon(s);
    else if (s.stage === 'lost') this.drawLost(s.live);
    else if (this.box === 'new') this.drawNew(s.live);
    else if (this.box) this.drawRules(s.live);
    box.scrollTo({ top: 0 });
  }

  private band(kind: string, tone: string, shut?: () => void) {
    const band = this.make('div', '', `band ${tone}`);
    band.append(this.make('span', kind));
    if (shut) {
      const x = this.button('', shut);
      x.setAttribute('aria-label', 'Close');
      x.append(icon('cross', 18));
      band.append(x);
    }
    this.at.box.append(band);
  }
  /** A big card in the middle, for anything that needs answering. */
  private drawBig(b: Big) {
    this.band(b.kind, b.band);
    const body = this.make('div', '', 'card big');
    body.append(drawing(b.icon ?? ICONS.deck, 96), this.make('strong', b.title));
    if (b.words) body.append(this.make('p', b.words));
    if (b.facts) { const f = this.make('div', '', 'facts'); f.append(...b.facts); body.append(f); }
    const row = this.make('div', '', 'card-row');
    row.append(...b.buttons);
    body.append(row);
    if (b.note) body.append(this.make('p', b.note, 'small'));
    const pad = this.make('div', '', 'pop-body');
    pad.append(body);
    this.at.box.append(pad);
  }
  private coins(n: number, before = '', after = '') {
    const e = this.make('span', `${before}${number(n)}`, 'worth');
    e.append(this.make('i', '', 'coin'), this.make('span', ' coins', 'unseen'), after);
    return e;
  }
  private worth(live: Live) {
    const file = CHALLENGES.get(live.id)!;
    const n = (file.reward === undefined ? file.upTo ?? 0 : live.reward) * (live.double ? 2 : 1);
    return this.coins(n, file.reward === undefined ? 'Up to ' : '', live.double ? ' (doubled)' : '');
  }
  private vetoButton(doubled: boolean) {
    return twice('Veto', 'Tap again', () => { this.leave(true, doubled); this.update(this.map); });
  }
  private cost(doubled: boolean) { return `Vetoing costs ${this.host.penalty(doubled)}.`; }

  private drawOffer(id: string) {
    const { file } = CARDS.get(id)!;
    const pay = file.runner?.coins ?? 0;
    this.drawBig({
      band: 'cursed', kind: 'Cursed challenge', icon: file.icon, title: file.title, words: `Take the coins now, in return for this. ${file.effect}`,
      facts: [...(file.lastsMs ? [mins(file.lastsMs)] : []), this.coins(pay)],
      buttons: [this.button('Accept', () => { this.host.accept(id); this.leave(false); this.update(this.map); }, 'main'), this.vetoButton(false)],
      note: this.cost(false),
    });
  }

  private drawNew(live: Live) {
    const file = CHALLENGES.get(live.id)!;
    this.drawBig({
      band: 'plain', kind: 'Challenge', icon: file.icon, title: file.title, words: file.rules,
      facts: [...(file.limitMs ? [mins(file.limitMs)] : []), this.worth(live)],
      buttons: [this.button('Got it', () => { this.box = null; this.drawBox(); }, 'main'), this.vetoButton(!!live.double)],
      note: this.cost(!!live.double),
    });
  }

  private drawRules(live: Live) {
    const file = CHALLENGES.get(live.id)!;
    this.band(file.limitMs ? `Challenge, ${mins(file.limitMs)}` : 'Challenge', 'plain', () => this.close());
    const body = this.make('div', '', 'pop-body');
    body.append(this.make('strong', file.title), this.make('p', file.rules), this.make('p', this.cost(!!live.double), 'small'));
    this.at.box.append(body);
  }

  private drawWon({ live }: Playing) {
    const file = CHALLENGES.get(live.id)!;
    this.drawBig({
      band: 'power-up', kind: 'Challenge complete', icon: file.icon, title: 'You did it!', words: file.story?.(runOf(live, this.host.world), true) ?? '',
      facts: [this.coins(live.reward, '+')],
      buttons: [this.button('Take the coins', () => { this.host.earn(file.title, live.reward); this.leave(false); this.update(this.map); }, 'main')],
    });
    this.at.box.querySelector('.facts')!.classList.add('prize');
  }

  private drawLost(live: Live) {
    const file = CHALLENGES.get(live.id)!;
    const story = file.story?.(runOf(live, this.host.world), false);
    this.drawBig({
      band: 'cursed', kind: 'Challenge failed', icon: file.icon, title: 'Not this time', words: `${story || 'You ran out of time.'} You have ${this.host.penalty(!!live.double)}.`,
      buttons: [this.button('OK', () => { this.set(null); this.update(this.map); }, 'main')],
    });
  }

  // ---------- The bar ----------

  private action!: HTMLElement;
  private time: () => { left: number; of: number } | null = () => null;

  private drawActive(live: Live) {
    const file = CHALLENGES.get(live.id)!;
    const top = this.button('', () => {
      this.box = this.box ? null : 'rules';
      if (this.box) this.host.opened();
      this.drawBox();
    }, 'quest-top');
    const worth = this.worth(live);
    top.append(this.make('span', file.title), worth, this.make('span', ', show the rules', 'unseen'));
    const row = this.make('div', '', 'quest-row'), time = this.make('strong', '', 'quest-time'), line = this.make('i', '', 'quest-left');
    this.action = this.make('span', '', 'quest-act');
    row.append(this.action, time);
    this.at.bar.append(top, row, line);

    this.time = () => (file.limitMs === undefined ? null : { left: file.limitMs - (this.host.world().now - live.startedAt), of: file.limitMs });
    file.screen(this.screen(), runOf(live, this.host.world));
    this.live.push(() => {
      const t = this.hidden().has('clock') ? null : this.time();
      setText(time, t ? clock(t.left) : '');
      time.classList.toggle('last', !!t && t.left < 60_000);
      line.style.width = t ? `${Math.min(100, Math.max(0, (t.left / t.of) * 100))}%` : '0';
    });
  }

  // ---------- Pieces that challenge files can use ----------

  private make(tag: string, words = '', cls = '') {
    const e = document.createElement(tag);
    e.textContent = words;
    e.className = cls;
    return e;
  }
  private button(label: string, press: () => void, cls = '') {
    const b = this.make('button', label, cls) as HTMLButtonElement;
    b.type = 'button';
    b.addEventListener('click', press);
    return b;
  }

  private screen(): Screen {
    /** Runs a press, then shows its message or builds the screen again. */
    const run = (act: () => Result) => {
      const result = act();
      if (result && typeof result === 'object' && 'say' in result) return this.host.say(result.say);
      this.presses++;
      this.typed = '';
      this.after(result);
      if (this.saved) this.host.save(this.saved, this.deck);
      // Straight away, so a quick second tap can't land on the old screen.
      this.update(this.map);
    };
    const act = (label: string, press: () => void) => {
      const b = this.button(label, press, 'main');
      this.action.replaceChildren(b);
      return b;
    };
    /** Number keys over the map. `read` turns the keys pressed into what's shown, and `value` into what's sent. */
    const pad = (ask: string, unit: string, label: string, most: number, read: (keys: string) => string, submit: (keys: string) => Result) => {
      if (!this.padOpen) return void act('Answer', () => { this.padOpen = true; this.update(this.map); });
      const { pad: el } = this.at;
      el.hidden = false;
      const shown = this.make('strong'), box = this.make('div', '', 'pad-answer'), keys = this.make('div', '', 'pad-keys');
      box.setAttribute('role', 'status');
      box.append(shown, this.make('span', unit));
      const go = act(label, () => { if (this.typed) run(() => submit(this.typed)); }) as HTMLButtonElement;
      const draw = () => { shown.textContent = read(this.typed); shown.classList.toggle('none', !this.typed); go.disabled = !this.typed; };
      const press = (k: string) => { this.typed = (this.typed + k).replace(/^0+/, '').slice(0, most); draw(); };
      for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0']) keys.append(this.button(k, () => press(k)));
      const back = this.button('', () => { this.typed = this.typed.slice(0, -1); draw(); });
      back.setAttribute('aria-label', 'Delete');
      back.append(icon('back', 30));
      keys.append(back);
      const line = this.make('div', '', 'pad-ask');
      const see = this.button('Map', () => { this.padOpen = false; this.update(this.map); });
      line.append(this.make('strong', ask), see);
      el.append(line, box, keys);
      draw();
    };

    return {
      status: (words) => {
        const e = this.make('strong');
        this.action.replaceChildren(e);
        this.live.push(() => setText(e, typeof words === 'string' ? words : words()));
      },
      sign: (sign) => {
        const el = this.at.sign;
        const over = this.make('span'), words = this.make('strong'), side = this.make('b'), box = this.make('div');
        box.append(over, words);
        el.replaceChildren(box, side);
        this.live.push(() => {
          const now: Sign | null = typeof sign === 'function' ? sign() : sign;
          el.hidden = !now;
          if (!now) return;
          setText(over, now.over ?? ''); setText(words, now.words); setText(side, now.side ?? '');
          el.classList.toggle('bad', !!now.bad);
          // Whatever is underneath starts below it, however many lines it takes.
          el.parentElement!.style.setProperty('--shout', `${el.offsetHeight}px`);
        });
      },
      button: ({ label, press }) => void act(label, () => run(press)),
      time: (left) => { this.time = left; },
      metres: ({ ask, label, submit }) => pad(ask, 'metres', label, 5, (k) => number(Number(k)), (k) => submit(Number(k))),
      duration: ({ ask, label, submit }) => {
        const split = (k: string) => { const all = k.padStart(3, '0'); return [Number(all.slice(0, -2)), Number(all.slice(-2))]; };
        pad(ask, 'minutes', label, 4, (k) => { const [m, sec] = split(k); return `${m}:${String(sec).padStart(2, '0')}`; },
          (k) => { const [m, sec] = split(k); return submit((m * 60 + sec) * 1000); });
      },
      compass: () => {
        const box = this.make('div', '', 'compass');
        const marks = Array.from({ length: 12 }, (_, k) => `<path d="M100 ${k % 3 ? '14V22' : '10V28'}" stroke-width="${k % 3 ? 2.5 : 5}" transform="rotate(${k * 30} 100 100)"/>`).join('');
        const names = ['N', 'E', 'S', 'W'].map((n, k) => `<text class="${n}" x="100" y="50" transform="rotate(${k * 90} 100 100)">${n}</text>`).join('');
        const dial = drawing(`<circle cx="100" cy="100" r="96"/><g>${marks}${names}</g><path class="point" d="M100 64l20 54-20-11-20 11z"/>`, 290, '0 0 200 200');
        const words = this.make('strong');
        box.append(dial, words);
        let read = this.host.heading;
        if (this.host.practice && read() === null) {
          const fake = this.make('input') as HTMLInputElement;
          Object.assign(fake, { type: 'range', min: '0', max: '359', value: '0' });
          fake.setAttribute('aria-label', 'Pretend compass');
          box.append(fake);
          read = () => Number(fake.value);
          fake.addEventListener('input', () => turn());
        }
        const turn = () => {
          const h = read();
          dial.querySelector('g')!.setAttribute('transform', `rotate(${-(h ?? 0)} 100 100)`);
          setText(words, h === null ? '' : `You're facing ${Math.round(h) % 360}°`);
        };
        delete this.over.dataset.shown;
        this.over.replaceChildren(box);
        this.live.push(turn);
      },
      pickOnMap: ({ blank = false, label, marked, pick }) => {
        const map = this.openBlank(marked, blank);
        let pin: L.Marker | null = null;
        const place = act('Tap the map', () => { if (pin) { const { lat, lng } = pin.getLatLng(); run(() => pick({ lat, lng })); } }) as HTMLButtonElement;
        place.disabled = true;
        map.off('click').on('click', (e) => {
          pin ??= L.marker(e.latlng, { interactive: false, icon: L.divIcon({ html: drawing('<path d="M20 2v12M20 26v12M2 20h12M26 20h12"/><circle cx="20" cy="20" r="11"/>', 52), className: 'aim', iconSize: [52, 52], iconAnchor: [26, 26] }) }).addTo(this.guesses);
          pin.setLatLng(e.latlng);
          place.disabled = false;
          place.textContent = label;
        });
      },
    };
  }

  // ---------- Maps ----------

  private openBlank(marked: (LatLng & { words?: string })[], nameless: boolean): L.Map {
    this.usesBlank = true;
    this.over.hidden = false;
    if (!this.blank) {
      const box = this.make('div', '', 'blank-map');
      delete this.over.dataset.shown;
      this.over.replaceChildren(box);
      const map = this.blank = L.map(box, { maxZoom: 17, minZoom: 11 }).setView([51.5105, -0.125], 12);
      if (nameless) addBlankMap(map); else void addBasemap(map);
      this.guesses.addTo(map);
      setTimeout(() => { if (this.blank === map) { map.invalidateSize(); this.host.limit(map); } }, 60);
    }
    this.guesses.clearLayers();
    marked.forEach((m, i) => {
      const el = this.make('div', '', 'pin guess');
      el.append(this.make('b', String(i + 1)), ...(m.words ? [this.make('span', m.words)] : []));
      L.marker(m, { icon: L.divIcon({ html: el, className: '', iconSize: [120, 44], iconAnchor: [60, 18] }), interactive: false, keyboard: false }).addTo(this.guesses);
    });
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
    const lines: LatLng[] = [];
    let reach = 0;
    const me = this.host.world().at;
    if (s?.stage === 'active') {
      const marks: Marks = {
        place: (place, radiusM = 0) => { places.push({ place, radiusM }); },
        circle: (centre, radiusM) => { circles.push({ centre, radiusM }); },
        around: (radiusM) => { reach = radiusM; },
        lineTo: ({ lat, lng }) => { lines.push({ lat, lng }); },
        view: (centre, radiusM) => { views.push({ centre, radiusM }); },
      };
      CHALLENGES.get(s.live.id)!.map?.(marks, runOf(s.live, this.host.world));
    }
    const key = JSON.stringify([places, circles, views, ...(me && (reach || lines.length) ? [reach, lines, me.lat.toFixed(5), me.lng.toFixed(5)] : [])]);
    if (key === this.drawn) return;
    this.drawn = key;
    this.layer.clearLayers().addTo(map);
    const ring = (at: LatLng, radius: number) =>
      L.circle(at, { radius, color: '#10162b', weight: 2.5, dashArray: '7 6', fillOpacity: 0.12, interactive: false }).addTo(this.layer);
    if (me && reach) L.circle(me, { radius: reach, color: '#c2410c', weight: 2.5, dashArray: '6 6', fillOpacity: 0.12, interactive: false }).addTo(this.layer);
    if (me) for (const to of lines) L.polyline([me, to], { color: '#10162b', weight: 3, dashArray: '3 9', interactive: false }).addTo(this.layer);
    for (const { place, radiusM } of places) {
      const el = this.make('div', '', 'pin goal');
      el.append(document.createElement('b'), this.make('span', me && lines.some((l) => l.lat === place.lat && l.lng === place.lng) ? `${Math.round(distanceM(me, place) / 10) * 10} m` : place.name));
      L.marker(place, { icon: L.divIcon({ html: el, className: '', iconSize: [120, 44], iconAnchor: [60, 18] }), interactive: false, keyboard: false }).addTo(this.layer);
      if (radiusM) ring(place, radiusM);
    }
    for (const c of circles) ring(c.centre, c.radiusM);

    // Frame the challenge once, when it starts.
    if (!s || s.stage === 'offer' || this.framed === s.live.startedAt || !(places.length + circles.length + views.length)) return;
    this.framed = s.live.startedAt;
    const points = [...places.map((p) => p.place), ...views.flatMap((v) => [0, 90, 180, 270].map((way) => travel(v.centre, way, v.radiusM))), ...(me && !this.hidden().has('me') ? [me] : [])];
    if (points.length) map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])), { paddingTopLeft: [90, 40 + (this.at.sign.hidden ? 0 : this.at.sign.offsetHeight + 12)], paddingBottomRight: [90, 100], maxZoom: 17 });
  }
}
