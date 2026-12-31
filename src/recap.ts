/** The list of what happened, for the end of a game. */
import { clockStart, endOf, type Ending, type Game } from './game';
import { ICONS } from './icons';
import { CARDS } from './kit/card-engine';
import { CHALLENGES } from './kit/challenge-engine';
import { RULES } from './settings';

export interface Stop {
  /** Milliseconds since the chase started. Negative during the head start. */
  at: number;
  icon: string;
  words: string;
}

/** The picture that goes with something earned: a challenge's, or a card's. */
export const pictureOf = (title: string): string | undefined =>
  [...CHALLENGES.values()].find((c) => c.title === title)?.icon ?? [...CARDS.values()].find((c) => c.file.title === title)?.file.icon;

const coins = (n: number) => `${n.toLocaleString('en-GB')} coins`;

export function recap(g: Game, now: number): Stop[] {
  const end = endOf(g, now);
  const stops: Stop[] = [];
  const add = (at: number, icon: string | undefined, words: string) => { if (!end || at <= end.at) stops.push({ at: at - clockStart(g), icon: icon ?? ICONS.card, words }); };

  g.flagTimes.forEach((at, i) => add(at, ICONS.flag, `Flag ${i + 1}${i + 1 === RULES.flags ? ', exits open' : ''}`));
  for (const { id, deck, playedAt } of g.cards) {
    const file = CARDS.get(id)?.file;
    if (!file || !playedAt || deck === 'event') continue;
    add(playedAt, file.icon, `${file.title} ${deck === 'trap' ? 'went off' : deck === 'cursed' ? 'accepted' : 'played'}`);
  }
  const challenges = new Set([...CHALLENGES.values()].map((c) => c.title));
  let purse: number = g.startingCoins ?? RULES.startingCoins;
  for (const e of [...g.money].sort((a, b) => a.at - b.at)) {
    const before = purse;
    if (e.kind === 'earn') {
      purse += e.amount;
      if (challenges.has(e.label)) add(e.at, pictureOf(e.label), `${e.label}, +${coins(e.amount)}`);
    } else if (e.kind === 'stray') {
      purse = Math.min(purse, 0);
      add(e.at, ICONS.leave, 'Left the map, lost every coin');
    } else if (e.kind === 'sap') {
      purse = Math.min(purse, Math.max(0, purse - e.amount));
    } else if (e.kind === 'card' || !e.undone) purse -= e.cost - (e.kind === 'trip' ? e.off ?? 0 : 0);
    if (before >= 0 && purse < 0) add(e.at, ICONS.warn, `In debt by ${coins(-purse)}`);
  }
  const last: Record<Ending, [string, string]> = {
    touch: [ICONS.capture, 'Caught by touch'], meter: [ICONS.capture, 'Caught by the capture meter'], escaped: [ICONS.exit, 'Escaped'],
    survived: [ICONS.clock, 'Time ran out'], cancelled: [ICONS.warn, 'Game cancelled'], last: [ICONS.white, 'Everyone was caught'],
  };
  stops.sort((a, b) => a.at - b.at);
  if (end) add(end.at, ...last[end.how]);
  return stops;
}
