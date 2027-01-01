import { readHat, type Wearing } from '../hats';
import { finalizeEvent, generateSecretKey, getPublicKey, type Event } from 'nostr-tools/pure';
import type { Filter } from 'nostr-tools/filter';
import * as nip44 from 'nostr-tools/nip44';
import type { Closeness, Setup } from '../game';
import type { EventKind, ZombieBody, ZombieSetup } from '../zombies';
import type { Deck } from '../kit/card';
import { MAX_ROUTE } from '../replay/route';
import type { Place } from '../places';
import { NETWORK, PHOTO } from '../settings';
import { open, partyKeys, seal, type PartyKeys } from './crypto';
import { RelayPool, type RelayState, type Transport, type TransportHandlers } from './relays';

export type Role = 'runner' | 'chaser';

export interface Fix { lat: number; lng: number; acc: number; at: number }

const CARD_STEPS = ['bought', 'set', 'fired', 'played', 'sprung', 'paid', 'freed', 'dropped', 'sold', 'done'] as const;
const DECK_NAMES: readonly Deck[] = ['curse', 'trap', 'power-up', 'cursed', 'event'];

/** Live messages are passed on and forgotten. Stored ones can be fetched later. */
export type Body =
  | { type: 'location'; fix: Fix }
  | { type: 'hello' }
  | { type: 'status'; hidden: boolean }
  | { type: 'join'; name: string; role: Role; phone: string; hat?: Wearing }
  /** Still connected, but with no location to share. */
  | { type: 'here' }
  /** From a runner's phone to the chasers. Runners are never shown this. */
  | { type: 'meter'; game: string; value: number; state: Closeness }
  | { type: 'leave' }
  | { type: 'start'; setup: Setup }
  | { type: 'caught'; game: string; how: 'touch' | 'meter'; at: number }
  /** Flag places, locked so only the runner it is addressed to can read them. */
  | { type: 'plan'; game: string; for: string; locked: string }
  | { type: 'flag'; game: string; flag: number; at: number }
  | { type: 'photo'; game: string; flag: number; jpeg: string }
  /** A photo from a shared challenge in Zombies, with its caption. Only sent once the game is over, because it would give away where someone was. */
  | { type: 'snap'; game: string; n: number; caption: string; jpeg: string }
  | { type: 'exits'; game: string; exits: Place[]; at: number }
  | { type: 'escaped'; game: string; at: number }
  /** A runner's fare. Sent again with the same trip name if it changes; the latest `sent` wins. */
  | { type: 'trip'; game: string; trip: string; mode: 'train' | 'bus'; label: string; cost: number; undone: boolean; at: number; sent: number }
  | { type: 'earn'; game: string; label: string; amount: number; at: number }
  /** A runner has started or finished a challenge, and any penalty that follows. */
  | { type: 'challenge'; game: string; busy: boolean; penaltyUntil: number; sent: number }
  /** One card, from being bought to being used. A chaser's phone sends `sprung`, `paid` and `freed`; the rest come from a runner. */
  | {
      type: 'card'; game: string; key: string; step: (typeof CARD_STEPS)[number];
      deck: Deck; card: string; cost: number; place: Place | null; data: unknown; locked: string[] | null; at: number;
      /** Set off from a bus. */
      bus: boolean;
      /** The only chasers it affects. */
      hits?: string[];
    }
  | ZombieBody
  /** The runner left the map and lost their coins. */
  | { type: 'stray'; game: string; at: number }
  | { type: 'cancel'; game: string }
  | { type: 'alert'; text: string }
  /** Between chasers. Sealed with its own key, which is locked for each chaser in `to`, so runners can't read it. */
  /** Where someone went, sent once the game is over. A runner adds their flags. */
  | { type: 'route'; game: string; packed: string; flags: Place[] | null; /** How many photos are on their way too, so that nobody starts watching without them. */ snaps?: number }
  | { type: 'chat'; game: string; to: string[]; keys: string[]; sealed: string };

export interface Message { id: string; from: string; at: number; body: Body }

// Nostr kinds: 20000-29999 are never stored; 1000-9999 are.
const LIVE_KIND = 24_517;
const STORED_KIND = 4_517;
const STORED: readonly Body['type'][] = [
  'join', 'leave', 'start', 'plan', 'flag', 'photo', 'exits', 'escaped', 'trip', 'earn', 'stray', 'challenge', 'card', 'caught', 'cancel', 'alert', 'chat', 'zombie', 'route', 'snap',
];
const isStored = (b: Body) => STORED.includes(b.type);

export interface RoomStorage {
  get<T>(key: string): T | null;
  set(key: string, value: unknown): void;
}

export type MakeTransport = (filters: () => Filter[], on: TransportHandlers) => Transport;

export interface RoomHandlers {
  onMessage(m: Message, replayed: boolean): void;
  onNetwork(): void;
  onConnected(): void;
}

/** While developing, ?relay=ws://localhost:1234 swaps in a local relay. */
function relayList(): readonly string[] {
  const local = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).get('relay');
  return local ? [local] : NETWORK.relays;
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

const HEX_ID = /^[0-9a-f]{64}$/;
const isId = (v: unknown): v is string => typeof v === 'string' && HEX_ID.test(v);
const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.length <= 16 && v.every(isId);

export function parsePlaces(v: unknown): Place[] | null {
  if (!Array.isArray(v) || !v.length || v.length > 6) return null;
  const ok = v.every((p) => p && str(p.name, 60) && num(p.lat) && num(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180);
  return ok ? v.map(({ name, lat, lng }) => ({ name, lat, lng })) : null;
}
const isFlag = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 10;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

const isSpot = (v: unknown): v is { lat: number; lng: number } => { const p = v as Place | null; return !!p && num(p.lat) && num(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180; };
const EVENTS: readonly EventKind[] = ['rendezvous', 'race', 'potato', 'showdown'];
function parseZombies(v: ZombieSetup): ZombieSetup | null {
  if (!Array.isArray(v.radiiM) || !v.radiiM.length || v.radiiM.length > 10 || !v.radiiM.every((m) => num(m) && m > 0)) return null;
  return num(v.pace) && v.pace > 0 && v.pace <= 1 && num(v.fromM) && v.fromM > 0 ? { pace: v.pace, fromM: v.fromM, radiiM: [...v.radiiM] } : null;
}
function parseZombie(b: Record<string, unknown>): ZombieBody | null {
  if (!isId(b.game) || !num(b.at) || !Number.isInteger(b.n) || (b.n as number) < 0) return null;
  const base = { type: 'zombie' as const, game: b.game, n: b.n as number, at: b.at };
  switch (b.do) {
    case 'ping': return Array.isArray(b.spots) && b.spots.length <= 3 && b.spots.every(isSpot) && (b.near === null || num(b.near)) ? { ...base, do: 'ping', spots: b.spots.map(({ lat, lng }) => ({ lat, lng })), near: b.near, gold: b.gold === true } : null;
    case 'bonus': case 'pass': return isId(b.to) ? { ...base, do: b.do, to: b.to } : null;
    case 'zone': {
      const { lat, lng, fromM } = b;
      return isSpot({ lat, lng }) && num(fromM) && fromM > 0 ? { ...base, do: 'zone', lat: lat as number, lng: lng as number, fromM } : null;
    }
    case 'outside': return typeof b.on === 'boolean' ? { ...base, do: 'outside', on: b.on } : null;
    case 'skip': return num(b.ms) && b.ms > 0 && b.ms < 5 * 3_600_000 ? { ...base, do: 'skip', ms: b.ms } : null;
    case 'sap': case 'reach': case 'over': return { ...base, do: b.do };
    case 'event': {
      const place = b.place === null ? null : parsePlaces([b.place])?.[0];
      return place !== undefined && (b.thing === null || str(b.thing, 20)) && isIds(b.who) && EVENTS.includes(b.kind as EventKind) ? { ...base, do: 'event', kind: b.kind as EventKind, who: b.who, place, thing: b.thing } : null;
    }
    default: return null;
  }
}

function parseSetup(v: unknown): Setup | null {
  if (typeof v !== 'object' || v === null) return null;
  const s = v as Setup;
  const times = [s.startedAt, s.introMs ?? 0, s.headStartMs, s.timeLimitMs, s.captureM, s.captureFillMs];
  if (!times.every((n) => num(n) && n >= 0) || s.captureFillMs === 0) return null;
  if (!isIds(s.runners) || !Array.isArray(s.teams) || !s.teams.length || !s.teams.every(isIds)) return null;
  const all = [...s.runners, ...s.teams.flat()];
  if (new Set(all).size !== all.length) return null;
  const start = parsePlaces([s.start])?.[0];
  if (!start || !['full', 'wide', 'quick'].includes(s.mode)) return null;
  const { startedAt, introMs = 0, headStartMs, timeLimitMs, captureM, captureFillMs, startingCoins, freeCards, runners, teams, mode } = s;
  if (![startingCoins, freeCards].every((n) => n === undefined || (num(n) && n >= 0 && n <= 10_000))) return null;
  const zombies = s.zombies && parseZombies(s.zombies);
  if (zombies === null) return null;
  return { mode, start, startedAt, introMs, headStartMs, timeLimitMs, captureM, captureFillMs, startingCoins, freeCards, runners, teams, ...(zombies ? { zombies } : {}) };
}

/** Checks a decrypted message really has the shape we expect. */
export function parseBody(v: unknown): Body | null {
  if (typeof v !== 'object' || v === null) return null;
  const b = v as Record<string, unknown>;
  switch (b.type) {
    case 'location': {
      const f = b.fix as Fix | undefined;
      if (!f || !num(f.lat) || !num(f.lng) || !num(f.acc) || !num(f.at)) return null;
      if (Math.abs(f.lat) > 90 || Math.abs(f.lng) > 180) return null;
      return { type: 'location', fix: { lat: f.lat, lng: f.lng, acc: f.acc, at: f.at } };
    }
    case 'hello':
      return { type: 'hello' };
    case 'status':
      return typeof b.hidden === 'boolean' ? { type: 'status', hidden: b.hidden } : null;
    case 'join':
      return str(b.name, 24) && str(b.phone, 40) && (b.role === 'runner' || b.role === 'chaser')
        ? { type: 'join', name: b.name, role: b.role, phone: b.phone, ...(readHat(b.hat) ? { hat: readHat(b.hat)! } : {}) }
        : null;
    case 'here':
    case 'leave':
      return { type: b.type };
    case 'meter':
      return isId(b.game) && num(b.value) && (b.state === 'near' || b.state === 'far' || b.state === 'unknown')
        ? { type: 'meter', game: b.game, value: b.value, state: b.state }
        : null;
    case 'start': {
      const setup = parseSetup(b.setup);
      return setup && { type: 'start', setup };
    }
    case 'caught':
      return isId(b.game) && num(b.at) && (b.how === 'touch' || b.how === 'meter')
        ? { type: 'caught', game: b.game, how: b.how, at: b.at }
        : null;
    case 'plan':
      return isId(b.game) && isId(b.for) && str(b.locked, 4_000) ? { type: 'plan', game: b.game, for: b.for, locked: b.locked } : null;
    case 'flag':
      return isId(b.game) && isFlag(b.flag) && num(b.at) ? { type: 'flag', game: b.game, flag: b.flag, at: b.at } : null;
    case 'photo':
      return isId(b.game) && isFlag(b.flag) && str(b.jpeg, PHOTO.maxChars) && BASE64.test(b.jpeg)
        ? { type: 'photo', game: b.game, flag: b.flag, jpeg: b.jpeg }
        : null;
    case 'snap':
      return isId(b.game) && num(b.n) && b.n >= 0 && typeof b.caption === 'string' && b.caption.length <= PHOTO.maxCaption && str(b.jpeg, PHOTO.maxChars) && BASE64.test(b.jpeg)
        ? { type: 'snap', game: b.game, n: b.n, caption: b.caption, jpeg: b.jpeg }
        : null;
    case 'exits': {
      const exits = parsePlaces(b.exits);
      return isId(b.game) && num(b.at) && exits ? { type: 'exits', game: b.game, exits, at: b.at } : null;
    }
    case 'escaped':
      return isId(b.game) && num(b.at) ? { type: 'escaped', game: b.game, at: b.at } : null;
    case 'trip':
      return isId(b.game) && str(b.trip, 40) && (b.mode === 'train' || b.mode === 'bus') && str(b.label, 120) &&
        num(b.cost) && b.cost >= 0 && typeof b.undone === 'boolean' && num(b.at) && num(b.sent)
        ? { type: 'trip', game: b.game, trip: b.trip, mode: b.mode, label: b.label, cost: b.cost, undone: b.undone, at: b.at, sent: b.sent }
        : null;
    case 'earn':
      return isId(b.game) && str(b.label, 120) && num(b.amount) && b.amount >= 0 && num(b.at)
        ? { type: 'earn', game: b.game, label: b.label, amount: b.amount, at: b.at }
        : null;
    case 'challenge':
      return isId(b.game) && typeof b.busy === 'boolean' && num(b.penaltyUntil) && num(b.sent)
        ? { type: 'challenge', game: b.game, busy: b.busy, penaltyUntil: b.penaltyUntil, sent: b.sent }
        : null;
    case 'card': {
      const place = b.place === null ? null : parsePlaces([b.place])?.[0];
      const locked = b.locked === null || (Array.isArray(b.locked) && b.locked.length <= 8 && b.locked.every((l) => str(l, 4_000)));
      if (!isId(b.game) || !str(b.key, 40) || !str(b.card, 60) || !num(b.at) || !num(b.cost) || b.cost < 0 || place === undefined || !locked) return null;
      if (!CARD_STEPS.includes(b.step as 'bought') || !DECK_NAMES.includes(b.deck as Deck)) return null;
      const data = b.data ?? null;
      if (JSON.stringify(data).length > 8_000) return null;
      return {
        type: 'card', game: b.game, key: b.key, step: b.step as 'bought', deck: b.deck as Deck, card: b.card, cost: b.cost, place, data,
        locked: b.locked as string[] | null, at: b.at, bus: b.bus === true, ...(isIds(b.hits) ? { hits: b.hits } : {}),
      };
    }
    case 'stray':
      return isId(b.game) && num(b.at) ? { type: 'stray', game: b.game, at: b.at } : null;
    case 'cancel':
      return isId(b.game) ? { type: 'cancel', game: b.game } : null;
    case 'alert':
      return str(b.text, 200) ? { type: 'alert', text: b.text } : null;
    case 'zombie':
      return parseZombie(b);
    case 'route': {
      const flags = b.flags === null || b.flags === undefined ? null : parsePlaces(b.flags);
      return isId(b.game) && str(b.packed, MAX_ROUTE) && /^[\w-]*$/.test(b.packed) ? { type: 'route', game: b.game, packed: b.packed, flags, ...(num(b.snaps) && b.snaps > 0 && b.snaps <= 6 ? { snaps: b.snaps } : {}) } : null;
    }
    case 'chat':
      return isId(b.game) && isIds(b.to) && Array.isArray(b.keys) && b.keys.length === b.to.length && b.keys.every((k) => str(k, 400)) && str(b.sealed, 32_000)
        ? { type: 'chat', game: b.game, to: b.to, keys: b.keys as string[], sealed: b.sealed }
        : null;
    default:
      return null;
  }
}

/** One party: encrypted messages out, checked messages in, nothing important lost. */
export class Room {
  readonly me: string;
  private transport!: Transport;
  private log: Message[];
  private outbox: Event[];
  private known: Set<string>;
  private myJoin: Event | null;
  private lastHello = 0;
  private lastIntro = 0;

  private constructor(
    private code: string,
    private keys: PartyKeys,
    private secret: Uint8Array,
    private storage: RoomStorage,
    private on: RoomHandlers,
  ) {
    this.me = getPublicKey(secret);
    // Checked again on loading, so messages saved by an older version can't break this one.
    this.log = (storage.get<Message[]>(`log:${code}`) ?? []).filter((m) => parseBody(m.body));
    this.outbox = storage.get<Event[]>(`outbox:${code}`) ?? [];
    this.known = new Set(this.log.map((m) => m.id));
    this.myJoin = storage.get<Event>(`join:${code}`);
  }

  static async join(code: string, storage: RoomStorage, on: RoomHandlers, make?: MakeTransport): Promise<Room> {
    const keys = await partyKeys(code);
    // The same phone keeps the same identity, so rejoining is not a new player.
    const saved = storage.get<number[]>(`secret:${code}`);
    const secret = saved ? Uint8Array.from(saved) : generateSecretKey();
    if (!saved) storage.set(`secret:${code}`, [...secret]);

    const room = new Room(code, keys, secret, storage, on);
    room.log.forEach((m) => on.onMessage(m, true));
    const build: MakeTransport = make ?? ((filters, handlers) => new RelayPool(relayList(), filters, handlers));
    room.transport = build(() => room.filters(), {
      onEvent: (e) => void room.receive(e),
      onAccepted: (id) => room.accepted(id),
      onStateChange: () => on.onNetwork(),
      onConnected: () => room.catchUp(),
    });
    return room;
  }

  private filters(): Filter[] {
    const now = Math.floor(Date.now() / 1000);
    const since = now - Math.floor(NETWORK.keepForMs / 1000);
    return [
      { kinds: [STORED_KIND], '#t': [this.keys.topic], since },
      { kinds: [LIVE_KIND], '#t': [this.keys.topic], since: now - 60 },
    ];
  }

  private catchUp() {
    this.outbox.forEach((e) => this.transport?.publish(e));
    // Several relays often connect together; one hello is enough.
    if (Date.now() - this.lastHello < 3_000) return;
    this.lastHello = Date.now();
    void this.send({ type: 'hello' });
    this.on.onConnected();
  }

  /** Someone has just arrived. Repeat who we are, in case no relay kept it. */
  private introduce() {
    if (!this.myJoin || Date.now() - this.lastIntro < 3_000) return;
    this.lastIntro = Date.now();
    this.transport.publish(this.myJoin);
  }

  private async receive(e: Event) {
    if (e.kind !== LIVE_KIND && e.kind !== STORED_KIND) return;
    if (!e.tags.some((t) => t[0] === 't' && t[1] === this.keys.topic)) return;
    const body = parseBody(await open(this.keys.key, e.content));
    if (!body || this.known.has(e.id)) return;
    // Something that should be stored must not arrive as live, or the reverse.
    if (isStored(body) !== (e.kind === STORED_KIND)) return;
    if (body.type === 'hello' && e.pubkey !== this.me) this.introduce();
    this.accept({ id: e.id, from: e.pubkey, at: e.created_at * 1000, body });
  }

  private accept(m: Message) {
    if (isStored(m.body)) {
      this.known.add(m.id);
      this.log.push(m);
      this.log.sort((a, b) => a.at - b.at);
      this.storage.set(`log:${this.code}`, this.log);
    }
    this.on.onMessage(m, false);
  }

  /** Drops messages that nobody needs any more from this phone. */
  forget(unwanted: (m: Message) => boolean) {
    const left = this.log.filter((m) => !unwanted(m));
    if (left.length === this.log.length) return;
    this.log = left;
    this.storage.set(`log:${this.code}`, left);
  }

  private accepted(id: string) {
    const left = this.outbox.filter((e) => e.id !== id);
    if (left.length === this.outbox.length) return;
    this.outbox = left;
    this.storage.set(`outbox:${this.code}`, left);
    this.on.onNetwork();
  }

  /** Someone new for this phone to speak for, for a bot. */
  newPlayer(): { id: string; secret: number[] } {
    const secret = generateSecretKey();
    return { id: getPublicKey(secret), secret: [...secret] };
  }

  /** With `as`, it comes from a bot instead of from this phone. */
  async send(body: Body, as?: readonly number[]): Promise<void> {
    const secret = as ? Uint8Array.from(as) : this.secret;
    const from = as ? getPublicKey(secret) : this.me;
    const stored = isStored(body);
    const now = Math.floor(Date.now() / 1000);
    const tags = [['t', this.keys.topic]];
    if (stored) tags.push(['expiration', String(now + Math.floor((body.type === 'route' || body.type === 'snap' ? NETWORK.keepRoutesMs : NETWORK.keepForMs) / 1000))]);
    const event = finalizeEvent(
      { kind: stored ? STORED_KIND : LIVE_KIND, created_at: now, tags, content: await seal(this.keys.key, body) },
      secret,
    );
    if (stored) {
      // Saved before sending, so a dropped signal or closed page cannot lose it.
      this.outbox.push(event);
      this.storage.set(`outbox:${this.code}`, this.outbox);
      if (as) { /* Bots don't introduce themselves again. */ } else if (body.type === 'join') {
        this.myJoin = event;
        this.storage.set(`join:${this.code}`, event);
      } else if (body.type === 'leave') {
        this.myJoin = null;
        this.storage.set(`join:${this.code}`, null);
      }
      this.accept({ id: event.id, from, at: now * 1000, body });
    } else if (as) {
      this.on.onMessage({ id: event.id, from, at: now * 1000, body }, false);
    }
    this.transport.publish(event);
  }

  /** Seals something for several players. Only they can open it. */
  sealFor(to: string[], value: unknown, as?: readonly number[]): { to: string[]; keys: string[]; sealed: string } {
    const key = generateSecretKey();
    const secret = as ? Uint8Array.from(as) : this.secret;
    const words = [...key].map((n) => n.toString(16).padStart(2, '0')).join('');
    return { to, keys: to.map((id) => nip44.encrypt(words, nip44.getConversationKey(secret, id))), sealed: nip44.encrypt(JSON.stringify(value), key) };
  }
  openSealed(from: string, { to, keys, sealed }: { to: string[]; keys: string[]; sealed: string }): unknown | null {
    const mine = keys[to.indexOf(this.me)];
    if (!mine) return null;
    try {
      const words = nip44.decrypt(mine, nip44.getConversationKey(this.secret, from));
      return JSON.parse(nip44.decrypt(sealed, Uint8Array.from(words.match(/../g)!.map((h) => parseInt(h, 16)))));
    } catch {
      return null;
    }
  }

  /** Locks something so only one other player can read it. */
  lockFor(who: string, value: unknown): string {
    return nip44.encrypt(JSON.stringify(value), nip44.getConversationKey(this.secret, who));
  }
  /** Opens something another player locked for this phone, or null. */
  unlock(from: string, locked: string): unknown | null {
    try {
      return JSON.parse(nip44.decrypt(locked, nip44.getConversationKey(this.secret, from)));
    } catch {
      return null;
    }
  }

  /** Everything stored for this party, oldest first. */
  get messages(): readonly Message[] { return this.log; }
  get unsent() { return this.outbox.length; }
  relays(): { url: string; state: RelayState; lastError?: string }[] { return this.transport?.states() ?? []; }
  wake() { this.transport.wake(); }
  leave() { this.transport.close(); }
}
