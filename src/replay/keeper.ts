/**
 * Everything about replays outside the film itself: notes this phone's route during
 * a game, swaps routes once it's over, and offers the replay on the last screen.
 * Going back to the lobby deletes it all for good.
 */
import { endOf, type Game } from '../game';
import type { LatLng } from '../geo';
import { icon } from '../icons';
import type { Room, RoomStorage } from '../net/room';
import type { Place } from '../places';
import type { RailLeg } from '../transport';
import { makeReplay } from './make';
import { packRoute, RouteRecorder, unpackRoute, type Step } from './route';
import type { BusEnd, Replay } from './types';

/** How long to wait for everyone's route before offering the replay without them. */
const PATIENCE_MS = 20_000;
const SAVE_EVERY_MS = 10_000;

export interface KeeperHost {
  store: RoomStorage;
  room(): Room | null;
  /** The game as it really is, or null. */
  game(): Game | null;
  nameOf(id: string): string;
  /** Bots on this phone, which can't speak for themselves. */
  bots(): readonly { id: string; secret: number[] }[];
  /** The runner's flags, on a runner's phone. */
  flags(): Place[] | null;
  photos(): { flag: number; jpeg: string }[];
  thing(id: string): string;
  near(p: LatLng): string | null;
  rail(label: string, cost: number): RailLeg[];
  guess(a: LatLng, b: LatLng): RailLeg[];
  ends(route: string, a: LatLng, b: LatLng, stops: number): { ends: [BusEnd, BusEnd]; sign: string } | null;
  watch(r: Replay): void;
}
/** A photo kept on this phone until the game is over. */
export interface Kept { game: string; n: number; caption: string; jpeg: string }
type Saved = ReturnType<RouteRecorder['toJSON']>;

export class Keeper {
  private mine: RouteRecorder | null = null;
  /** What was heard from everyone else, in case their route never comes. */
  private heardFrom = new Map<string, RouteRecorder>();
  private savedAt = 0;
  private sent = new Set<string>();
  private overAt = 0;
  private overFor = '';
  private shown = '';

  constructor(private box: HTMLElement, private host: KeeperHost) {}

  /** A new place for this player, or for anyone else. */
  note(id: string, p: LatLng & { at: number; acc?: number }) {
    const g = this.host.game(), me = this.host.room()?.me;
    if (!g || !me || endOf(g, Date.now()) || Date.now() < g.startedAt) return;
    if (id !== me) {
      let r = this.heardFrom.get(id);
      if (r?.game !== g.id) this.heardFrom.set(id, (r = new RouteRecorder(g.id)));
      return void r.add(p);
    }
    if (this.mine?.game !== g.id) {
      const saved = this.host.store.get<Saved>('route');
      this.mine = new RouteRecorder(g.id, saved?.game === g.id ? saved.points : []);
      this.clear(g.id);
    }
    if (this.mine.add(p) && Date.now() - this.savedAt > SAVE_EVERY_MS) this.save();
  }
  /** Holds on to a photo from a shared challenge. A second one for the same challenge replaces the first. */
  snap(s: Kept) { this.host.store.set('snaps', [...(this.host.store.get<Kept[]>('snaps') ?? []).filter((k) => k.game === s.game && k.n !== s.n), s].slice(-6)); }
  /** So that a reload in the middle of a game doesn't lose what came before it. */
  save() { this.savedAt = Date.now(); if (this.mine) this.host.store.set('route', this.mine); }

  /** Takes routes and photos off this phone. */
  private clear(except = '') {
    this.host.room()?.forget((m) => (m.body.type === 'route' || m.body.type === 'photo' || m.body.type === 'snap') && m.body.game !== except);
  }
  /** On going back to the lobby, or leaving the party. */
  forget() {
    const g = this.host.game();
    // Everyone else still needs this phone's route.
    this.tick();
    if (g && endOf(g, Date.now())) this.host.store.set('replay-gone', g.id);
    this.host.store.set('route', null);
    this.host.store.set('snaps', null);
    this.mine = null;
    this.heardFrom.clear();
    this.box.replaceChildren();
    this.shown = '';
    this.clear();
  }

  private routesIn(g: Game): Map<string, { steps: Step[]; flags: Place[] | null; snaps: number }> {
    const out = new Map<string, { steps: Step[]; flags: Place[] | null; snaps: number }>();
    for (const { from, body } of this.host.room()?.messages ?? []) {
      if (body.type !== 'route' || body.game !== g.id || out.has(from)) continue;
      try { out.set(from, { steps: unpackRoute(body.packed), flags: body.flags, snaps: body.snaps ?? 0 }); } catch { /* not a route after all */ }
    }
    return out;
  }

  /** The first time a game is seen to be over. */
  private begin(g: Game) {
    if (this.overFor === g.id) return;
    Object.assign(this, { overFor: g.id, overAt: Date.now(), shown: '' });
  }
  /** Once a second. Sends what this phone knows as soon as the game is over. */
  tick() {
    const g = this.host.game(), room = this.host.room();
    if (!g || !room || !endOf(g, Date.now())) return;
    this.begin(g);
    const kept = (this.host.store.get<Kept[]>('snaps') ?? []).filter((s) => s.game === g.id);
    const send = (id: string, steps: readonly Step[], as?: readonly number[]) => {
      if (!steps.length || this.sent.has(`${g.id}${id}`) || room.messages.some((m) => m.from === id && m.body.type === 'route' && m.body.game === g.id)) return;
      this.sent.add(`${g.id}${id}`);
      void room.send({ type: 'route', game: g.id, packed: packRoute(steps), flags: id === room.me && g.runners.includes(id) && !g.z ? this.host.flags() : null, ...(id === room.me && kept.length ? { snaps: kept.length } : {}) }, as);
    };
    // Someone else may still be waiting for it, even if this phone has finished with it.
    if (this.host.store.get('replay-gone') === g.id) return this.clear();
    if (!this.mine) { const s = this.host.store.get<Saved>('route'); if (s?.game === g.id) this.mine = new RouteRecorder(g.id, s.points); }
    if (this.mine?.game === g.id) send(room.me, this.mine.steps);
    for (const s of kept) {
      const key = `${g.id}snap${s.n}`;
      if (this.sent.has(key) || room.messages.some((m) => m.from === room.me && m.body.type === 'snap' && m.body.game === g.id && m.body.n === s.n)) continue;
      this.sent.add(key);
      void room.send({ type: 'snap', ...s });
    }
    for (const b of this.host.bots()) { const r = this.heardFrom.get(b.id); if (r?.game === g.id) send(b.id, r.steps, b.secret); }
  }

  private make(g: Game): Replay | null {
    const routes = this.routesIn(g), all = new Map<string, Step[]>([...routes].map(([id, r]) => [id, r.steps]));
    for (const [id, r] of this.heardFrom) if (r.game === g.id && !all.has(id)) all.set(id, r.steps);
    if (![...all.values()].some((s) => s.length > 1)) return null;
    const flags = [...routes.values()].find((r) => r.flags)?.flags ?? this.host.flags() ?? [];
    return makeReplay({ game: g, messages: this.host.room()!.messages, routes: all, flags, photos: this.host.photos(), thing: this.host.thing, near: this.host.near, rail: this.host.rail, guess: this.host.guess, ends: this.host.ends, snaps: this.host.room()!.messages.flatMap(({ from, body }) => (body.type === 'snap' && body.game === g.id ? [{ n: body.n, from, jpeg: body.jpeg, caption: body.caption }] : [])), now: Date.now(), me: this.host.room()!.me });
  }

  /** The button on the screen at the end of a game. */
  draw(playersIn: readonly string[]) {
    const g = this.host.game();
    if (!g || !endOf(g, Date.now())) return;
    this.begin(g);
    const routes = this.routesIn(g), got = (id: string) => this.host.room()!.messages.filter((m) => m.from === id && m.body.type === 'snap' && m.body.game === g.id).length;
    const missing = playersIn.filter((id) => !routes.has(id)), late = [...routes].filter(([id, r]) => got(id) < r.snaps).map(([id]) => id);
    const waiting = missing.length + late.length > 0 && Date.now() - this.overAt < PATIENCE_MS;
    const key = [g.id, waiting, missing.join(), late.join()].join('|');
    if (key === this.shown) return;
    this.shown = key;
    const ready = !waiting && !!this.make(g), who = (missing.length ? missing : late).map(this.host.nameOf), few = who.length > 2 ? `${who.length} players` : who.join(' and ');
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'main wide watch', disabled: !ready });
    b.append(icon('flag', 24), Object.assign(document.createElement('span'), { textContent: 'Watch the replay' }));
    b.addEventListener('click', () => { const r = this.make(g); if (r) this.host.watch(r); });
    const words = waiting ? `Waiting for ${few} to send their ${missing.length ? 'route' : 'photos'}` : !ready ? 'Nobody’s route was recorded, so there’s no replay'
      : `${missing.length ? `${few} didn’t send a route, so theirs may have gaps. ` : ''}It’s deleted for good when you go back to the lobby`;
    this.box.replaceChildren(b, Object.assign(document.createElement('p'), { textContent: words }));
  }
}
