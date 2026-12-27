/**
 * Everything a card file needs. Each file in src/cards is one card, and
 * src/cards/README.md explains how to write one.
 */
import type { LatLng } from '../geo';
import type { Place } from '../places';
import type { World } from './challenge';

export {
  along, bearingDeg, capital, closeEnough, distanceM, duration, MINUTE, pickOne, SECOND, travel, wander,
  type LatLng, type Place, type World,
} from './challenge';

export type Deck = 'curse' | 'trap' | 'power-up';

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
  /** What the runner picked from the card's `choices`, in order. */
  chosen: string[];
}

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
  /** The most stops this phone has ridden on one bus since the card was played. */
  busStops: number;
  /** This phone's own notes about the card, saved for you. Use it for plain data. */
  notes: Record<string, unknown>;
  /** The same numbers from 0 to 1 every time, on every phone, for this one card. */
  random: () => number;
}

type Words<Data> = string | ((card: Active<Data>) => string);

export interface CardFile<Data> {
  title: string;
  /** What it does, for the runner to read before playing it. */
  effect: string;
  /** How long it works for. Leave out if it happens at once, or lasts until something is done. */
  lastsMs?: number;
  /** Set this if it makes no sense away from Zone 1. For traps, use `trap` instead. */
  needsStations?: boolean;
  /**
   * Traps only: where it can be set, and how close a chaser must come. For a
   * station trap, the circle is how near the entrances a chaser who loses GPS is
   * taken to have gone in.
   */
  trap?: { at: 'station' | 'anywhere'; radiusM: number };
  /** Things the runner picks first, such as a station. */
  choices?: (table: Table) => { label: string; options: { label: string; value: string }[] }[];
  /** Works out anything the card needs to remember. Return `{ say }` to refuse, and the card is kept. */
  setUp?: (table: Table) => Data | { say: string };
  /** Keeps what `setUp` returned from the chasers' phones. */
  secret?: boolean;

  /** What it does to every chaser. */
  chasers?: {
    /** What they are told while it works. */
    told: Words<Data>;
    hides?: ('map' | 'meter')[];
    turnsMapOver?: boolean;
    /** Set this if `sees` ignores the real dot, so it goes before cards that change it. */
    replacesDot?: boolean;
    /** Changes how they see the runner. Gets the real dot, and returns what to show. */
    sees?: (real: Dot | null, card: Active<Data>) => Sight[];
    /** Places to mark on their map. */
    marks?: (card: Active<Data>) => Place[];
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
    /** Sounds one alert if a chaser comes this close, then ends. */
    warnsWithinM?: number;
    /** Coins gained at once. */
    coins?: number;
    /** Taken off the next train trip. */
    trainDiscount?: number;
    emptiesMeter?: boolean;
    /** Moves a flag. `setUp` must return `{ flag, place }`. */
    movesFlag?: boolean;
  };
}

/** Wrap a card in this so the editor can check it. */
export const card = <Data = null>(file: CardFile<Data>) => file;
