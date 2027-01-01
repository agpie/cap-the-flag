/**
 * Everything a card file needs. Each file in src/cards is one card, and
 * src/cards/README.md explains how to write one.
 */
import type { LatLng } from '../geo';
import type { Place } from '../places';
import type { World } from './challenge';

export {
  along, bearingDeg, capital, openDirection, progressAlong, compassPoint, compassShort, closeEnough, distanceM, duration, MINUTE, pickOne, SECOND, travel, wander,
  type LatLng, type Place, type World,
} from './challenge';

/** The three kinds of card in the deck, handicaps offered as challenges, and what chasers see during a challenge. */
export type Deck = 'curse' | 'trap' | 'power-up' | 'cursed' | 'event';

/** A dot on the map: where, how accurate, and when. */
export interface Dot { lat: number; lng: number; acc: number; at: number }
/** With `areaM`, the chasers see a circle of that radius instead of a dot. */
export type Sight = Dot & { areaM?: number };

export interface Flag { index: number; place: Place }

/** What a card has to work with at the moment it is played, or a trap goes off. */
export interface Table {
  /** The map around whoever's phone this is: the runner's, or for a trap the chaser's. */
  world: World;
  /** Where the runner was last seen, and which way they were going, in degrees. */
  runner: LatLng | null;
  runnerHeading: number | null;
  /** Flags still to collect. Empty on a chaser's phone. */
  flags: Flag[];
  /** Where each group of chasers was last seen, or null. Never show this to the runner. */
  chaserTeams: (LatLng | null)[];
  /** The other cards in the runner's hand. */
  hand: { key: string; id: string; title: string; /** It only comes up once a game, so it can't be copied. */ once?: boolean; /** The runner has every flag, so it can only be traded in. */ spent?: boolean }[];
  /** Draws a random card, and returns its id. */
  draw: () => string | null;
  /** The names in each group of chasers. */
  pairs: string[];
  /** For a trap, which group set it off, counting from 0. */
  team: number;
  /** What the runner picked from the card's `choices`, in order. */
  chosen: string[];
}

/**
 * What can happen to a chaser in the replay: coins fly off them, something drains them, an explosion,
 * barriers or red signals come up round them, lightning, slipping on ice, a searchlight, hanging upside
 * down, being thrown in the air, darkness, fog, crackling static, or spinning round.
 */
export type Scene = 'coins' | 'drain' | 'blast' | 'barrier' | 'signal' | 'bolt' | 'ice' | 'eye' | 'flip' | 'launch' | 'dark' | 'fog' | 'static' | 'spin';

/** A card that is working right now. */
export interface Active<Data> {
  /** Whatever `setUp` returned. */
  data: Data;
  now: number;
  playedAt: number;
  elapsed: number;
  /** Where this phone is, or null while GPS is poor. */
  me: LatLng | null;
  world: World;
  /** The last place the runner was seen at or before a time. */
  runnerAt: (time: number) => Dot | null;
  /** Bus and train rides this phone has finished since the card was played. */
  rides: Ride[];
  /** Which group of chasers this phone is in, counting from 0. */
  team: number;
  /** Whether the other group of chasers is right beside this one. */
  together: boolean;
  /** Whether this runner is on a chaser's compass. Only in Zombies. */
  hunted: boolean;
  /** Coins it can still take off the runner's fares, if it does that. */
  left: number;
  /** This phone's own notes about the card, saved for you. Use it for plain data. */
  notes: Record<string, unknown>;
  /** The same numbers from 0 to 1 every time, on every phone, for this one card. */
  random: () => number;
}

/** Where a ride began and ended. `station` is where a train ride ended. */
export interface Ride { mode: 'bus' | 'train'; from: LatLng; to: LatLng; stops: number; station: string | null; at: number }

type Words<Data> = string | ((card: Active<Data>) => string);

type Hides = ('map' | 'meter' | 'compass')[];

/** A couple of words each, such as "No" and "trains". `no` means it's banned outright. */
export interface Limit<Data = unknown> {
  big: string;
  small: string;
  no?: boolean;
  /** How the departure board puts it, if not `big`. */
  board?: string;
  /** Which stations can still be used. The rest get a cross on the map. */
  stations?: (name: string, card: Active<Data>) => boolean;
  /** Which bus routes can still be used. Stops with none of them get a cross. */
  routes?: (route: string) => boolean;
}
/** What a card does to the chasers' transport. `both` is for a rule about whichever they take next. */
export interface Travel<Data = unknown> { trains?: Limit<Data>; buses?: Limit<Data>; both?: Limit<Data> }

/** Something the runner can pick. `card` shows another card's picture. */
export interface Option { label: string; value: string; card?: string }

export interface CardFile<Data> {
  title: string;
  /** Its picture: SVG shapes in a 40 by 40 box. Without one it gets a plain symbol. */
  icon?: string;
  /** Traps only: the top of its tower on the map, as SVG shapes in the top 60 of a 100 by 100 box. Without one it gets a plain ball. */
  tower?: string;
  /** What it does, for the runner to read before playing it. */
  effect: string;
  /** The same, for games where the chasers have compasses and no dot. */
  effectCompass?: string;
  /** Curses and traps: what the replay shows happening to the chaser. Without one, they just look dizzy. */
  scene?: Scene;
  /** `'only'` if it's just for Zombies, or `false` if it makes no sense there. */
  zombies?: 'only' | false;
  /** Set this if it only makes sense with two pairs of chasers. */
  needsPairs?: boolean;
  /** How long it works for. Leave out if it happens at once, or lasts until something is done. */
  lastsMs?: number;
  /** Set this if it makes no sense away from Zone 1. For traps, use `trap` instead. */
  needsStations?: boolean;
  /** Set this if it does nothing once the runner has every flag. Curses and traps never work then, so it's only for power-ups. */
  needsFlags?: boolean;
  /** The same for Zombies power-ups about sweeps, which stop in the endgame. */
  needsSweeps?: boolean;
  /**
   * Traps only: where it can be set, and how close a chaser must come. For a
   * station trap, the circle is how near the entrances a chaser who loses GPS is
   * taken to have gone in.
   */
  trap?: { at: 'station' | 'anywhere'; radiusM: number; /** The runner sets it off, instead of a chaser walking in. */ manual?: boolean };
  /** Keeps working for the rest of the game. */
  forever?: boolean;
  /** Only one card with the same word here comes up in a game, and it can't be copied. */
  onePerGame?: string;
  /** Things the runner picks first, such as a station. */
  choices?: (table: Table) => { label: string; options: Option[] }[];
  /** Works out anything the card needs to remember. Return `{ say }` to refuse, and the card is kept. */
  setUp?: (table: Table) => Data | { say: string };
  /** Keeps what `setUp` returned from the chasers' phones. */
  secret?: boolean;

  /** What it does to the chasers. */
  chasers?: {
    /** What they are told while it works. */
    told: Words<Data>;
    /** The same, for games where they have compasses and no dot. */
    toldCompass?: Words<Data>;
    /** Which chasers it's for, if not all of them. The rest are told `others` once. */
    only?: (card: Active<Data>) => boolean;
    others?: string;
    /** Zombies: their compass only reaches as far as it would alone. */
    alone?: boolean;
    /** Stops the two pairs sending each other messages. */
    silent?: boolean;
    hides?: Hides | ((card: Active<Data>) => Hides);
    turnsMapOver?: boolean;
    /** Set this if `sees` ignores the real dot, so it goes before cards that change it. */
    replacesDot?: boolean;
    /** Changes how they see the runner. Gets the real dot, and returns what to show. */
    sees?: (real: Dot | null, card: Active<Data>) => Sight[];
    /** Their map only shows where the runner was at the last of these, counted from when it was played. */
    freshEveryMs?: number;
    /** Places to mark on their map. */
    marks?: (card: Active<Data>) => Place[];
    /** Limits on their transport, shown in the bar at the bottom of their screen. */
    travel?: Travel<Data> | ((card: Active<Data>) => Travel<Data>);
    /** Somewhere to send them while their map is hidden. It's shown with an arrow. */
    guide?: (card: Active<Data>) => Place | null;
    /** Something each chaser must do to be free of it. */
    until?: { done: (card: Active<Data>) => boolean; button?: string };
  };
  /** How fast the capture meter fills. 0.5 is half speed. */
  meterSpeed?: number;

  /** What it does for the runner. */
  runner?: {
    told?: Words<Data>;
    seesChasers?: boolean;
    /** Shows where the chasers have been, up to the moment it was played. */
    seesTrailMs?: number;
    seesMeter?: boolean;
    /** Pays while a chaser is inside a sprung trap's circle, until `most` coins have been paid. */
    paysInside?: { coins: number; everyMs: number; most: number };
    /** Set if `setUp` returns `{ drop, take }`: the keys of cards to throw away, and the ids of cards to add. */
    dealsCards?: boolean;
    /** Doubles the coins and the penalty of the next challenge. */
    doublesNext?: boolean;
    /** Sounds one alert if a chaser comes this close, then ends. */
    warnsWithinM?: number;
    /** Zombies: says when they're on a chaser's compass, stays out of the next sweep, adds a fake dot to it, or can go outside the zone. */
    sensesCompass?: boolean;
    skipsSweep?: boolean;
    fakesSweep?: boolean;
    crossesBorder?: boolean;
    /** Room for this many more cards. */
    extraCards?: number;
    /** Coins gained at once. */
    coins?: number;
    /** Pays for the next bus rides, until this many coins have been used. */
    busCredit?: number;
    emptiesMeter?: boolean;
    /** Handicaps: longer penalties, no map, every fare at the highest rate, no transport, or just no trains. */
    penaltyTimes?: number;
    hidesMap?: boolean;
    topFares?: boolean;
    noTransport?: boolean;
    noTrains?: boolean;
    /** A word or two under its circle on the map, instead of the time left. */
    caption?: Words<Data>;
    /** Which stations count. The rest get a cross on the runner's map. */
    stations?: (name: string) => boolean;
    /** Somewhere past a line to get to: this many metres from a spot, in one direction. It fades in as they get close. */
    beyond?: (card: Active<Data>) => { from: LatLng; bearing: number; metres: number };
    /** Only shown to the runner from this long after it began. */
    fromMs?: number;
    /** What the runner must do to be free of it. */
    until?: (card: Active<Data>) => boolean;
    /** Moves a flag. `setUp` must return `{ flag, place }`. */
    movesFlag?: boolean;
  };
}

/** Wrap a card in this so the editor can check it. */
export const card = <Data = null>(file: CardFile<Data>) => file;
