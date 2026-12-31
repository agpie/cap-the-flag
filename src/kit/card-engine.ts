/** Finds the card files, and works out what they are doing. There are no screens here. */
import { RULES, TRAPS } from '../settings';
import type { Place } from '../places';
import { CHALLENGES, type AnyChallenge } from './challenge-engine';
import type { Active, CardFile, Deck } from './card';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyCard = CardFile<any>;

/** Every file in src/cards. The folder is the deck, and nothing else lists them. */
const files = import.meta.glob<{ default: AnyCard }>('../cards/*/*.ts', { eager: true });
const FOLDERS: Record<string, Deck> = { curses: 'curse', traps: 'trap', 'power-ups': 'power-up', cursed: 'cursed' };
/** What chasers see during a challenge works just like a card, so it is kept as one. */
export const duringId = (challenge: string) => `during-${challenge}`;
function eventOf({ title, icon, rules: effect, limitMs, chasers, hiddenAfterMs }: AnyChallenge): AnyCard {
  if (!hiddenAfterMs || limitMs === undefined || !chasers) return { title, icon, effect, lastsMs: limitMs, forever: limitMs === undefined, chasers };
  // One card all the way through, so the runner can't appear for a moment in between.
  return {
    title, icon, effect, lastsMs: limitMs + hiddenAfterMs,
    chasers: {
      ...chasers, replacesDot: true,
      told: (card) => (card.elapsed >= limitMs ? 'The runner lasted the whole time, so they get a few more seconds to slip away.' : typeof chasers.told === 'string' ? chasers.told : chasers.told(card)),
      sees: (real, card) => (card.elapsed >= limitMs ? [] : chasers.sees?.(real, card) ?? (real ? [real] : [])),
    },
    runner: { fromMs: limitMs, told: "The chasers can't see you. Get going!" },
  };
}
export const CARDS: ReadonlyMap<string, { deck: Deck; file: AnyCard }> = new Map([
  ...Object.entries(files).flatMap(([path, { default: file }]) => {
    const [folder, name] = path.split('/').slice(-2);
    return FOLDERS[folder] ? [[name.replace(/\.ts$/, ''), { deck: FOLDERS[folder], file }] as const] : [];
  }),
  ...[...CHALLENGES].flatMap(([id, c]) => (c.chasers ? [[duringId(id), { deck: 'event' as Deck, file: eventOf(c) }] as const] : [])),
]);
/** The three kinds of card. They are all in one deck and cost the same. */
const KINDS: Partial<Record<Deck, string>> = { curse: 'Curse', trap: 'Trap', 'power-up': 'Power-up' };
export const isDrawn = (deck: Deck) => deck in KINDS;
export const deckName = (deck: Deck) => KINDS[deck] ?? 'Cursed';
/** Whether a card makes sense here. */
export const worksHere = (id: string, stations: boolean) => {
  const file = CARDS.get(id)?.file;
  return !!file && (stations || (file.trap?.at !== 'station' && !file.needsStations));
};

/** One card in this game, from being bought to being used. */
export interface Held {
  key: string;
  id: string;
  deck: Deck;
  state: 'held' | 'set' | 'played' | 'done';
  /** When it was played, or a trap went off. */
  playedAt: number;
  /** Where a trap is set, and where a chaser set it off. */
  place: Place | null;
  sprungAt: Place | null;
  /** Whoever set it off was on a bus, so they have to get off it. */
  onBus: boolean;
  data: unknown;
  /** The data, locked for each runner in turn, when the chasers mustn't have it. */
  locked: string[] | null;
  /** Who played it. */
  by: string;
  /** Chasers who have done what it asked of them. */
  freed: string[];
  /** When a trap was set, and when the runner set it off by hand. */
  setAt: number;
  firedAt: number | null;
  /** Payments made by a trap that pays while chasers are inside it. */
  paid: string[];
  /** When it last changed. The next change must be later, even if phones' clocks disagree. */
  changedAt: number;
}

/** Whether a card is no use once the runner has every flag. It can only be traded in then. */
export const spent = (id: string) => { const c = CARDS.get(id); return !!c && (c.deck !== 'power-up' || !!c.file.needsFlags); };

/** A card that does nothing in a game with no capture meter. */
const onlyMeter = ({ meterSpeed, runner }: AnyCard) => meterSpeed !== undefined || !!runner?.seesMeter || !!runner?.emptiesMeter;

/**
 * Draws at random. No card repeats until the deck runs out. Once the runner has
 * every flag, only power-ups can still be used, so only those are drawn.
 */
export function drawCard(cards: readonly Held[], stations: boolean, random: () => number, escaping = false, noMeter = false): string | null {
  const ids = [...CARDS].filter(([id, c]) => isDrawn(c.deck) && !(escaping && spent(id)) && !(noMeter && onlyMeter(c.file)) && worksHere(id, stations) && !hadIts(id, cards)).map(([id]) => id);
  if (!ids.length) return null;
  const times = (id: string) => cards.filter((c) => c.id === id).length;
  const least = Math.min(...ids.map(times));
  const left = ids.filter((id) => times(id) === least);
  return left[Math.floor(random() * left.length)];
}

export const inHand = (cards: readonly Held[]) => cards.filter((c) => c.state === 'held' && CARDS.has(c.id) && isDrawn(c.deck));
/** How many cards the runner can hold right now. */
export const handSize = (cards: readonly Held[], now: number) => working(cards, now).reduce<number>((n, w) => n + (w.file.runner?.extraCards ?? 0), RULES.maxCardsHeld);
/** The card already at work that stops this one being played, if any. */
export const clash = (id: string, cards: readonly Held[], now: number) => {
  const word = CARDS.get(id)?.file.onePerGame;
  return word ? working(cards, now).find((w) => w.file.onePerGame === word)?.file.title ?? null : null;
};
/** Cards that share a word get one appearance between them in a whole game. */
const hadIts = (id: string, cards: readonly Held[]) => {
  const word = CARDS.get(id)?.file.onePerGame;
  return !!word && cards.some((c) => CARDS.get(c.id)?.file.onePerGame === word);
};
export const trapsSet = (cards: readonly Held[]) => cards.filter((c) => c.state === 'set' && CARDS.has(c.id));

/** Cards at work now. Those with no time limit work until something ends them. */
export function working(cards: readonly Held[], now: number): { held: Held; file: AnyCard; until: number | null }[] {
  return cards.flatMap((held) => {
    const file = CARDS.get(held.id)?.file;
    if (!file || held.state !== 'played') return [];
    const until = file.lastsMs === undefined ? null : held.playedAt + file.lastsMs;
    const { runner } = file;
    const lasting = until !== null ? now < until
      : file.forever || !!file.chasers?.until || !!runner?.until || runner?.trainDiscount !== undefined || !!runner?.doublesNext || !!runner?.paysInside;
    return lasting ? [{ held, file, until }] : [];
  });
}

/** Traps that have gone off and should still be on the map. Ones that work at once stay for a minute. */
export function sprungTraps(cards: readonly Held[], now: number): { held: Held; file: AnyCard; until: number | null }[] {
  const going = working(cards, now).filter((w) => w.held.deck === 'trap');
  const quick = cards.flatMap((held) => {
    const file = CARDS.get(held.id)?.file;
    const until = held.playedAt + TRAPS.showForMs;
    const atOnce = file && held.deck === 'trap' && held.state === 'played' && file.lastsMs === undefined && !file.chasers?.until && !file.runner?.paysInside;
    return atOnce && now < until ? [{ held, file, until }] : [];
  });
  return [...going, ...quick];
}

/** Handicaps that haven't been taken in this game yet. */
export const cursedLeft = (cards: readonly Held[], stations: boolean) =>
  [...CARDS].filter(([id, c]) => c.deck === 'cursed' && (stations || !c.file.needsStations) && !cards.some((h) => h.id === id)).map(([id]) => id);

/** Numbers that look random, but come out the same on every phone. */
export function seeded(key: string): () => number {
  let h = 2166136261;
  for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9;
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
  };
}

/** One card going wrong mustn't stop the game. */
export function safely<T>(id: string, fallback: T, f: () => T): T {
  try {
    return f();
  } catch (e) {
    console.error(`The card ${id} went wrong`, e);
    return fallback;
  }
}
export const wordsOf = (words: string | ((c: Active<unknown>) => string) | undefined, active: Active<unknown>, id: string) =>
  typeof words === 'function' ? safely(id, '', () => words(active)) : words ?? '';

/** Takes card discounts off train trips: each covers the first one after it was played. */
export function takeDiscounts(cards: readonly Held[], trips: { at: number; cost: number; off: number }[]) {
  const inOrder = [...trips].sort((a, b) => a.at - b.at);
  const used = new Set<object>();
  const left: Held[] = [];
  for (const held of [...cards].sort((a, b) => a.playedAt - b.playedAt)) {
    const amount = held.state === 'played' || held.state === 'done' ? CARDS.get(held.id)?.file.runner?.trainDiscount : undefined;
    if (!amount) continue;
    const trip = inOrder.find((t) => t.at >= held.playedAt && !used.has(t));
    if (!trip) { left.push(held); continue; }
    used.add(trip);
    trip.off = Math.min(trip.cost, amount);
    held.state = 'done';
  }
  return left;
}
