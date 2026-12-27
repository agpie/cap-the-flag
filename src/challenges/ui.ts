/** Screens for challenges. The rules are in logic.ts. */
import L from 'leaflet';
import { addBlankMap } from '../basemap';
import { bearingDeg, distanceM } from '../geo';
import { duration } from '../report';
import { CHALLENGES as C, RULES } from '../settings';
import {
  answerHigher, answerPuzzle, arrived, bank, blankMapErrors, callIt, canDouble, circleAt, claimMidpoint, create, draw, finishLoop, KINDS,
  limitOf, placeLandmark, pointAt, tick, type Challenge, type Kind, type Of, type Outcome, type World,
} from './logic';
import { TOPICS } from './facts';

export interface Saved { game: string; stage: 'offer' | 'active' | 'won' | 'lost'; c: Challenge; deck: Kind[] }

export interface Host {
  world(): World;
  heading(): number | null;
  save(s: Saved | null, deck: Kind[]): void;
  /** Tells the other runner's phone, and starts a penalty if there is one. */
  announce(busy: boolean, penalty: boolean): void;
  earn(label: string, coins: number): void;
  sound(good: boolean): void;
  /** Practice mode can pick challenges, and fake a compass. */
  practice: boolean;
}

const TITLE: Record<Kind, string> = {
  blankMap: 'Blank map', bearing: 'True bearing', callShot: 'Call your shot', warmer: 'Warmer, colder', loop: 'Perfect loop',
  mines: 'Minefield', circle: 'Shrinking circle', midpoint: 'Midpoint', zone: 'Hold the zone', higher: 'Higher or lower',
};

function blurb(c: Challenge): string {
  const mins = (ms: number) => Math.round(ms / 60_000);
  switch (c.kind) {
    case 'blankMap': return `Place ${C.blankMap.landmarks} landmarks on a map with no names. Your average miss must be under ${c.hard ? C.blankMap.hardAverageM : C.blankMap.averageM} m. You have ${mins(C.blankMap.limitMs)} minutes.`;
    case 'bearing': return `Point your phone at ${C.bearing.landmarks} landmarks you can't see. Your average miss must be under ${c.hard ? C.bearing.hardAverageDeg : C.bearing.averageDeg}°. You have ${mins(C.bearing.limitMs)} minutes.`;
    case 'callShot': return `Predict how long it will take you to walk somewhere, then arrive within ${(c.hard ? C.callShot.hardWithinMs : C.callShot.withinMs) / 1000} seconds of your guess. No looking at a clock.`;
    case 'warmer': return `Find a hidden spot a few streets away. All you'll see is how far it is${c.hard ? `, and only every ${C.warmer.hardEveryMs / 1000} seconds` : ''}. You have ${mins(C.warmer.limitMs)} minutes.`;
    case 'loop': return `Walk a loop of about ${C.loop.targetM} m and finish where you started. You won't be told how far you've gone. ${c.hard ? `It must measure ${C.loop.hardMinM} to ${C.loop.hardMaxM} m.` : `Anything from ${C.loop.minM} to ${C.loop.maxM} m counts.`}`;
    case 'mines': return `Cross to the marked spot without stepping on one of ${c.mines.length} hidden mines. You'll only be told how many are within ${C.mines.senseM} m. You have ${mins(C.mines.limitMs)} minutes.`;
    case 'circle': return `Stay inside a circle that moves and shrinks for ${mins(C.circle.limitMs)} minutes. If you leave it, you have ${C.circle.graceMs / 1000} seconds to get back.`;
    case 'midpoint': return `Stand at the point the same distance from three places, within ${c.hard ? C.midpoint.hardFoundM : C.midpoint.foundM} m. You won't see yourself on the map, and you get one try. You have ${mins(C.midpoint.limitMs)} minutes.`;
    case 'zone': return `Stay within ${C.zone.zoneM} m of here and solve puzzles for ${C.zone.perPuzzle} coins each. Leave whenever you dare, but you need at least ${C.zone.least}. The maximum is ${C.zone.most}, in ${mins(C.zone.limitMs)} minutes.`;
    case 'higher': return `Compare facts about London for ${C.higher.perAnswer} coins each. One mistake loses the lot, and you have ${C.higher.answerMs / 1000} seconds per question. Cash out any time after ${C.higher.least}.`;
  }
}
const worth = (c: Challenge) =>
  c.kind === 'zone' || c.kind === 'higher' ? `Up to ${RULES.challenge.maxReward.toLocaleString('en-GB')} coins` : `${c.reward.toLocaleString('en-GB')} coins`;

/** What the main map should do while this challenge is on. */
export interface MapNeeds { hide: boolean; hideMe: boolean; hideClock: boolean }

export class ChallengePanel {
  private shown = '';
  private live: (() => void) | null = null;
  private layer = L.layerGroup();
  private blank: L.Map | null = null;

  constructor(private el: HTMLElement, private over: HTMLElement, private host: Host, public saved: Saved | null, private deck: Kind[]) {}

  get busy() { return this.saved !== null; }

  needs(): MapNeeds {
    const s = this.saved;
    if (s?.stage !== 'active') return { hide: false, hideMe: false, hideClock: false };
    const k = s.c.kind;
    return {
      // Practice players need the map, because tapping it is how they walk.
      hide: k === 'blankMap' || (!this.host.practice && ['bearing', 'warmer', 'loop', 'higher'].includes(k)),
      hideMe: k === 'midpoint',
      hideClock: s.c.kind === 'callShot' && s.c.guessMs !== null,
    };
  }

  /** Asks for a random challenge, or a chosen one in practice. */
  request(game: string, kind?: Kind): boolean {
    const w = this.host.world();
    const got = kind ? { challenge: create(kind, w), deck: this.deck } : draw(this.deck, w);
    if (!got?.challenge) return false;
    this.deck = got.deck;
    this.set({ game, stage: 'offer', c: got.challenge, deck: this.deck });
    this.host.announce(true, false);
    return true;
  }

  /** Forgets everything, such as when a game ends. */
  clear() {
    this.saved = null;
    this.shown = '';
    this.el.replaceChildren();
    this.layer.remove();
    this.closeBlank();
  }

  private set(s: Saved | null) {
    this.saved = s;
    this.host.save(s, this.deck);
  }

  private finish(o: Outcome) {
    const s = this.saved;
    if (!o || !s) return;
    this.host.sound(o === 'won');
    this.set({ ...s, stage: o });
    if (o === 'lost') this.host.announce(false, true);
    this.closeBlank();
  }

  /** Runs every second, and after every tap. */
  update(map: L.Map | null) {
    const s = this.saved;
    if (!s) { if (this.shown) this.clear(); return; }
    if (s.stage === 'active') {
      const o = tick(s.c, this.host.world());
      this.host.save(s, this.deck);
      if (o) this.finish(o);
    }
    const now = this.saved!;
    const { c } = now;
    const step = c.kind === 'blankMap' ? c.guesses.length : c.kind === 'bearing' ? c.errors.length : c.kind === 'callShot' ? Number(c.guessMs !== null)
      : c.kind === 'zone' ? c.puzzle.question : c.kind === 'higher' ? c.right : '';
    const key = `${now.stage}|${c.kind}|${c.startedAt}|${c.hard}|${step}`;
    if (key !== this.shown) {
      this.shown = key;
      this.live = null;
      this.el.replaceChildren(...this.build(now));
      // The page's own buttons may have taken the space, so start at the top.
      this.el.closest('.panel')?.scrollTo({ top: 0 });
    }
    this.live?.();
    this.drawOnMap(map);
  }

  // ---------- Building screens ----------

  private text(tag: string, content: string, cls = '') {
    const e = document.createElement(tag);
    e.textContent = content;
    if (cls) e.className = cls;
    return e;
  }
  private button(label: string, act: () => void, cls = '') {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.className = cls;
    b.addEventListener('click', act);
    return b;
  }
  private row(...items: HTMLElement[]) {
    const r = this.text('div', '', 'row actions');
    r.append(...items);
    return r;
  }

  private build(s: Saved): HTMLElement[] {
    const { c } = s;
    const title = this.text('h2', c.hard ? `${TITLE[c.kind]}: double or nothing` : TITLE[c.kind]);
    if (s.stage === 'offer') {
      return [
        title, this.text('p', blurb(c)), this.text('p', worth(c), 'worth'),
        this.row(
          c.hard
            ? this.button(`Take ${(c.reward / 2).toLocaleString('en-GB')} instead`, () => this.take(c, c.reward / 2))
            : this.button('Veto', () => { this.set(null); this.host.announce(false, true); }),
          this.button('Start', () => this.begin(), 'main'),
        ),
        this.text('p', c.hard ? `Fail, and you lose the ${(c.reward / 2).toLocaleString('en-GB')} coins you've already won.` : 'A veto costs 5 minutes with no transport and no challenges, the same as failing.', 'small'),
      ];
    }
    if (s.stage === 'won') {
      const take = this.button(`Take ${c.reward.toLocaleString('en-GB')} coins`, () => this.take(c, c.reward), 'main');
      const items = [take];
      if (canDouble(c)) items.unshift(this.button('Double or nothing', () => this.double()));
      return [this.text('h2', 'You did it!'), this.text('p', this.story(c)), this.row(...items),
        ...(canDouble(c) ? [this.text('p', `A harder version for ${(c.reward * 2).toLocaleString('en-GB')} coins. Fail and you get nothing.`, 'small')] : [])];
    }
    if (s.stage === 'lost') {
      return [this.text('h2', 'Not this time'), this.text('p', this.story(c)), this.text('p', 'No transport or challenges for 5 minutes.'),
        this.button('OK', () => this.set(null), 'main wide')];
    }
    return [title, ...this.playing(c)];
  }

  private take(c: Challenge, coins: number) {
    this.host.earn(TITLE[c.kind], coins);
    this.set(null);
    this.host.announce(false, false);
  }

  private begin() {
    const s = this.saved!;
    // Set up again, because the player may have moved since it was offered.
    const fresh = s.c.kind === 'zone' || s.c.kind === 'higher' || s.c.kind === 'blankMap' ? s.c : create(s.c.kind, this.host.world(), s.c.hard, s.c.reward) ?? s.c;
    const now = this.host.world().now;
    fresh.startedAt = now;
    if (fresh.kind === 'higher') fresh.askedAt = now;
    if (fresh.kind === 'zone') fresh.centre = this.host.world().at ?? fresh.centre;
    this.set({ ...s, stage: 'active', c: fresh });
  }

  private double() {
    const s = this.saved!;
    const c = create(s.c.kind, this.host.world(), true, s.c.reward * 2);
    if (c) this.set({ ...s, stage: 'offer', c });
    else this.take(s.c, s.c.reward);
  }

  /** How it went, with the answers. */
  private story(c: Challenge): string {
    const won = this.saved?.stage === 'won';
    const late = limitOf(c) !== null && c.kind !== 'circle' && this.host.world().now - c.startedAt > limitOf(c)!;
    switch (c.kind) {
      case 'blankMap': {
        if (c.guesses.length < c.places.length) return 'You ran out of time.';
        const e = blankMapErrors(c);
        const worst = e.indexOf(Math.max(...e));
        return `Your average miss was ${Math.round(e.reduce((a, b) => a + b, 0) / e.length)} m. The furthest out was ${c.places[worst].name}, by ${Math.round(e[worst])} m.`;
      }
      case 'bearing':
        return c.errors.length < c.places.length ? 'You ran out of time.' : `Your average miss was ${Math.round(c.errors.reduce((a, b) => a + b, 0) / c.errors.length)}°.`;
      case 'callShot':
        return c.tookMs === null || c.guessMs === null ? 'You ran out of time.' : `You guessed ${duration(c.guessMs)} and took ${duration(c.tookMs)}.`;
      case 'warmer': return won ? 'You found it.' : `Time's up. It was ${c.shown ?? 'some'} m away.`;
      case 'loop': return late && !won ? 'You ran out of time.' : `Your loop measured about ${Math.round(c.metres)} m.`;
      case 'mines': return won ? 'You made it across.' : late ? "Time's up." : 'Boom! You stepped on a mine.';
      case 'circle': return won ? 'You stayed in to the end.' : 'You were outside the circle for too long.';
      case 'midpoint': return c.missedBy === null ? 'You ran out of time.' : `You were ${Math.round(c.missedBy)} m from the exact spot.`;
      case 'zone': return `You solved ${c.solved}.${won ? '' : ` You needed at least ${C.zone.least}.`}`;
      case 'higher': {
        const { facts, unit } = TOPICS[c.topic];
        return won ? `${c.right} right in a row.` : `${facts[c.b].name[0].toUpperCase() + facts[c.b].name.slice(1)}: ${unit(facts[c.b].value)}. You had ${c.right} right.`;
      }
    }
  }

  private playing(c: Challenge): HTMLElement[] {
    const clock = this.text('p', '', 'worth');
    const showClock = () => {
      const limit = limitOf(c);
      if (limit !== null) clock.textContent = `${duration(Math.max(0, limit - (this.host.world().now - c.startedAt)))} left`;
    };
    // Giving up costs 5 minutes, so one stray tap mustn't do it.
    let sure = 0;
    const quit = this.button('Give up', () => {
      if (Date.now() - sure < 4_000) return this.finish('lost');
      sure = Date.now();
      quit.textContent = 'Tap again to give up';
      setTimeout(() => { quit.textContent = 'Give up'; }, 4_000);
    });
    const status = this.text('p', '', 'big');
    const redo = () => this.update(null);

    switch (c.kind) {
      case 'warmer':
        this.live = () => { showClock(); status.textContent = c.shown === null ? 'Waiting for GPS…' : `${c.shown} m`; };
        return [clock, status, quit];
      case 'loop': {
        const note = this.text('p', '');
        this.live = showClock;
        const done = this.button("I'm back", () => {
          const o = finishLoop(c, this.host.world());
          if (o) return this.finish(o);
          note.textContent = c.furthest < 80 ? 'You have barely left yet.' : "You're not back at the start yet.";
        }, 'main');
        return [clock, this.text('p', 'Walk your loop, then press the button where you started.'), note, this.row(quit, done)];
      }
      case 'mines':
        this.live = () => { showClock(); status.textContent = c.near ? `${c.near} ${c.near === 1 ? 'mine' : 'mines'} within ${C.mines.senseM} m` : 'All clear nearby'; };
        return [clock, status, this.text('p', `Get to ${c.target.name}, marked on the map.`), quit];
      case 'circle':
        this.live = () => {
          showClock();
          const w = this.host.world();
          const { centre, radius } = circleAt(c, w.now);
          status.textContent = !w.at ? 'Waiting for GPS…' : c.outSince !== null
            ? `Get back in! ${Math.max(0, Math.ceil((C.circle.graceMs - (w.now - c.outSince)) / 1000))}`
            : `${Math.max(0, Math.round(radius - distanceM(w.at, centre)))} m from the edge`;
        };
        return [clock, status, quit];
      case 'midpoint': {
        this.live = showClock;
        return [clock, this.text('p', `Find the point the same distance from ${c.places.map((p) => p.name).join(', ')}.`),
          this.row(quit, this.button("I'm at the midpoint", () => this.finish(claimMidpoint(c, this.host.world())), 'main'))];
      }
      case 'callShot': return this.callShot(c, quit);
      case 'bearing': return this.bearing(c, clock, showClock, quit, redo);
      case 'blankMap': return this.blankMap(c, clock, showClock, quit, redo);
      case 'zone': return this.zone(c, clock, showClock, quit, redo);
      case 'higher': return this.higher(c, redo);
    }
  }

  private callShot(c: Of<'callShot'>, quit: HTMLElement): HTMLElement[] {
    const note = this.text('p', '');
    if (c.guessMs === null) {
      const input = (label: string, max: number, value: string) => {
        const i = document.createElement('input');
        i.type = 'number'; i.inputMode = 'numeric'; i.min = '0'; i.max = String(max); i.value = value;
        i.setAttribute('aria-label', label);
        return i;
      };
      const [m, s] = [input('Minutes', 19, ''), input('Seconds', 59, '0')];
      const far = this.host.world().at;
      const go = this.button('Set off', () => {
        const guess = (Number(m.value) * 60 + Number(s.value)) * 1000;
        if (!m.value || !(guess >= 120_000) || guess >= C.callShot.limitMs) { note.textContent = 'Guess between 2 and 19 minutes.'; return; }
        callIt(c, guess, this.host.world().now);
        this.host.save(this.saved, this.deck);
        this.update(null);
      }, 'main');
      const time = this.row(m, this.text('span', 'min'), s, this.text('span', 'sec'));
      time.classList.add('guess');
      return [this.text('p', `Walk to ${c.target.name}, ${far ? `${Math.round(distanceM(far, c.target) / 10) * 10} m away in a straight line` : 'marked on the map'}. How long will it take?`), time, note, this.row(quit, go)];
    }
    return [this.text('p', `You said ${duration(c.guessMs)}. Go to ${c.target.name} and press the button at the right moment. No clocks!`), note,
      this.row(quit, this.button("I'm here", () => {
        const o = arrived(c, this.host.world());
        if (o) this.finish(o); else note.textContent = `You're not within ${C.callShot.arriveM} m yet.`;
      }, 'main'))];
  }

  private bearing(c: Of<'bearing'>, clock: HTMLElement, showClock: () => void, quit: HTMLElement, redo: () => void): HTMLElement[] {
    const target = c.places[c.errors.length];
    let fake: HTMLInputElement | null = null;
    if (this.host.practice && this.host.heading() === null) {
      fake = document.createElement('input');
      fake.type = 'range'; fake.min = '0'; fake.max = '359'; fake.setAttribute('aria-label', 'Pretend compass');
    }
    const needle = this.text('div', '', 'needle');
    needle.append(document.createElement('i'));
    const read = () => (fake ? Number(fake.value) : this.host.heading());
    this.live = () => { showClock(); needle.style.transform = `rotate(${-(read() ?? 0)}deg)`; };
    const lock = this.button('Lock it in', () => {
      const h = read();
      if (h === null) return;
      this.finish(pointAt(c, h));
      this.host.save(this.saved, this.deck);
      redo();
    }, 'main');
    return [clock, this.text('p', `${c.errors.length + 1} of ${c.places.length}. Hold your phone flat and point the top at:`), this.text('p', target.name, 'big'),
      needle, ...(fake ? [fake] : []), this.row(quit, lock)];
  }

  private blankMap(c: Of<'blankMap'>, clock: HTMLElement, showClock: () => void, quit: HTMLElement, redo: () => void): HTMLElement[] {
    const target = c.places[c.guesses.length];
    this.live = showClock;
    const map = this.openBlank(c);
    let pin: L.Marker | null = null;
    const place = this.button('Tap the map first', () => {
      if (!pin) return;
      this.finish(placeLandmark(c, pin.getLatLng()));
      this.host.save(this.saved, this.deck);
      redo();
    }, 'main') as HTMLButtonElement;
    place.disabled = true;
    map.off('click').on('click', (e) => {
      pin ??= L.marker(e.latlng, { icon: L.divIcon({ html: '<div class="pin runner"><b></b></div>', className: '', iconSize: [22, 22], iconAnchor: [11, 11] }) }).addTo(this.guessLayer);
      pin.setLatLng(e.latlng);
      place.disabled = false;
      place.textContent = 'Place it here';
    });
    return [clock, this.text('p', `${c.guesses.length + 1} of ${c.places.length}. Where is:`), this.text('p', target.name, 'big'), this.row(quit, place)];
  }

  private guessLayer = L.layerGroup();
  private openBlank(c: Of<'blankMap'>): L.Map {
    this.over.hidden = false;
    if (!this.blank) {
      const box = document.createElement('div');
      box.className = 'blank-map';
      this.over.replaceChildren(box);
      this.blank = L.map(box, { attributionControl: true, maxZoom: 17, minZoom: 11 }).setView([51.5105, -0.125], 12);
      addBlankMap(this.blank);
      this.guessLayer.addTo(this.blank);
      const m = this.blank;
      setTimeout(() => m.invalidateSize(), 60);
    }
    this.guessLayer.clearLayers();
    c.guesses.forEach((g) => L.circleMarker(g, { radius: 5, color: '#fff', weight: 2, fillColor: '#55607a', fillOpacity: 1, interactive: false }).addTo(this.guessLayer));
    return this.blank;
  }
  private closeBlank() {
    if (!this.blank) return;
    this.guessLayer.remove();
    this.blank.remove();
    this.blank = null;
    this.over.replaceChildren();
  }

  private zone(c: Of<'zone'>, clock: HTMLElement, showClock: () => void, quit: HTMLElement, redo: () => void): HTMLElement[] {
    const form = document.createElement('form');
    const input = document.createElement('input');
    input.autocomplete = 'off';
    input.setAttribute('aria-label', 'Your answer');
    if (/^\d+$/.test(c.puzzle.answer)) input.inputMode = 'numeric';
    const go = document.createElement('button');
    go.className = 'main';
    go.textContent = 'Answer';
    const note = this.text('p', '');
    form.append(input, go);
    form.className = 'answer';
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!input.value.trim()) return;
      answerPuzzle(c, input.value, this.host.world());
      input.value = '';
      this.host.save(this.saved, this.deck);
      redo();
    });
    this.live = () => {
      showClock();
      const w = this.host.world();
      const wait = Math.ceil((c.lockedUntil - w.now) / 1000);
      input.disabled = go.disabled = wait > 0;
      const room = w.at ? `${Math.max(0, Math.round(C.zone.zoneM - distanceM(w.at, c.centre)))} m from the edge` : '';
      note.textContent = wait > 0 ? `Wrong. Next one in ${wait}…` : room;
    };
    const leave = c.solved >= C.zone.least ? this.button(`Leave with ${c.solved * C.zone.perPuzzle}`, () => this.finish(bank(c))) : quit;
    if (!this.host.practice) setTimeout(() => input.focus(), 50);
    return [clock, this.text('p', `Solved: ${c.solved}. Worth ${c.solved * C.zone.perPuzzle} coins.`), this.text('p', c.puzzle.question, 'big'), form, note, leave];
  }

  private higher(c: Of<'higher'>, redo: () => void): HTMLElement[] {
    const topic = TOPICS[c.topic];
    const [a, b] = [topic.facts[c.a], topic.facts[c.b]];
    const clock = this.text('p', '', 'worth');
    this.live = () => { clock.textContent = `${Math.max(0, Math.ceil((C.higher.answerMs - (this.host.world().now - c.askedAt)) / 1000))} seconds`; };
    const pick = (up: boolean) => () => {
      this.finish(answerHigher(c, up, this.host.world()));
      this.host.save(this.saved, this.deck);
      redo();
    };
    const intro = `${a.name[0].toUpperCase() + a.name.slice(1)}${topic.up === 'Taller' ? ' is' : ''} ${topic.unit(a.value)}.`;
    return [clock, this.text('p', intro), this.text('p', topic.ask(a, b), 'big'),
      this.row(this.button(topic.down, pick(false), 'main'), this.button(topic.up, pick(true), 'main')),
      ...(c.right >= C.higher.least ? [this.button(`Cash out ${c.right * C.higher.perAnswer} coins`, () => this.finish(bank(c)), 'wide')]
        : [this.text('p', `Right so far: ${c.right}. You can cash out after ${C.higher.least}.`, 'small')])];
  }

  // ---------- Marks on the main map ----------

  private drawn = '';
  private drawOnMap(map: L.Map | null) {
    if (!map) return;
    const s = this.saved;
    const c = s?.stage === 'active' ? s.c : null;
    const moving = c?.kind === 'circle' ? circleAt(c, this.host.world().now) : null;
    const key = c ? `${c.kind}${c.startedAt}${moving ? Math.round(this.host.world().now / 1000) : ''}` : '';
    if (key === this.drawn) return;
    this.drawn = key;
    this.layer.clearLayers();
    if (!c) { this.layer.remove(); return; }
    this.layer.addTo(map);
    const spot = (p: { name: string; lat: number; lng: number }, radius: number) => {
      const el = document.createElement('div');
      el.className = 'pin goal';
      el.append(document.createElement('b'), this.text('span', p.name));
      L.marker(p, { icon: L.divIcon({ html: el, className: '', iconSize: [120, 44], iconAnchor: [60, 11] }), interactive: false, keyboard: false }).addTo(this.layer);
      if (radius) L.circle(p, { radius, color: '#7c3aed', weight: 2, fillOpacity: 0.12, interactive: false }).addTo(this.layer);
    };
    if (c.kind === 'mines') spot(c.target, c.found);
    if (c.kind === 'callShot') spot(c.target, C.callShot.arriveM);
    if (c.kind === 'midpoint') c.places.forEach((p) => spot(p, 0));
    if (c.kind === 'zone') L.circle(c.centre, { radius: C.zone.zoneM, color: '#7c3aed', weight: 3, fillOpacity: 0.08, interactive: false }).addTo(this.layer);
    if (moving) L.circle(moving.centre, { radius: moving.radius, color: '#7c3aed', weight: 3, fillOpacity: 0.12, interactive: false }).addTo(this.layer);
    // Frame the challenge once, when it starts.
    if (this.framed !== c.startedAt) {
      this.framed = c.startedAt;
      const at = this.host.world().at;
      const points = c.kind === 'midpoint' ? c.places : c.kind === 'mines' || c.kind === 'callShot' ? [c.target, ...(at ? [at] : [])] : at ? [at] : [];
      if (points.length) map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])), { paddingTopLeft: [60, 40], paddingBottomRight: [60, 70], maxZoom: 17 });
    }
  }
  private framed = 0;
}

export const kindNames = KINDS.map((k) => [k, TITLE[k]] as const);
/** Only for tests and practice: the right answer to a True bearing question. */
export const rightBearing = (c: Of<'bearing'>) => bearingDeg(c.from, c.places[c.errors.length]);
