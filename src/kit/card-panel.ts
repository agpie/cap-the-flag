/** The runner's cards. */
import { drawing, icon, ICONS } from '../icons';
import { moves } from './board';
import { RULES } from '../settings';
import type { CardFile, Table } from './card';
import { CARDS, clash, deckName, handSize, inHand, safely, spent, trapsSet, type Held } from './card-engine';

export interface Hand {
  cards: Held[];
  coins: number;
  head: boolean;
  /** The third flag is in, so curses and traps are over. */
  escaping: boolean;
  /** Time left in the head start, or ''. */
  headLeft: string;
  /** The trap being placed on the map, if any. */
  placing: string | null;
  /** A challenge is hiding the map, so nothing can be placed on it. */
  noMap: boolean;
}
export interface CardHost {
  buy(): void;
  /** Told when a card is opened or closed. */
  opened(key: string | null): void;
  /** Starts placing a trap on the map, or stops. */
  place(held: Held | null): void;
  /** Trades in a card that can't be used any more. */
  sell(held: Held): void;
  /** Plays a card. Returns a message if it couldn't. */
  use(held: Held, chosen: string[]): string | null;
  table(chosen: string[], held: Held): Table;
}

const make = (tag: string, words = '', cls = '') => Object.assign(document.createElement(tag), { textContent: words, className: cls });

/** Where a trap goes, and how close is too close. */
export const trapKind = ({ at, radiusM, manual }: NonNullable<CardFile<unknown>['trap']>) => (manual
  ? `Goes anywhere: set it off from its pin when you think a chaser is within ${radiusM} m.`
  : at === 'station'
  ? `Station trap: goes off when a chaser walks in or out of the station. Its circle is ${radiusM} m.`
  : `Goes anywhere: set off when a chaser comes within ${radiusM} m, on foot or by bus.`);

/** Runs `act` on a second tap, because some things can't be taken back. While it waits, only its `.sure` part shows. */
export function sure(b: HTMLElement, act: () => void, asked: () => void = () => {}) {
  let until = 0;
  const off = () => { until = 0; b.classList.remove('armed'); };
  b.addEventListener('click', () => {
    if (Date.now() < until) { off(); return act(); }
    until = Date.now() + 4_000;
    b.classList.add('armed');
    asked();
    setTimeout(() => { if (Date.now() >= until) off(); }, 4_050);
  });
}

/** A button that asks for a second tap in words. */
export function twice(label: string, question: string, act: () => void, cls = '') {
  const b = make('button', '', cls) as HTMLButtonElement;
  b.type = 'button';
  b.append(make('span', label), make('span', question, 'sure'));
  sure(b, act);
  return b;
}

/** The runner's hand: a tile for each card, and a box with the details of the one that's open. */
export class CardPanel {
  private shown = '';
  private boxed = '';
  /** Every card this phone has already seen, so new ones can open by themselves. */
  private known: Set<string> | null = null;
  open: string | null = null;
  /** Set while the open card is one that has just arrived. */
  private fresh = '';
  constructor(private tiles: HTMLElement, private box: HTMLElement, private title: HTMLElement, private host: CardHost) {}

  /** The open card has only just arrived. */
  get arriving() { return !!this.fresh; }

  /** Opens a card, or closes whatever is open. */
  show(key: string | null, fresh = false) {
    this.open = key;
    this.fresh = fresh && key ? key : '';
    this.host.opened(key);
  }

  update(h: Hand) {
    const hand = inHand(h.cards);
    const set = trapsSet(h.cards);
    const room = handSize(h.cards, Date.now());
    const cant = hand.length >= room || h.coins < RULES.cardPrice;
    const fresh = this.known && hand.filter((c) => !this.known!.has(c.key)).at(-1);
    this.known = new Set([...(this.known ?? []), ...hand.map((c) => c.key)]);
    if (fresh) this.show(fresh.key, true);
    if (this.open && !hand.some((c) => c.key === this.open)) this.show(null);
    const words = `Cards: ${hand.length} of ${room}`;
    if (this.title.textContent !== words) this.title.textContent = words;

    const why = new Map(hand.map((c) => [c.key, this.blocked(c, h, set)]));
    const key = JSON.stringify([hand.map((c) => [c.key, why.get(c.key)]), room, cant, this.open]);
    if (key !== this.shown) {
      this.shown = key;
      const slots = Array.from({ length: Math.max(0, room - hand.length - 1) }, () => make('span', '', 'slot'));
      this.tiles.replaceChildren(...hand.map((c) => this.tile(c, h, !!why.get(c.key))), ...(hand.length < room ? [this.buyTile(cant)] : []), ...slots);
      this.tiles.classList.toggle('four', room > 3);
    }
    // Curses have to wait for the head start, so say how long.
    for (const el of this.tiles.querySelectorAll('.when')) if (el.textContent !== h.headLeft) el.textContent = h.headLeft;

    const c = hand.find((x) => x.key === this.open);
    const boxKey = JSON.stringify([this.open, this.fresh, c && why.get(c.key), h.placing]);
    if (boxKey === this.boxed) return;
    this.boxed = boxKey;
    this.box.replaceChildren(...(c ? [this.cardBox(c, h, set)] : []));
  }

  private tile(c: Held, h: Hand, blocked: boolean) {
    const { file } = CARDS.get(c.id)!;
    const over = h.escaping && spent(c.id);
    const b = make('button', '', `tile-card ${c.deck}${over ? ' over' : blocked ? ' wait' : ''}${this.open === c.key ? ' open' : ''}`) as HTMLButtonElement;
    b.type = 'button';
    b.setAttribute('aria-label', `${file.title}, ${deckName(c.deck).toLowerCase()}${over ? ", can only be traded in" : ''}`);
    b.append(drawing(file.icon ?? ICONS.card, 38), make('span', file.title));
    if (c.deck === 'curse' && h.head) b.append(make('span', h.headLeft, 'when'));
    b.addEventListener('click', () => { this.show(this.open === c.key ? null : c.key); this.update(h); });
    return b;
  }

  private buyTile(cant: boolean) {
    const b = make('button', '', 'buy') as HTMLButtonElement;
    b.type = 'button';
    b.disabled = cant;
    b.setAttribute('aria-label', `Buy a random card for ${RULES.cardPrice} coins`);
    const top = make('span'), cost = make('span', String(RULES.cardPrice), 'cost');
    top.append(icon('plus', 20), icon('card', 38));
    cost.append(make('i', '', 'coin'));
    b.append(top, cost, make('span', 'Tap again to buy', 'sure'));
    sure(b, () => this.host.buy());
    return b;
  }
  /** Why a card can't be used right now, or ''. */
  private blocked(c: Held, h: Hand, set: Held[]): string {
    if (h.escaping && spent(c.id)) return "You have every flag, so this can't be used any more.";
    if (c.deck === 'curse' && h.head) return 'Curses can be played once the head start ends.';
    const other = clash(c.id, h.cards, Date.now());
    if (other) return `You can play this once ${other} ends.`;
    if (c.deck !== 'trap') return '';
    if (set.length >= RULES.maxTrapsSet) return `You already have ${RULES.maxTrapsSet} traps set.`;
    return h.noMap ? "You can place this once you can see the map again." : '';
  }

  /** A card that has just arrived. All there is to do is put it in your hand. */
  private newCard(file: CardFile<unknown>, c: Held) {
    const box = make('div', '', `card ${c.deck} big`);
    box.append(drawing(file.icon ?? ICONS.card, 96), make('strong', file.title), make('p', file.effect));
    if (file.trap) box.append(make('p', trapKind(file.trap), 'small'));
    const ok = make('button', '', 'main wide accept') as HTMLButtonElement;
    ok.type = 'button';
    ok.setAttribute('aria-label', 'Put it in your hand');
    ok.append(icon('tick', 38));
    ok.addEventListener('click', () => {
      const pop = this.box.closest('.pop');
      if (!moves() || !pop) return this.show(null);
      pop.classList.add('stowing');
      setTimeout(() => { pop.classList.remove('stowing'); if (this.open === c.key) this.show(null); }, 280);
    });
    box.append(ok);
    return box;
  }

  private cardBox(c: Held, h: Hand, set: Held[]) {
    const { file } = CARDS.get(c.id)!;
    if (this.fresh === c.key) return this.newCard(file, c);
    const reason = this.blocked(c, h, set);
    const choices = reason ? [] : safely(c.id, [], () => file.choices?.(this.host.table([], c)) ?? []);
    const big = choices.length > 0;
    const box = make('div', '', `card ${c.deck}${big ? ' big' : ''}`);
    if (big) box.append(drawing(file.icon ?? ICONS.card, 64));
    box.append(make('strong', file.title), make('p', file.effect));
    if (file.trap) box.append(make('p', trapKind(file.trap), 'small'));
    const row = make('div', '', 'card-row');
    const shut = make('button', 'Cancel') as HTMLButtonElement;
    shut.type = 'button';
    shut.addEventListener('click', () => this.show(null));
    if (big) row.append(shut);
    if (h.escaping && spent(c.id)) {
      row.append(twice(`Trade in for ${RULES.tradeIn} coins`, 'Tap again to trade it in', () => this.host.sell(c), 'act wide main'));
      box.append(make('p', reason, 'small'), row);
      return box;
    }
    if (reason) { box.append(make('p', reason, 'small'), row); return box; }
    const picks = choices.map(({ label, options }) => {
      const pick = { value: options[0]?.value ?? '' };
      const wrap = make('div', '', `picks${options.some((o) => o.card) ? ' cards' : ''}`);
      wrap.setAttribute('role', 'group');
      wrap.setAttribute('aria-label', label);
      const buttons = options.map((o) => {
        const b = make('button', '', o.card ? `tile-card ${CARDS.get(o.card)?.deck}` : '') as HTMLButtonElement;
        b.type = 'button';
        if (o.card) b.append(drawing(CARDS.get(o.card)?.file.icon ?? ICONS.card, 40));
        b.append(make('span', o.label));
        b.addEventListener('click', () => { pick.value = o.value; mark(); });
        return b;
      });
      const mark = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i].value === pick.value)));
      mark();
      wrap.append(...buttons);
      box.append(make('p', options.length ? `${label}:` : 'Nothing to choose from yet.', 'pick-label'), wrap);
      return pick;
    });
    const note = make('p', '', 'small note');
    if (c.deck === 'trap') {
      const on = h.placing === c.key;
      const b = make('button', on ? 'Cancel placing' : 'Place on the map', `act wide${on ? '' : ' main'}`) as HTMLButtonElement;
      b.type = 'button';
      b.addEventListener('click', () => { this.show(null); this.host.place(on ? null : c); });
      row.append(b);
      box.append(row);
      return box;
    }
    row.append(twice('Play', 'Tap again to play it', () => {
      note.textContent = this.host.use(c, picks.map((p) => p.value)) ?? '';
    }, 'act wide main'));
    box.append(note, row);
    return box;
  }
}
