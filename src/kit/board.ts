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
  /** False once it no longer matters. */
  live: () => boolean;
}

export class Board {
  private queue: Notice[] = [];
  private drawn = '';
  constructor(private el: HTMLElement) {}

  add(n: Notice) { if (!this.queue.some((q) => q.key === n.key)) this.queue.push(n); }
  clear() { this.queue = []; this.update(); }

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
      this.el.replaceChildren(box);
    }
    const [list, words] = [this.el.querySelector('ul')!, this.el.querySelector('p')!];
    const rows = n.rows();
    while (list.children.length > rows.length) list.lastElementChild!.remove();
    rows.forEach(([what, state, tone], i) => {
      let li = list.children[i];
      if (!li) { li = document.createElement('li'); li.append(document.createElement('span'), document.createElement('span')); list.append(li); }
      if (li.className !== tone) li.className = tone;
      [what, state].forEach((t, k) => { if (li.children[k].textContent !== t) li.children[k].textContent = t; });
    });
    list.hidden = !rows.length;
    const text = n.words();
    if (words.textContent !== text) words.textContent = text;
  }
}
