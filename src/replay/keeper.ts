/**
 * Everything about replays during and just after a game: notes this phone's route,
 * swaps routes once it's over, and then offers to save, keep or delete the replay.
 * Nothing stays on the phone unless someone asks for it.
 */
import { endOf, type Game } from '../game';
import type { LatLng } from '../geo';
import { icon, type Icon } from '../icons';
import { twice } from '../kit/card-panel';
import type { Room, RoomStorage } from '../net/room';
import type { Place } from '../places';
import { APP } from '../settings';
import { fileName, writeReplay, type Replay } from './file';
import { makeReplay } from './make';
import { packRoute, RouteRecorder, unpackRoute, type Step } from './route';

/** How long to wait for everyone's route before offering the replay without them. */
const PATIENCE_MS = 20_000;
const SAVE_EVERY_MS = 10_000;

export interface KeeperHost {
  store: RoomStorage;
  practice: boolean;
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
  watch(r: Replay): void;
  say(words: string): void;
}

const button = (words: string, cls: string, act: () => void, art?: Icon) => {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: cls });
  if (art) b.append(icon(art, 24));
  b.append(Object.assign(document.createElement('span'), { textContent: words }));
  b.addEventListener('click', act);
  return b;
};
const line = (words: string) => Object.assign(document.createElement('p'), { textContent: words });

/** A photo small enough to go in the file. */
async function shrink(jpeg: string): Promise<string | null> {
  try {
    const img = new Image();
    img.src = `data:image/jpeg;base64,${jpeg}`;
    await img.decode();
    const k = Math.min(1, 300 / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.6).split(',')[1] ?? null;
  } catch { return null; }
}

export class Keeper {
  private mine: RouteRecorder | null = null;
  /** What was heard from everyone else, in case their route never comes. */
  private heardFrom = new Map<string, RouteRecorder>();
  private savedAt = 0;
  private sent = new Set<string>();
  private overAt = 0;
  private overFor = '';
  private shown = '';
  private step: 'choose' | 'forever' = 'choose';
  private small = new Map<string, string | null>();
  private made: { key: string; replay: Replay } | null = null;

  constructor(private box: HTMLElement, private host: KeeperHost) {}

  /** A new place for this player, or for a bot on this phone, or something heard from someone else. */
  note(id: string, p: LatLng & { at: number; acc?: number }) {
    const g = this.host.game(), me = this.host.room()?.me;
    if (!g || !me || endOf(g, Date.now()) || Date.now() < g.startedAt) return;
    if (id !== me) {
      let r = this.heardFrom.get(id);
      if (r?.game !== g.id) this.heardFrom.set(id, (r = new RouteRecorder(g.id)));
      return void r.add(p);
    }
    if (this.mine?.game !== g.id) {
      const saved = this.host.store.get<{ game: string; points: number[] }>('route');
      this.mine = new RouteRecorder(g.id, saved?.game === g.id ? saved.points : []);
      // The last game's replay goes when the next one starts.
      this.forget(g.id);
    }
    if (this.mine.add(p) && Date.now() - this.savedAt > SAVE_EVERY_MS) this.save();
  }
  save() { this.savedAt = Date.now(); if (this.mine) this.host.store.set('route', this.mine.saved); }

  /** Takes routes and photos of other games off this phone. */
  private forget(except = '') {
    this.host.room()?.forget((m) => (m.body.type === 'route' || m.body.type === 'photo') && m.body.game !== except);
  }
  /** Before leaving the party. */
  leave() { this.forget(); this.host.store.set('route', null); }

  private routesIn(g: Game): Map<string, { steps: Step[]; flags: Place[] | null }> {
    const out = new Map<string, { steps: Step[]; flags: Place[] | null }>();
    for (const { from, body } of this.host.room()?.messages ?? []) {
      if (body.type !== 'route' || body.game !== g.id || out.has(from)) continue;
      try { out.set(from, { steps: unpackRoute(body.packed), flags: body.flags }); } catch { /* not a route after all */ }
    }
    return out;
  }
  private get gone() { return this.host.store.get<string>('replay-gone'); }

  /** Once a second. Sends what this phone knows as soon as the game is over. */
  tick() {
    const g = this.host.game(), room = this.host.room();
    if (!g || !room || !endOf(g, Date.now())) return;
    if (this.overFor !== g.id) { this.overFor = g.id; this.overAt = Date.now(); this.step = 'choose'; this.shown = ''; this.made = null; }
    if (this.gone === g.id) return;
    const has = (id: string) => this.sent.has(`${g.id}${id}`) || room.messages.some((m) => m.from === id && m.body.type === 'route' && m.body.game === g.id);
    const send = (id: string, steps: readonly Step[], as?: readonly number[]) => {
      if (has(id) || !steps.length) return;
      this.sent.add(`${g.id}${id}`);
      void room.send({ type: 'route', game: g.id, packed: packRoute(steps), flags: id === room.me && g.runners.includes(id) && !g.z ? this.host.flags() : null }, as);
    };
    if (!this.mine) { const s = this.host.store.get<{ game: string; points: number[] }>('route'); if (s?.game === g.id) this.mine = new RouteRecorder(g.id, s.points); }
    if (this.mine?.game === g.id) send(room.me, this.mine.steps);
    for (const b of this.host.bots()) { const r = this.heardFrom.get(b.id); if (r?.game === g.id) send(b.id, r.steps, b.secret); }
  }

  /** The replay as it stands, or null if there's nothing to show. */
  private make(g: Game): Replay | null {
    const routes = this.routesIn(g), photos = this.host.photos();
    const key = `${g.id}|${[...routes.keys()].sort().join()}|${[...this.small.values()].filter(Boolean).length}`;
    if (this.made?.key === key) return this.made.replay;
    for (const p of photos) if (!this.small.has(p.jpeg)) { this.small.set(p.jpeg, null); void shrink(p.jpeg).then((s) => this.small.set(p.jpeg, s)); }
    const all = new Map<string, Step[]>([...routes].map(([id, r]) => [id, r.steps]));
    for (const [id, r] of this.heardFrom) if (r.game === g.id && !all.has(id)) all.set(id, r.steps);
    if (![...all.values()].some((s) => s.length > 1)) return null;
    const replay = makeReplay({
      game: g, messages: this.host.room()!.messages, routes: all, flags: [...routes.values()].find((r) => r.flags)?.flags ?? this.host.flags() ?? [],
      photos: photos.flatMap((p) => { const s = this.small.get(p.jpeg); return s ? [{ flag: p.flag, jpeg: s }] : []; }), thing: this.host.thing, now: Date.now(),
    });
    this.made = { key, replay };
    return replay;
  }

  /** The choices on the screen at the end of a game. */
  draw(playersIn: readonly string[]) {
    const g = this.host.game();
    if (!g || !endOf(g, Date.now())) return;
    const routes = this.routesIn(g), missing = playersIn.filter((id) => !routes.has(id));
    const waiting = missing.length > 0 && Date.now() - this.overAt < PATIENCE_MS;
    const replay = this.gone === g.id || waiting ? null : this.make(g);
    const key = [g.id, this.gone === g.id, waiting, missing.join(), !!replay, this.step].join('|');
    if (key === this.shown) return;
    this.shown = key;
    const who = missing.map(this.host.nameOf), few = who.length > 2 ? `${who.length} players` : who.join(' and ');
    if (this.gone === g.id) return this.box.replaceChildren(line('The replay has been deleted.'));
    const watch = button('Watch the replay', 'main wide watch', () => { const r = this.make(g); if (r) this.host.watch(r); }, 'flag') as HTMLButtonElement;
    watch.disabled = !replay;
    if (!replay) return this.box.replaceChildren(watch, line(waiting ? `Waiting for ${few} to send their route` : 'Nobody’s route was recorded, so there’s no replay.'));
    const note = missing.length ? [line(`${few} didn’t send a route, so theirs may have gaps.`)] : [];
    if (this.host.practice) return this.box.replaceChildren(watch, ...note, line('Practice games aren’t kept. This goes when you leave.'));
    if (this.step === 'forever') return this.forever(g, watch);
    const duo = Object.assign(document.createElement('div'), { className: 'duo' });
    duo.append(button('Save or send', '', () => void this.export(g), 'share'), button('Keep forever', '', () => { this.step = 'forever'; this.draw(playersIn); }, 'tick'));
    const bin = twice('Delete the replay', 'Tap again to delete it', () => { this.delete(g); this.draw(playersIn); }, 'wide');
    this.box.replaceChildren(watch, ...note, duo, bin, line('If you don’t choose, it’s deleted when the next game starts or you leave.'));
  }
  private forever(g: Game, watch: HTMLElement) {
    const r = this.make(g)!, steps = document.createElement('ol');
    for (const words of ['Copy the replay, then open GitHub.', 'Paste it into the big box.', 'Press Commit changes, twice.']) steps.append(Object.assign(document.createElement('li'), { textContent: words }));
    const duo = Object.assign(document.createElement('div'), { className: 'duo' });
    duo.append(
      button('Copy', 'main', () => void navigator.clipboard.writeText(this.text(r)).then(() => this.host.say('Copied. Now open GitHub'), () => this.host.say('Couldn’t copy it. Use Save or send instead')), 'card'),
      button('Open GitHub', '', () => void window.open(`https://github.com/${APP.repo}/new/main/public/replays?filename=${encodeURIComponent(fileName(r))}`, '_blank', 'noopener'), 'exit'),
    );
    this.box.replaceChildren(watch, line('This adds it to Match history for everyone. Only the owner of the repository can do it. Anyone online will be able to see it, with everyone’s names and routes.'), steps, duo, button('Back', 'wide', () => { this.step = 'choose'; }));
  }
  private text(r: Replay) { return writeReplay(r, `${location.origin}${location.pathname}`); }
  private async export(g: Game) {
    const r = this.make(g);
    if (!r) return;
    const file = new File([this.text(r)], `cap-the-flag-${fileName(r)}`, { type: 'text/plain' });
    try {
      if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file], title: 'Cap the Flag replay' });
    } catch (e) { if ((e as Error).name === 'AbortError') return; }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    this.host.say('Replay saved');
  }
  private delete(g: Game) {
    this.host.store.set('replay-gone', g.id);
    this.host.store.set('route', null);
    this.mine = null;
    this.heardFrom.clear();
    this.small.clear();
    this.made = null;
    this.forget();
  }
}
