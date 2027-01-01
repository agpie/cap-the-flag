/** A finished game, as the film needs it. It's only ever made on the spot, and never saved. */
import type { LatLng } from '../geo';
import type { Step } from './route';

export type MomentKind =
  | 'caught' | 'escaped' | 'survived' | 'flag' | 'exits' | 'trap' | 'curse' | 'handicap' | 'power' | 'zone' | 'endgame'
  | 'together' | 'meet' | 'racing' | 'race' | 'holding' | 'potato' | 'pass' | 'showdown' | 'found' | 'lost' | 'challenge' | 'stray';
/** Times are in milliseconds, counted from when the chase began. */
export interface Moment { at: number; kind: MomentKind; /** People, by their place in the list. */ who: number[]; title: string; words?: string; place?: LatLng; /** Somewhere well known nearby. */ near?: string; /** Who played a card, and what it was called. */ by?: number; card?: string }
export interface Player {
  name: string;
  side: 'runner' | 'chaser';
  /** How long they lasted as a runner, and whether they won. */
  ms?: number; won?: boolean;
  /** When they were caught, and became a chaser in Zombies. */
  caught?: number;
  km: number;
  catches: number;
}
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
  traps: (LatLng & { title: string; r: number; set: number; at: number | null })[];
  /** Each circle of the zone, and when it closed in from the one before. */
  zones: (Circle & { from: Circle; begin: number; end: number })[];
  photos: { flag: number; jpeg: string }[];
}

