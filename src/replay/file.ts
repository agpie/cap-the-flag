/**
 * A finished game in one small text file: everything needed to draw its replay
 * again, and nothing else. There are no messages, coins or codes in it.
 *
 * Old files must always open, so never change what something here means. Add new
 * things as optional, and raise VERSION only if older apps couldn't cope.
 */
import type { LatLng } from '../geo';
import { MAX_ROUTE, packRoute, squeeze, unpackRoute, unsqueeze, type Step } from './route';

export const VERSION = 1;
const FIRST_LINE = 'Cap the Flag replay';
const MOST = 1_500_000;

export type MomentKind =
  | 'caught' | 'escaped' | 'survived' | 'flag' | 'exits' | 'trap' | 'curse' | 'handicap' | 'power' | 'zone' | 'endgame'
  | 'meet' | 'race' | 'potato' | 'pass' | 'showdown' | 'found' | 'lost' | 'challenge' | 'stray';
/** Times are in milliseconds, counted from when the chase began. */
export interface Moment { at: number; kind: MomentKind; /** People, by their place in the list. */ who: number[]; title: string; words?: string; place?: LatLng }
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
/** The first part, which can be read without unpacking the rest. */
export interface Summary {
  v: number;
  /** When the chase began. */
  when: number;
  game: 'classic' | 'zombies';
  map: 'zone1' | 'zones12' | 'test';
  ms: number;
  result: string;
  detail: string;
  players: Player[];
}
export interface Circle extends LatLng { r: number }
export interface Replay extends Summary {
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

/** People read the first lines, so they say what this is. */
export function writeReplay(r: Replay, home: string): string {
  const { routes, headMs, start, moments, flags, exits, traps, zones, photos, ...summary } = r;
  const body = squeeze(JSON.stringify({ headMs, start, moments, flags, exits, traps, zones, photos, routes: routes.map(packRoute) }));
  return [`${FIRST_LINE}. To watch it, open ${home} and choose Match history.`, JSON.stringify(summary), ...(body.match(/.{1,1000}/g) ?? []), ''].join('\n');
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown, most: number): v is string => typeof v === 'string' && v.length <= most;
const list = (v: unknown, most: number): v is unknown[] => Array.isArray(v) && v.length <= most;
const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const spot = (v: unknown): v is LatLng => obj(v) && num(v.lat) && num(v.lng) && Math.abs(v.lat) <= 90 && Math.abs(v.lng) <= 180;
const circle = (v: unknown): v is Circle => spot(v) && num((v as Circle).r) && (v as Circle).r > 0;
const maybe = (v: unknown, ok: (v: unknown) => boolean) => v === undefined || ok(v);

export function readSummary(v: unknown): Summary | null {
  if (!obj(v) || !num(v.v) || v.v > VERSION || !num(v.when) || !num(v.ms) || v.ms < 0 || v.ms > 86_400_000 || !str(v.result, 80) || !str(v.detail, 400)) return null;
  if (!['classic', 'zombies'].includes(v.game as string) || !['zone1', 'zones12', 'test'].includes(v.map as string)) return null;
  if (!list(v.players, 20) || !v.players.length) return null;
  const players: Player[] = [];
  for (const p of v.players) {
    if (!obj(p) || !str(p.name, 40) || (p.side !== 'runner' && p.side !== 'chaser') || !num(p.km) || !num(p.catches) || !maybe(p.ms, num) || !maybe(p.caught, num)) return null;
    players.push({ name: p.name, side: p.side, km: p.km, catches: p.catches, ...(num(p.ms) ? { ms: p.ms } : {}), ...(num(p.caught) ? { caught: p.caught } : {}), ...(p.won === true ? { won: true } : {}) });
  }
  return { v: v.v, when: v.when, game: v.game as Summary['game'], map: v.map as Summary['map'], ms: v.ms, result: v.result, detail: v.detail, players };
}
/** The second line of a file. */
export function summaryOf(text: string): Summary | null {
  const [first, second] = text.split('\n', 2);
  if (!first?.startsWith(FIRST_LINE) || !second) return null;
  try { return readSummary(JSON.parse(second)); } catch { return null; }
}

/** Opens a file. Anyone could have made it, so everything in it is checked. Null if it isn't one. */
export function readReplay(text: string): Replay | null {
  const summary = text.length <= MOST ? summaryOf(text.replace(/\r/g, '')) : null;
  if (!summary) return null;
  try {
    const d = JSON.parse(unsqueeze(text.replace(/\r/g, '').split('\n').slice(2).join('').trim(), 4_000_000).replace(/\0+$/, '')) as unknown;
    const n = summary.players.length, who = (v: unknown) => list(v, 20) && v.every((i) => num(i) && Number.isInteger(i) && i >= 0 && i < n);
    if (!obj(d) || !num(d.headMs) || !spot(d.start) || !str((d.start as { name?: unknown }).name, 120)) return null;
    if (!list(d.routes, n) || d.routes.length !== n || !d.routes.every((r) => str(r, MAX_ROUTE))) return null;
    if (!list(d.moments, 2_000) || !d.moments.every((m) => obj(m) && num(m.at) && str(m.kind, 20) && who(m.who) && str(m.title, 120) && maybe(m.words, (w) => str(w, 400)) && maybe(m.place, spot))) return null;
    if (!list(d.flags, 10) || !d.flags.every((f) => spot(f) && str((f as unknown as { name: unknown }).name, 120))) return null;
    if (!list(d.exits, 10) || !d.exits.every(spot)) return null;
    if (!list(d.traps, 200) || !d.traps.every((t) => circle(t) && str((t as unknown as { title: unknown }).title, 60) && num((t as unknown as { set: unknown }).set))) return null;
    if (!list(d.zones, 12) || !d.zones.every((z) => circle(z) && circle((z as unknown as { from: unknown }).from) && num((z as unknown as { begin: unknown }).begin) && num((z as unknown as { end: unknown }).end))) return null;
    if (!list(d.photos, 5) || !d.photos.every((p) => obj(p) && num(p.flag) && str(p.jpeg, 60_000) && /^[A-Za-z0-9+/=]*$/.test(p.jpeg))) return null;
    return { ...summary, ...(d as unknown as Omit<Replay, keyof Summary | 'routes'>), routes: (d.routes as string[]).map((r) => (r ? unpackRoute(r) : [])) };
  } catch { return null; }
}

/** "2027-01-01-1423-zombies.txt", in London time, so a folder of them is in order. */
export function fileName(s: Summary): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(s.when).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}-${p.hour}${p.minute}-${s.game}.txt`;
}
