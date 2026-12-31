/** Messages between chasers: words, waypoints with a picture, and which way a compass points. */
import type { LatLng } from '../geo';
import type { Place } from '../places';
import { drawing, icon } from '../icons';
import { compassPoint, compassShort } from './challenge';

export interface Line { from: LatLng; bearing: number }
export interface Chat { text: string; place?: Place; line?: Line; jpeg?: string }
export interface Said extends Chat { id: string; from: string; at: number }

export const CHAT = {
  maxText: 160,
  /** A picture has to fit in one message. */
  maxJpeg: 18_000,
  /** Waypoints and compass lines stay on the map this long. */
  waypointMs: 20 * 60_000,
  lineMs: 4 * 60_000,
  quick: ['Where are you?', "We're close", 'On our way', 'Going underground'],
} as const;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const spot = (v: any) => !!v && num(v.lat) && num(v.lng) && Math.abs(v.lat) <= 90 && Math.abs(v.lng) <= 180;
/** Checks an opened message is what we expect, since it came from another phone. */
export function parseChat(v: any): Chat | null {
  if (!v || typeof v.text !== 'string' || v.text.length > CHAT.maxText) return null;
  const out: Chat = { text: v.text };
  if (v.place !== undefined) {
    if (!spot(v.place) || typeof v.place.name !== 'string' || v.place.name.length > 60) return null;
    out.place = { name: v.place.name, lat: v.place.lat, lng: v.place.lng };
  }
  if (v.line !== undefined) {
    if (!spot(v.line.from) || !num(v.line.bearing)) return null;
    out.line = { from: { lat: v.line.from.lat, lng: v.line.from.lng }, bearing: v.line.bearing };
  }
  if (v.jpeg !== undefined) {
    if (typeof v.jpeg !== 'string' || v.jpeg.length > CHAT.maxJpeg || !/^[A-Za-z0-9+/]+={0,2}$/.test(v.jpeg)) return null;
    out.jpeg = v.jpeg;
  }
  return out.text || out.place || out.line ? out : null;
}

/** The same message in a few words, for the banner. */
export const inShort = (c: Chat) => c.text || (c.place ? `Waypoint near ${c.place.name}` : `Runner is ${compassPoint(c.line!.bearing)} of us`);

export interface ChatHost {
  said(): Said[];
  send(chat: Chat): void;
  mine(id: string): boolean;
  nameOf(id: string): string;
  /** When it was sent, on the game's clock. */
  when(at: number): string;
  /** Starts choosing a spot on the map. */
  waypoint(): void;
  /** This phone's compass, if it's working. */
  line(): Line | null;
  /** Shows a waypoint or a line on the map. */
  show(said: Said): void;
}

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', words = '') => Object.assign(document.createElement(tag), { className: cls, textContent: words });

export class ChatPage {
  private shown = '';
  private input = make('input');
  private lineButton = make('button', '', '');
  private log = make('ol', 'chat-log');
  private note = make('p', 'chat-note');
  constructor(box: HTMLElement, private host: ChatHost) {
    const quick = make('div', 'chat-quick');
    for (const words of CHAT.quick) {
      const b = make('button', '', words);
      b.type = 'button';
      b.addEventListener('click', () => host.send({ text: words }));
      quick.append(b);
    }
    const tools = make('div', 'chat-tools');
    const way = make('button');
    way.type = this.lineButton.type = 'button';
    way.append(icon('pin', 26), 'Waypoint');
    way.addEventListener('click', () => host.waypoint());
    this.lineButton.append(icon('compass', 26), 'Compass');
    this.lineButton.addEventListener('click', () => { const line = host.line(); if (line) host.send({ text: '', line }); });
    tools.append(way, this.lineButton);
    const form = make('form', 'chat-form');
    this.input.maxLength = CHAT.maxText;
    this.input.placeholder = 'Message';
    this.input.setAttribute('aria-label', 'Message');
    this.input.autocomplete = 'off';
    const go = make('button', 'main');
    go.type = 'submit';
    go.setAttribute('aria-label', 'Send');
    go.append(drawing('<path d="M5 20L35 6 27 34 19 23zM19 23L35 6"/>', 26));
    form.append(this.input, go);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.input.value.trim();
      if (text) host.send({ text });
      this.input.value = '';
    });
    const foot = make('footer', 'chat-foot');
    foot.append(this.note, quick, tools, form);
    box.append(this.log, foot);
  }

  /** `compass` is whether this game has them, and `quiet` why some chasers can't be reached. */
  update(compass: boolean, quiet: string) {
    this.lineButton.hidden = !compass;
    this.lineButton.disabled = !this.host.line();
    this.note.hidden = !quiet;
    if (this.note.textContent !== quiet) this.note.textContent = quiet;
    const all = this.host.said();
    const key = all.map((m) => m.id).join();
    if (key === this.shown) return;
    this.shown = key;
    this.log.replaceChildren(...(all.length ? all.map((m, i) => this.bubble(m, all[i - 1])) : [make('li', 'chat-empty', 'Only chasers can read this.')]));
    this.bottom();
  }
  /** The newest message is the one that matters. */
  bottom() { this.log.scrollTop = this.log.scrollHeight; }

  private bubble(m: Said, before?: Said) {
    const mine = this.host.mine(m.from);
    const li = make('li', mine ? 'mine' : '');
    if (!mine && before?.from !== m.from) li.append(make('b', '', this.host.nameOf(m.from)));
    const body = m.place || m.line ? make('button', 'said') : make('div', 'said');
    if (m.jpeg) {
      const img = make('img');
      img.src = `data:image/jpeg;base64,${m.jpeg}`;
      img.alt = `Map near ${m.place?.name ?? 'here'}`;
      body.append(img);
    }
    if (m.text) body.append(make('span', '', m.text));
    if (m.place) { const p = make('span', 'said-place'); p.append(icon('pin', 22), `Near ${m.place.name}`); body.append(p); }
    if (m.line) {
      const p = make('span', 'said-line');
      p.append(dial(m.line.bearing, 58), Object.assign(make('span'), { innerHTML: '' }));
      p.lastElementChild!.append(make('strong', '', compassPoint(m.line.bearing).replace(/^./, (c) => c.toUpperCase())), make('small', '', `${Math.round(m.line.bearing) % 360}° from ${mine ? 'you' : 'them'}`));
      body.append(p);
    }
    if (body instanceof HTMLButtonElement) { body.type = 'button'; body.addEventListener('click', () => this.host.show(m)); }
    li.append(body, make('small', 'said-at', this.host.when(m.at)));
    return li;
  }
}

/** A compass face. `up` is the direction at the top. */
export function dial(bearing: number, size: number, up = 0) {
  return drawing(
    `<circle cx="50" cy="50" r="46" fill="#10162b" stroke="#fff" stroke-width="4"/>
     <g class="dial-north" transform="rotate(${-up} 50 50)"><path d="M50 7v9M93 50h-9M50 93v-9M7 50h9" stroke="#8d96ad" stroke-width="4"/><text x="50" y="30" text-anchor="middle" font-size="17" font-weight="900" fill="#ffc21a" stroke="none">N</text></g>
     <g class="dial-needle" transform="rotate(${bearing - up} 50 50)"><path d="M50 12l17 48-17-10-17 10z" fill="#ff7a3d" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></g>`,
    size, '0 0 100 100');
}
export { compassPoint, compassShort };
