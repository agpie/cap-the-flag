/** The circles on the map for whatever is working now. Each has a ring that empties as its time runs out. */
import { ICONS, ring } from '../icons';

export interface AtWork {
  key: string;
  title: string;
  /** Which kind of card, for its colour. */
  deck: string;
  icon?: string;
  /** Null if it lasts until something is done. */
  leftMs: number | null;
  totalMs?: number;
  /** Shown under the circle when there's no time to count. */
  until: string;
  /** Shown under the circle instead of the time. */
  caption?: string;
  words: string;
  button?: string;
  press?: () => void;
}

/** "9 min", or seconds near the end. */
export const shortTime = (ms: number) => (ms > 60_000 ? `${Math.ceil(ms / 60_000)} min` : `${Math.max(0, Math.ceil(ms / 1000))} s`);

export class Effects {
  private rows = new Map<string, { li: HTMLElement; set: (share: number) => void; row: AtWork }>();
  constructor(private el: HTMLElement, private open: (key: string) => void) {}

  get(key: string) { return this.rows.get(key)?.row; }

  update(rows: AtWork[]) {
    for (const [key, { li }] of this.rows) if (!rows.some((r) => r.key === key)) { li.remove(); this.rows.delete(key); }
    this.el.classList.toggle('many', rows.length > 4);
    rows.forEach((row, i) => {
      let had = this.rows.get(row.key);
      if (!had) {
        const li = document.createElement('li');
        li.className = row.deck;
        const b = document.createElement('button');
        b.type = 'button';
        const { el, set } = ring(row.icon ?? ICONS.warn, 56);
        b.append(el, ...['left', 'unseen'].map((c) => Object.assign(document.createElement('span'), { className: c })));
        b.addEventListener('click', () => this.open(row.key));
        li.append(b);
        this.rows.set(row.key, (had = { li, set, row }));
      }
      had.row = row;
      had.set(row.leftMs !== null && row.totalMs ? row.leftMs / row.totalMs : 1);
      const [left, words] = had.li.querySelectorAll('span');
      const texts = [row.caption ? row.caption : row.leftMs === null ? row.until : shortTime(row.leftMs), `${row.title}. ${row.words}`];
      [left, words].forEach((e, n) => { if (e.textContent !== texts[n]) e.textContent = texts[n]; });
      if (this.el.children[i] !== had.li) this.el.insertBefore(had.li, this.el.children[i] ?? null);
    });
  }
}
