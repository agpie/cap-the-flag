/**
 * Everything a challenge file needs. Each file in src/challenges is one
 * challenge, and src/challenges/README.md explains how to write one.
 */
import { bearingDeg, distanceM, travel, type LatLng } from '../geo';
import { upTo, type Place } from '../places';
import type { CardFile } from './card';

export { bearingDeg, distanceM, travel, upTo, type LatLng, type Place };
export const SECOND = 1_000;
export const MINUTE = 60_000;

export interface World {
  now: number;
  /** A steady, trustworthy position, or null. */
  at: LatLng | null;
  /** Well-known places, for naming. Empty outside London. */
  landmarks: readonly Place[];
  /** Zone 1 stations. Empty outside London. */
  stations: readonly Place[];
  /** Points known to be on a public street, such as bus stops. Empty outside London. */
  streets: readonly Place[];
  hasCompass: boolean;
  /** The names of the train lines through a station. */
  linesAt: (station: string) => string[];
  /** Where each chaser was last seen. Never show this to the runner directly. Empty during the head start, and on a chaser's phone. */
  chasers: readonly { lat: number; lng: number; at: number }[];
  /** How this player is getting about, as far as their phone can tell. */
  mode: 'foot' | 'bus' | 'train';
  /** Train trips this player has finished, and when. */
  trains: readonly { at: number }[];
  /** Whether somewhere is inside the map's edge. Always true away from Zone 1. */
  inside: (p: LatLng) => boolean;
  /** False in debt, during a penalty, or when a card forbids it. */
  canRide: boolean;
  /** True while something other than this challenge hides the player's map. */
  noMap: boolean;
  /** Whether this is a game of Zombies. */
  zombies?: boolean;
  random: () => number;
}
/** The world while setting up, when the position is always known. */
export type Here = World & { at: LatLng };

/** How a challenge ends. Null means it carries on. `{ won: 400 }` is for rewards that build up. */
export type Outcome = 'won' | 'lost' | { won: number } | null;
/** What a button did: ended the challenge, showed a message, or neither. */
export type Result = Outcome | { say: string } | void;

export interface Run<State> {
  /** This challenge's own data. Change it freely: it is saved for you. */
  state: State;
  /** When it started, in milliseconds like the rest of these times. */
  startedAt: number;
  /** These four are always up to date, so read them when you need them. */
  readonly now: number;
  readonly elapsed: number;
  /** The player's position, or null while GPS is poor. */
  readonly at: LatLng | null;
  readonly world: World;
}

/** The big words over the map. */
export interface Sign {
  /** A short line above the big words. */
  over?: string;
  words: string;
  /** Something short at the end, such as "2 of 3" or a number counting down. */
  side?: string;
  /** Red, for when something is going wrong. */
  bad?: boolean;
}
type Words = string | (() => string);
/**
 * The screen has a bar under the map, which always shows the name, coins and time, and room over the map for the rest.
 * Give a function instead of plain words and it updates every second.
 */
export interface Screen {
  /** A few words in the bar, up to about 14 letters. */
  status(words: Words): void;
  /** Big words at the top of the map, or where the map would be. Return null to take them away. */
  sign(sign: Sign | (() => Sign | null)): void;
  /** The button in the bar, instead of a status. */
  button(options: { label: string; press: () => Result }): void;
  /** Replaces the countdown in the bar. `left` and `of` are in milliseconds. */
  time(clock: () => { left: number; of: number } | null): void;
  /** Number keys for a distance in metres. */
  metres(options: { ask: string; label: string; submit: (metres: number) => Result }): void;
  /** Number keys for minutes and seconds. */
  duration(options: { ask: string; label: string; submit: (ms: number) => Result }): void;
  /** A compass where the map would be. Use it with `hides: ['map']`. */
  compass(): void;
  /** Covers the main map with a separate one, and lets the player pick a spot. `blank` only names streets and stations. Spots already picked are numbered. */
  pickOnMap(options: { blank?: boolean; label: string; marked: (LatLng & { words?: string })[]; pick: (spot: LatLng) => Result }): void;
}

export interface Marks {
  place(place: Place, radiusM?: number): void;
  circle(centre: LatLng, radiusM: number): void;
  /** A circle that moves with the player. */
  around(radiusM: number): void;
  /** A dotted line from the player to a place, with how far it is. */
  lineTo(place: LatLng): void;
  /** Draws nothing, but moves the map to show this much around a spot when the challenge first draws on it. */
  view(centre: LatLng, radiusM: number): void;
}

export type Hide = 'map' | 'me' | 'clock';

export interface ChallengeFile<State> {
  title: string;
  /** Its picture, drawn in a 40 by 40 box with 3.4 wide lines. */
  icon?: string;
  /** Shown when it starts, and whenever the bar is tapped. */
  rules: string;
  /** Set to false if it makes no sense in Zombies. */
  zombies?: false;
  /** Coins for winning. */
  reward?: number;
  /** Use this instead of `reward` if the coins build up. Win by returning `{ won: coins }`. */
  upTo?: number;
  limitMs?: number;
  /** Set this if it can't be played while the player's map is hidden. Assumed if it uses `map`. */
  needsMap?: boolean;
  /** Chooses this game's targets. Return null if it can't be played here. State must be plain data. */
  setUp: (world: Here) => State | null;
  /** What the player sees and can press. It is built again after every button press. */
  screen: (screen: Screen, run: Run<State>) => void;
  /** Runs every second. */
  tick?: (run: Run<State>) => Outcome;
  /** What happens at the time limit. Without this, the player loses. */
  timeUp?: (run: Run<State>) => Outcome;
  /** Marks to put on the main map. */
  map?: (marks: Marks, run: Run<State>) => void;
  /** Things to keep from the player. */
  hides?: Hide[] | ((run: Run<State>) => Hide[]);
  /**
   * What the chasers see while this is being played, written like the `chasers` part of a card.
   * `card.data` is the challenge's state as it began.
   */
  chasers?: CardFile<State>['chasers'];
  /** After winning, the runner stays off the chasers' map for this long. Needs `chasers` and `limitMs`, and to be won at the time limit. */
  hiddenAfterMs?: number;
  /** How it went, with any answers. Return '' for nothing special. */
  story?: (run: Run<State>, won: boolean) => string;
}

/** Wrap a challenge in this so the editor can check it. */
export const challenge = <State>(file: ChallengeFile<State>) => file;

// ---------- Helpers ----------

export { along, openDirection, progressAlong, wander } from './walk';
/** "4 min 30 s" */
export { duration } from '../report';
export const average = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length;
/** Degrees between two directions, from 0 to 180. */
export const turnBetween = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
/** A direction in words, such as "north-east". */
export const compassPoint = (degrees: number) =>
  ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(degrees / 45) % 8];
/** The same, as letters, such as "NE". */
export const compassShort = (degrees: number) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(degrees / 45) % 8];
export const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
export const pickOne = <T>(items: readonly T[], random: () => number) => items[Math.floor(random() * items.length)];
export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
/** Street points within a range of distances. */
export const streetsBetween = (world: World, from: LatLng, nearM: number, farM: number) =>
  world.streets.filter((p) => { const d = distanceM(p, from); return d >= nearM && d <= farM; });

/** A street point about this far away. Where none are known, a random spot. */
export function somewhere(world: Here, nearM: number, farM: number): Place {
  let options = streetsBetween(world, world.at, nearM, farM);
  // Beside a big park, the nearest street point can be a little out of range.
  if (!options.length) options = streetsBetween(world, world.at, nearM * 0.7, farM * 1.35);
  if (options.length) return pickOne(options, world.random);
  return { name: 'the marked spot', ...travel(world.at, world.random() * 360, nearM + world.random() * (farM - nearM)) };
}
/** How close counts as there. Outside London a random spot may be in a garden, so getting near is enough. */
export const closeEnough = (world: World, metres: number) => (world.streets.length ? metres : Math.max(metres, 45));
