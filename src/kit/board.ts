/** The departure board that covers the map when a curse lands, a trap catches the chasers or the exits open. */
import { drawing, ICONS } from '../icons';

export type Row = [what: string, state: string, tone: 'good' | 'bad' | 'some'];
export interface Notice {
  key: string;
  kicker: string;
  title: string;
  deck: string;
  icon?: string;
  rows: () => Row[];
  words: () => string;
  /** What its button says, and does as well as closing it. */
  button?: string;
  press?: () => void;
  /** A second button that only closes it. */
  skip?: string;
  /** False once it no longer matters. */
  live: () => boolean;
}

/** False for anyone who has asked their phone for less movement. */
export const moves = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
const LETTERS = 'ABCDEFGHIKLMNOPRSTUW0123456789';
const FLICK_MS = 650;

export class Board {
  private flickedAt = 0;
  private queue: Notice[] = [];
  private drawn = '';
  constructor(private el: HTMLElement) {}

  add(n: Notice) { if (!this.queue.some((q) => q.key === n.key)) this.queue.push(n); }
  clear() { this.queue = []; this.update(); }

  /** The letters settle from left to right, as they do on a real board. */
  private flick(words: string) {
    const share = (Date.now() - this.flickedAt) / FLICK_MS;
    return share >= 1 ? words : [...words].map((c, i) => (i < share * words.length || c === ' ' ? c : LETTERS[Math.floor(Math.random() * LETTERS.length)])).join('');
  }

  update() {
    this.queue = this.queue.filter((n) => n.live());
    const n = this.queue[0];
    this.el.hidden = !n;
    if (!n) { this.drawn = ''; return; }
    if (this.drawn !== n.key) {
      this.drawn = n.key;
      const make = (tag: string, cls = '', text = '') => Object.assign(document.createElement(tag), { className: cls, textContent: text });
      const box = make('div', 'board-box'), top = make('div', 'board-top'), sign = make('span', `board-sign ${n.deck}`), words = make('div');
      sign.append(drawing(n.icon ?? ICONS.warn, 46));
      words.append(make('span', '', n.kicker), make('strong', '', n.title));
      top.append(sign, words);
      const ok = make('button', 'main wide', n.button ?? 'Got it') as HTMLButtonElement;
      ok.type = 'button';
      ok.addEventListener('click', () => { this.queue.shift(); this.update(); n.press?.(); });
      box.append(top, make('ul', 'board-rows'), make('p'), ok);
      if (n.skip) { const no = make('button', 'wide', n.skip) as HTMLButtonElement; no.type = 'button'; no.addEventListener('click', () => { this.queue.shift(); this.update(); }); box.append(no); }
      this.el.replaceChildren(box);
      if (moves()) { this.flickedAt = Date.now(); const t = setInterval(() => { this.update(); if (Date.now() - this.flickedAt > FLICK_MS) clearInterval(t); }, 50); }
    }
    const [list, words] = [this.el.querySelector('ul')!, this.el.querySelector('p')!];
    const rows = n.rows();
    while (list.children.length > rows.length) list.lastElementChild!.remove();
    rows.forEach(([what, state, tone], i) => {
      let li = list.children[i];
      if (!li) { li = document.createElement('li'); li.append(document.createElement('span'), document.createElement('span')); list.append(li); }
      if (li.className !== tone) li.className = tone;
      [what, state].map((t) => this.flick(t)).forEach((t, k) => { if (li.children[k].textContent !== t) li.children[k].textContent = t; });
    });
    list.hidden = !rows.length;
    const text = n.words();
    if (words.textContent !== text) words.textContent = text;
  }
}
