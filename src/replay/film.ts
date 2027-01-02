/** Plays a replay: a tilted map of London with everyone moving on it. Whatever is shown depends only on the time, so it can be dragged to any point. */
import 'maplibre-gl/dist/maplibre-gl.css';
import type { GeoJSONSource, Map as Maplibre } from 'maplibre-gl';
import { CHIMES, KeepAwake, type Sounds } from '../device';
import { bearingDeg, distanceM, travel, type LatLng } from '../geo';
import { drawing, ICONS, icon, type Icon } from '../icons';
import { flatPaint, in3d, TILES } from '../map-style';
import { archetypes } from './archetypes';
import { Atlas } from './atlas';
import { badgesOf, type Badge } from './awards';
import { Crown } from './crown';
import { beside, BUS, BUS_SCALE, type Stood, type StopAt } from './buses';
import { City, paint, type Burst, type Bus, type Figure, type Lit, type Post } from './city';
import { closeCalls, cut, sideAt, type Beat, type Shot } from './cut';
import type { Replay, Trip } from './types';
import { Inset } from './inset';
import { seenAt, whereAt, type Step } from './route';
import { keepOut } from './streetwise';
import { roadAt, underBridge } from './models';
import { act, confetti, type Act } from './scenes';
import { beatAt, BUS_GO, BUS_THERE, CLOCK_UP, figured, flatness, holdMs, lapOf, lineUp, PEOPLE_BY, PEOPLE_FROM, recallAt, SHUTTER, SNAP, snapAt, spotMs, Timeline, type Piece } from './timeline';
import { hatPicture, type Hat, type Wearing } from '../hats';
import { wordsOn } from '../lines';
import { Soundtrack } from './music';
import { Noises } from './noises';
import { dayOf, lastedMs, lineOf, longClock as clock, ranking, titleOf } from './words';

const make = (tag: string, cls = '', words = '') => Object.assign(document.createElement(tag), { className: cls, textContent: words });
const LOOK: Record<Shot['kind'], [colour: string, art: Icon, label: string]> = {
  start: ['#1b3fa0', 'flag', 'Go!'], caught: ['#c4161c', 'white', 'Caught'], escaped: ['#0f6b34', 'exit', 'Escaped'], survived: ['#0f6b34', 'clock', 'Survived'], flag: ['#c2410c', 'flag', 'Flag'],
  exits: ['#0f6b34', 'exit', 'Exits'], trap: ['#8a5200', 'warn', 'Trap'], curse: ['#6b2fa0', 'deadzone', 'Curse'], handicap: ['#c4161c', 'deck', 'Cursed challenge'], power: ['#00706b', 'plus', 'Power-up'],
  zone: ['#c4161c', 'zone', 'Zone'], endgame: ['#c4161c', 'zone', 'The end is near'], together: ['#00706b', 'pin', 'Rendezvous'], meet: ['#00706b', 'pin', 'Rendezvous'], racing: ['#0f6b34', 'flag', 'Race'], holding: ['#8a5200', 'swap', 'Hot potato'], race: ['#0f6b34', 'flag', 'Race'], potato: ['#8a5200', 'swap', 'Hot potato'], pass: ['#8a5200', 'swap', 'Hot potato'],
  showdown: ['#0f6b34', 'help', 'Showdown'], found: ['#0f6b34', 'tick', 'Showdown'], lost: ['#c4161c', 'help', 'Showdown'], challenge: ['#1b3fa0', 'deck', 'Challenge'], stray: ['#c4161c', 'leave', 'Off the map'],
  bus: ['#dc241f', 'bus', 'Bus'], ride: ['#1b3fa0', 'map', 'Journey'], far: ['#1b3fa0', 'map', 'Furthest away'], close: ['#ffc21a', 'capture', 'So close'], dodge: ['#8a5200', 'warn', 'Lucky escape'], journey: ['#10162b', 'map', 'Meanwhile'], alone: ['#c2410c', 'white', 'The last runner'], trek: ['#c2410c', 'map', 'The head start'],
  hide: ['#c2410c', 'runner', 'Hiding'], late: ['#1b3fa0', 'clock', 'Too late'], uturn: ['#c2410c', 'swap', 'Doubling back'], vanish: ['#c2410c', 'train', 'Gone'], cross: ['#c2410c', 'capture', 'So close'], trains: ['#10162b', 'train', 'So close'], turned: ['#1b3fa0', 'capture', 'Switching sides'], pack: ['#1b3fa0', 'capture', 'Working together'], sweep: ['#1b3fa0', 'sweep', 'A sweep'],
  outrun: ['#c4161c', 'zone', 'The edge of the zone'], dare: ['#1b3fa0', 'deck', 'Against the clock'], cursed: ['#6b2fa0', 'deadzone', 'Curse'], choose: ['#0f6b34', 'exit', 'The final escape'], guard: ['#1b3fa0', 'exit', 'The final escape'], swap: ['#0f6b34', 'swap', 'The final escape'],
};
/** Saying these any earlier would give them away. */
const SURPRISE: ReadonlySet<Shot['kind']> = new Set(['caught', 'escaped', 'survived', 'trap', 'lost', 'potato', 'race', 'found', 'pass', 'close', 'meet', 'dodge', 'hide', 'late', 'uturn', 'vanish', 'cross', 'outrun', 'swap', 'dare']);
const SOUND: Partial<Record<Shot['kind'], keyof typeof CHIMES>> = { caught: 'caught', escaped: 'away', survived: 'away', flag: 'flag', trap: 'trap', exits: 'exits', endgame: 'exits', zone: 'careful', close: 'near', dodge: 'near', late: 'failed', uturn: 'near', outrun: 'near', lost: 'failed', found: 'coins', race: 'coins' };
const TITLE_MS = 3_600;
/** Figures are a bit taller than real people, and never smaller than this many pixels. */
const TALL_M = 2.8, LEAST_PX = 38;
/** The city sinks away between these. */
const CITY_FROM = 14, CITY_BY = 14.55;
/** Hats that need their wearer's name to be higher up. */
const TALL_HATS: ReadonlySet<Hat> = new Set(['top', 'cone', 'wizard', 'party', 'chef', 'duck']);
/** How tall someone is in each hat, for hanging the board over it. Without one they're 1. */
const HAT_TOP: Record<Hat, number> = { bobble: 1.14, cap: 1.08, duck: 1.26, top: 1.22, cone: 1.3, crown: 1.16, wizard: 1.38, beret: 1.1, propeller: 1.13, party: 1.3, chef: 1.22 };
/** A rosette, with sixteen gentle points. */
const ROSE = `M${Array.from({ length: 32 }, (_, i) => { const r = i % 2 ? 43 : 49.5, a = (i * Math.PI) / 16; return `${(50 + r * Math.cos(a)).toFixed(1)} ${(50 + r * Math.sin(a)).toFixed(1)}`; }).join('L')}z`;
const clamp = (v: number) => Math.min(1, Math.max(0, v)), ease = (p: number) => p * p * (3 - 2 * p);
const TINT: Partial<Record<Shot['kind'], [number, number, number]>> = { start: [0.25, 0.45, 1], challenge: [0.25, 0.45, 1], race: [0.1, 1, 0.4], meet: [0.1, 0.85, 0.75], caught: [1, 0.1, 0.06], escaped: [0.1, 1, 0.4] };

export interface FilmHost { sounds: Sounds; /** Every real bus stop. */ stops?(): Promise<readonly StopAt[]>; closed(): void }

export class Film {
  readonly el = make('section', 'film');
  private map: Maplibre | null = null;
  private city: City | null = null;
  private glow = Object.assign(make('canvas', 'film-glow') as HTMLCanvasElement, { ariaHidden: 'true', width: 96, height: 192 });
  private slow = { ms: 0, n: 0 };
  private stage = make('div', 'film-map');
  private inset = new Inset();
  private over = Object.assign(make('canvas', 'film-over') as HTMLCanvasElement, { ariaHidden: 'true' });
  private time = make('strong', 'film-clock');
  private card = make('div', 'film-card');
  private bars = make('div', 'film-bars');
  private black = make('div', 'film-black');
  private flat = false;
  private paints: { flat: ReturnType<typeof flatPaint>; lit: ReturnType<typeof flatPaint> } = { flat: [], lit: [] };
  private photos = make('div', 'film-photos');
  private legs = make('div', 'film-legs');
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
  private noises: Noises;
  private music: Soundtrack;
  private heard = new Set<string>();
  /** Which step each person was last heard on. */
  private feet: number[] = [];
  private awake = new KeepAwake(() => {});
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private watch: ResizeObserver;

  constructor(readonly r: Replay, private host: FilmHost) {
    this.noises = new Noises(host.sounds);
    this.line = new Timeline(r, cut(r), { w: innerWidth, h: innerHeight }, this.calm);
    this.music = new Soundtrack(this.line.pieces, this.line.ms, TITLE_MS);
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
    mute.addEventListener('click', () => { this.quiet = !this.quiet; if (this.quiet) { this.noises.under(''); this.music.stop(); } mute.setAttribute('aria-pressed', String(!this.quiet)); this.wake(); });
    top.append(this.time, mute, shut);

    this.card.append(make('small'), make('strong'), make('span'), this.legs);
    this.card.setAttribute('role', 'status');
    this.intro.append(make('small', '', dayOf(r.when)), make('h2', '', titleOf(r.when)), make('p', '', `${r.game === 'zombies' ? 'Zombies' : 'Cap the Flag'}, from ${r.start.name}. ${r.detail}`));
    this.wait.append(make('p', '', 'Getting the replay ready'), make('i'));

    for (const b of [this.play_, this.back]) b.type = 'button';
    this.play_.addEventListener('click', () => (this.playing ? this.pause() : this.play()));
    this.back.hidden = true;
    this.back.addEventListener('click', () => { this.free = false; this.back.hidden = true; });
    this.slide.max = String(this.line.ms);
    this.slide.setAttribute('aria-label', 'Place in the replay');
    this.slide.addEventListener('input', () => { this.pause(); this.leaveEnd(); this.seek(Number(this.slide.value)); });
    const track = make('div', 'film-track');
    track.append(this.slide, ...this.line.pieces.filter((p) => p.shot && !p.shot.setup).map((p) => {
      const mark = make('i');
      mark.style.left = `${(this.line.keyOf(p) / this.line.ms) * 100}%`;
      mark.style.background = LOOK[p.shot!.kind]?.[0] ?? '#fff';
      return mark;
    }));
    this.bar.append(this.play_, track);
    this.buildEnd();
    this.el.append(this.stage, this.glow, this.over, this.bars, this.inset.el, this.black, top, this.photos, this.card, this.back, this.bar, this.intro, this.end, this.wait);
    this.photos.hidden = this.card.hidden = this.end.hidden = true;
    this.stage.addEventListener('pointerdown', () => this.wake());
    this.el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (this.ranks.classList.contains('down')) this.rank(false); else this.close(); } if (e.key === ' ' && e.target === this.el) { e.preventDefault(); this.play_.click(); } });
    this.el.tabIndex = -1;
    this.drawPlay();
  }

  // ---------- The last screen ----------

  /** Everyone in the order they're shown, and how far round it has been turned. */
  private line_ = [] as number[];
  private turned = 0;
  private stood = 0;
  /** Who is at the front, and since when. */
  private landed = { i: -1, at: 0 };
  /** How far down the screen they stand, and how tall they are on it, which follows how much there is to read. */
  private stand: { feet: number; tall: number } | null = null;
  private ring: { at: LatLng; bearing: number } | null = null;
  private slides = make('ol', 'film-who');
  private dots = make('nav', 'film-dots');
  /** How long the runner at the front lasted, on a little departure board that hangs over their head. */
  private board = make('button', 'film-board') as HTMLButtonElement;
  /** Over the board of whoever lasted longest. In the classic game all the runners last just as long, so nobody gets it. */
  private crown = new Crown();
  private champions: ReadonlySet<number> = new Set();
  private drop = 90;
  /** A bigger board with everyone on it, which drops down when that one is pressed. */
  private ranks = make('div', 'film-ranks');
  /** How many times the whole line of players is repeated, so that swiping past the last one carries on to the first. */
  private get rounds() { return this.line_.length > 1 ? 3 : 1; }
  /** Whose turn it is at the front, counting from the start of the line. */
  private get front() { const n = this.line_.length; return ((Math.round(this.turned) % n) + n) % n; }
  /** The map of the whole game, while it's open. */
  private atlas: Atlas | null = null;
  private buildEnd() {
    const { r, slides, dots } = this, close = closeCalls(r), badges = badgesOf(r, close), held = Object.fromEntries(badges.flatMap((list, i) => list.filter((b) => b.tier !== 'plain').map((b) => [b.id, i]))), kinds = archetypes(r, close, held);
    this.line_ = lineOf(r);
    const n = this.line_.length;
    slides.setAttribute('aria-label', 'Everyone who played');
    slides.tabIndex = 0;
    for (let round = 0; round < this.rounds; round++) for (const i of this.line_) slides.append(this.slide_(i, kinds[i]?.title ?? '', badges[i]));
    const to = (by: number) => slides.scrollTo({ left: (Math.round(slides.scrollLeft / slides.clientWidth) + by) * slides.clientWidth, behavior: this.calm ? 'auto' : 'smooth' });
    const [left, right] = (['Previous player', 'Next player'] as const).map((label, k) => { const b = make('button', 'film-turn') as HTMLButtonElement; b.type = 'button'; b.setAttribute('aria-label', label); b.append(drawing(k ? '<path d="M15 8l12 12-12 12"/>' : '<path d="M25 8L13 20l12 12"/>', 26)); b.addEventListener('click', () => to(k ? 1 : -1)); return b; });
    dots.append(left, ...this.line_.map(() => make('i')), right);
    dots.classList.toggle('one', n < 2);
    let touched = false, rest = 0;
    // Once it comes to rest, it goes back to the middle copy, which looks exactly the same.
    const settle = () => {
      const w = slides.clientWidth, at = slides.scrollLeft / w, k = Math.round(at);
      if (!w || touched || this.rounds < 2 || Math.abs(at - k) > 0.02 || (k >= n && k < n * 2)) return;
      slides.scrollTo({ left: (n + (k % n)) * w, behavior: 'instant' });
    };
    const turn = () => {
      const w = slides.clientWidth;
      if (w) this.turned = slides.scrollLeft / w - (this.rounds > 1 ? n : 0);
      clearTimeout(rest); rest = window.setTimeout(settle, 140);
      this.turnTo();
    };
    slides.addEventListener('scroll', turn, { passive: true });
    slides.addEventListener('scrollend', settle);
    slides.addEventListener('touchstart', () => { touched = true; }, { passive: true });
    for (const over of ['touchend', 'touchcancel'] as const) slides.addEventListener(over, () => { touched = false; clearTimeout(rest); rest = window.setTimeout(settle, 140); });
    slides.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); to(e.key === 'ArrowRight' ? 1 : -1); } });
    const again = make('button', 'main', 'Watch again') as HTMLButtonElement, done = make('button', 'film-done') as HTMLButtonElement, whole = make('button', 'film-whole', 'Game map') as HTMLButtonElement, foot = make('footer'), head = make('header', 'sr');
    for (const b of [again, done, whole]) b.type = 'button';
    done.setAttribute('aria-label', 'Close'); done.append(icon('cross', 24));
    whole.addEventListener('click', () => { this.atlas = new Atlas(r, () => { this.atlas = null; whole.focus(); }); void this.atlas.open(); });
    again.addEventListener('click', () => { this.leaveEnd(); this.seek(0); this.play(); });
    done.addEventListener('click', () => this.close());
    head.append(make('h2', '', r.result), make('p', '', `${dayOf(r.when)}, ${clock(r.ms)}`));
    foot.append(again, whole, done);
    this.board.type = 'button'; this.board.append(make('strong')); this.board.addEventListener('click', () => this.rank(true));
    this.buildRanks(to);
    if (r.game === 'zombies') this.champions = new Set(ranking(r).runners.filter((x) => x.place === 1).map((x) => x.i));
    this.end.append(head, this.ranks, this.board, this.crown.el, slides, dots, foot);
  }
  private buildRanks(to: (by: number) => void) {
    const { r, ranks, line_ } = this, { runners, chasers } = ranking(r), box = make('div', 'ranks-board'), shut = make('button', 'ranks-x') as HTMLButtonElement, n = line_.length;
    shut.type = 'button'; shut.setAttribute('aria-label', 'Close the leaderboard'); shut.append(icon('cross', 22));
    shut.addEventListener('click', () => this.rank(false));
    box.append(shut);
    for (const [title, list, say] of [['Runners', runners, (v: number) => clock(v)], ['Chasers', chasers, (v: number) => `${v} ${v === 1 ? 'catch' : 'catches'}`]] as const) {
      if (!list.length) continue;
      const rows = make('ol');
      for (const { i, place, value } of list) {
        const li = make('li'), b = make('button', i === r.me ? 'me' : '') as HTMLButtonElement;
        b.type = 'button'; b.dataset.i = String(i);
        b.append(make('i', '', String(place)), make('span', '', r.players[i].name), ...(i === r.me ? [make('em', '', 'You')] : []), make('b', '', say(value)));
        // Goes to whoever was pressed, the short way round.
        b.addEventListener('click', () => { this.rank(false); const far = (((line_.indexOf(i) - this.front) % n) + n) % n; if (far) to(far > n / 2 ? far - n : far); });
        li.append(b); rows.append(li);
      }
      box.append(make('h3', '', title), rows);
    }
    ranks.append(box); ranks.hidden = true;
    ranks.setAttribute('role', 'dialog'); ranks.setAttribute('aria-label', 'Leaderboard');
    ranks.addEventListener('click', (e) => { if (e.target === ranks) this.rank(false); });
  }
  /** Brings the leaderboard down, or sends it back up. */
  private rank(open: boolean) {
    const { ranks, board } = this, on = this.line_[this.front];
    if (open) { ranks.hidden = false; ranks.querySelectorAll<HTMLElement>('li button').forEach((b) => b.classList.toggle('on', Number(b.dataset.i) === on)); void ranks.offsetWidth; }
    ranks.classList.toggle('down', open);
    board.classList.toggle('away', open);
    if (open) ranks.querySelector<HTMLElement>('.ranks-x')!.focus({ preventScroll: true });
    else { const gone = () => { if (!ranks.classList.contains('down')) ranks.hidden = true; }; if (this.calm) gone(); else setTimeout(gone, 450); if (!board.inert) board.focus({ preventScroll: true }); }
  }
  /** One player: their name, what kind of player they were, and their badges. Tapping a badge says what it's for in place of the name. */
  private slide_(i: number, kind: string, badges: readonly Badge[]): HTMLElement {
    const p = this.r.players[i], li = make('li', p.side), box = make('div', 'film-about'), name = make('div', 'film-name'), more = make('div', 'film-more'), row = make('div', 'film-badges');
    li.append(icon(p.side, 120));
    name.append(make('h3', '', p.name), make('p', '', kind));
    more.setAttribute('role', 'status');
    const pick = (b: Badge | null, el?: HTMLElement) => {
      row.querySelectorAll('button').forEach((o) => o.setAttribute('aria-pressed', String(o === el)));
      name.hidden = !!b; more.hidden = !b;
      if (b) more.replaceChildren(make('strong', '', b.title), make('p', '', b.words));
    };
    for (const b of badges) {
      const el = make('button', `film-badge ${b.tier}`) as HTMLButtonElement, face = make('span');
      el.type = 'button'; el.setAttribute('aria-label', `${b.label}. ${b.title}${b.best ? '. The best of everyone' : ''}`);
      if (b.tier !== 'plain') face.append(drawing(`<path d="${ROSE}"/><circle cx="50" cy="50" r="36"/>`, 62, '0 0 100 100'));
      face.append(drawing(b.art, 28));
      if (b.best) { const star = make('i', 'film-star'); star.append(drawing('<path d="M20 3.500l5 11 12 1.300-9 8 2.600 11.700L20 29.500 9.400 35.500 12 23.800l-9-8 12-1.300z"/>', 18)); face.append(star); }
      el.append(face, make('b', '', b.label));
      el.addEventListener('click', () => (el.getAttribute('aria-pressed') === 'true' ? pick(null) : pick(b, el)));
      row.append(el);
    }
    pick(null);
    li.addEventListener('left', () => { pick(null); row.scrollLeft = 0; });
    box.append(name, more, row); li.append(box);
    return li;
  }
  private was = -1;
  /** Whenever someone else comes to the front. */
  private turnTo() {
    const { front, slides, dots } = this, n = this.line_.length, p = this.r.players[this.line_[front]], now = Math.round(this.turned) + (this.rounds > 1 ? n : 0);
    [...slides.children].forEach((li, k) => { (li as HTMLElement).inert = k !== now; });
    if (this.was === front) return;
    this.was = front;
    [...slides.children].forEach((li, k) => { if (k % n !== front) li.dispatchEvent(new Event('left')); });
    dots.querySelectorAll('i').forEach((d, k) => d.classList.toggle('on', k === front));
    this.end.classList.toggle('chaser', p.side === 'chaser');
    // Only for runners. Anyone who started as one keeps it, even if they were caught and joined the chasers.
    const ms = lastedMs(this.r, this.line_[front]), { board } = this;
    board.classList.toggle('up', ms === undefined); board.inert = ms === undefined;
    if (ms !== undefined) this.flick(clock(ms));
  }
  private flicking = 0;
  /** The old time goes out, the board glitches for a moment, and then the new one settles from left to right. */
  private flick(words: string) {
    const { board } = this, el = board.firstElementChild!, began = performance.now(), dark = 170, settle = 560, all = 900;
    board.setAttribute('aria-label', `Lasted ${words}. Open the leaderboard`);
    clearInterval(this.flicking);
    const show = (text: string, glitch: boolean) => { el.textContent = text; board.classList.toggle('glitch', glitch); };
    if (this.calm) return show(words, false);
    const odd = '0123456789:-/#', draw = () => {
      const t = performance.now() - began;
      if (t >= all) { clearInterval(this.flicking); return show(words, false); }
      // Spaces as wide as the time, so the board stays the same size while it's dark.
      const known = t < settle ? 0 : ((t - settle) / (all - settle)) * words.length;
      show([...words].map((c, k) => (t < dark ? '\u2007' : k < known ? c : Math.random() < 0.28 ? '\u2007' : odd[Math.floor(Math.random() * odd.length)])).join(''), t >= dark);
    };
    draw(); this.flicking = window.setInterval(draw, 50);
  }
  private showEnd() {
    this.toTheEnd = true;
    this.end.hidden = false; this.shown = ''; this.intro.hidden = this.card.hidden = true; this.photos.hidden = true; this.free = false; this.back.hidden = true;
    this.stood = performance.now();
    this.end.classList.toggle('plain', !this.city);
    this.turned = 0; this.was = -1; this.ranks.hidden = true; this.ranks.classList.remove('down'); this.board.classList.remove('away');
    this.crown.reset();
    this.slides.scrollTo({ left: this.rounds > 1 ? this.line_.length * this.slides.clientWidth : 0, behavior: 'instant' });
    this.turnTo();
    this.noises.under('');
    this.el.classList.add('over'); this.el.classList.remove('grand', 'idle');
    this.stand = null; this.landed = { i: -1, at: 0 };
    if (this.city && !this.ring) this.ring = this.findRoom();
  }
  /** The music carries on into the last screen, but only if the film was watched up to it. */
  private toTheEnd = false;
  private leaveEnd() { this.end.hidden = true; if (this.toTheEnd) { this.toTheEnd = false; this.music.stop(); } this.el.classList.remove('over'); }
  /** Somewhere near the start with enough room for everyone to stand, and a clear view of them. */
  private findRoom(): { at: LatLng; bearing: number } {
    const city = this.city!, { start } = this.r, wide = this.ringM + 1.5;
    let best = { at: start as LatLng, bearing: 0, bad: Infinity };
    for (const far of [0, 14, 28, 45, 70, 100, 140, 190, 240]) for (let a = 0; a < (far ? 360 : 1); a += 20) {
      const at = travel(start, a, far), shut = Array.from({ length: 24 }, (_, k) => Number(city.tall(travel(at, k * 30, k < 12 ? wide : wide / 2)) > 0)).reduce((n, v) => n + v, 0) + roadAt(at) * 3 + (underBridge(at) ? 9 : 0);
      if (shut + far / 200 >= best.bad) continue;
      for (let bearing = 0; bearing < 360; bearing += 20) { const bad = shut + far / 200 + [-1, 0, 1].reduce((n, k) => n + city.hidden(at, { away: 20, pitch: 78, bearing }, travel(at, bearing + 90, k * this.ringM), 0.5), 0) / 4; if (bad < best.bad) best = { at, bearing, bad }; }
    }
    return best;
  }
  /** How far everyone stands from the middle of the ring. */
  private get ringM() { return Math.max(1.5, this.line_.length * 0.52); }
  /** Everyone in a ring that turns as it's swiped, with whoever is at the front facing the camera. */
  private stageEnd() {
    const city = this.city!, { r } = this, ring = this.ring!, n = this.line_.length, secs = (performance.now() - this.stood) / 1000, h = this.el.clientHeight, w = this.el.clientWidth;
    const now = this.front, panel = this.slides.children[now]!.lastElementChild!.getBoundingClientRect(), room = Math.max(190, panel.top - this.el.getBoundingClientRect().top);
    // There has to be space over the tallest hat for the board, and for what it hangs from.
    const want = { feet: room - 24, tall: Math.min((room - 24 - 88 - (this.champions.size ? Crown.room : 0)) / 1.4, w * 0.8) }, hat = r.players[this.line_[now]].hat;
    if (this.landed.i !== now) this.landed = { i: now, at: secs };
    const was = this.stand ?? want, step = this.calm ? 1 : 0.1;
    this.stand = { feet: was.feet + (want.feet - was.feet) * step, tall: was.tall + (want.tall - was.tall) * step };
    this.drop = Math.round(want.feet - want.tall * (hat ? HAT_TOP[hat.hat] : 1) - 14);
    this.board.style.setProperty('--drop', `${this.drop}px`);
    // The camera is a little above their heads, so they look slightly shorter than they are.
    const front = travel(ring.at, ring.bearing + 180, this.ringM), zoom = Math.min(23.5, Math.log2((78_271.517 * Math.cos((front.lat * Math.PI) / 180) * this.stand.tall) / (TALL_M * 1.02))) - 0.7 * Math.exp(-secs * 1.6), low = 2 * this.stand.feet - h;
    this.map!.jumpTo({ center: [front.lng, front.lat], zoom, pitch: 80, bearing: ring.bearing + 14 * Math.exp(-secs * 1.4), padding: { left: 0, right: 0, top: Math.max(0, low), bottom: Math.max(0, -low) } });
    Object.assign(city, { flatness: 0, cuts: [{ ...front, cut: 1 }], watched: [front], prune: 1, wall: null, watching: front, posts: [], bursts: [], places: [], time: performance.now() / 1000 });
    this.flatten(false);
    city.people = this.line_.map((i, k): Figure => {
      const round = (((k - this.turned) * 360) / n), p = r.players[i], at = travel(ring.at, ring.bearing + 180 - round, this.ringM);
      const pose = { lift: 0, spin: 0, roll: 0, tip: 0, squash: 1 + 0.012 * Math.sin(secs * 2.2 + k), arms: 0, gait: 0, stride: 0 };
      return { ...at, ...pose, ground: 0, high: TALL_M, chaser: p.side === 'chaser', facing: ring.bearing + 180 - round, solid: 1, hat: p.hat };
    });
    city.places.push({ ...front, r: 5, colour: [1, 0.76, 0.2], power: 0.5 });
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
      const style = in3d(look.night, look.lit, look.sky);
      const flat = flatPaint(look.night).filter((f) => style.layers.some((l) => l.id === f.id && f.name in (l.paint ?? {})));
      this.paints = { flat, lit: flat.map((f) => ({ ...f, value: (style.layers.find((l) => l.id === f.id)!.paint as Record<string, unknown>)[f.name] })) };
      const map = this.map = new Map({
        container: this.stage, style, center: [c.lng, c.lat], zoom: c.zoom, pitch: c.pitch, bearing: c.bearing,
        attributionControl: false, maxPitch: 85, maxZoom: 24, fadeDuration: 0, maxTileCacheSize: 400, pixelRatio: Math.min(2, devicePixelRatio || 1),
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
      // Signs are drawn once, so the letters have to be here first.
      await Promise.all(['600 20px Overpass', '700 20px Overpass'].map((f) => document.fonts.load(f))).catch(() => {});
      const stops = this.host.stops?.().then((list) => this.city?.stops(list)).catch((e) => console.warn('No bus stops:', e));
      map.on('style.load', () => { this.addCity(); this.addZone(); });
      map.on('render', () => this.draw());
      for (const what of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'] as const) map.on(what, (e: { originalEvent?: unknown }) => { if (e.originalEvent) { this.free = true; this.back.hidden = false; } });
      await Promise.race([stops, new Promise((done) => setTimeout(done, 4_000))]);
      await this.warmUp(map);
    } catch (e) { console.warn('No map for the replay:', e); }
    if (this.dead) return;
    this.wait.hidden = true;
    this.at = -TITLE_MS;
    this.play();
  }

  private async warmUp(map: Maplibre) {
    const until = Date.now() + 12_000, line = this.wait.querySelector('i')!;
    const idle = (ms: number) => new Promise<void>((done) => { const t = setTimeout(done, ms); map.once('idle', () => { clearTimeout(t); done(); }); });
    await idle(6_000);
    if (!map.isStyleLoaded()) return;
    const stops = this.line.pieces.flatMap((p) => (p.style === 'opening' ? [p.start, p.start + p.ms * 0.36, p.start + p.ms * 0.9] : p.style === 'closing' ? [p.start, p.start + p.ms * 0.9] : p.style === 'reveal' ? lapOf(this.r, p.shot!).at.map((k) => p.start + p.ms * k) : p.style === 'recall' ? [p.start + p.ms * 0.25, p.start + p.ms * 0.8] : p.shot && spotMs(p.shot) ? [p.start + 800, this.line.keyOf(p)] : [p.shot ? this.line.keyOf(p) : p.start + p.ms / 2]));
    // With the buildings in hand, it can pick angles that they don't block.
    const close = stops.map((at) => this.line.cameraAt(at)).filter((c) => c.zoom > 15.5), { city } = this;
    if (city && !city.broken) {
      await Promise.race([Promise.all([this.r.start, ...close].map((c) => city.prepare(c, 350))), new Promise((done) => setTimeout(done, 6_000))]);
      if (this.dead) return;
      this.steer();
      const saved = new Map<number, LatLng | null>();
      this.line.kerbs = ({ trip }) => this.stopsOf(trip!).map((k) => k && (Math.atan2(k.way[0], -k.way[1]) * 180) / Math.PI) as [number | null, number | null];
      this.line.shown = (who, film) => this.riderAt(who, film, saved);
      this.line.look((c, eye, p, up) => city.hidden(c, eye, p, up), (p) => city.street(p));
    }
    for (const [i, at] of stops.entries()) {
      if (this.dead || Date.now() > until) return;
      const c = this.line.cameraAt(at);
      map.jumpTo({ center: [c.lng, c.lat], zoom: c.zoom, pitch: c.pitch, bearing: c.bearing });
      if (c.zoom > CITY_FROM) await Promise.race([this.city?.prepare(c, 900), new Promise((done) => setTimeout(done, 1_500))]);
      line.style.width = `${((i + 1) / stops.length) * 100}%`;
      await idle(1_200);
    }
    // Anything that came too late to be looked at before.
    if (!this.dead && this.steer()) this.line.frame({ w: this.el.clientWidth, h: this.el.clientHeight });
  }
  private steered = new Set<Piece>();
  /** Wherever people are big enough to see, moves their routes out of any buildings. Says whether anything changed. */
  private steer(): boolean {
    const { city, r, line } = this;
    if (!city || city.broken) return false;
    let any = false;
    // A flag is often pinned to the middle of whatever it's named after, so it stands outside instead.
    for (const flag of r.flags) {
      const to = city.outside(flag);
      if (to === flag) continue;
      for (const x of line.pieces) if (x.shot?.place && distanceM(x.shot.place, flag) < 1) (x.shot as { place: LatLng }).place = { lat: to.lat, lng: to.lng };
      Object.assign(flag, { lat: to.lat, lng: to.lng }); any = true;
    }
    for (const x of line.pieces) {
      if (this.steered.has(x)) continue;
      // Only the part of the clip that's close up.
      const films = Array.from({ length: 41 }, (_, k) => x.start + (x.ms * k) / 40).filter((f) => line.cameraAt(f).zoom > PEOPLE_FROM - 0.5);
      if (!films.length) { this.steered.add(x); continue; }
      const middle = line.cameraAt(films.at(-1)!), from = line.gameAt(films[0]) - 12_000, to = line.gameAt(films.at(-1)!) + 12_000, [mx, my] = city.local(middle);
      if (!city.ready(mx, my, 10)) continue;
      this.steered.add(x);
      if (to - from > 20 * 60_000) continue;
      r.routes.forEach((route, i) => {
        const close = [from, (from + to) / 2, to].some((t) => { const p = whereAt(route, t); return !!p && distanceM(p, middle) < 260; });
        if (!close || route.length < 2) return;
        // A second at a time, and a stretch at a time if they went underground.
        let run: { x: number; y: number; at: number }[] = [];
        const done = () => {
          if (run.length > 2 && run.some((p) => city.isWall(p.x, p.y))) {
            const a = run[0].at, b = run.at(-1)!.at, kept = (r.routes as Step[][])[i], fixed = keepOut(run, (u, v) => city.isWall(u, v)).map((p): Step => ({ ...city.place(p.x, p.y), at: p.at }));
            (r.routes as Step[][])[i] = [...kept.filter((s) => s.at < a || (s.at === a && s.gap)), ...fixed.filter((s) => s.at !== a || !kept.some((k) => k.at === a && k.gap)), ...kept.filter((s) => s.at > b)];
            any = true;
          }
          run = [];
        };
        for (let at = Math.max(from, route[0].at); at <= Math.min(to, route.at(-1)!.at); at += 1_000) { const p = whereAt(route, at)!; if (p.gap) { done(); continue; } const [u, v] = city.local(p); run.push({ x: u, y: v, at }); }
        done();
      });
    }
    return any;
  }

  private play() {
    if (this.at >= this.line.ms) this.at = 0;
    this.leaveEnd();
    this.playing = true;
    this.last = performance.now();
    this.awake.start();
    this.wake();
    this.drawPlay();
  }
  private pause() { this.playing = false; this.noises.under(''); this.music.stop(); this.awake.stop(); this.el.classList.remove('idle'); this.drawPlay(); }
  private seek(film: number) { this.at = film; this.chimed = film; this.heard.clear(); this.step(); }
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
      this.at += Math.min(500, now - this.last);
      if (this.at >= this.line.ms) { this.at = this.line.ms; this.playing = false; this.awake.stop(); this.el.classList.remove('idle'); this.drawPlay(); this.showEnd(); }
      if (now > this.busyUntil) this.el.classList.add('idle');
    }
    this.last = now;
    const ctx = this.quiet || (!this.playing && !this.toTheEnd) ? null : this.host.sounds.running;
    if (ctx) this.music.follow(ctx, this.toTheEnd ? (this.line.ms + now - this.stood) / 1000 : this.at / 1000);
    // Nothing behind the map of the game needs drawing.
    if (this.wait.hidden && !this.atlas) this.step();
    requestAnimationFrame(this.frame);
  };

  private step() {
    const film = Math.max(0, this.at);
    if (!this.end.hidden) this.crown.step(this.champions.has(this.line_[this.front]) && !this.board.classList.contains('away'), this.drop - this.board.offsetHeight, performance.now(), this.calm);
    if (!this.end.hidden && this.city && this.ring) { this.inset.hide(); this.stageEnd(); this.map!.triggerRepaint(); return; }
    this.stageCity(film);
    if (this.map && !this.free) {
      const c = this.line.cameraAt(film);
      this.map.jumpTo({ center: [c.lng, c.lat], zoom: c.zoom, pitch: c.pitch, bearing: c.bearing, padding: { top: 0, left: 0, right: 0, bottom: 0 } });
    }
    this.map?.triggerRepaint();
    this.drawInset(film);
    if (this.playing && !this.quiet) this.noise(film);
    if (!this.map) this.draw();
    this.words(film);
  }

  /** A little map with street names, whenever the camera is down among them. */
  private drawInset(film: number) {
    const { map, city, r } = this, zoom = map?.getZoom() ?? 0;
    if (!map || !city || city.broken || figured(zoom) < 0.5 || this.at < 0 || !this.photos.hidden) { this.inset.hide(); return; }
    const c = map.getCenter(), at = this.line.gameAt(film), { shot } = this.line.pieceAt(film), middle = { lat: c.lat, lng: c.lng };
    const dots = r.players.flatMap((_, i) => {
      const p = seenAt(r.routes[i], at);
      if (!p) return [];
      const star = !!shot?.who.includes(i), from = at - 45_000, first = star ? whereAt(r.routes[i], from) : null;
      return [{ ...(this.spots[i] ?? p), star, runner: sideAt(r, i, at) === 'runner', trail: first && !first.gap && !r.routes[i].some((s) => s.gap && s.at > from && s.at <= at) ? [first, ...r.routes[i].filter((s) => s.at > from && s.at < at), p] : [] }];
    });
    this.inset.show(city, middle, { bearing: map.getBearing(), away: (1.5 * this.el.clientHeight * 78_271.517 * Math.cos((c.lat * Math.PI) / 180) * Math.sin((map.getPitch() * Math.PI) / 180)) / 2 ** zoom }, dots, this.el.classList.contains('grand'));
  }

  private stageCity(film: number) {
    const { city } = this;
    if (!city) return;
    const at = this.line.gameAt(film), x = this.line.pieceAt(film), c = this.line.cameraAt(film);
    city.time = film / 1000 + 20;
    const zoom = this.map?.getZoom() ?? c.zoom;
    // Races and meetings go up to a flat map, even if nobody has far to go.
    const flat = x.shot && spotMs(x.shot) ? clamp((22 - c.pitch) / 16) : 0;
    city.flatness = Math.max(flat, clamp((CITY_BY - zoom) / (CITY_BY - CITY_FROM)));
    this.flatten(city.flatness > 0.5);
    city.watching = c; city.red = 0.6 - 0.32 * clamp((zoom - 16.5) / 2.5); city.prune = x.shot ? clamp((zoom - 17.6) / 0.8) : 0; city.under = zoom > 17 && !roadAt(c);
    city.wall = this.line.wallAt(film).now;
    this.stagePeople(film, at, zoom);
    const spot = (i: number) => this.spots[i] ?? whereAt(this.r.routes[i], at);
    city.cuts = this.line.cutsAt(film).flatMap(({ who, cut }) => { const p = spot(who); return p && cut > 0.01 ? [{ lat: p.lat, lng: p.lng, cut }] : []; });
    city.watched = [c, ...(x.shot?.who ?? []).slice(0, 3).flatMap((i) => spot(i) ?? [])];
    city.places = this.lights(film, at, this.street);
    city.places.push(...this.beams);
  }
  /** The ordinary map's colours when it's zoomed right out, and the real light when it isn't. */
  private flatten(flat: boolean) {
    if (flat === this.flat || !this.map?.isStyleLoaded()) return;
    this.flat = flat;
    for (const { id, name, value } of flat ? this.paints.flat : this.paints.lit) if (this.map.getLayer(id)) this.map.setPaintProperty(id, name as 'fill-color', value as string);
    if (this.map.getLayer('zone')) this.map.setPaintProperty('zone', 'fill-opacity', flat ? 0.3 : 0.34 - 0.18 * clamp((this.map.getZoom() - 16.5) / 2.5));
  }

  /** How much people are figures at the moment, and not dots, and where each of them is standing. */
  private street = 0;
  private spots: (LatLng | undefined)[] = [];
  private beams: Lit[] = [];
  /** Who is on a bus at the moment. */
  private aboard: (Bus | undefined)[] = [];
  /** Where a bus is, and which way it's pointing: at the kerb by each stop, and in the left-hand lane in between. */
  private busAt(t: Trip, at: number, film: number, x: Piece): Bus | null {
    const city = this.city!, route = this.r.routes[t.who], S = BUS_SCALE, p = (film - x.start) / x.ms, star = x.shot?.trip === t, now = whereAt(route, at);
    const phase = !star ? 'on' : p < BUS_GO ? 'before' : p >= BUS_THERE ? 'after' : 'on';
    if (!now || (!star && (at < t.from || at >= t.to)) || (star && p < 0.02)) return null;
    const [first, last] = this.stopsOf(t), behind = -(BUS.long / 2 - BUS.door) * S, [x0, y0] = city.local(now);
    const open = (k: Stood, way: number, most: number) => { let d = 0; while (d < most && !city.isWall(...beside(k, behind + way * (d + 9), k.lane))) d += 3; return d; };
    const done = (k: Stood, s: number): Bus => { const [u, v] = beside(k, behind + s, k.lane); return { x: u, y: v, way: k.way, route: t.route ?? '', sign: t.sign ?? '', big: 1, ground: 0 }; };
    if (phase === 'before') { if (!first) return null; const far = open(first, -1, 42), v = clamp((p - 0.02) / 0.15); return done(first, -far * (1 - v) ** 2); }
    if (phase === 'after') { if (!last) return null; const far = open(last, 1, 70), v = clamp((p - 0.92) / 0.08); return done(last, 0.3 * far * v * v); }
    let way: [number, number] = first?.way ?? [1, 0];
    for (const s of [3, 7, 15, 40]) { const a = whereAt(route, Math.max(t.from, at - s * 1_000)), b = whereAt(route, Math.min(t.to, at + s * 1_000)); if (a && b && distanceM(a, b) > 4) { const [ax, ay] = city.local(a), [bx, by] = city.local(b), l = Math.hypot(bx - ax, by - ay); way = [(bx - ax) / l, (by - ay) / l]; break; } }
    let out: Bus = { x: x0 + way[1] * 2.3, y: y0 - way[0] * 2.3, way, route: t.route ?? '', sign: t.sign ?? '', big: 1, ground: 0 };
    // Away from one stop and up to the next without jumping across the road.
    for (const [k, when] of [[first, t.from], [last, t.to]] as const) {
      const from = k && whereAt(route, when), gone = from ? distanceM(from, now) : Infinity, near = 1 - ease(clamp((gone - 4) / 42));
      if (!k || near <= 0) continue;
      const stopped = done(k, (k === first ? 1 : -1) * Math.min(gone, 46)), mix = (a: number, b: number) => a + (b - a) * near, u = mix(out.way[0], stopped.way[0]), v = mix(out.way[1], stopped.way[1]), l = Math.hypot(u, v) || 1;
      out = { ...out, x: mix(out.x, stopped.x), y: mix(out.y, stopped.y), way: [u / l, v / l] };
    }
    return out;
  }
  /** Where someone is really drawn in a clip about a bus. */
  private riderAt(who: number, film: number, saved: Map<number, LatLng | null>): LatLng | null {
    const x = this.line.pieceAt(film), key = Math.round(film / 50);
    if (x.shot?.trip?.who !== who) return null;
    let p = saved.get(key);
    if (p === undefined) { const b = this.boarding(x, film, who) ? null : this.busAt(x.shot.trip, this.line.gameAt(film), film, x); saved.set(key, (p = b ? this.city!.place(b.x, b.y) : this.boarding(x, film, who)?.spot ?? null)); }
    return p;
  }
  private stopsOf(t: Trip): [Stood | null, Stood | null] {
    const at = (when: number, k: 0 | 1) => { const p = t.ends?.[k] ?? whereAt(this.r.routes[t.who], when); return p ? this.city!.stopNear(p, 45) : null; };
    return [at(t.from, 0), at(t.to, 1)];
  }
  /** Someone waiting for a bus, getting on it, or getting off at the other end. */
  private boarding(x: Piece, film: number, i: number): { spot: LatLng; facing: number; walk: number; solid: number } | null {
    const t = x.shot?.trip, p = (film - x.start) / x.ms;
    if (!t || t.who !== i || (p >= BUS_GO && p < BUS_THERE)) return null;
    const [first, last] = this.stopsOf(t), k = p < BUS_GO ? first : last;
    if (!k) return null;
    const to = (s: number, w: number) => this.city!.place(...beside(k, s, w)), wait = [-1.5, this.city!.isWall(...beside(k, -1.5, -1.5)) ? 0.1 : -0.9] as const, door = [0.1, k.lane - (BUS.wide / 2) * BUS_SCALE + 0.2] as const, along = (Math.atan2(k.way[0], -k.way[1]) * 180) / Math.PI;
    const q = p < BUS_GO ? clamp((p - 0.215) / 0.07) : 1 - clamp((p - 0.765) / 0.07), inn = q > 0 && q < 1;
    return { spot: to(wait[0] + (door[0] - wait[0]) * q, wait[1] + (door[1] - wait[1]) * q), facing: inn ? along + (p < BUS_GO ? 68 : -112) : p < BUS_GO ? along + 150 : along - 25, walk: inn ? 1 : 0, solid: clamp((1 - q) / 0.15) };
  }
  /** Which way everyone last faced, for when they're standing still. */
  private faced: number[] = [];
  /** Who does something special in this clip, and when it began. */
  private acting(film: number): { who: number; what: Parameters<typeof act>[0]; since: number }[] {
    const { pieces } = this.line, now = this.line.pieceAt(film), x = now.shot ? now : pieces[pieces.indexOf(now) - 1], shot = x?.shot;
    if (!shot) return [];
    if (shot.setup) return [];
    const since = (film - this.line.keyOf(x)) / 1000, { who } = shot;
    if (x.style === 'snap') { const at = (film - x.start - x.ms * SHUTTER) / 1000; return at < 2 && at > -3 ? who.slice(0, 1).map((i) => ({ who: i, what: 'photo' as const, since: at })) : []; }
    // Making themselves small, from just before the chaser gets there. And reading what the challenge is.
    if (shot.kind === 'hide' && now.shot && since > -3.6) return [{ who: who[0], what: 'duck', since: since + 3.6 }];
    if (x.style === 'clock' && (film - x.start) / x.ms < CLOCK_UP + 0.06) return [{ who: who[0], what: 'photo', since: -1 }];
    if (since < 0 || (!now.shot && film - now.start > 900)) return [];
    const all = (what: Parameters<typeof act>[0], list = who) => list.map((i) => ({ who: i, what, since })), name = (i: number) => this.r.players[i].name;
    if (shot.scene) return all(shot.scene, shot.kind === 'trap' ? who.slice(0, 1) : who);
    switch (shot.kind) {
      case 'caught': { const last = x === pieces.at(-1), runners = who.filter((i) => this.r.players[i].side === 'runner' && !(this.r.players[i].caught! < shot.key)), by = who.filter((i) => !runners.includes(i)); return last && this.r.game === 'zombies' ? all('won', runners) : [...all('caught', runners), ...(last ? all('won', by) : all('surprise', by))]; }
      case 'escaped': case 'survived': case 'meet': case 'challenge': return all('won');
      case 'found': return all('glad', who.slice(0, 1));
      case 'race': return all('won', who.filter((i) => shot.title.startsWith(name(i))));
      case 'potato': return all('blast');
      case 'lost': return all('gutted');
      case 'dare': return all(/fails/.test(shot.title) ? 'gutted' : 'glad', who.slice(0, 1));
      case 'late': return all('gutted');
      case 'uturn': return all('surprise', who.slice(0, 1));
      case 'cross': return all('surprise');
      case 'pass': case 'close': return all('surprise', shot.kind === 'pass' ? who.slice(1) : who.slice(0, 1));
      default: return [];
    }
  }
  /** Little people in place of the dots, once the camera is down in the street. */
  private stagePeople(film: number, at: number, zoom: number) {
    const city = this.city!, { r } = this, solid = figured(zoom), people: Figure[] = [], bursts: Burst[] = [], posts: Post[] = [];
    this.beams = []; this.spots = []; this.street = solid; this.aboard = [];
    const c = this.map!.getCenter(), pixel = (78_271.517 * Math.cos((c.lat * Math.PI) / 180)) / 2 ** zoom, now_ = this.line.pieceAt(film), buses: Bus[] = [];
    if (city.flatness < 1) for (const t of r.trips) {
      const b = t.mode === 'bus' ? this.busAt(t, at, film, now_) : null;
      if (!b) continue;
      const here = city.place(b.x, b.y), p = (film - now_.start) / now_.ms;
      Object.assign(b, { ground: roadAt(here), big: Math.max(1, (44 * pixel) / (BUS.long * BUS_SCALE)) }); buses.push(b);
      // Waiting for it, or already off it.
      if (now_.shot?.trip === t && (p < BUS_GO || p >= BUS_THERE)) continue;
      this.aboard[t.who] = b; this.spots[t.who] = here; this.heads[t.who] = { ...here, up: b.ground + BUS.high * BUS_SCALE * b.big + 0.3 };
    }
    Object.assign(city, { people, bursts, posts, buses });
    if (!solid) return;
    const high = Math.max(TALL_M, LEAST_PX * pixel), big = high / TALL_M;
    const x = this.line.pieceAt(film), acts = this.acting(film), { shot } = x, camera = this.map!.getBearing() + 180, soon = this.line.gameAt(film + 120);
    r.players.forEach((_, i) => {
      const seen = seenAt(r.routes[i], at), now = seen ?? (shot?.kind === 'start' ? whereAt(r.routes[i], at) : null), faint = shot?.kind === 'start' ? 1 : seen?.solid ?? 0;
      if (!now || this.aboard[i]) return;
      const a = whereAt(r.routes[i], at - 9_000), b = whereAt(r.routes[i], at + 9_000), next = whereAt(r.routes[i], Math.max(at, soon));
      if (a && b && distanceM(a, b) > 4) this.faced[i] = bearingDeg(a, b);
      // Everyone has their own spot when they're together, so nobody stands inside anyone else.
      const near = Math.min(...r.players.map((_, k) => { const q = k === i ? null : whereAt(r.routes[k], at); return q && !q.gap ? distanceM(q, now) : Infinity; }));
      let spot = travel(now, i * 137.5, 0.85 * Math.sqrt(i + 0.6) * big * clamp((8 - near) / 4));
      const clear = (to: LatLng, base: LatLng): LatLng => { for (const k of [1, 0.75, 0.5, 0.25]) { const q = { lat: base.lat + (to.lat - base.lat) * k, lng: base.lng + (to.lng - base.lng) * k }; if (!city.isWall(...city.local(q))) return q; } return city.outside(base); };
      spot = clear(spot, now);
      if (x.style === 'opening') {
        // Lined up for the camera, runners in front and chasers behind, until they set off.
        const gone = clamp((distanceM(now, r.start) - 6) / 25), side = r.players.map((p, k) => ({ p, k })).filter(({ p }) => p.side === r.players[i].side), n = side.findIndex(({ k }) => k === i), way = lineUp(x), row = Math.floor(n / 4), inRow = Math.min(4, side.length - row * 4);
        // No more than four across, or the ends of the line would be inside the buildings on either side.
        const place = travel(travel(r.start, way + 90, ((n % 4) - (inRow - 1) / 2 + (row % 2) * 0.5) * 2.3 * big), way, (row * 2 + (r.players[i].side === 'chaser' ? 2.6 + 2 * Math.floor((r.players.filter((p) => p.side === 'runner').length - 1) / 4) : 0)) * big);
        spot = clear({ lat: place.lat + (spot.lat - place.lat) * gone, lng: place.lng + (spot.lng - place.lng) * gone }, gone < 1 ? r.start : now);
      }
      // Beside the flag, looking up at it.
      const posing = x.style === 'snap' && i === shot!.who[0] && film < this.line.keyOf(x);
      if (posing) spot = clear(travel(shot!.place!, snapAt(x) - 90, 3), shot!.place!);
      const bus = this.boarding(x, film, i);
      if (bus) spot = bus.spot;
      const ground = roadAt(spot);
      this.spots[i] = spot;
      const mine = acts.find((a) => a.who === i), step = next && faint === 1 ? distanceM(now, next) : 0;
      const walk = bus ? bus.walk : x.style === 'opening' && film < x.start + x.ms * 0.42 ? 0 : Math.min(1, step / 0.25), stride = (film / 1000) * 9 + i * 1.9;
      const pose = { lift: Math.abs(Math.cos(stride)) * 0.12 * walk, spin: 0, roll: 0, tip: -0.13 * walk, squash: 1, arms: 0, gait: walk, stride };
      let facing = this.faced[i] ?? camera, phone = false;
      if (walk < 0.5 || mine) facing = camera + (i % 3 - 1) * 22;
      // Side on, it's easier to see someone's shoulders drop.
      if (mine?.what === 'caught') facing = camera + 62 * (i % 2 ? 1 : -1);
      if (posing) facing = snapAt(x) + 118;
      if (bus) facing = bus.facing;
      if (mine && mine.since < 7) {
        const doing: Act = act(mine.what, this.calm ? 1 : mine.since);
        if (!this.calm) Object.assign(pose, doing.pose);
        const over = mine.what === 'won' && !!shot && ['escaped', 'survived', 'caught'].includes(shot.kind) && x === this.line.pieces.at(-1);
        for (const bit of over ? [...doing.bits, confetti(r.players[i].side)] : doing.bits) bursts.push({ ...spot, ground, ...bit, age: mine.since - (bit.since ?? 0), big });
        phone = !!doing.phone;
        if (doing.posts) for (let k = 0; k < doing.posts.n; k++) posts.push({ ...travel(spot, (k * 360) / doing.posts.n, 1.7 * big), ground, ink: doing.posts.ink, high: 2.1 * big * doing.posts.up });
        if (doing.beam) this.beams.push({ ...spot, r: 7 * big, colour: doing.beam.ink, power: doing.beam.power, beam: true, narrow: 1.5 * big });
      }
      people.push({ ...spot, ...pose, ground, high, chaser: sideAt(r, i, at) === 'chaser', facing, solid: solid * faint * (bus?.solid ?? 1), hat: r.players[i].hat, phone });
      this.heads[i] = { ...spot, up: ground + high * (r.players[i].hat ? 1.08 + (TALL_HATS.has(r.players[i].hat!.hat) ? 0.3 : 0.14) : 1.08) + pose.lift * big };
    });
  }
  /** Whatever can be heard at this moment. */
  private noise(film: number) {
    const x = this.line.pieceAt(film), { shot } = x, { noises, heard } = this, key = this.line.keyOf(x), once = (what: string, at: number, play: () => void) => { const id = `${x.start}${what}`; if (film >= at && film < at + 400 && !heard.has(id)) { heard.add(id); play(); } };
    if (!shot) { if (x.join !== 'fade') once('fly', x.start, () => noises.fly(x.ms / 1000)); }
    // A build-up and the moment itself are cut together with a thud.
    if (x.cut && x.hard && shot) once('cut', x.start, () => noises.thud(0.55));
    if (shot && spotMs(shot)) once('spot', x.start + 980, () => noises.thud(0.7));
    if (x.style === 'snap') { once('snap', x.start + x.ms * SHUTTER, () => noises.shutter()); once('flag', key, () => noises.cloth()); }
    if (shot?.beats && x.style !== 'recall') { const { beat, i } = beatAt(x, film); noises.under(beat.mode === 'walk' || beat.mode === 'rest' ? '' : beat.mode); const from = x.start + shot.beats.slice(0, i).reduce((n, b) => n + b.ms, 0); if (beat.mode === 'bus' || beat.mode === 'train') once(`beat${i}`, from, () => (beat.mode === 'bus' ? noises.bell() : noises.doors())); }
    else if (x.style === 'ride') { const p = (film - x.start) / x.ms; noises.under((p > 0.02 && p < 0.16) || (p > BUS_GO && p < BUS_THERE) || p > 0.92 ? 'bus' : ''); for (const [what, at] of [['on', 0.17], ['off', BUS_THERE]] as const) once(what, x.start + x.ms * at, () => noises.air()); once('bell', x.start + x.ms * (BUS_THERE - 0.09), () => noises.bell()); }
    else noises.under('');
    // A heartbeat, quicker each time.
    if (shot?.setup && ['stalk', 'prey', 'above', 'shoulder'].includes(x.style)) for (let t = 150, k = 0; t < x.ms; t += Math.max(520, 980 - 90 * k++)) once(`heart${k}`, x.start + t, () => noises.heart(0.5 + (0.5 * t) / x.ms));
    if (shot?.photos?.length && x.style !== 'snap') once('photo', this.photoFrom(x), () => noises.shutter());
    const city = this.city, solid = city ? this.street : 0;
    if (!city || !shot || solid < 0.6) return;
    if (shot.setup) { /* Nothing has happened yet. */ } else if (shot.scene) once('scene', key, () => noises.scene(shot.scene!));
    if (shot.kind === 'caught' && !shot.setup) once('kick', key + 3_050, () => noises.scuff());
    const w = this.el.clientWidth;
    let said = 0;
    city.people.forEach((f, i) => {
      const foot = Math.floor(f.stride / Math.PI), before = this.feet[i];
      this.feet[i] = foot;
      if (f.gait < 0.45 || f.lift > 0.3 || before === undefined || before === foot || said > 2) return;
      const s = city.project(f, 1);
      if (!s || s.x < -40 || s.x > w + 40) return;
      said++;
      noises.step((s.x / w) * 2 - 1, solid * Math.min(1, 2 ** (this.map!.getZoom() - 20)));
    });
  }
  private heads: (LatLng & { up: number })[] = [];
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
    // What a race or a meeting is about, until somebody gets there.
    const intro = shot?.intro && this.at >= 0 && film < key - 120 ? shot.intro : null;
    const on = !!shot && this.at >= 0 && (!!intro || shot.setup ? !!shot.title : !SURPRISE.has(shot.kind) || shot.key <= shot.from || film >= key - 120);
    // The fact comes in once there's been time to read the rest.
    const later = on && !intro && !!shot!.fact && film > Math.max(x.start, SURPRISE.has(shot.kind) ? key : 0) + 2_600;
    const beat = !shot?.beats ? null : x.style === 'recall' ? recallAt(x, film) : beatAt(x, film);
    const name = !on ? '' : intro ? `intro ${x.start}` : shot.setup || shot.kind === 'alone' ? `setup ${shot.title}` : `${x.start}${later ? 'b' : ''}${beat ? `,${beat.i}` : ''}`;
    this.intro.hidden = this.at >= 0;
    // The black bars are for close-ups, so they wait until the camera is down with everyone.
    this.el.classList.toggle('grand', (['opening', 'closing', 'finale'].includes(x.style) || !!shot?.setup) && !!this.end.hidden && this.line.cameraAt(film).zoom > PEOPLE_BY);
    this.black.style.opacity = x.join === 'fade' ? String(Math.min(1, 1.35 * (1 - Math.abs(2 * ((film - x.start) / x.ms) - 1)))) : '0';
    this.time.textContent = clock(this.line.gameAt(film));
    this.slide.value = String(film);
    this.slide.style.setProperty('--done', `${(film / this.line.ms) * 100}%`);
    if (!this.end.hidden) return;
    this.holdUp(x, film);
    if (this.shown === name) return;
    const same = name && this.shown.replace(/b|,\d+$/g, '') === `${x.start}`;
    this.shown = name;
    this.card.hidden = !on;
    if (!shot || !on) return;
    // Until it happens, the colour and the label would give it away.
    const [colour, , label] = shot.setup ? ['#ffc21a', 'pin', 'Building up'] : LOOK[shot.kind] ?? LOOK.power;
    this.card.style.setProperty('--tone', colour);
    const [small, strong, span] = this.card.children;
    small.textContent = shot.meanwhile && !intro ? 'Meanwhile' : label; small.classList.toggle('sr', !shot.meanwhile && !intro);
    strong.replaceChildren(...this.named(intro?.title ?? shot.title, this.line.gameAt(film)));
    span.replaceChildren(...this.named(intro?.words ?? (later ? shot.fact : shot.words), this.line.gameAt(film)));
    this.legs.hidden = !beat;
    if (beat) {
      // Each ride is added to the row as it happens.
      const rides = shot.beats!.slice(0, beat.i + 1).filter((b) => b.mode === 'bus' || b.mode === 'train'), now = beat.beat;
      // Looking back, it's all over in two seconds, so there's only time to say what it adds up to.
      const say = x.style === 'recall' ? shot.beats!.at(-1)! : now;
      strong.replaceChildren(...this.named(say.mode === 'walk' && !rides.length ? shot.title : say.name, this.line.gameAt(film))); span.textContent = say.words;
      this.legs.replaceChildren(...rides.map((b) => { const chip = make('i', b === now ? 'on' : '', b.name.replace(/ line$/, '')); chip.style.background = b.colour; chip.style.color = wordsOn(b.colour); return chip; }));
      if (!this.calm && (now.mode === 'bus' || now.mode === 'train')) (this.legs.lastElementChild as HTMLElement | null)?.animate([{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }], 350);
    }
    if (same && beat) return;
    if (same) { span.getAnimations().forEach((a) => a.cancel()); if (!this.calm) span.animate([{ opacity: 0 }, { opacity: 1 }], 350); return; }
    if (this.playing && !this.quiet && !shot.setup && !intro && this.chimed !== x.start) {
      this.chimed = x.start;
      const tune = SOUND[shot.kind];
      if (tune) this.host.sounds.play(CHIMES[tune], []);
    }
  }

  /** Holds up any photos, filling most of the screen, and then throws them off the side of it. */
  private holdUp(x: Piece, film: number) {
    const { shot } = x, { photos } = this, from = this.photoFrom(x), off = (film - (x.style === 'snap' ? x.start + x.ms * (SNAP - 0.06) : x.start + x.ms - 1_050)) / 1_000, on = !!shot?.photos?.length && this.at >= 0 && film >= from && off < 0.95;
    if (!on) { photos.hidden = true; return; }
    if (photos.dataset.of !== String(x.start)) {
      photos.dataset.of = String(x.start);
      photos.replaceChildren(...shot!.photos!.slice(0, 2).map(({ jpeg, caption, by }) => {
        const card = make('figure'), img = make('img') as HTMLImageElement, words = make('figcaption', '', caption || (shot!.kind === 'flag' ? '' : this.r.players[by].name));
        img.alt = shot!.kind === 'flag' ? `Photo of the flag at ${caption}` : `Photo by ${this.r.players[by].name}`;
        img.src = `data:image/jpeg;base64,${jpeg}`;
        card.append(img, words);
        return card;
      }));
      photos.classList.toggle('two', photos.childElementCount > 1);
    }
    // A little the other way first, like a card being flicked. Two go one after the other.
    [...photos.children].forEach((card, k) => { const t = clamp((off - k * 0.14) / 0.75), way = k ? 1 : -1, far = t * t * (2.7 * t - 1.7) * 1.5; (card as HTMLElement).style.transform = this.calm || !t ? '' : `translate(${way * far * 100}vw, ${-far * 18}vh) rotate(${way * far * 38}deg)`; });
    photos.hidden = false;
  }
  private photoFrom(x: Piece) { return x.style === 'snap' ? x.start + x.ms * SHUTTER + 260 : this.line.keyOf(x) + 1_700; }

  /** Players' names in the colour of their side, so it's clear who is who. */
  private named(words: string, at: number): (Node | string)[] {
    const names = this.r.players.map((p) => p.name).filter(Boolean).sort((a, b) => b.length - a.length);
    if (!names.length) return [words];
    const parts = words.split(new RegExp(`(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g')), letter = /[\p{L}\p{N}]/u;
    return parts.map((w, k) => {
      const i = this.r.players.findIndex((p) => p.name === w);
      // "Sam" isn't in "Samuel".
      return i < 0 || letter.test((parts[k - 1] ?? '').slice(-1)) || letter.test((parts[k + 1] ?? '').slice(0, 1)) ? w : make('b', sideAt(this.r, i, at - 1_000), w);
    });
  }

  // ---------- Drawing ----------

  /** Buildings with windows and real light, in place of the map's own plain blocks. */
  private addCity() {
    const map = this.map!, city = this.city!;
    map.addLayer(city, 'towers');
    if (city.broken) { map.removeLayer('city'); this.city = null; } else map.setLayoutProperty('towers', 'visibility', 'none');
  }
  /** When the exits show. If they have a clip, that's when everyone finds out. */
  private opened(film: number): number {
    const at = this.r.moments.find((m) => m.kind === 'exits')?.at ?? Infinity, clip = this.line.pieces.find((p) => p.style === 'reveal');
    return clip && film < clip.start + 250 ? Infinity : at;
  }
  /** What to light up right now: flags, traps, exits, and wherever this clip is about. */
  private lights(film: number, at: number, street: number): Lit[] {
    const { r } = this, x = this.line.pieceAt(film), { shot } = x, key = this.line.keyOf(x), out: Lit[] = [];
    // Swells towards the moment, then fades slowly.
    const swell = shot?.setup ? 0.35 : film < key ? Math.max(0, 1 - (key - film) / 1_800) * 0.7 : Math.max(0.25, 1 - (film - key) / 2_600);
    const near = (p: LatLng) => shot?.place && Math.abs(shot.place.lat - p.lat) < 1e-4 && Math.abs(shot.place.lng - p.lng) < 1e-4;
    for (const f of r.flags) { const got = f.at !== null && at >= f.at; out.push({ ...f, r: 55, colour: got ? [0.1, 0.9, 0.35] : [1, 0.42, 0.08], power: shot?.kind === 'flag' && near(f) ? swell : 0.16, flag: got ? [0.03, 0.42, 0.13] : [0.78, 0.14, 0.02], beam: shot?.kind === 'flag' && !!near(f) }); }
    for (const t of r.traps) if (t.set <= at && (t.at === null || at < t.at + 180_000)) { const sprung = t.at !== null && at >= t.at; out.push({ ...t, r: t.r, colour: sprung ? [1, 0.1, 0.06] : [1, 0.6, 0.08], power: (near(t) ? Math.max(0.35, swell) : 0.3) * (1 - 0.8 * street), dome: true }); }
    const opened = this.opened(film);
    if (at >= opened) for (const e of r.exits) out.push({ ...e, r: 60, colour: [0.1, 1, 0.4], power: 0.6, beam: true });
    if (shot?.place && !['flag', 'trap', 'bus', 'dodge'].includes(shot.kind)) out.push({ ...shot.place, r: 60, colour: TINT[shot.kind] ?? [0.1, 0.75, 0.7], power: (shot.kind === 'start' ? 0.4 : swell) * (1 - 0.7 * street), beam: shot.kind !== 'start' && street < 0.5 });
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
    map.addSource('traps', { type: 'geojson', data: empty });
    map.addLayer({ id: 'traps', type: 'fill', source: 'traps', paint: { 'fill-color': '#ffc21a', 'fill-opacity': this.el.classList.contains('dark') ? 0.34 : 0.4 } }, map.getLayer('city') ? 'city' : 'towers');
    map.addLayer({ id: 'zone', type: 'fill', source: 'zone', paint: { 'fill-color': '#c4161c', 'fill-opacity': 0.34 } }, map.getLayer('city') ? 'city' : 'towers');
    map.addLayer({ id: 'ring', type: 'line', source: 'ring', paint: { 'line-color': '#ff4a3d', 'line-width': 5 } }, map.getLayer('city') ? 'city' : undefined);
    this.zoneSaid = this.trapsSaid = '';
  }
  private trapsSaid = '';
  /** The traps that are down at the moment. One that has gone off stays for a few minutes. */
  private trapsNow(at: number) { return this.r.traps.filter((t) => t.set <= at && (t.at === null || at < t.at + 180_000)); }
  /** The ground inside a trap is yellow, because its edge can be off the screen. */
  private drawTraps(at: number) {
    const source = this.map?.getSource('traps') as GeoJSONSource | undefined, now = this.trapsNow(at), said = now.map((t) => this.r.traps.indexOf(t)).join();
    if (!source || said === this.trapsSaid) return;
    this.trapsSaid = said;
    source.setData({ type: 'FeatureCollection', features: now.map((t) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [Array.from({ length: 49 }, (_, i) => { const p = travel(t, -i * 7.5, t.r); return [p.lng, p.lat]; })] } })) });
  }
  private drawZone(film: number) {
    const source = this.map?.getSource('zone') as GeoJSONSource | undefined;
    if (!source) return;
    const z = this.line.wallAt(film).now, said = z ? `${z.lat.toFixed(5)},${z.lng.toFixed(5)},${Math.round(z.r)}` : '';
    if (said === this.zoneSaid) return;
    this.zoneSaid = said;
    const ring = z ? Array.from({ length: 97 }, (_, i) => { const p = travel(z, -i * 3.75, z.r); return [p.lng, p.lat]; }) : null;
    source.setData({ type: 'FeatureCollection', features: ring ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-1, 51.1], [0.8, 51.1], [0.8, 51.9], [-1, 51.9], [-1, 51.1]], ring] } }] : [] });
    (this.map!.getSource('ring') as GeoJSONSource).setData({ type: 'FeatureCollection', features: ring ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring } }] : [] });
  }

  private draw() {
    if (this.dead) return;
    const film = Math.max(0, this.at), at = this.line.gameAt(film), x = this.line.pieceAt(film);
    this.drawZone(film);
    this.drawTraps(at);
    this.bloom();
    const k = Math.min(2, devicePixelRatio || 1), w = this.over.width / k, h = this.over.height / k;
    const c = this.over.getContext('2d')!;
    c.setTransform(k, 0, 0, k, 0, 0);
    c.clearRect(0, 0, w, h);
    if (!this.end.hidden) return;
    const see = this.lens(w, h);
    const { r } = this, shot = x.shot, street = this.city ? this.street : 0;

    const mark = (p: LatLng, colour: string, art: string, big = 1, seen = 1 - street, up = 0) => {
      const at_ = see(p), s = at_ && { x: at_.x, y: at_.y - up };
      if (!s || s.x < -40 || at_.y < -40 || s.x > w + 40 || s.y > h + 40 || seen <= 0) return;
      c.globalAlpha = seen;
      c.fillStyle = colour; c.strokeStyle = '#fff'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x, s.y - 26 * big); c.stroke();
      c.beginPath(); c.roundRect(s.x - 15 * big, s.y - 50 * big, 30 * big, 30 * big, 7); c.fill(); c.stroke();
      this.picture(c, art, s.x, s.y - 35 * big, 20 * big); c.globalAlpha = 1;
    };
    const circle = (p: LatLng, metres: number, colour: string, seen = 1 - 0.7 * street) => {
      const pts = Array.from({ length: 36 }, (_, i) => see(travel(p, i * 10, metres)));
      if (pts.some((q) => !q)) return;
      c.beginPath(); pts.forEach((q, i) => (i ? c.lineTo(q!.x, q!.y) : c.moveTo(q!.x, q!.y))); c.closePath();
      c.globalAlpha = this.city ? 0 : 0.25; c.fillStyle = colour; c.fill(); c.globalAlpha = seen; c.strokeStyle = colour; c.lineWidth = 2.5; c.stroke(); c.globalAlpha = 1;
    };
    const aim = this.city?.flatness !== 0 || shot?.kind === 'endgame' ? this.line.wallAt(film).aim : null;
    if (aim) { c.setLineDash([7, 7]); circle(aim, aim.r, '#c4161c'); c.setLineDash([]); }
    // Each has its own picture, so it's clear what someone is about to walk into.
    const about = (t: LatLng) => !!shot?.place && ['trap', 'dodge'].includes(shot.kind) && distanceM(shot.place, t) < 2;
    if (!this.city || this.city.flatness < 0.5) for (const t of this.trapsNow(at)) { const sprung = t.at !== null && at >= t.at; circle(t, t.r, sprung ? '#c4161c' : '#ffc21a', about(t) ? 1 : undefined); mark(t, sprung ? '#c4161c' : '#8a5200', t.icon ?? 'warn', about(t) ? 1.15 : 0.85, about(t) ? 1 : 1 - street); }
    // With the real city, flags are flags.
    if (this.at >= 0 && (!this.city || this.city.flatness > 0.5)) r.flags.forEach((f) => mark(f, f.at !== null && at >= f.at ? '#0f6b34' : '#c2410c', f.at !== null && at >= f.at ? 'tick' : 'flag'));
    const opened = this.opened(film);
    // Each one's sign pops up as the camera gets to it.
    if (at >= opened) {
      const lap = x.style === 'reveal' ? lapOf(r, shot!) : null;
      r.exits.forEach((e, i) => { const since = lap ? film - x.start - x.ms * lap.at[lap.exits.findIndex((o) => o.i === i)] + 1_050 : 1_000; if (since > 0) { const p = clamp(since / 320); mark(e, '#0f6b34', 'exit', (lap ? 1.45 : 1.1) * (p + 0.25 * Math.sin(Math.PI * p))); } });
    }
    if (at < 60_000) mark(r.start, '#1b3fa0', 'flag');
    if (shot?.place && !shot.setup && !['flag', 'start', 'trap', 'dodge'].includes(shot.kind)) {
      const spot = spotMs(shot), since = film - x.start - 650;
      if (!spot) mark(shot.place, LOOK[shot.kind]?.[0] ?? '#00706b', 'pin');
      // It drops in where they all have to get to, with a bounce.
      else if (since > 0) {
        const fall = clamp(since / 340), hop = since > 340 ? Math.abs(Math.sin(((since - 340) / 260) * Math.PI)) * Math.exp(-(since - 340) / 190) : 0, big = 1.1 + 0.9 * (1 - clamp((since - spot * 0.55) / 1_200));
        mark(this.line.spotOf(shot), LOOK[shot.kind][0], shot.kind === 'race' ? 'flag' : 'pin', big, film < x.start + spot * 1.4 ? fall : 1 - street, (1 - fall * fall) * 190 + hop * 34);
      }
    }

    // Trails: where everyone was over the last few seconds of film, fading out behind them.
    const people = r.players.map((p, i) => ({ p, i, now: whereAt(r.routes[i], at), side: sideAt(r, i, at), star: x.on !== undefined ? i === x.on : !shot || shot.who.includes(i) || !shot.who.length }));
    if (shot?.beats) { const now = x.style === 'recall' ? recallAt(x, film) : { ...beatAt(x, film), at }; if (now) this.drawTrek(c, see, shot, now.beat, now.i, now.at); }
    if (x.style === 'duel') this.drawDuel(c, see, x, at, street);
    if (x.style === 'ride') this.drawRide(c, see, shot!.trip!, at);
    const back = this.line.gameAt(Math.max(0, film - 2_600));
    for (const { i, side, now, star } of people) {
      if (!now || (star && (shot?.beats || x.style === 'duel' || x.style === 'ride' || (x.style === 'snap' && street > 0.3)))) continue;
      const colour = side === 'runner' ? '#ff6a1f' : '#3f6fff';
      const from = Math.min(back, at - 60_000), pts: { x: number; y: number; gap: boolean; at: number }[] = [];
      const push = (q: LatLng, gap: boolean, when: number) => { const s = see(q), last = pts.at(-1); if (!s) pts.length = 0; else if (!last || gap || when === at || Math.hypot(s.x - last.x, s.y - last.y) > 5) pts.push({ ...s, gap, at: when }); };
      const first = whereAt(r.routes[i], from);
      if (first) push(first, false, from);
      for (const s of r.routes[i]) if (s.at > from && s.at < at) push(s, !!s.gap, s.at);
      push(now, now.gap, at);
      c.lineCap = 'round'; c.lineJoin = 'round';
      if (pts.length > 1) this.trail(c, pts, colour, star ? 5.5 : 3.5, (star ? 0.9 : 0.45) * (1 - 0.72 * street), w, h);
    }

    // How far someone got, measured from the start.
    if (shot?.kind === 'far' && recallAt(x, film)?.beat.mode === 'rest') {
      const a = see(r.start), to = people[shot.who[0]]?.now, b = to && see(to);
      if (a && b) {
        c.setLineDash([3, 9]); c.lineCap = 'round'; c.strokeStyle = '#10162b'; c.lineWidth = 4; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); c.setLineDash([]);
        const far = `${(distanceM(r.start, to) / 1000).toFixed(1)} km`, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        c.font = '900 17px Overpass, sans-serif'; const wide = c.measureText(far).width + 18;
        c.fillStyle = '#10162b'; c.beginPath(); c.roundRect(mx - wide / 2, my - 13, wide, 26, 6); c.fill(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(far, mx, my + 1);
      }
    }

    // Before a race, a meeting or a showdown gets going, rings go out from everyone in it, and from where they have to be.
    const spot_ = shot ? spotMs(shot) : 0, rung = film - x.start - (spot_ ? 1_000 : 0);
    if (x.style === 'duel' && rung >= 0 && film - x.start < holdMs(shot!) + 300) for (const [k, p] of [...shot!.who.map((i) => people[i]?.now), spot_ ? this.line.spotOf(shot!) : shot!.place].entries()) {
      const s = p && see(p), q = (rung % 1_100) / 1_100;
      if (!s || (spot_ && k < shot!.who.length && street > 0)) continue;
      c.globalAlpha = (1 - q) * 0.9; c.strokeStyle = k < shot!.who.length ? '#ff6a1f' : LOOK[shot!.kind][0]; c.lineWidth = 6 * (1 - q) + 1; c.beginPath(); c.arc(s.x, s.y, 14 + 46 * q, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1;
    }
    // A ring bursts out from the moment itself. Not in a showdown, where it would say who's going to win.
    if (shot && !shot.setup && !['start', 'ride', 'far', 'trek', 'exits', 'showdown', 'found'].includes(shot.kind) && street < 1) {
      const since = film - this.line.keyOf(x), tie = shot.kind === 'lost' && shot.began !== undefined;
      // If nobody won a showdown, everyone is given away.
      for (const from of tie ? shot.who.map((i) => people[i]?.now) : [shot.who.length ? people[shot.who[0]]?.now : shot.place]) for (const late of tie ? [0, 220, 900, 1_120] : [0, 220]) {
        const s = from && see(from);
        if (!s || since < 0) continue;
        const p = (since - late) / 1_000;
        if (p <= 0 || p >= 1) continue;
        c.globalAlpha = (1 - p) * (1 - street); c.strokeStyle = LOOK[shot.kind]?.[0] ?? '#fff'; c.lineWidth = 7 * (1 - p) + 1;
        c.beginPath(); c.ellipse(s.x, s.y, 20 + 110 * p, (20 + 110 * p) * 0.6, 0, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1;
      }
    }

    // One flash, as the photo is taken.
    if (x.style === 'snap' && !this.calm) { const since = film - x.start - x.ms * SHUTTER; if (since >= 0 && since < 420) { c.fillStyle = `rgba(255,255,255,${0.8 * (1 - since / 420) ** 2})`; c.fillRect(0, 0, w, h); } }

    // Whoever it's about goes on top.
    const names: { x: number; y: number; words: string; colour: string }[] = [], spots: { x: number; y: number }[] = [];
    for (const { p, i, side, now, star } of [...people].sort((a, b) => Number(a.star) - Number(b.star))) {
      const s = now && see(now);
      const head = (street > 0.5 || this.aboard[i]) && this.heads[i] ? this.city!.project(this.heads[i], this.heads[i].up) : null;
      // Side by side rather than on top of each other, such as when someone is caught.
      if (s && star && !head && shot?.kind !== 'start') { while (spots.some((o) => Math.hypot(o.x - s.x, o.y - s.y) < 26)) s.x += 27; spots.push({ x: s.x, y: s.y }); }
      if (!s || s.x < -30 || s.y < -30 || s.x > w + 30 || s.y > h + 30) continue;
      // Chasers stand out more as someone gets away on a bus, and more still if they're close.
      const hunting = x.style === 'ride' && side === 'chaser' && now, bus = hunting ? this.spots[shot!.who[0]] ?? people[shot!.who[0]].now : null, gap = hunting && bus ? distanceM(hunting, bus) : Infinity;
      const size = star ? 11 : hunting ? 10 : 7.5, colour = side === 'runner' ? '#c2410c' : '#1b3fa0';
      if (gap < 350 && street < 1) { const q = (film / 1_100) % 1; c.globalAlpha = (1 - q) * 0.8 * (1 - street); c.strokeStyle = '#3f6fff'; c.lineWidth = 4; c.beginPath(); c.arc(s.x, s.y, size + 4 + 24 * q, 0, Math.PI * 2); c.stroke(); }
      c.globalAlpha = this.aboard[i] ? 0 : (star || hunting ? 1 : 0.8) * (1 - street);
      c.shadowColor = '#0006'; c.shadowBlur = 8; c.shadowOffsetY = 3;
      c.fillStyle = '#fff'; c.beginPath();
      if (side === 'runner') c.roundRect(s.x - size - 3, s.y - size - 3, size * 2 + 6, size * 2 + 6, 7); else c.arc(s.x, s.y, size + 3, 0, Math.PI * 2);
      c.fill(); c.shadowColor = 'transparent';
      c.fillStyle = colour; c.beginPath();
      if (side === 'runner') c.roundRect(s.x - size, s.y - size, size * 2, size * 2, 4.5); else c.arc(s.x, s.y, size, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(s.x, s.y, size * 0.34, 0, Math.PI * 2); c.fill();
      if (p.hat && star) this.hatOn(c, p.hat, s.x, s.y - size - 2, size * 2.3);
      c.globalAlpha = 1;
      if (head && now && (!now.gap || this.spots[i]) && (star || shot?.kind === 'start')) { names.push({ x: head.x, y: head.y - 25, words: p.name, colour }); continue; }
      if (star && (shot ? people.length <= 5 || shot.who.length > 0 : people.length <= 5)) names.push({ x: s.x, y: s.y + size + 8, words: p.name, colour });
    }
    c.font = '900 15px Overpass, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'top';
    const taken: { x: number; y: number; w: number }[] = [];
    for (const t of names.reverse()) {
      const wide = c.measureText(t.words).width + 14;
      // With everyone together there isn't room for every name, so they show as there is.
      if (shot?.kind === 'start' && taken.some((o) => Math.abs(o.x - t.x) < (o.w + wide) / 2 && Math.abs(o.y - t.y) < 23)) continue;
      // Push names down until they don't sit on each other.
      while (taken.some((o) => Math.abs(o.x - t.x) < (o.w + wide) / 2 && Math.abs(o.y - t.y) < 23)) t.y += street > 0.5 ? -23 : 23;
      taken.push({ x: t.x, y: t.y, w: wide });
      c.fillStyle = t.colour; c.beginPath(); c.roundRect(t.x - wide / 2, t.y, wide, 21, 5); c.fill();
      c.fillStyle = '#fff'; c.fillText(t.words, t.x, t.y + 4);
    }
    // Where each of them is going, and every runner lighting up as a sweep finds them.
    for (const [i, to] of shot?.lines ?? []) {
      const a = people[i]?.now && see(people[i].now!), b = see(to), p = ease(clamp((film - x.start - 900) / 1_400));
      if (!a || !b || !p) continue;
      c.setLineDash([0.1, 12]); c.lineCap = 'round'; for (const [ink, wide] of [['#fff', 9], [people[i].side === 'runner' ? '#ff6a1f' : '#3f6fff', 5.5]] as const) { c.strokeStyle = ink; c.lineWidth = wide; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(a.x + (b.x - a.x) * p, a.y + (b.y - a.y) * p); c.stroke(); } c.setLineDash([]);
    }
    if (shot?.kind === 'sweep' && at > shot.key - 1_000) for (const { side, now } of people) {
      const s = side === 'runner' && now && !now.gap && see(now);
      if (s) for (const late of [0, 500, 1_000]) { const q = (film - this.line.keyOf(x) - late) / 1_400; if (q > 0 && q < 1) { c.globalAlpha = 1 - q; c.strokeStyle = '#ff6a1f'; c.lineWidth = 6 * (1 - q) + 1; c.beginPath(); c.arc(s.x, s.y, 12 + 60 * q, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1; } }
    }
    // How far apart they are goes over everything else, names and all.
    if (shot && ((x.style === 'clock' && flatness((film - x.start) / x.ms) > 0.9) || (x.style === 'watch' && ['vanish', 'cursed', 'pack'].includes(shot.kind)))) { const [a, b] = [people[shot.who[0]]?.now, people[shot.who[1]]?.now]; if (a && b) this.measure(c, see, b, a); }
    // How close they came to walking in.
    if (x.style === 'edge' && shot?.place && film > this.line.keyOf(x) - 150 && film < this.line.keyOf(x) + 2_800) {
      const on = this.spots[shot.who[0]] ?? people[shot.who[0]]?.now, trap = r.traps.find((t) => distanceM(t, shot.place!) < 2);
      if (on && trap) { const m = distanceM(on, trap) - trap.r; if (m > 1) this.measure(c, see, on, travel(on, bearingDeg(on, trap), m)); }
    }
    if (x.style === 'above' && people[shot!.who[0]]?.now && people[shot!.who[1]]?.now) this.measure(c, see, people[shot!.who[1]].now!, people[shot!.who[0]].now!);
  }

  /** Where someone has just been, as one smooth line that fades away at the far end. It's drawn solid on its own first, because see-through pieces show wherever they overlap. */
  private trail(c: CanvasRenderingContext2D, pts: { x: number; y: number; gap: boolean }[], colour: string, wide: number, seen: number, w: number, h: number) {
    const k = this.over.width / w, art = this.line1;
    if (art.width !== this.over.width || art.height !== this.over.height) { art.width = this.over.width; art.height = this.over.height; }
    const t = art.getContext('2d')!;
    t.setTransform(k, 0, 0, k, 0, 0); t.clearRect(0, 0, w, h); t.lineJoin = t.lineCap = 'round';
    // Each stretch above ground is one line, and anything underground is dots.
    const runs: { gap: boolean; pts: { x: number; y: number }[] }[] = [];
    pts.slice(1).forEach((b, j) => { const last = runs.at(-1); if (last && last.gap === b.gap) last.pts.push(b); else runs.push({ gap: b.gap, pts: [pts[j], b] }); });
    for (const [ink, more] of [['#fff', wide * 0.64], [colour, 0]] as const) for (const run of runs) {
      t.setLineDash(run.gap ? [0.1, 11] : []); t.strokeStyle = ink; t.lineWidth = wide + more; t.beginPath();
      // Corners are rounded off, so it bends the way a path does.
      run.pts.forEach((p, n) => { const next = run.pts[n + 1]; if (!n) t.moveTo(p.x, p.y); else if (next) t.quadraticCurveTo(p.x, p.y, (p.x + next.x) / 2, (p.y + next.y) / 2); else t.lineTo(p.x, p.y); });
      t.stroke();
    }
    const [tail] = pts, far = Math.max(...pts.map((p) => Math.hypot(p.x - tail.x, p.y - tail.y))), fade = t.createRadialGradient(tail.x, tail.y, 0, tail.x, tail.y, Math.max(1, Math.min(140, far * 0.75)));
    fade.addColorStop(0, '#000'); fade.addColorStop(1, '#0000');
    t.globalCompositeOperation = 'destination-out'; t.fillStyle = fade; t.fillRect(0, 0, w, h); t.globalCompositeOperation = 'source-over';
    c.globalAlpha = seen; c.drawImage(art, 0, 0, w, h); c.globalAlpha = 1;
  }
  private line1 = make('canvas', '') as HTMLCanvasElement;

  /** A dotted line between two people, and how far it is. */
  private measure(c: CanvasRenderingContext2D, see: (p: LatLng) => { x: number; y: number } | null, from: LatLng, to: LatLng) {
    const a = see(from), b = see(to), m = distanceM(from, to);
    if (!a || !b || Math.hypot(a.x - b.x, a.y - b.y) < 30) return;
    c.setLineDash([2, 10]); c.lineCap = 'round'; c.strokeStyle = '#10162b'; c.lineWidth = 7; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); c.strokeStyle = '#ffc21a'; c.lineWidth = 4; c.stroke(); c.setLineDash([]);
    // Above them if there isn't room between them.
    const words = m < 950 ? `${Math.round(m)} m` : `${(m / 1_000).toFixed(1)} km`, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - (Math.abs(a.x - b.x) < 130 ? 62 : 0);
    c.font = '900 19px Overpass, sans-serif'; const wide = c.measureText('000 m').width + 20;
    c.fillStyle = '#10162b'; c.beginPath(); c.roundRect(mx - wide / 2, my - 15, wide, 30, 7); c.fill(); c.fillStyle = '#ffc21a'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(words, mx, my + 1);
  }

  /** Everywhere the runner has been so far, in the colour of each line, with the stations where they got on and off. */
  private drawTrek(c: CanvasRenderingContext2D, see: (p: LatLng) => { x: number; y: number } | null, shot: Shot, now: Beat, last: number, at: number) {
    const route = this.r.routes[shot.who[0]];
    c.lineCap = 'round'; c.lineJoin = 'round';
    const names: { x: number; y: number; words: string }[] = [];
    shot.beats!.slice(0, last + 1).forEach((b) => {
      if (b.mode === 'rest') return;
      const to = Math.min(b.to, at), ends = [b.from, to].map((w) => whereAt(route, w)), pts = [ends[0], ...route.filter((s) => s.at > b.from && s.at < to), ends[1]].flatMap((p) => { const s = p && see(p); return s ? [s] : []; });
      const line = () => { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.stroke(); };
      // The whole of the line they're on, faintly, so it's clear where it's going.
      if (b === now && b.stations) { const all = b.stations.map(see); c.globalAlpha = 0.3; c.strokeStyle = b.colour; c.lineWidth = 7; c.beginPath(); all.forEach((p, i) => p && (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.stroke(); c.globalAlpha = 1; }
      if (b.mode === 'walk') { c.setLineDash([0.1, 10]); c.strokeStyle = '#fff'; c.lineWidth = 8.5; line(); c.strokeStyle = b.colour === '#c2410c' ? '#ff6a1f' : '#3f6fff'; c.lineWidth = 5.5; line(); c.setLineDash([]); } else { c.strokeStyle = '#fff'; c.lineWidth = 11; line(); c.strokeStyle = b.colour; c.lineWidth = 7; line(); }
      b.stations?.forEach((st, k, list) => {
        const s = see(st), end = k === 0 || k === list.length - 1;
        if (!s || (b !== now && !end && now.mode !== 'rest')) return;
        c.fillStyle = '#fff'; c.strokeStyle = end ? '#10162b' : b.colour; c.lineWidth = end ? 3.5 : 2.5; c.beginPath(); c.arc(s.x, s.y, end ? 6.5 : 4, 0, Math.PI * 2); c.fill(); c.stroke();
        if (end && (b === now || now.mode === 'rest')) names.push({ x: s.x + 12, y: s.y, words: st.name });
      });
    });
    c.font = '800 14px Overpass, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.lineWidth = 4; c.strokeStyle = '#fff'; c.fillStyle = '#10162b';
    for (const n of names) { const wide = c.measureText(n.words).width, left = n.x + wide > this.el.clientWidth - 8 ? n.x - wide - 24 : n.x; c.strokeText(n.words, left, n.y); c.fillText(n.words, left, n.y); }
  }

  /** Everywhere each of them went since it was set, and where each of them began. */
  private drawDuel(c: CanvasRenderingContext2D, see: (p: LatLng) => { x: number; y: number } | null, x: Piece, at: number, street: number) {
    const shot = x.shot!;
    c.lineCap = 'round'; c.lineJoin = 'round';
    [...shot.who].reverse().forEach((i) => {
      const route = this.r.routes[i], pts = [whereAt(route, shot.from), ...route.filter((s) => s.at > shot.from && s.at < at), whereAt(route, Math.max(shot.from, at))].flatMap((p) => { const s = p && see(p); return s ? [s] : []; });
      for (const [ink, wide] of [['#fff', 10.5], ['#ff6a1f', 6.5]] as const) { c.globalAlpha = 1 - 0.75 * street; c.strokeStyle = ink; c.lineWidth = wide; c.beginPath(); pts.forEach((p, n) => (n ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.stroke(); }
      if (pts[0]) { c.fillStyle = '#fff'; c.strokeStyle = '#10162b'; c.lineWidth = 3; c.beginPath(); c.arc(pts[0].x, pts[0].y, 5.5, 0, Math.PI * 2); c.fill(); c.stroke(); }
    });
    c.globalAlpha = 1;
  }
  /** Where a bus has been, in red, as far as the back of it. */
  private drawRide(c: CanvasRenderingContext2D, see: (p: LatLng) => { x: number; y: number } | null, t: Trip, at: number) {
    const route = this.r.routes[t.who], now = whereAt(route, Math.min(at, t.to)), back = (this.aboard[t.who]?.big ?? 1) * 8, faint = 1 - this.street;
    if (at <= t.from || !now) return;
    const pts = [t.ends?.[0] ?? null, whereAt(route, t.from), ...route.filter((s) => s.at > t.from && s.at < at && s.at < t.to)].flatMap((p) => { const s = p && distanceM(p, now) > back && see(p); return s ? [s] : []; });
    c.lineCap = 'round'; c.lineJoin = 'round'; c.globalAlpha = faint;
    if (pts.length > 1) for (const [ink, wide] of [['#fff', 10.5], ['#dc241f', 6.5]] as const) { c.strokeStyle = ink; c.lineWidth = wide; c.beginPath(); pts.forEach((p, n) => (n ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.stroke(); }
    for (const end of t.ends ?? []) { const s = see(end); if (s) { c.fillStyle = '#fff'; c.strokeStyle = '#dc241f'; c.lineWidth = 4; c.beginPath(); c.arc(s.x, s.y, 6, 0, Math.PI * 2); c.fill(); c.stroke(); } }
    c.globalAlpha = 1;
  }
  private hatOn(c: CanvasRenderingContext2D, w: Wearing, x: number, foot: number, wide: number) {
    const key = `${w.hat}${w.ink}`;
    let img = this.art.get(key);
    if (!img) { img = new Image(); img.src = `data:image/svg+xml,${encodeURIComponent(hatPicture(w))}`; this.art.set(key, img); }
    if (img.complete) c.drawImage(img, x - wide / 2, foot + 5 - wide * 0.95, wide, wide * 0.95);
  }
  private art = new Map<string, HTMLImageElement>();
  private picture(c: CanvasRenderingContext2D, name: string, x: number, y: number, size: number) {
    let img = this.art.get(name);
    if (!img) {
      img = new Image();
      img.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 40 40" color="#fff" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${ICONS[name as Icon] ?? name}</svg>`)}`;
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
      if (map) { const up = this.city && cam.zoom > 15 ? roadAt(p) : 0, q = up ? this.city!.project(p, up) : null; if (q) return q; const s = map.project([p.lng, p.lat]); return { x: s.x, y: s.y }; }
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
    clearInterval(this.flicking);
    this.atlas?.close();
    this.noises.under(''); this.music.stop(1);
    this.awake.stop();
    this.watch.disconnect();
    this.map?.remove();
    this.el.remove();
    this.host.closed();
  }
}
