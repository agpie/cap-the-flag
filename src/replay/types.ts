/** A finished game, as the film needs it. It's only ever made on the spot, and never saved. */
import type { LatLng } from '../geo';
import type { Wearing } from '../hats';
import type { Scene } from '../kit/card';
import type { Step } from './route';

export type MomentKind =
  | 'caught' | 'escaped' | 'survived' | 'flag' | 'exits' | 'trap' | 'curse' | 'handicap' | 'power' | 'zone' | 'endgame'
  | 'together' | 'meet' | 'racing' | 'race' | 'holding' | 'potato' | 'pass' | 'showdown' | 'found' | 'lost' | 'challenge' | 'stray' | 'bus';
/** Times are in milliseconds, counted from when the chase began. */
export interface Moment { at: number; kind: MomentKind; /** People, by their place in the list. */ who: number[]; title: string; words?: string; place?: LatLng; /** Somewhere well known nearby. */ near?: string; /** Who played a card, and what it was called. */ by?: number; card?: string; scene?: Scene; /** When a race or a meeting was set, for one that's over. */ began?: number; snaps?: Snap[] }
/** A photo, with whatever was written under it. `by` is who took it. */
export interface Snap { by: number; jpeg: string; caption: string }
export interface Player {
  name: string;
  side: 'runner' | 'chaser';
  hat?: Wearing;
  /** How long they lasted as a runner, and whether they won. */
  ms?: number; won?: boolean;
  /** When they were caught, and became a chaser in Zombies. */
  caught?: number;
  km: number;
  catches: number;
  /** Coins from challenges, bus rides, curses played, and traps that caught someone. */
  coins: number; buses: number; trains: number; curses: number; traps: number;
  /** Every coin they earned, from anything, and every coin they spent. */
  earned: number; spent: number;
  /** How long they were out of sight underground. */
  hiddenMs: number;
  /** The furthest they got from the start, and when. */
  far: { m: number; at: number; /** Somewhere well known nearby. */ near?: string };
  /** Their longest single journey. */
  ride?: Ride;
}
export interface Ride { mode: 'train' | 'bus'; from: number; to: number; words: string }
/** One bus, or one train line. `stations` are only known for trains. */
export interface Part { name: string; colour: string; words: string; from: number; to: number; stations?: (LatLng & { name: string })[] }
/** A ride someone paid for. Changing trains on the way makes another part. */
export interface Trip { who: number; mode: 'train' | 'bus'; from: number; to: number; parts: Part[]; /** In coins. Not known for chasers, who don't pay, and whose trains are only guessed from where they went in and came out. */ cost?: number; /** The stops where a bus picked them up and put them down, if they're known. */ ends?: [BusEnd, BusEnd]; /** What's on the front of it: its number, and where it's going. */ route?: string; sign?: string }
export interface BusEnd extends LatLng { name: string; letter?: string }
export interface Circle extends LatLng { r: number }
export interface Replay {
  /** When the chase began. */
  when: number;
  game: 'classic' | 'zombies';
  ms: number;
  result: string;
  detail: string;
  players: Player[];
  /** How long the head start was. */
  headMs: number;
  start: LatLng & { name: string };
  routes: Step[][];
  moments: Moment[];
  flags: (LatLng & { name: string; at: number | null })[];
  exits: LatLng[];
  /** Somewhere well known near each exit. */
  exitNames?: (string | undefined)[];
  /** Each challenge in the classic game, from drawing it to winning or failing it. */
  dares?: { who: number; from: number; to: number; won: boolean; coins?: number }[];
  traps: (LatLng & { title: string; /** Its picture, and whether its owner has to set it off themselves. */ icon?: string; manual?: boolean; r: number; set: number; at: number | null; /** Whose it was, and who walked into it. */ by: number; hit?: number })[];
  /** Each circle of the zone, and when it closed in from the one before. */
  zones: (Circle & { from: Circle; begin: number; end: number })[];
  trips: Trip[];
  photos: { flag: number; jpeg: string }[];
  /** Who is watching, if they played. It's the only thing that's different on every phone, and only the leaderboard uses it. */
  me?: number;
}

