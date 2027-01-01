/** Pretend players for practice games, run by the phone that added them. */
import { HATS, type Hat } from './hats';
import { bearingDeg, distanceM, travel, type LatLng } from './geo';
import type { Game, Phase } from './game';
import { compassPoint } from './kit/challenge';
import type { Chat } from './kit/chat';
import type { Role, Room, RoomStorage } from './net/room';

interface Bot { id: string; secret: number[]; name: string; role: Role; at: LatLng | null; sentAt: number; toldAt: number; joinedAt: number; goal?: LatLng | null; sweep?: number }
const NAMES = ['Ash', 'Bea', 'Cy', 'Dot', 'Eve', 'Fin', 'Gus', 'Hal', 'Ivy', 'Jo', 'Kit', 'Lou', 'Max', 'Nia'];
/** What a bot's phone is called, which is how every phone knows it's a bot. */
export const BOT = 'Bot';
/** How often a pair of bots says which way the runner is. */
const TELL_EVERY_MS = 90_000;

export interface BotView {
  game: Game | null;
  phase: Phase;
  /** Where this phone is. */
  here: LatLng | null;
  /** The last place anyone was, wherever it came from. */
  placeOf(id: string): LatLng | null;
  /** Whether a pair's compass is working. There are only compasses with two pairs. */
  compass(team: number): boolean;
  /** The name of a street or station nearby. */
  near(at: LatLng): string;
  /** What bots need to know in Zombies. */
  zombies?: {
    /** Dots from the last sweep, and which sweep that was. */
    dots: LatLng[];
    sweep: number;
    /** How many times faster than usual this practice game is. */
    fast: number;
    /** Whether chasers can tell where the nearest runner is from anywhere. */
    endgame: boolean;
    /** Whether a place is inside the zone, and the next one once it's been shown. */
    inside(p: LatLng): boolean;
    /** Somewhere to walk to inside the zone. */
    wander(): LatLng;
    /** Where an event wants this runner to be, if anywhere. */
    goal(id: string): LatLng | null;
  };
}

/** Bots dress themselves. */
const aHat = (worn: Set<Hat>) => { const all = (Object.keys(HATS) as Hat[]).filter((h) => !worn.has(h)), hat = all[Math.floor(Math.random() * all.length)] ?? 'bobble'; worn.add(hat); return { hat, ink: HATS[hat].ink }; };

export class Bots {
  private all: Bot[];
  /** Set to make a pair of bots stand still. Partners of people still keep up. */
  still = false;
  /** Hats the other bots are wearing. */
  private worn = new Set<Hat>();
  constructor(private room: Room, private store: RoomStorage, private phone: string) {
    this.all = store.get<{ party: string; bots: Bot[] }>('bots')?.party === room.me ? store.get<{ bots: Bot[] }>('bots')!.bots : [];
  }
  private save() { this.store.set('bots', { party: this.room.me, bots: this.all }); }
  get count() { return this.all.length; }
  /** Everyone it runs, and where they are. */
  get everyone(): readonly { id: string; at: LatLng | null; secret: number[] }[] { return this.all; }
  has(id: string) { return this.all.some((b) => b.id === id); }

  add(role: Role) {
    const { id, secret } = this.room.newPlayer();
    const name = NAMES.find((n) => !this.all.some((b) => b.name === n)) ?? 'Bot';
    const bot: Bot = { id, secret, name, role, at: null, sentAt: 0, toldAt: 0, joinedAt: Date.now() };
    this.all.push(bot);
    this.save();
    void this.room.send({ type: 'join', name: `${name} (bot)`, role, phone: this.phone, hat: aHat(this.worn) }, secret);
  }
  remove(id: string) {
    const bot = this.all.find((b) => b.id === id);
    if (!bot) return;
    this.all = this.all.filter((b) => b !== bot);
    this.save();
    // Messages are only timed to the second, and leaving has to come after joining.
    setTimeout(() => void this.room.send({ type: 'leave' }, bot.secret), Math.max(0, bot.joinedAt + 1_100 - Date.now()));
  }
  removeAll() { for (const b of [...this.all]) this.remove(b.id); }
  /** Those who are somewhere, to see who has walked into a trap. */
  get placed() { return this.all.filter((b) => b.at) as (Bot & { at: LatLng })[]; }

  /** They agree to whatever people do. */
  agreeToCancel(game: Game) {
    for (const b of this.all) if (!game.cancelVotes.includes(b.id)) void this.room.send({ type: 'cancel', game: game.id }, b.secret);
  }
  /** Lets go of a card that waits for every chaser to do something, once a person has done it. */
  freeOf(game: Game, card: { key: string; id: string; deck: 'curse' | 'trap' | 'power-up' | 'cursed' | 'event'; freed: string[] }) {
    for (const b of this.all) {
      if (!game.teams.flat().includes(b.id) || card.freed.includes(b.id)) continue;
      void this.room.send({ type: 'card', game: game.id, key: card.key, step: 'freed', deck: card.deck, card: card.id, cost: 0, place: null, data: null, locked: null, bus: false, at: Date.now() }, b.secret);
    }
  }
  /** A person has said something, so any other pair made of bots answers with what its compass says. */
  answer(from: string, v: BotView, send: (bot: { id: string; secret: number[] }, chat: Chat) => void) {
    const pair = v.game?.teams.find((t) => !t.includes(from) && t.every((id) => this.has(id)));
    const bot = pair && this.all.find((b) => b.id === pair[0]);
    if (bot && Date.now() - bot.toldAt > 5_000) this.tell(bot, v, send);
  }
  private tell(bot: Bot, v: BotView, send: (bot: Bot, chat: Chat) => void) {
    const runner = v.game && v.placeOf(v.game.runners[0]);
    if (v.phase !== 'run' || !runner || !bot.at || !v.compass(v.game!.teams.findIndex((t) => t.includes(bot.id)))) return;
    bot.toldAt = Date.now();
    send(bot, { text: `We're near ${v.near(bot.at)}. The runner is ${compassPoint(bearingDeg(bot.at, runner))} of us.` });
  }

  /** Once a second: move, and say where they are. */
  tick(now: number, v: BotView, send: (bot: { id: string; secret: number[] }, chat: Chat) => void) {
    this.all.forEach((bot, i) => {
      this.move(bot, i, v);
      if (!bot.at || now - bot.sentAt < 5_000) return;
      bot.sentAt = now;
      this.save();
      const secretly = v.phase === 'head' && v.game!.runners.includes(bot.id);
      void this.room.send(secretly ? { type: 'here' } : { type: 'location', fix: { ...bot.at, acc: 8, at: now } }, bot.secret);
      const pair = v.game?.teams.find((t) => t.includes(bot.id));
      if (pair && pair[0] === bot.id && pair.every((id) => this.has(id)) && now - bot.toldAt > TELL_EVERY_MS) this.tell(bot, v, send);
    });
  }

  private move(bot: Bot, i: number, v: BotView) {
    const beside = (p: LatLng, m = 7) => travel(p, 60 + i * 75, m);
    if (!v.game || (v.phase !== 'head' && v.phase !== 'run')) {
      if (v.here && (!bot.at || distanceM(bot.at, v.here) > 60)) bot.at = beside(v.here, 15);
      return;
    }
    // Added just before the start, so they haven't been anywhere yet.
    bot.at ??= beside(v.game.start, 15);
    if (v.zombies) return this.moveZombie(bot, v, v.zombies);
    const mates = v.game.runners.includes(bot.id) ? v.game.runners : v.game.teams.find((t) => t.includes(bot.id));
    if (!mates || !bot.at) return;
    // Beside their partner, if that's a person. Two bots together go after the runner, or the second follows the first.
    const lead = mates.find((id) => !this.has(id)) ?? (mates[0] === bot.id ? null : mates[0]);
    if (lead) {
      const to = lead === this.room.me ? v.here : this.all.find((b) => b.id === lead)?.at ?? v.placeOf(lead);
      if (to) bot.at = step(bot.at, beside(to), 30);
      return;
    }
    if (this.still && v.phase === 'run') return;
    const runner = v.phase === 'run' ? v.placeOf(v.game.runners[0]) : null;
    if (runner && distanceM(runner, bot.at) > 40) bot.at = step(bot.at, runner, 8, Infinity);
  }

  /** In Zombies everyone is on their own. They move at a fast jog, because practice games are short. */
  private moveZombie(bot: Bot, v: BotView, z: NonNullable<BotView['zombies']>) {
    if (!bot.at) return;
    const at = bot.at;
    const to = (p: LatLng, metres: number) => { bot.at = step(at, p, metres, Infinity); };
    if (v.game!.runners.includes(bot.id)) {
      if (this.still && v.phase === 'run') return;
      const event = z.goal(bot.id);
      if (!event && (!bot.goal || !z.inside(bot.goal) || distanceM(bot.goal, at) < 20)) bot.goal = z.wander();
      return to(event ?? bot.goal!, v.phase === 'head' ? 30 : 5 * z.fast);
    }
    if (v.phase !== 'run' || this.still) return;
    const near = v.game!.runners.map((id) => this.all.find((b) => b.id === id)?.at ?? v.placeOf(id)).filter((p): p is LatLng => !!p && (z.endgame || distanceM(p, at) < 250)).sort((a, c) => distanceM(a, at) - distanceM(c, at))[0];
    if (near) { bot.goal = null; return distanceM(near, at) > 4 ? to(near, 7 * z.fast) : undefined; }
    // Every sweep is a fresh start.
    if (!bot.goal || bot.sweep !== z.sweep || distanceM(bot.goal, at) < 20) {
      const fresh = bot.sweep !== z.sweep;
      bot.sweep = z.sweep;
      const dots = z.dots.filter((d) => distanceM(d, at) > 60).sort((a, c) => distanceM(a, at) - distanceM(c, at));
      bot.goal = fresh && dots.length ? dots[Math.floor(Math.random() * Math.min(2, dots.length))] : z.wander();
    }
    to(bot.goal, 7 * z.fast);
  }
}

/** Some metres closer, or all the way at once when it's a long way, because people jump about in practice games. */
function step(at: LatLng, to: LatLng, metres: number, jumpM = 400): LatLng {
  const left = distanceM(at, to);
  return left <= metres || left > jumpM ? to : travel(at, bearingDeg(at, to), metres);
}
