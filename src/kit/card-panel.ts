/** The runner's cards, and the list of cards at work that both sides see. */
import { RULES } from '../settings';
import type { CardFile, Table } from './card';
import { CARDS, clash, deckName, handSize, inHand, isDrawn, safely, trapsSet, worksHere, type Held } from './card-engine';

export interface Hand {
  cards: Held[];
  coins: number;
  head: boolean;
  /** The third flag is in, so curses and traps are over. */
  escaping: boolean;
  /** Whether there are stations here, which some cards need. */
  stations: boolean;
  /** The trap being placed on the map, if any. */
  placing: string | null;
  /** A challenge is hiding the map, so nothing can be placed on it. */
  noMap: boolean;
}
export interface CardHost {
  buy(): void;
  /** Practice only: takes a chosen card for nothing. */
  give(id: string): void;
  /** Starts placing a trap on the map, or stops. */
  place(held: Held | null): void;
  /** Plays a card. Returns a message if it couldn't. */
  use(held: Held, chosen: string[]): string | null;
  table(chosen: string[], held: Held): Table;
  practice: boolean;
}

const make = (tag: string, words = '', cls = '') => Object.assign(document.createElement(tag), { textContent: words, className: cls });

/** Where a trap goes, and how close is too close. */
export const trapKind = ({ at, radiusM, manual }: NonNullable<CardFile<unknown>['trap']>) => (manual
  ? `Goes anywhere: set it off from its pin when you think a chaser is within ${radiusM} m.`
  : at === 'station'
  ? `Station trap: goes off when a chaser walks in or out of the station. Its circle is ${radiusM} m.`
  : `Goes anywhere: set off when a chaser comes within ${radiusM} m, on foot or by bus.`);

/** Asks for a second tap, because cards cost coins and can't be taken back. */
export function twice(label: string, question: string, act: () => void, cls = '') {
  const b = make('button', label, cls) as HTMLButtonElement;
  b.type = 'button';
  let sure = 0;
  b.addEventListener('click', () => {
    if (Date.now() - sure < 4_000) { sure = 0; b.textContent = label; return act(); }
    sure = Date.now();
    b.textContent = question;
    setTimeout(() => { if (Date.now() - sure >= 4_000) b.textContent = label; }, 4_050);
  });
  return b;
}

export class CardPanel {
  private shown = '';
  constructor(private el: HTMLElement, private title: HTMLElement, private host: CardHost) {}

  update(h: Hand) {
    const hand = inHand(h.cards);
    const set = trapsSet(h.cards);
    const room = handSize(h.cards, Date.now());
    const cant = hand.length >= room || h.coins < RULES.cardPrice;
    const key = JSON.stringify([
      hand.map((c) => [c.key, this.blocked(c, h, set)]), set.length, room, cant, h.escaping, h.placing,
    ]);
    if (key === this.shown) return;
    this.shown = key;
    this.title.textContent = `Cards: ${hand.length} of ${room}`;
    this.el.replaceChildren(...hand.map((c) => this.cardBox(c, h, set)));
    if (set.length) this.el.append(make('p', `${set.length} of ${RULES.maxTrapsSet} traps set. Tap a trap's pin on the map to see what it does.`, 'small'));

    const row = make('div', '', 'row actions buy');
    const b = twice(`Buy a random card for ${RULES.cardPrice} coins`, 'Tap again to buy', () => this.host.buy());
    b.disabled = cant;
    row.append(b);
    const note = hand.length >= room ? 'Your hand is full. Use a card to buy another.'
      : h.escaping ? 'You have every flag, so you can only draw power-ups now.'
      : 'It could be a curse, a trap or a power-up. The chasers are told you bought one, but not which.';
    this.el.append(row, make('p', note, 'small'));
    if (this.host.practice) {
      const pick = make('select') as HTMLSelectElement;
      pick.id = 'give';
      pick.setAttribute('aria-label', 'Practice: take a card');
      pick.append(new Option('Practice: take any card for free', ''));
      for (const [id, { deck, file }] of CARDS) if (isDrawn(deck) && worksHere(id, h.stations)) pick.append(new Option(`${deckName(deck)}: ${file.title}`, id));
      pick.addEventListener('change', () => { if (pick.value) this.host.give(pick.value); pick.value = ''; });
      this.el.append(pick);
    }
  }

  /** Why a card can't be used right now, or ''. */
  private blocked(c: Held, h: Hand, set: Held[]): string {
    if (c.deck !== 'power-up' && h.escaping) return "You have every flag, so this can't be used any more.";
    if (c.deck === 'curse' && h.head) return 'Curses can be played once the head start ends.';
    const other = clash(c.id, h.cards, Date.now());
    if (other) return `You can play this once ${other} ends.`;
    if (c.deck !== 'trap') return '';
    if (set.length >= RULES.maxTrapsSet) return `You already have ${RULES.maxTrapsSet} traps set.`;
    return h.noMap ? "You can place this once you can see the map again." : '';
  }

  private cardBox(c: Held, h: Hand, set: Held[]) {
    const { file } = CARDS.get(c.id)!;
    const box = make('div', '', `card ${c.deck}`);
    box.append(make('strong', file.title), make('span', deckName(c.deck), 'small'), make('p', file.effect));
    if (file.trap) box.append(make('p', trapKind(file.trap), 'small'));
    const reason = this.blocked(c, h, set);
    if (reason) { box.append(make('p', reason, 'small')); return box; }
    const picks = safely(c.id, [], () => file.choices?.(this.host.table([], c)) ?? []).map(({ label, options }) => {
      const wrap = make('label', `${label} `);
      const select = make('select') as HTMLSelectElement;
      options.forEach((o) => select.add(new Option(o.label, o.value)));
      wrap.append(select);
      box.append(wrap);
      return select;
    });
    const note = make('p', '', 'small note');
    if (c.deck === 'trap') {
      const on = h.placing === c.key;
      const b = make('button', on ? 'Cancel placing' : 'Place on the map', on ? 'wide' : 'main wide') as HTMLButtonElement;
      b.type = 'button';
      b.addEventListener('click', () => this.host.place(on ? null : c));
      box.append(b);
      return box;
    }
    box.append(note, twice('Play', 'Tap again to play it', () => {
      note.textContent = this.host.use(c, picks.map((p) => p.value)) ?? '';
    }, 'main wide'));
    return box;
  }
}

export interface AtWork { key: string; title: string; left: string; words: string; button?: string; press?: () => void }

/** Shows what is working now, with countdowns. */
export function drawWorking(el: HTMLElement, rows: AtWork[]) {
  const key = JSON.stringify(rows.map((r) => [r.key, r.button]));
  if (el.dataset.shown !== key) {
    el.dataset.shown = key;
    el.replaceChildren(...rows.map((r) => {
      const li = make('li');
      li.append(make('strong', r.title), make('span', '', 'left'), make('p'));
      if (r.button) li.append(twice(r.button, 'Tap again to confirm', () => r.press?.()));
      return li;
    }));
  }
  rows.forEach((r, i) => {
    const [, left, words] = el.children[i].children;
    if (left.textContent !== r.left) left.textContent = r.left;
    if (words.textContent !== r.words) words.textContent = r.words;
  });
}
