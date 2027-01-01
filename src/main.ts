import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '@fontsource/overpass/latin-600.css';
import '@fontsource/overpass/latin-700.css';
import '@fontsource/overpass/latin-800.css';
import '@fontsource/overpass/latin-900.css';
import '@fontsource/doto/latin-900.css';
import './style.css';
import { CHALLENGES, CURSED, type Live as LiveChallenge } from './kit/challenge-engine';
import { CARDS, clash, cursedLeft, deckName, drawCard, duringId, effectOf, handSize, inHand, isDrawn, isFor, safely, seeded, setCompasses, setZombies, spent, sprungTraps, toldOf, trapsSet, travelOf, wordsOf, working, type Held } from './kit/card-engine';
import { CardPanel, sure, trapKind, twice } from './kit/card-panel';
import { Board, moves, type Row } from './kit/board';
import { Effects, shortTime, type AtWork } from './kit/effects';
import { HATS, hatEl, INKS, readHat, type Hat, type Wearing } from './hats';
import { lineColour } from './lines';
import { drawing, icon, ICONS, towerOf, type Icon } from './icons';
import { SIGNS_FROM, Stops, type Stop } from './stops';
import { capital, compassPoint, type Active, type Dot, type Limit, type Ride, type Sight, type Table } from './kit/card';
import { TrapWatch } from './kit/trap-watch';
import { TravelMode, type TravelState } from './kit/travel-mode';
import { ChallengePanel, type Saved } from './kit/challenge-panel';
import type { World } from './kit/challenge';
import { addBasemap, setNight, snapMap } from './basemap';
import { Duties } from './zombie-phone';
import { groundAt, readGround, type Ground } from './ground';
import { FOUND_M, nearest, readHunts, THINGS, type Hunts } from './hunts';
import { bonusNow, eventAllowed, fairSpot, groupsOf, inZone, isEndgame, isHunted, mayPass, paced, pickTarget, radiiFor, rangeOf, reachOf, ringOf, skipTo, sweepIn, sweepNow, viewAs, zoneNext, zoneNow, type EventKind, type Spotted, type ZEvent, type ZombieBody } from './zombies';
import { BOT, Bots, type BotView } from './bots';
import { CHAT, ChatPage, dial, inShort, parseChat, type Chat, type Said } from './kit/chat';
import { pretendPhoto, pretendSelfie, takePhoto } from './camera';
import { BLOCKED, CHIMES, KeepAwake, phoneName, pretendLocation, Sounds, startCompass, watchLocation } from './device';
import {
  clockEnd, clockStart, closeness, debtPenaltyMs, endOf, everyone, headStart, pairUp, phaseOf, purse, replay, scoreOf, steadyPosition, stepMeter, touchOnly,
  isEscaping, teamAdvice, zombieAdvice, type Closeness, type Ending, type Game, type Person, type Phase, type Setup,
} from './game';
import { dissolve } from './kit/dissolve';
import { rulebook } from './kit/rulebook';
import { bearingDeg, distanceM, pastLine, travel, type LatLng } from './geo';
import { pictureOf, recap } from './recap';
import { reinIn } from './rein';
import { Film } from './replay/film';
import { nearTo } from './replay/spots';
import { Keeper } from './replay/keeper';
import { isNight } from './sun';
import { CODE_LENGTH, isPartyCode, newPartyCode, showCode, tidyCode } from './net/crypto';
import { parsePlaces, Room, type Fix, type Message, type Role } from './net/room';
import { placesFor, STARTS, upTo, type Place } from './places';
import { countFix, duration, newStats, reportText, type Stats } from './report';
import { APP, balance, LENGTHS, NETWORK, PHOTO, RULES, SPREAD, TRACKING, TRANSPORT, TRAPS, ZOMBIES, ZONE_EDGE_M, type Mode } from './settings';
import { pickExits, pickFlags } from './spawn';
import { phoneStorage, tidyUp } from './storage';
import { loadNetwork, type Network } from './transport';
import { TripSpotter, type SpotterState, type Trip } from './trips';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Practice mode uses fake GPS. The debug menu switches it on by adding ?practice to the address, so invites carry it too. */
const params = new URLSearchParams(location.search);
const practice = params.has('practice');
/** Development only: ?fast plays a whole game in under a minute. */
const FAST = import.meta.env.DEV && params.has('fast')
  ? { introMs: 800, headStartMs: 3_000, timeLimitMs: Number(params.get('fast')) || 40_000, captureFillMs: 4_000 }
  : null;
// Practice tabs each need their own identity; real phones remember theirs.
const store = phoneStorage('ctf:', practice ? () => sessionStorage : undefined);

interface Session { code: string; name: string; role: Role }
/** What this phone knows about someone from their live messages. */
interface Live {
  /** Recent locations, newest last. */
  fixes: Fix[];
  /** When a location last arrived, for the report. */
  fixHeardAt: number;
  heardAt: number;
  hidden: boolean;
  meter?: { game: string; value: number; state: Closeness; at: number };
}
interface Pin { marker: L.Marker; circle: L.Circle; look: string }
interface PinItem { key: string; id: string; dot: Dot; old: boolean; areaM?: number }
interface Spot { key: string; kind: 'flag' | 'exit' | 'start' | 'closed' | 'meet'; place: Place; radius: number }

const live = new Map<string, Live>();
const pins = new Map<string, Pin>();
const names = new Map<string, string>();
let people = new Map<string, Person>();
let game: Game | null = null;
/** The same game before it was narrowed down to what this phone's player needs. They only differ in Zombies. */
let whole: Game | null = null;
let room: Room | null = null;
let bots: Bots | null = null;
let session: Session | null = null;
let map: L.Map | null = null;
let stats: Stats = newStats(Date.now());
let myFix: Fix | null = null;
let sentFix: Fix | null = null;
let sentAt = 0;
let heading: number | null = null;
let problem = '';
let hiddenSince: number | null = null;
let centred = false;
let stopLocation = () => {};
let bannerTimer: ReturnType<typeof setTimeout>;
let answerTimer: ReturnType<typeof setTimeout>;
let lastPhase: Phase | null = null;
/** The game whose runner this phone has already zoomed to. */
let framed = '';
/** Which pair each chaser is in, as chosen on this phone in the lobby. */
const pairOf = new Map<string, number>();
const awake = new KeepAwake(() => render());
const sounds = new Sounds();

/** What others are told this device is, so a mix of real and fake GPS can be spotted. */
const PRACTISING = ' (practice)';
const isBot = (id: string) => !!people.get(id)?.phone.startsWith(BOT);
const phoneLabel = () => phoneName() + (practice ? PRACTISING : '');

const me = () => room?.me ?? '';
const nameOf = (id: string) => (id === me() ? 'You' : people.get(id)?.name ?? names.get(id) ?? 'Someone');
const liveOf = (id: string): Live => {
  let l = live.get(id);
  if (!l) live.set(id, (l = { fixes: [], fixHeardAt: 0, heardAt: 0, hidden: false }));
  return l;
};
const lastFix = (id: string): Fix | null => (id === me() ? myFix : live.get(id)?.fixes.at(-1) ?? null);
const phase = () => phaseOf(game, Date.now());
const playing = () => { const p = phase(); return p === 'head' || p === 'run'; };
const amRunner = () => !!game?.runners.includes(me());
const amChaser = () => !!game?.teams.some((t) => t.includes(me()));

/** Compass readings shake, so follow them smoothly, taking the short way round. */
function onHeading(d: number) {
  if (heading === null) { heading = d; return; }
  heading = (heading + (((d - heading + 540) % 360) - 180) * 0.25 + 360) % 360;
  turnNeedle();
}

// ---------- Joining ----------

function showChecks() {
  const list = $('checks');
  const add = (ok: boolean, name: Icon, text: string) => {
    const li = document.createElement('li');
    li.className = ok ? '' : 'warn';
    const words = document.createElement('span');
    words.append(text, icon(ok ? 'tick' : 'cross', 14), Object.assign(document.createElement('span'), { className: 'unseen', textContent: ok ? ' works' : ' does not work' }));
    li.append(icon(name, 30), words);
    list.append(li);
  };
  add('geolocation' in navigator && isSecureContext, 'gps', 'Location');
  add(KeepAwake.supported, 'sun', 'Stays awake');
  add(typeof DeviceOrientationEvent !== 'undefined', 'compass', 'Compass');
  setText($('check-note'), (KeepAwake.supported ? '' : 'This browser cannot keep the screen on. Update your phone, or set auto-lock to never while you play. ')
    + 'Turn off Low Power Mode or Battery Saver before you play.');
}

function prefill() {
  const saved = store.get<Session>('session');
  const invited = tidyCode(location.hash.slice(1));
  if (saved) {
    $<HTMLInputElement>('name').value = saved.name;
    document.querySelector<HTMLInputElement>(`input[value="${saved.role}"]`)?.click();
  }
  if (isPartyCode(invited)) $<HTMLInputElement>('code').value = showCode(invited);
  nameGo();
  return saved && (!invited || invited === saved.code) ? saved : null;
}

/** With a code you join a party, and without one you start it. */
const nameGo = () => setText($('go'), $<HTMLInputElement>('code').value.trim() ? 'Join the party' : 'Start a party');
$('code').addEventListener('input', nameGo);
$('join-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $<HTMLInputElement>('name').value.trim();
  const typed = tidyCode($<HTMLInputElement>('code').value);
  const role = document.querySelector<HTMLInputElement>('input[name="role"]:checked')!.value as Role;
  const error = $('join-error');
  if (!name) return void (error.textContent = 'Enter your name.');
  if (typed && !isPartyCode(typed)) {
    return void (error.textContent = `That code doesn't look right. It should be ${CODE_LENGTH} letters and numbers.`);
  }
  error.textContent = '';
  startCompass(onHeading);
  const next = { code: typed || newPartyCode(), name, role };
  void enter(next, true);
});

async function enter(next: Session, announce: boolean) {
  session = next;
  store.set('session', next);
  history.replaceState(null, '', `${location.pathname}${location.search}#${next.code}`);
  stats = store.get<Stats>(`stats:${next.code}`) ?? newStats(Date.now());
  $('join').hidden = true;
  $('loading').hidden = false;
  setTimeout(doneLoading, 6_000);
  $('game').hidden = false;
  $('party').textContent = showCode(next.code);
  startMap();
  void getNetwork();
  awake.start();
  if (practice) {
    const walker = pretendLocation(onMyFix);
    stopLocation = walker.stop;
    map!.on('click', (e) => { if (!placing && !picking) walker.walkTo(e.latlng); });
    $('speed').onchange = () => walker.setSpeed(APP.practiceSpeeds[Number($<HTMLSelectElement>('speed').value)].speed);
    $('practice-bar').hidden = false;
    for (const [id, { deck, file }] of CARDS) if (isDrawn(deck)) $<HTMLSelectElement>('give').add(new Option(`${deckName(deck)}: ${file.title}`, id));
    if (import.meta.env.DEV) (window as unknown as { walkTo: (lat: number, lng: number) => void }).walkTo = (lat, lng) => walker.walkTo({ lat, lng });
    // With the map hidden there is nothing to tap, so practice players walk with buttons.
    for (const [way, bearing] of [['north', 0], ['east', 90], ['south', 180], ['west', 270]] as const) {
      $(`walk-${way}`).onclick = () => { if (myFix) walker.walkTo(travel(myFix, bearing, 100)); };
    }
    $('gift').onclick = () => {
      if (game && playing()) void room?.send({ type: 'earn', game: game.id, label: 'Practice gift', amount: 500, at: Date.now() });
    };
  } else {
    stopLocation = watchLocation(onMyFix, (why) => { problem = why; render(); });
  }
  try {
    room = await Room.join(next.code, store, { onMessage, onNetwork: render, onConnected: () => shareFix(true) });
  } catch (e) {
    problem = 'Could not join the party. Reload the page to try again.';
    console.error(e);
    doneLoading();
    return render();
  }
  duties = new Duties(store, (body, as) => void room?.send(body, as), swept);
  if (practice) bots = new Bots(room, store, BOT + PRACTISING);
  sync();
  if (announce || !people.has(room.me)) await room.send({ type: 'join', name: next.name, role: next.role, phone: phoneLabel(), ...dressed() });
  shareFix(true);
  render();
  doneLoading();
}
function doneLoading() { $('loading').hidden = true; }

async function leave() {
  stopLocation();
  awake.stop();
  keeper.forget();
  bots?.removeAll();
  await room?.send({ type: 'leave' });
  // Give the relays a moment to hear it before the page goes.
  await new Promise((r) => setTimeout(r, 600));
  room?.leave();
  store.set('session', null);
  location.href = location.pathname + location.search;
}

// ---------- Locations ----------

/** Notes where everyone went, and looks after the replay once the game is over. */
const keeper = new Keeper($('keep'), {
  store, room: () => room, game: () => whole, nameOf: (id) => plainName(id),
  bots: () => bots?.everyone ?? [], flags: () => (amRunner() ? flagsNow() : null),
  photos: () => [...(whole?.flags ?? [])].flatMap((flag) => (room?.messages ?? []).flatMap((m) => (m.body.type === 'photo' && m.body.game === whole!.id && m.body.flag === flag ? [{ flag, jpeg: m.body.jpeg }] : [])).slice(-1)),
  thing: (id) => THINGS[id]?.name ?? 'something nearby',
  near: (p) => nearTo(p, network?.stations),
  rail: (label, cost) => network?.rail(label, cost) ?? [],
  guess: (a, b) => network?.guess(a, b) ?? [],
  watch: (r) => { const film = new Film(r, { sounds, closed: () => {} }); void film.open(); if (import.meta.env.DEV) Object.assign(window, { film }); },
});

function onMyFix(fix: Fix) {
  problem = '';
  myFix = fix;
  if (room) { keepFix(liveOf(room.me), fix); noteTrail(room.me, fix); keeper.note(room.me, fix); }
  if (fix.acc <= TRACKING.maxAccuracyM) trapWatch.feed(fix);
  spottedAt = Date.now();
  spotTrips(fix);
  countFix(stats, fix.acc);
  shareFix(false);
  if (!centred && map) {
    centred = true;
    map.setView([fix.lat, fix.lng], 16);
  }
}

function keepFix(l: Live, fix: Fix) {
  l.fixes.push(fix);
  const oldest = Date.now() - TRACKING.freshForMs;
  while (l.fixes.length > 1 && l.fixes[0].at < oldest) l.fixes.shift();
}

function shareFix(force: boolean) {
  if (!room) return;
  const since = Date.now() - sentAt;
  // In the head start the runner's location never leaves their phone.
  const secret = amRunner() && phase() === 'head';
  if (!myFix || secret) {
    if (!force && since < NETWORK.heartbeatMs) return;
    sentAt = Date.now();
    return void room.send({ type: 'here' });
  }
  const moved = !sentFix || distanceM(sentFix, myFix) >= NETWORK.minMoveM;
  if (!force && !(moved && since >= NETWORK.locationEveryMs) && since < NETWORK.heartbeatMs) return;
  sentAt = Date.now();
  sentFix = myFix;
  // A phone standing still may get no new readings, so vouch for the last one
  // unless GPS has reported a problem. Then its age should show.
  void room.send({ type: 'location', fix: problem ? myFix : { ...myFix, at: Date.now() } });
}

/** Works out the game again from every stored message. */
function sync() {
  if (!room) return;
  ({ people, game: whole } = replay(room.messages));
  game = whole && viewAs(whole, me());
  setZombies(!!game?.zombies);
  for (const [id, p] of people) names.set(id, p.name);
  setCompasses(!!game && touchOnly(game));
}

function onMessage(m: Message, replayed: boolean) {
  const { body } = m;
  if (!room || replayed) return; // enter() catches up on saved messages itself
  const mine = m.from === me();
  const known = people.has(m.from);
  const l = liveOf(m.from);
  // Stored messages can be old, so only live ones prove someone is here now.
  if (Date.now() - m.at < 10_000) l.heardAt = Date.now();
  switch (body.type) {
    case 'join':
    case 'leave':
    case 'start':
    case 'plan':
    case 'photo':
    case 'snap':
    case 'flag':
    case 'exits':
    case 'escaped':
    case 'trip':
    case 'earn':
    case 'stray':
    case 'challenge':
    case 'card':
    case 'caught':
    case 'zombie':
    case 'cancel': {
      const before = game;
      sync();
      if (game?.z) announceZombies(m, before);
      if (body.type === 'flag' || body.type === 'exits') announceFlags(before);
      if (body.type === 'card') announceCard(body, before);
      if (game && bots?.count && !isBot(m.from)) {
        if (body.type === 'cancel') bots.agreeToCancel(game);
        const held = body.type === 'card' && body.step === 'freed' && game.cards.find((c) => c.key === body.key);
        if (held) bots.freeOf(game, held);
      }
      if (mine || bots?.has(m.from)) break;
      if (body.type === 'join' && !known) banner(`${body.name} joined the party`, 6_000, 'news', 'share');
      if (body.type === 'leave' && known) banner(`${nameOf(m.from)} left the party`, 6_000, 'news', 'leave');
      if (body.type === 'cancel' && playing() && game?.id === body.game) {
        banner(`${nameOf(m.from)} wants to cancel the game`, 12_000, 'careful', 'warn');
        sounds.play(CHIMES.careful);
      }
      break;
    }
    case 'route': break;
    case 'chat': heardChat(m); break;
    case 'alert':
      if (!mine) {
        const late = Date.now() - m.at;
        banner(`${nameOf(m.from)}: ${body.text}${late > 15_000 ? ` (sent ${duration(late)} ago)` : ''}`, 6_000, 'news', 'earlywarning');
        sounds.play(CHIMES.alert);
      }
      break;
    case 'hello':
      // Always answer a newcomer, but once for a burst of them.
      if (!mine) {
        clearTimeout(answerTimer);
        answerTimer = setTimeout(() => shareFix(true), 300);
      }
      break;
    case 'status':
      l.hidden = body.hidden;
      break;
    case 'here':
      l.hidden = false;
      break;
    case 'meter':
      if (!mine && game?.runners.includes(m.from)) l.meter = { ...body, at: Date.now() };
      break;
    case 'location': {
      if (mine) break;
      // Relays can deliver out of order, so never step back to an older place.
      if ((l.fixes.at(-1)?.at ?? 0) >= body.fix.at) break;
      const now = Date.now();
      if (l.fixHeardAt && hiddenSince === null) stats.longestSilenceMs = Math.max(stats.longestSilenceMs, now - l.fixHeardAt);
      stats.received++;
      l.fixHeardAt = now;
      l.hidden = false;
      keepFix(l, body.fix);
      noteTrail(m.from, body.fix);
      keeper.note(m.from, body.fix);
    }
  }
  render();
}

// ---------- The runner's phone is the referee ----------

let meter: { game: string; value: number; emptied?: number } = { game: '', value: 0 };
let steppedAt = 0;
let meterSent = { value: -1, state: '' as Closeness | '', at: 0 };

function referee(now: number) {
  const since = now - steppedAt;
  steppedAt = now;
  if (!room || !game || !amRunner() || phase() !== 'run') return;
  if (meter.game !== game.id) {
    const saved = store.get<typeof meter>('meter');
    meter = saved?.game === game.id ? saved : { game: game.id, value: 0 };
  }
  // Standing still can mean no new readings, so the last one still counts.
  const mine = liveOf(room.me).fixes;
  const here = steadyPosition(myFix && !problem ? [...mine, { ...myFix, at: now }] : mine, now);
  const state = closeness(game, here, (id) => steadyPosition(live.get(id)?.fixes ?? [], now));
  // A long gap means this phone was asleep. Nobody saw what happened, so skip it.
  if (since < 5_000) {
    const speed = working(game.cards, now).reduce((s, w) => s * (w.file.meterSpeed ?? 1), 1);
    meter.value = stepMeter(meter.value, state === 'near' ? since * speed : since, state, game.captureFillMs);
  }
  for (const c of game.cards) {
    if (c.state !== 'played' || c.playedAt <= (meter.emptied ?? 0) || !CARDS.get(c.id)?.file.runner?.emptiesMeter) continue;
    meter = { ...meter, value: 0, emptied: c.playedAt };
  }
  store.set('meter', meter);

  const changed = meter.value !== meterSent.value || state !== meterSent.state;
  const wait = now - meterSent.at;
  const full = meter.value >= game.captureFillMs;
  if (full || (changed && (wait >= NETWORK.meterEveryMs || state !== meterSent.state)) || wait >= NETWORK.heartbeatMs) {
    meterSent = { value: meter.value, state, at: now };
    void room.send({ type: 'meter', game: game.id, value: meter.value, state });
  }
  if (full) void room.send({ type: 'caught', game: game.id, how: 'meter', at: now });
}

// ---------- Flags and exits ----------

/** This runner's flags. Null until chosen, or on a chaser's phone. */
let plan: { game: string; flags: Place[] } | null = null;
let exitsSentFor = '';
let escapeSentFor = '';

/** This runner's flags, including any that a card has moved. */
function flagsNow(): Place[] | null {
  if (!game || plan?.game !== game.id) return null;
  const flags = [...plan.flags];
  for (const c of [...game.cards].sort((a, b) => a.playedAt - b.playedAt)) {
    if (c.state !== 'played' || !CARDS.get(c.id)?.file.runner?.movesFlag) continue;
    const moved = dataOf(c) as { flag: number; place: Place } | null;
    const place = moved && parsePlaces([moved.place])?.[0];
    if (place && flags[moved.flag]) flags[moved.flag] = place;
  }
  return flags;
}

/** Finds the flags on this phone, or in a message from the other runner. */
function loadPlan() {
  if (!room || !game || game.zombies || !amRunner() || plan?.game === game.id) return;
  const saved = store.get<{ game: string; flags: Place[] }>('plan');
  if (saved?.game === game.id) { plan = saved; return; }
  for (const { from, body } of room.messages) {
    if (body.type !== 'plan' || body.game !== game.id || body.for !== me() || !game.runners.includes(from)) continue;
    const flags = parsePlaces(room.unlock(from, body.locked));
    if (flags) { plan = { game: game.id, flags }; store.set('plan', plan); return; }
  }
  // The first runner chooses. In a pair, the other is sent a locked copy.
  if (game.runners[0] !== me() || !playing()) return;
  plan = { game: game.id, flags: pickFlags(game.start, game.mode) };
  store.set('plan', plan);
  for (const id of game.runners) {
    if (id !== me()) void room.send({ type: 'plan', game: game.id, for: id, locked: room.lockFor(id, plan.flags) });
  }
}

/** Where a group of chasers is, taken as the middle of their last locations. */
function middleOf(team: string[]) {
  const at = team.map(lastFix).filter((f) => f !== null);
  if (!at.length) return null;
  return { lat: at.reduce((t, f) => t + f.lat, 0) / at.length, lng: at.reduce((t, f) => t + f.lng, 0) / at.length };
}

/** The runner's phone places the exits and notices an escape. */
function checkEscape(now: number) {
  if (!room || !game || !amRunner() || !playing()) return;
  loadPlan();
  if (game.flags.length < RULES.flags || !myFix) return;
  if (!game.exits) {
    if (exitsSentFor === game.id) return;
    exitsSentFor = game.id;
    const exits = pickExits(myFix, game.teams.map(middleOf), flagsNow() ?? [], game.mode);
    return void room.send({ type: 'exits', game: game.id, exits, at: now });
  }
  // A runner in debt has to earn their way out of it first.
  const close = purse(game).coins >= 0 && !problem && myFix.acc <= TRACKING.maxAccuracyM &&
    game.exits.some((e) => distanceM(e, myFix!) <= SPREAD[game!.mode].exitRadiusM);
  if (close && escapeSentFor !== game.id) {
    escapeSentFor = game.id;
    void room.send({ type: 'escaped', game: game.id, at: now });
  }
}

/** The flag this runner is standing at, if any. */
function flagHere(): number | null {
  const flags = flagsNow();
  if (!game || !flags || !myFix || problem || purse(game).coins < 0 || myFix.acc > TRACKING.maxAccuracyM) return null;
  const i = flags.findIndex((f, n) => !game!.flags.includes(n) && distanceM(f, myFix!) <= upTo(f, SPREAD[game!.mode].flagRadiusM));
  return i < 0 ? null : i;
}

async function collect() {
  const flag = flagHere();
  const id = game?.id;
  if (flag === null || !id || !room) return;
  let jpeg: string | null;
  try {
    jpeg = practice ? pretendPhoto(flagsNow()![flag].name) : await takePhoto($('camera'), flagsNow()![flag].name);
  } catch (e) {
    console.error(e);
    return banner("That photo didn't work. Try again.");
  }
  if (!jpeg || game?.id !== id || !playing() || game.flags.includes(flag)) return;
  // The count goes separately, so it still arrives if a relay refuses the photo.
  await room.send({ type: 'flag', game: id, flag, at: Date.now() });
  await room.send({ type: 'photo', game: id, flag, jpeg });
}

// ---------- Coins, fares and trips ----------

let network: Network | null = null;
let spotter: { game: string; spot: TripSpotter; travel: TravelMode } | null = null;
let straySince: number | null = null;
let strayed = false;

/** In a pair of runners, the first one's phone keeps the accounts for both. */
const keepsAccounts = () => !!room && playing() && game!.runners[0] === room.me;

/** Which map this game uses, or the next one would. */
const wideNow = () => (game && playing() ? game.mode : modeChosen()) === 'wide';
const networks = new Map<boolean, Network>();
const fetching = new Set<boolean>();
/** Makes sure the stations and fares in use are for the right zones. */
function pickNetwork() {
  const wide = wideNow();
  network = networks.get(wide) ?? null;
  if (!network && session) void getNetwork(wide);
}
async function getNetwork(wide = false) {
  if (fetching.has(wide)) return;
  fetching.add(wide);
  for (let wait = 2_000; !networks.has(wide); wait = Math.min(60_000, wait * 2)) {
    try {
      networks.set(wide, await loadNetwork(wide));
    } catch (e) {
      console.warn('No fares yet:', e);
      await new Promise((done) => setTimeout(done, wait));
    }
  }
  render();
}

/** Works out this phone's own trips. The runner's are charged for, and cards can depend on anyone's. */
function spotTrips(fix: Fix) {
  if (!network || !playing() || !(amRunner() || amChaser())) return;
  if (spotter?.game !== game!.id) {
    const saved = store.get<{ game: string; state: SpotterState }>('spotter');
    const going = store.get<{ game: string; state: TravelState }>('travel');
    spotter = {
      game: game!.id,
      spot: new TripSpotter(network, (t) => {
        if (keepsAccounts()) charge(t);
        if (t.mode === 'train') trainTrips = [...trainTrips, { at: t.at }].slice(-20);
        // Practice players never walk away from a train properly, so take the trip as it comes.
        if (t.mode === 'bus' || practice) noteRide(t.id, { mode: t.mode, from: t.from, to: t.to, stops: t.stops ?? 0, station: t.station, at: t.at });
      }, saved?.game === game!.id ? saved.state : null),
      travel: new TravelMode(going?.game === game!.id ? going.state : undefined),
    };
  }
  const { spot, travel } = spotter;
  spot.topFares = handicap('topFares');
  spot.feed(fix);
  store.set('spotter', { game: spotter.game, state: spot.state });
  if (fix.acc > TRACKING.maxAccuracyM) return;
  const trip = travel.feed(fix, spot.pace);
  store.set('travel', { game: spotter.game, state: travel.state });
  if (!trip) return;
  const nearest = (p: Fix) => { const n = network!.nearestStation(p, TRANSPORT.stationRadiusM); return n === null ? null : network!.stations[n].name; };
  const [from, to] = [nearest(trip.from), nearest(trip.to)];
  trapWatch.trip(from, to, trip.left, trip.at);
  if (!practice) noteRide(`train${trip.left}`, { mode: 'train', from: trip.from, to: trip.to, stops: 0, station: to, at: trip.at });
}
/** Practice players jump about, which looks like taking trains, so there everyone who isn't on a bus is on foot. */
const travelMode = () => {
  const mode = spotter?.game === game?.id ? spotter?.travel.mode ?? 'foot' : 'foot';
  return practice && mode === 'train' ? 'foot' : mode;
};
/** Rides this phone has taken, and the runner's train trips as soon as each is noticed. */
let rides: (Ride & { id: string })[] = store.get('rides') ?? [];
let trainTrips: { at: number }[] = [];
function noteRide(id: string, ride: Ride) {
  rides = [...rides.filter((b) => b.id !== id), { ...ride, id }].slice(-20);
  store.set('rides', rides);
}

let spottedAt = 0;
/** A phone standing still may report nothing new, so note that it is still there. */
function stillHere(now: number) {
  if (now - spottedAt < 5_000 || !myFix || problem) return;
  spottedAt = now;
  spotTrips({ ...myFix, at: now });
}

function charge(t: Trip) {
  if (!room || !game) return;
  const old = game.money.find((e) => e.kind === 'trip' && e.id === t.id);
  void room.send({
    type: 'trip', game: game.id, trip: t.id, mode: t.mode, label: t.label, cost: t.cost,
    undone: old?.kind === 'trip' && old.undone, at: Math.max(t.at, game.startedAt), sent: Date.now(),
  });
}

/** Losing every coin for leaving Zone 1, unless a bus is taking them out and back. */
function checkStray(now: number) {
  if (!network || game?.zombies || !keepsAccounts() || game!.mode === 'quick' || !myFix || problem || myFix.acc > TRACKING.maxAccuracyM) return;
  if (network.insideZone(myFix)) {
    straySince = null;
    strayed = false;
    return;
  }
  if (spotter?.spot.onBus) { straySince = null; return; }
  straySince ??= now;
  if (strayed || now - straySince < TRANSPORT.strayAfterMs) return;
  strayed = true;
  void room!.send({ type: 'stray', game: game!.id, at: now });
  banner('You left the map and lost your coins. Head back in.', 10_000, 'trouble', 'leave');
  sounds.play(CHIMES.stray, [400]);
}

// ---------- Challenges ----------

// Development only: ?brisk makes penalties very short, for tests.
const PENALTY_MS = import.meta.env.DEV && params.has('brisk') ? 3_000 : practice ? 20_000 : RULES.challenge.penaltyMs;

function world(): World {
  const now = Date.now();
  const mine = room ? liveOf(room.me).fixes : [];
  const at = problem ? null : steadyPosition(myFix ? [...mine, { ...myFix, at: now }] : mine, now);
  // Underground there is no position, so go by where the game began.
  const known = at ?? (playing() ? game!.start : null);
  const inLondon = !!network && !!known && network.nearestStation(known, 1_500) !== null;
  return {
    now, at, random: Math.random, hasCompass: heading !== null || practice,
    // Not during the head start, when everyone knows they are still at the start.
    chasers: amRunner() && phase() === 'run' ? game!.teams.flat().flatMap((id) => { const f = lastFix(id); return f && f.at >= game!.startedAt ? [{ lat: f.lat, lng: f.lng, at: f.at }] : []; }) : [],
    mode: travelMode(), trains: trainTrips, linesAt: (name) => network?.linesAt(name) ?? [],
    inside: (p) => !inLondon || insideNow(p, true), zombies: !!game?.zombies,
    canRide: !!game && purse(game).coins >= 0 && game.penaltyUntil <= now && !handicap('noTransport') && !handicap('noTrains'), noMap: handicap('hidesMap'),
    stations: inLondon ? network!.stations : [],
    streets: inLondon ? [...network!.stops, ...network!.stations] : [],
    landmarks: inLondon ? [...placesFor(game?.mode ?? 'full'), ...STARTS.map((s) => ({ ...s, name: `${s.name} station` }))] : [],
  };
}

/** Whether a handicap this runner accepted is doing this right now. */
/** For runners, trains stop and buses cost the most in the last circle of Zombies. */
const endgame = () => !!game?.z && playing() && isEndgame(game, Date.now());
const handicap = (what: 'noTransport' | 'noTrains' | 'hidesMap' | 'topFares') => amRunner() && (((what === 'noTrains' || what === 'topFares') && endgame()) || myCards().some((w) => w.file.runner?.[what]));
const penaltyMs = (doubled: boolean) => myCards().reduce((ms, w) => ms * (w.file.runner?.penaltyTimes ?? 1), PENALTY_MS * (doubled ? 2 : 1));

const challenges = new ChallengePanel({ box: $('challenge'), over: $('map-cover'), sign: $('sign'), pad: $('pad'), bar: $('bar'), veto: $('veto') }, {
  world, practice,
  heading: () => heading,
  limit: (m) => reinIn(m, playZone()),
  save: (saved, deck) => { store.set('challenge', saved); store.set('deck', deck); },
  penalty: (doubled) => `${duration(penaltyMs(doubled)).replace(/ 0 s$/, '')} with no transport and no challenges`,
  offers: () => (game ? cursedLeft(game.cards, hasStations()) : []),
  accept(id) {
    if (!game || !playing()) return;
    const { file } = CARDS.get(id)!;
    const data = safely<unknown>(id, null, () => file.setUp?.(tableNow([])) ?? null);
    if (data && typeof data === 'object' && 'say' in data) return banner(String(data.say));
    playNow(id, data);
  },
  double: () => myCards().find((w) => w.file.runner?.doublesNext)?.held.key,
  doubled(key) { const held = game?.cards.find((c) => c.key === key); if (held) sendCard(held, 'done'); },
  showChasers(live, on) {
    const id = duringId(live.id);
    if (!game || !playing() || !CARDS.has(id)) return;
    if (on) return playNow(id, live.state, eventKey(live));
    const held = game.cards.find((c) => c.key === eventKey(live) && c.state === 'played');
    if (held) sendCard(held, 'done');
  },
  announce: (busy, penalty, doubled) => {
    if (!room || !game) return;
    const now = Date.now();
    void room.send({ type: 'challenge', game: game.id, busy, penaltyUntil: penalty ? now + penaltyMs(doubled) : 0, sent: now });
  },
  earn: (label, amount) => { if (room && game) void room.send({ type: 'earn', game: game.id, label, amount, at: Date.now() }); },
  say: (words) => banner(words, 5_000, 'careful'),
  hush,
  opened: () => { about = null; if (cardPanel.open) cardPanel.show(null); },
  sound: (good) => (good ? sounds.play(CHIMES.coins, [150, 80, 250]) : sounds.play(CHIMES.failed, [400])),
}, store.get<string[]>('deck') ?? []);
for (const id of ['challenge', 'bar', 'pad', 'veto']) $(id).addEventListener('click', () => render());

const eventKey = (live: LiveChallenge) => `during${live.startedAt}`;
/** Takes and plays a card in one go, for handicaps and for what chasers see during a challenge. */
function playNow(id: string, data: unknown, key = Math.random().toString(36).slice(2, 12)) {
  // Always later than taking it, or the two can be read in the wrong order and the card does nothing.
  const changedAt = takeCard(id, 0, key);
  sendCard({ key, id, deck: CARDS.get(id)!.deck, changedAt }, 'played', { data });
}

/** Runs or restores this runner's challenge, and shows the button to get one. */
function drawChallenge(g: Game, now: number) {
  if (!challenges.busy) challenges.restore(store.get<Saved>('challenge'), g.id);
  challenges.update(map);
  const busy = challenges.busy;
  const hidden = challenges.hidden();
  const dead = handicap('hidesMap');
  const noMap = hidden.has('map') || dead;
  $('game').classList.toggle('no-clock', hidden.has('clock'));
  show('map-cover', noMap);
  const cover = $('map-cover');
  const why = dead ? 'dead' : 'hidden';
  if (!noMap) { if (cover.childElementCount) cover.replaceChildren(); delete cover.dataset.shown; }
  // A challenge can put its own things here, such as a compass.
  else if (!cover.childElementCount || (cover.dataset.shown && cover.dataset.shown !== why)) {
    const box = Object.assign(document.createElement('div'), { className: 'dark' });
    const phone = CARDS.get('dead-phone')?.file.icon;
    box.append(drawing(dead && phone ? phone : ICONS.map, 72), Object.assign(document.createElement('span'), { textContent: dead ? 'Your phone is dead, so there is no map' : 'Your map is hidden, and no other map apps' }));
    cover.dataset.shown = why;
    cover.replaceChildren(box);
  }
  const { playing: on } = challenges;
  show('bar', on);
  show('veto', on);
  $('cards').classList.toggle('busy', on);

  const wait = g.penaltyUntil - now;
  const partner = g.challenger && g.challenger.id !== me() && now - g.challenger.since < 25 * 60_000;
  const ask = $<HTMLButtonElement>('ask');
  show('ask', !on);
  ask.disabled = busy || wait > 0 || !!partner;
  setText(ask.querySelector('.unseen')!, wait > 0 ? `Next challenge in ${timeText(wait)}` : 'Get a challenge');
  const note = partner ? 'Your partner is doing a challenge.' : wait > 0 ? '' : askNote;
  setText($('ask-note'), note);
  show('ask-note', !busy && !!note);
}
/** The red strip over the runner's cards, for anything that stops them travelling. */
function drawStrip(g: Game, now: number) {
  const wait = amRunner() ? g.penaltyUntil - now : 0;
  const seen = amRunner() && g.z ? (g.z.revealed[me()] ?? 0) - now : 0;
  const words = !amRunner() ? ''
    : g.z?.outside[me()] ? `Outside: −${ZOMBIES.border.coins} coins a minute`
    : seen > 0 ? 'The chasers can see you'
    : purse(g).coins < 0 ? (wait > 0 ? 'In debt: no travel or challenges' : 'In debt: no travel, flags or cards')
    : wait > 0 || handicap('noTransport') ? 'No trains or buses' : handicap('noTrains') ? 'No trains' : '';
  show('strip', !!words);
  const [text, time] = $('strip').children;
  setText(text, words);
  setText(time, g.z?.outside[me()] ? '' : seen > 0 ? timeText(seen) : wait > 0 ? timeText(wait) : '');
}
let askNote = '';

const TOGETHER = 'together:';
sure($('ask'), () => {
  if (!game || !playing() || !amRunner()) return;
  const wanted = $<HTMLSelectElement>('ask-kind').value;
  if (game.z && askTogether(wanted)) { askNote = ''; return render(); }
  const ok = challenges.request(game.id, wanted || undefined);
  askNote = ok ? '' : world().at ? "That one can't be set up here." : "Waiting for a good GPS signal. You can't start a challenge underground.";
  render();
});
if (practice) {
  const pick = $<HTMLSelectElement>('ask-kind');
  pick.add(new Option('Random', ''));
  for (const [id, { title }] of CHALLENGES) pick.add(new Option(title, id));
  for (const [id, { deck, file }] of CARDS) if (deck === 'cursed') pick.add(new Option(`Cursed: ${file.title}`, CURSED + id));
  for (const [kind, title] of [['rendezvous', 'Rendezvous'], ['race', 'Race'], ['potato', 'Hot potato']]) pick.add(new Option(`Zombies: ${title}`, `${TOGETHER}${kind}`));
  pick.hidden = false;
  const give = $<HTMLSelectElement>('give');
  give.add(new Option('Take any card for free', ''));
  give.addEventListener('change', () => {
    if (give.value && game && playing() && !handFull()) takeCard(give.value, 0);
    give.value = '';
  });
}

// ---------- Cards ----------

/** Where everyone has been, for cards that look back. Only kept on this phone. */
let trails: { game: string; of: Record<string, Fix[]> } = { game: '', of: {} };
const TRAIL_MS = 21 * 60_000;
function noteTrail(id: string, fix: Fix) {
  if (!game || !playing() || fix.acc > 100) return;
  if (trails.game !== game.id) {
    const saved = store.get<typeof trails>('trails');
    trails = saved?.game === game.id ? saved : { game: game.id, of: {} };
  }
  const trail = (trails.of[id] ??= []);
  if (fix.at - (trail.at(-1)?.at ?? 0) < 8_000) return;
  trail.push(fix);
  while (trail[0].at < fix.at - TRAIL_MS) trail.shift();
}
const trailOf = (id: string) => (trails.game === game?.id ? trails.of[id] ?? [] : []);

/** The last place either runner was seen at or before a time. */
function runnerAt(time: number): Dot | null {
  let best: Dot | null = null;
  for (const id of game?.runners ?? []) {
    for (const f of [...trailOf(id), lastFix(id)]) if (f && f.at <= time && f.at >= clockStart(game!) && f.at > (best?.at ?? 0)) best = f;
  }
  return best;
}
/** Which way the runner has been going, from their last 80 metres or so. */
function runnerHeading(): number | null {
  const id = amRunner() ? me() : shownRunner();
  const now = id && lastFix(id);
  const before = now && trailOf(id).filter((f) => distanceM(f, now) >= 80).at(-1);
  return before ? bearingDeg(before, now) : null;
}

/** What a card remembers. Some of it is locked so only runners can read it. */
const opened = new Map<string, unknown>();
function dataOf(c: Held): unknown {
  if (!c.locked) return c.data;
  if (!room || !game || !amRunner()) return null;
  if (!opened.has(c.key)) opened.set(c.key, room.unlock(c.by, c.locked[game.runners.indexOf(room.me)] ?? ''));
  return opened.get(c.key);
}

/** This phone's own notes about each card. */
let notes: Record<string, Record<string, unknown>> = store.get('card-notes') ?? {};

function activeOf(held: Held, now: number, team = myTeam()): Active<unknown> {
  const w = world();
  return {
    data: dataOf(held), now, playedAt: held.playedAt, elapsed: now - held.playedAt, me: w.at, world: w, runnerAt,
    rides: rides.filter((r) => r.at >= held.playedAt), team, together: pairsTogether(), hunted: huntedNow(), left: held.left ?? 0,
    notes: (notes[held.key] ??= {}), random: seeded(held.key),
  };
}
const myTeam = () => Math.max(0, game?.teams.findIndex((t) => t.includes(me())) ?? 0);
/** How near the other pair has to be to count as one group. Underground, everyone is where they were last seen. */
const TOGETHER_M = 80;
function pairsTogether(): boolean {
  if (!game || !amChaser() || !myFix) return false;
  return game.teams.filter((t) => !t.includes(me())).flat().some((id) => { const f = lastFix(id); return f && distanceM(f, myFix!) <= TOGETHER_M; });
}
/** Cards working for or against this phone. A chaser who has done what a card asked is free of it, and some are only for one pair. */
const myCards = () => (game && playing() ? working(game.cards, Date.now()).filter((w) => !w.held.freed.includes(me()) && (amRunner() || !w.held.hits || w.held.hits.includes(me())) && (amRunner() || !w.file.chasers?.only || isFor(w.file, activeOf(w.held, Date.now())))) : []);

/** How cards change what this chaser can see. Worked out at most a few times a second. */
interface View { at: number; sights: Sight[]; marks: Place[]; turned: boolean; noMap: string; noMapIcon?: string; guide: Place | null; noMeter: boolean; /** Why their compass isn't working. */ noCompass: string }
let view: View | null = null;
function seenByMe(): View {
  const now = Date.now();
  if (view && now - view.at < 40) return view;
  const shown = shownRunner();
  const real: Dot | null = shown ? lastFix(shown) : null;
  const out: View = view = { at: now, sights: real ? [real] : [], marks: [], turned: false, noMap: '', guide: null, noMeter: false, noCompass: '' };
  const cards = myCards().filter((w) => w.file.chasers).sort((a, b) => a.held.playedAt - b.held.playedAt);
  for (const { held, file } of cards) {
    const c = file.chasers!;
    const hides = safely(held.id, [], () => (typeof c.hides === 'function' ? c.hides(activeOf(held, now)) : c.hides ?? []));
    if (hides.includes('map')) {
      out.noMap = wordsOf(toldOf(file), activeOf(held, now), held.id) || 'No map';
      out.noMapIcon = file.icon;
      out.guide = safely(held.id, null, () => c.guide?.(activeOf(held, now)) ?? null) ?? out.guide;
    }
    if (hides.includes('meter')) out.noMeter = true;
    if (hides.includes('compass') || hides.includes('map')) out.noCompass = file.title;
    if (c.turnsMapOver) out.turned = true;
    if (c.marks) out.marks.push(...safely(held.id, [], () => c.marks!(activeOf(held, now))));
  }
  const seeing = cards.filter((w) => w.file.chasers!.sees);
  // A card can freeze the view between moves. Everything else is then worked out as it was at the last one.
  const slow = seeing.filter((w) => w.file.chasers!.freshEveryMs).at(-1);
  const every = slow?.file.chasers!.freshEveryMs;
  const then = slow && every ? slow.held.playedAt + Math.floor((now - slow.held.playedAt) / every) * every : now;
  const dot = slow && real ? runnerAt(then) : real;
  if (slow) out.sights = dot ? [dot] : [];
  const swap = seeing.filter((w) => w.file.chasers!.replacesDot).at(-1);
  if (swap) out.sights = safely(swap.held.id, out.sights, () => swap.file.chasers!.sees!(dot, activeOf(swap.held, then)));
  for (const { held, file } of seeing) {
    if (file.chasers!.replacesDot) continue;
    const before = out.sights;
    out.sights = safely(held.id, before, () => (before.length ? before : [null]).flatMap((s) => file.chasers!.sees!(s, activeOf(held, then))));
  }
  if (then !== now) out.sights = out.sights.map((s) => ({ ...s, at: s.at + now - then }));
  return out;
}

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** What a chaser sees instead of their map: why it has gone, or the way to get it back. */
function drawDark(v: View) {
  const cover = $('map-cover');
  const to = v.guide && myFix ? v.guide : null;
  const key = to ? `guide|${to.name}` : `dark|${v.noMapIcon ?? ''}`;
  if (cover.dataset.shown !== key || !cover.firstElementChild?.matches('.dark, .guide')) {
    cover.dataset.shown = key;
    const box = document.createElement('div');
    box.className = to ? 'guide' : 'dark';
    if (to) {
      box.append(Object.assign(document.createElement('span'), { textContent: touchOnly(game!) ? 'To get your map and compass back, walk to' : 'To get your map back, walk to' }), Object.assign(document.createElement('strong'), { textContent: to.name }),
        drawing('<circle cx="50" cy="50" r="46" fill="#6b2fa0" stroke="none"/><path class="needle" d="M50 16l24 52-24-13-24 13z" fill="#fff" stroke="none"/>', 130, '0 0 100 100'),
        ...['b', 'span', 'small'].map((t) => document.createElement(t)));
    } else box.append(drawing(v.noMapIcon ?? ICONS.warn, 72), document.createElement('span'));
    cover.replaceChildren(box);
  }
  const box = cover.firstElementChild!;
  if (!to) return setText(box.querySelector('span')!, v.noMap);
  const way = bearingDeg(myFix!, to);
  box.querySelector('.needle')!.setAttribute('transform', `rotate(${Math.round(way - (heading ?? 0))} 50 50)`);
  setText(box.querySelector('b')!, shortDistance(distanceM(myFix!, to)));
  setText(box.querySelector('b + span')!, POINTS[Math.round(way / 45) % 8]);
  setText(box.querySelector('small')!, heading === null ? 'Up is north' : 'The arrow turns as you do');
}

/** How old and how far away a dot is. The same words for a real one and a fake. */
function sightText(id: string, dot: Dot): { text: string; old: boolean; ago: string } {
  const age = Date.now() - dot.at;
  const ago = `${duration(age)} ago`;
  if (live.get(id)?.hidden) return { text: `Offline, last seen ${ago}`, old: true, ago };
  if (age > NETWORK.staleAfterMs) return { text: `Last seen ${ago}`, old: true, ago };
  return { text: myFix ? `${Math.round(distanceM(myFix, dot))} m away` : 'On the map', old: false, ago };
}

const trailLines = L.layerGroup();
let trailsDrawn = '';
function drawTrails() {
  const on = amRunner() ? myCards().filter((w) => w.file.runner?.seesTrailMs) : [];
  const mins = (ms: number) => Math.floor(ms / 60_000);
  const ago = (at: number) => { const m = mins(Date.now() - at); return m ? `${m} min ago` : 'Just now'; };
  const key = on.map((w) => `${w.held.key}${mins(Date.now() - w.held.playedAt)}`).join();
  if (key === trailsDrawn || !map) return;
  trailsDrawn = key;
  trailLines.clearLayers().addTo(map);
  for (const { held, file } of on) {
    for (const id of game!.teams.flat()) {
      const path = trailOf(id).filter((f) => f.at <= held.playedAt && f.at >= held.playedAt - file.runner!.seesTrailMs!);
      L.polyline(path, { color: '#1b3fa0', weight: 5, dashArray: '1 11', interactive: false }).addTo(trailLines);
      const [first, last] = [path[0], path.at(-1)];
      if (!first || !last) continue;
      // Partners walk together, so one label does for both.
      const quiet = game!.teams.every((t) => t[0] !== id);
      for (const f of first.at === last.at ? [last] : [first, last]) {
        const el = Object.assign(document.createElement('div'), { className: `pin step${f === last ? ' last' : ''}` });
        el.append(document.createElement('b'), Object.assign(document.createElement('span'), { textContent: ago(f.at), hidden: quiet || (f === first && ago(first.at) === ago(last.at)) }));
        L.marker([f.lat, f.lng], { interactive: false, keyboard: false, zIndexOffset: -600, icon: L.divIcon({ html: el, className: '', iconSize: [120, 40], iconAnchor: [60, 9] }) }).addTo(trailLines);
      }
    }
  }
}

/** Coins that cards will still take off bus rides. */
const busCredit = () => myCards().reduce((sum, w) => sum + (w.file.runner?.busCredit ? w.held.left ?? 0 : 0), 0);

type CardBody = Extract<Message['body'], { type: 'card' }>;
function sendCard(held: Pick<Held, 'key' | 'id' | 'deck' | 'changedAt'>, step: CardBody['step'], more: Partial<CardBody> = {}): number {
  const at = Math.max(Date.now(), held.changedAt + 1);
  if (!room || !game) return at;
  void room.send({
    type: 'card', game: game.id, key: held.key, step, deck: held.deck, card: held.id, cost: 0, place: null, data: null, locked: null, bus: false, ...more, at,
  });
  return at;
}
function takeCard(id: string, cost: number, key = Math.random().toString(36).slice(2, 12)): number {
  const deck = CARDS.get(id)!.deck;
  return sendCard({ key, id, deck, changedAt: 0 }, 'bought', { cost });
}

// ---------- Placing a trap ----------

/** The trap being placed. Tapping the map chooses where, and a pop-up asks to confirm. */
let placing: Held | null = null;
const placeLayer = L.layerGroup();
let circle: L.Circle | null = null;
let ghost: L.Marker | null = null;

/** Why a trap can't go here, or ''. */
function cantPlace(p: { lat: number; lng: number }): string {
  if (!game) return '';
  if (phase() === 'head' && distanceM(p, game.start) < TRAPS.clearOfStartM) return `Not within ${TRAPS.clearOfStartM} m of the start until the head start ends.`;
  if (game.mode !== 'quick' && network && !insideNow(p)) return 'Traps have to be inside the dashed line.';
  return '';
}

function startPlacing(held: Held | null) {
  stopPlacing();
  if (!held || !map || !game) return render();
  placing = held;
  const { file } = CARDS.get(held.id)!;
  placeLayer.addTo(map);
  $('map').classList.add('choosing');
  setText($('placing-text'), `${file.title}: ${isStationTrap(held) ? 'tap a station' : 'tap to place it'}`);
  show('placing', true);
  if (isStationTrap(held)) {
    const open = world().stations.filter((s) => !cantPlace(s));
    for (const s of open) {
      L.circleMarker(s, { radius: 10, weight: 3, color: '#fff', fillColor: '#10162b', fillOpacity: 1, bubblingMouseEvents: false })
        .on('click', () => confirmPlace(s, `at ${s.name}`)).addTo(placeLayer);
    }
    if (open.length) map.fitBounds(L.latLngBounds(open.map((s) => [s.lat, s.lng])), { padding: [15, 15] });
  } else if (game.mode !== 'quick' && network) {
    L.polygon(network.edge, { stroke: false, fillColor: '#ffc21a', fillOpacity: 0.16, interactive: false }).addTo(placeLayer);
  }
  if (phase() === 'head') {
    L.circle(game.start, { radius: TRAPS.clearOfStartM, weight: 2, color: '#55607a', fillOpacity: 0.35, interactive: false }).addTo(placeLayer);
  }
  map.on('click', tapToPlace);
  render();
}
function tapToPlace(e: L.LeafletMouseEvent) {
  if (!placing) return;
  if (isStationTrap(placing)) return;
  confirmPlace({ name: streetName(e.latlng), lat: e.latlng.lat, lng: e.latlng.lng }, 'here');
}
function confirmPlace(place: Place, where: string) {
  if (!placing || !map) return;
  const held = placing;
  const { file } = CARDS.get(held.id)!;
  const no = cantPlace(place);
  circle?.remove();
  ghost?.remove();
  ghost = no ? null : L.marker(place, { keyboard: false, interactive: false, icon: towerIcon(held, 'ghost') }).addTo(placeLayer);
  circle = no ? null : L.circle(place, { radius: file.trap!.radiusM, weight: 2.5, color: '#8a5200', fillColor: '#ffc21a', dashArray: '7 6', fillOpacity: 0.28, interactive: false }).addTo(placeLayer);
  const box = document.createElement('div');
  box.className = 'ask-place';
  box.append(Object.assign(document.createElement('strong'), { textContent: no || `Place ${file.title} ${where}?` }));
  if (!no) {
    const yes = Object.assign(document.createElement('button'), { type: 'button', className: 'main', textContent: 'Place it' });
    yes.addEventListener('click', () => {
      // Things may have changed while they were choosing.
      const ok = game && playing() && !isEscaping(game, Date.now()) && trapsSet(game.cards).length < RULES.maxTrapsSet && !cantPlace(place)
        && game.cards.find((c) => c.key === held.key)?.state === 'held';
      if (ok) sendCard(held, 'set', { place: { name: place.name.slice(0, 60), lat: place.lat, lng: place.lng } });
      else banner("That trap can't be placed now");
      startPlacing(null);
    });
    box.append(yes);
  }
  L.popup({ closeButton: false, offset: [0, no ? 0 : -64], autoPanPaddingTopLeft: [12, 90], autoPanPaddingBottomRight: [72, 60] }).setLatLng(place).setContent(box).openOn(map);
}
function stopPlacing() {
  if (!placing) return;
  placing = null;
  circle = null;
  ghost = null;
  placeLayer.clearLayers().remove();
  $('map').classList.remove('choosing');
  map?.off('click', tapToPlace).closePopup();
  show('placing', false);
}
$('stop-placing').addEventListener('click', () => {
  if (picking) return void stopPicking(true);
  const key = placing?.key;
  startPlacing(null);
  if (key) cardPanel.show(key);
});

const hasStations = () => world().stations.length > 0;
/** Whatever comes next off the deck. */
const drawNow = () => drawCard(game!.cards, hasStations(), Math.random, isEscaping(game!, Date.now()), touchOnly(game!), game!.teams.length > 1);
const handFull = () => inHand(game!.cards).length >= handSize(game!.cards, Date.now());
/** The card being looked at or played, which can't choose itself. */
let playingKey = '';
function tableNow(chosen: string[], team = myTeam()): Table {
  const flags = amRunner() ? flagsNow() ?? [] : [];
  const shown = amRunner() ? me() : shownRunner();
  const runner = shown ? lastFix(shown) : null;
  return {
    pairs: game!.teams.map((t) => list(t.map(nameOf))), team,
    chaserTeams: amRunner() && game!.z ? [middleOf(nearestGroup())] : amRunner() ? game!.teams.map((t) => middleOf(t.filter((id) => (lastFix(id)?.at ?? 0) >= game!.startedAt))) : [],
    hand: inHand(game!.cards).filter((c) => c.key !== playingKey).map((c) => ({ key: c.key, id: c.id, title: CARDS.get(c.id)!.file.title, once: !!CARDS.get(c.id)!.file.onePerGame, spent: isEscaping(game!, Date.now()) && spent(c.id) })),
    draw: drawNow,
    world: world(), runner: runner && { lat: runner.lat, lng: runner.lng }, runnerHeading: runnerHeading(), chosen,
    flags: flags.map((place, index) => ({ place, index })).filter((f) => !game!.flags.includes(f.index)),
  };
}

/** Names a spot after the nearest street point. */
function streetName(at: { lat: number; lng: number }): string {
  const near = world().streets.reduce<Place | null>((best, p) => (distanceM(p, at) < (best ? distanceM(best, at) : 400) ? p : best), null);
  return near?.name ?? 'the marked spot';
}
const isStationTrap = (held: Held) => CARDS.get(held.id)?.file.trap?.at === 'station';
const trapPlace = (held: Held) => `${isStationTrap(held) ? 'at' : 'near'} ${held.place?.name}`;

/** A trap's tower. Its base stands on the spot itself. */
function towerIcon(held: Held, cls = '') {
  const { file } = CARDS.get(held.id)!;
  const el = document.createElement('div');
  el.className = `pin trap ${cls}`;
  el.append(towerOf(file.tower, 72), Object.assign(document.createElement('span'), { className: 'unseen', textContent: file.title }));
  return L.divIcon({ html: el, className: '', iconSize: [72, 78], iconAnchor: [36, 72] });
}
const trapPins = new Map<string, L.LayerGroup>();
/** Which trap an open box is about, if it's about one. */
const trapOpen = () => (about?.startsWith('trap|') ? game?.cards.find((c) => `trap|${c.key}` === about) : undefined);
/** Traps are towers: the runner's own, and for both sides, ones that have gone off. */
function drawTraps() {
  const wanted = new Map<string, { held: Held; sprung: boolean }>();
  if (game && playing() && (amRunner() || amChaser())) {
    if (amRunner()) for (const held of trapsSet(game.cards)) if (held.place) wanted.set(`${held.key}|set`, { held, sprung: false });
    for (const { held } of sprungTraps(game.cards, Date.now())) {
      if (held.sprungAt && !held.freed.includes(me())) wanted.set(`${held.key}|sprung`, { held, sprung: true });
    }
  }
  for (const [key, layer] of trapPins) if (!wanted.has(key)) { layer.remove(); trapPins.delete(key); }
  for (const [key, { held, sprung }] of wanted) {
    if (trapPins.has(key)) continue;
    const { file } = CARDS.get(held.id)!;
    // One that pays works on its own circle, so chasers see that rather than where they were.
    const pays = !!file.runner?.paysInside;
    const runner = amRunner();
    const place = sprung && !pays && !runner ? held.sprungAt! : held.place!;
    const layers: L.Layer[] = [
      L.marker(place, { keyboard: false, zIndexOffset: 300, icon: towerIcon(held, sprung ? 'sprung' : '') })
        .on('click', () => { cardPanel.show(null); about = about === `trap|${held.key}` ? null : `trap|${held.key}`; render(); }),
    ];
    if ((!sprung || pays || runner) && file.trap) {
      const red = sprung && !pays;
      layers.push(L.circle(place, { radius: file.trap.radiusM, weight: 2.5, color: red ? '#c4161c' : '#8a5200', fillColor: red ? '#c4161c' : '#ffc21a', dashArray: red ? undefined : '7 6', className: red ? 'flash' : '', fillOpacity: red ? 0.2 : 0.28, interactive: false }));
    }
    trapPins.set(key, L.layerGroup(layers).addTo(map!));
  }
}
/** What the box says about a trap that was tapped, or has just gone off. */
function trapAbout(held: Held, now: number): About {
  const { file } = CARDS.get(held.id)!;
  const gone = held.state !== 'set';
  const left = gone && file.lastsMs ? held.playedAt + file.lastsMs - now : null;
  if (amChaser()) return { kind: 'Trap', band: 'trap', title: file.title, words: toldTo(held, now), left };
  if (gone) {
    const boom = !!file.trap?.manual;
    return { kind: boom ? 'Boom! You got them' : 'Your trap went off!', band: boom ? 'cursed' : 'trap', title: file.title, words: `${capital(trapPlace(held))}. ${effectOf(file)}`, left };
  }
  const out: About = { kind: `Trap, ${file.trap!.radiusM} m circle`, band: 'trap', title: file.title, words: `${effectOf(file)} ${trapKind(file.trap!)}`, left: null };
  if (!file.trap?.manual) return out;
  const wait = held.setAt + (practice ? TRAPS.practiceArmMs : TRAPS.armMs) - now;
  if (wait > 0) return { ...out, words: `${out.words} Ready in ${Math.ceil(wait / 1000)} seconds.` };
  if (held.firedAt) return { ...out, words: 'Checking whether anyone was inside…' };
  return { ...out, button: 'Set it off', danger: true, press: () => { sendCard(held, 'fired'); } };
}

const cardPanel = new CardPanel($('tiles'), $('hand'), $('cards-title'), {
  opened(key) { if (key) { about = null; challenges.close(); } render(); },
  table: (chosen, held) => { playingKey = held.key; return tableNow(chosen); },
  buy() {
    if (!game || !playing() || purse(game).coins < RULES.cardPrice || handFull()) return;
    const id = drawNow();
    if (id) takeCard(id, RULES.cardPrice);
  },
  place: startPlacing,
  sell(held, tile) {
    if (!room || !game || !playing() || game.cards.find((c) => c.key === held.key)?.state !== 'held') return;
    const { least, most, step } = RULES.tradeIn;
    const worth = least + step * Math.floor(Math.random() * ((most - least) / step + 1));
    cardPanel.show(null);
    dissolve(tile, `+${worth}`);
    sounds.play(CHIMES.coins, [30, 40, 30, 40, 120]);
    sendCard(held, 'sold', { data: worth });
  },
  use(held, chosen) {
    if (!room || !game || !playing() || game.cards.find((c) => c.key === held.key)?.state !== 'held' || clash(held.id, game.cards, Date.now())) return null;
    playingKey = held.key;
    const { file } = CARDS.get(held.id)!;
    const data = safely<unknown>(held.id, { say: "That didn't work. Try again." }, () => file.setUp?.(tableNow(chosen)) ?? null);
    if (data && typeof data === 'object' && 'say' in data) return String(data.say);
    // In Zombies a curse only hits the nearest group, and only one at a time.
    const hits = game.z && held.deck === 'curse' ? nearestGroup() : undefined;
    if (hits) {
      if (!hits.length) return "The chasers can't be seen right now. Try again soon.";
      const busy = game.z!.curses.filter((c) => c.until > Date.now() && c.hits.some((id) => hits.includes(id))).at(-1);
      if (busy) return `The nearest chasers are already cursed. Try again in ${shortTime(busy.until - Date.now())}.`;
    }
    sendCard(held, 'played', file.secret ? { locked: game.runners.map((id) => room!.lockFor(id, data)) } : { data, ...(hits ? { hits } : {}) });
    if (file.runner?.dealsCards) {
      const { drop, take } = data as { drop: string[]; take: string[] };
      for (const key of drop) { const old = game.cards.find((c) => c.key === key); if (old) sendCard(old, 'dropped'); }
      for (const id of take) if (CARDS.has(id)) takeCard(id, 0);
    }
    return null;
  },
});

function drawCards(g: Game, now: number, runner: boolean) {
  show('cards', runner);
  // The runner's traps are pins on their map instead. Chasers get both.
  const quick = runner ? [] : sprungTraps(g.cards, now).filter((t) => !myCards().some((w) => w.held.key === t.held.key) && !t.held.freed.includes(me()));
  const rows = [...myCards().filter((w) => !runner || (w.held.deck !== 'trap' && (w.held.deck !== 'event' || (w.file.runner?.fromMs !== undefined && now - w.held.playedAt >= w.file.runner.fromMs)))), ...quick].flatMap(({ held, file, until }): AtWork[] => {
    const active = activeOf(held, now);
    const row = {
      key: held.key, title: file.title, deck: held.deck, icon: file.icon, leftMs: until === null ? null : until - now, totalMs: runner && file.runner?.fromMs ? file.lastsMs! - file.runner.fromMs : file.lastsMs ?? TRAPS.showForMs,
      until: file.runner?.doublesNext ? 'Next' : file.forever ? 'All game' : 'Now',
    };
    if (runner) {
      const words = held.deck === 'power-up' || file.runner?.told ? wordsOf(file.runner?.told, active, held.id) : effectOf(file);
      return [{ ...row, words, caption: wordsOf(file.runner?.caption, active, held.id) }];
    }
    if (!file.chasers) return [];
    const { until: task } = file.chasers;
    return [{
      ...row, words: toldTo(held, now),
      button: task?.button, press: () => sendCard(held, 'freed'),
    }];
  });
  if (g.z && runner) rows.push(...eventRows(g, now));
  effects.update(rows);
  noteEndings(g, rows);
  board.update();
  if (!runner) return;
  // Stop if the card has gone, the third flag is in, or a challenge has hidden the map.
  if (placing && (isEscaping(g, now) || challenges.hidden().has('map') || handicap('hidesMap') || g.cards.find((c) => c.key === placing!.key)?.state !== 'held')) stopPlacing();
  const { coins } = purse(g);
  cardPanel.update({
    cards: g.cards, coins, head: phase() === 'head', escaping: isEscaping(g, now),
    headLeft: phase() === 'head' ? timeText(headLeft(g, now)) : '',
    placing: placing?.key ?? null, noMap: challenges.hidden().has('map') || handicap('hidesMap'),
  });
}

const effects = new Effects($('working'), (key) => {
  cardPanel.show(null);
  challenges.close();
  about = about === key ? null : key;
  render();
});
interface About { kind: string; band: string; title: string; words: string; left: number | null; button?: string; danger?: boolean; press?: () => void }
/** What the open box is about: a circle's key, 'trap|' and a trap's key, or 'grace' for the head start. */
let about: string | null = null;
let aboutShown = '';
/** The box over the map: a card, something at work, or what the head start is. */
function drawPop(now: number) {
  const g = game!;
  const info = about ? aboutNow(g, now) : null;
  if (about && !info) about = null;
  const card = !about && cardPanel.open ? g.cards.find((c) => c.key === cardPanel.open) : undefined;
  show('pop', !!info || !!card);
  show('about', !!info);
  show('hand', !!card);
  $('pop').classList.toggle('arriving', !!card && cardPanel.arriving);
  if (card) {
    $('pop-band').className = `band ${card.deck}`;
    setText($('pop-kind'), deckName(card.deck));
  }
  if (!info) { aboutShown = ''; return; }
  const box = $('about');
  const left = info.left === null || $('game').classList.contains('no-clock') ? '' : `, ${about === 'grace' ? timeText(info.left) : shortTime(info.left)} left`;
  setText($('pop-kind'), info.kind + left);
  $('pop-band').className = `band ${info.band}`;
  const key = `${about}|${info.button ?? ''}`;
  if (aboutShown !== key) {
    aboutShown = key;
    box.replaceChildren(document.createElement('strong'), document.createElement('p'));
    if (info.button) box.append(twice(info.button, info.danger ? 'Tap again to set it off' : 'Tap again to confirm', () => { if (game) aboutNow(game, Date.now())?.press?.(); render(); }, info.danger ? 'danger' : 'main'));
  }
  const [title, words] = box.children;
  setText(title, info.title);
  setText(words, info.words);
}
function aboutNow(g: Game, now: number): About | null {
  const runner = amRunner();
  if (about === 'grace') {
    if (phase() !== 'head') return null;
    return {
      kind: 'Head start', band: '', left: headLeft(g, now), title: runner ? 'A head start' : 'Give them a head start',
      words: runner
        ? "The chasers have to stay at the start, and they can't see you. Get as far away as you can. You can set traps now, but curses have to wait until it ends."
        : `Stay at the start until the timer runs out. ${touchOnly(g) ? "Your compass doesn't work" : "You can't see the runner"} until then.`,
    };
  }
  const trap = trapOpen();
  if (trap) return trapPins.has(`${trap.key}|set`) || trapPins.has(`${trap.key}|sprung`) || now - trap.changedAt < 15_000 && trap.state === 'played' ? trapAbout(trap, now) : null;
  const row = about ? effects.get(about) : undefined;
  if (!row) return null;
  const kind = row.deck === 'event' ? 'Challenge' : runner && row.deck === 'curse' ? 'Curse on the chasers' : deckName(row.deck as Held['deck']);
  return { kind, band: row.deck, title: row.title, words: row.words, left: row.leftMs, button: row.button, press: row.press };
}
const closePop = () => { about = null; flagsOpen = false; cardPanel.show(null); render(); };
$('pop-close').addEventListener('click', closePop);

const board = new Board($('board'));
/** What a card does, the way a station would put it. */
function boardRows(held: Held): Row[] {
  const { file } = CARDS.get(held.id)!;
  const now = Date.now();
  const c = file.chasers;
  const rows: Row[] = [];
  const line = (what: string, limit?: Limit<any>): Row => (!limit ? [what, 'Running', 'good'] : limit.no ? [what, limit.board ?? 'Cancelled', 'bad'] : [what, limit.board ?? limit.big, 'some']);
  const travel = travelOf(file, activeOf(held, now));
  if (travel.both) rows.push(line('Next ride', travel.both));
  else if (travel.trains || travel.buses) rows.push(line('Trains', travel.trains), line('Buses', travel.buses));
  const hides = safely(held.id, [], () => (typeof c?.hides === 'function' ? [] : c?.hides ?? []));
  if (hides.includes('map')) rows.push(['Map', 'Off', 'bad']);
  if (touchOnly(game!) && (hides.includes('map') || hides.includes('compass'))) rows.push(['Compass', 'Off', 'bad']);
  if (c?.silent) rows.push(['Other pair', 'No contact', 'bad']);
  if (c?.turnsMapOver) rows.push(['Map', 'Flipped', 'some']);
  if (hides.includes('meter') && !touchOnly(game!)) rows.push(['Meter', 'Hidden', 'some']);
  if (file.meterSpeed !== undefined) rows.push(['Meter', 'Slow', 'some']);
  if (file.lastsMs) rows.push(['Ends in', timeText(held.playedAt + file.lastsMs - now), 'some']);
  return rows;
}
function putOnBoard(key: string, kicker: string) {
  const now = () => game?.cards.find((c) => c.key === key);
  const { file, deck } = CARDS.get(now()!.id)!;
  board.add({
    key, kicker, title: file.title, deck, icon: file.icon, rows: () => boardRows(now()!), words: () => toldTo(now()!, Date.now()),
    live: () => { const c = now(); return playing() && amChaser() && c?.state === 'played' && !c.freed.includes(me()) && (!file.lastsMs || c.playedAt + file.lastsMs > Date.now()); },
  });
}

/** Says when a card's time is up, for whoever could see that it was working. */
let ending = new Map<string, AtWork>();
let endingGame = '';
function noteEndings(g: Game, rows: AtWork[]) {
  for (const [key, row] of ending) {
    if (rows.some((x) => x.key === key) || endingGame !== g.id || row.leftMs === null || row.leftMs > 2_500) continue;
    banner(`${row.title} is over`, 6_000, amRunner() && row.deck === 'curse' ? 'news' : 'good', 'clock');
    sounds.play(CHIMES.over, [200, 100, 200]);
  }
  ending = new Map(rows.filter((x) => CARDS.get(g.cards.find((c) => c.key === x.key)?.id ?? '')?.file.lastsMs).map((x) => [x.key, x]));
  endingGame = g.id;
}

/** What chasers read about a card. If they were on a bus when they set off a trap, they must get off it. */
function toldTo(held: Held, now: number): string {
  const file = CARDS.get(held.id)?.file;
  const active = activeOf(held, now);
  if (file && !isFor(file, active)) return file.chasers?.others ?? '';
  const words = wordsOf(file && toldOf(file), active, held.id);
  const mine = held.onBus && game!.teams.some((t) => t.includes(held.by) && t.includes(me()));
  return mine ? `${words} You were on a bus, so get off at the next stop.` : words;
}

/** Tells this side about a card, and nothing they shouldn't know. */
function announceCard(body: CardBody, before: Game | null) {
  if (!game || !playing() || body.game !== game.id) return;
  const was = before?.cards.find((c) => c.key === body.key)?.state;
  const held = game.cards.find((c) => c.key === body.key);
  const file = CARDS.get(body.card)?.file;
  if (!held || !file || held.state === was) return;
  const words = () => toldTo(held, Date.now());
  // Some only hit one pair. The other gets a line about it instead of the board.
  const other = amChaser() && held.state === 'played' && !isFor(file, activeOf(held, Date.now()));
  // In Zombies most cards hit one group. The other chasers just hear about it.
  const hit = held.hits;
  if (amChaser() && held.state === 'played' && hit && !hit.includes(me())) {
    if (body.step === 'played' || body.step === 'sprung') banner(`${file.title} hit ${list(hit.map(nameOf))}`, 6_000, 'news', 'warn');
    return;
  }
  if (body.step === 'bought' && body.cost && amChaser()) {
    banner('The runner bought a card', 6_000, 'news', 'card');
  } else if (body.step === 'played' && body.deck === 'curse' && amChaser()) {
    if (other) banner(`${file.title}: ${words()}`, 12_000, 'careful', 'warn'); else putOnBoard(held.key, 'New curse');
    sounds.play(CHIMES.curse, [250, 80, 250, 80, 400]);
  } else if (body.step === 'played' && body.deck === 'event' && amChaser()) {
    banner(`${file.title}! ${words()}`, 10_000);
    sounds.play(CHIMES.hiding, [250, 80, 250, 80, 400]);
  } else if (body.step === 'done' && was === 'set' && amRunner()) {
    banner(`${file.title}: nobody was inside, so it's wasted`, 10_000);
    sounds.play(CHIMES.failed, [400]);
  } else if (body.step === 'sprung') {
    if (other) banner(`${file.title}: ${words()}`, 12_000, 'careful', 'warn');
    else if (amChaser()) putOnBoard(held.key, held.by === me() ? 'You set off a trap' : `${nameOf(held.by)} set off a trap`);
    // Straight onto the screen, unless they're in the middle of something.
    if (amRunner()) {
      if (placing || cardPanel.open || challenges.busy) banner(`Your trap ${trapPlace(held)} went off! ${file.title}: ${effectOf(file)}`, 10_000, 'good');
      else about = `trap|${held.key}`;
    }
    sounds.play(CHIMES.trap, [250, 80, 250, 80, 400]);
  }
}

const trapWatch = new TrapWatch(practice, store.get<TrapWatch['fair']>('trap-fair') ?? {});
const sentOnce = new Set<string>();
const once = (what: string, act: () => void) => { if (!sentOnce.has(what)) { sentOnce.add(what); act(); } };
let trailsSaved = 0;

/** Everything cards need doing once a second. */
function runCards(now: number) {
  if (!room || !game || !playing()) return;
  if (now - trailsSaved > 15_000) { trailsSaved = now; store.set('trails', trails); }
  store.set('card-notes', notes);

  if (amRunner()) {
    // The first runner's phone deals the free card, once it knows whether there are stations.
    const key = `${game.id.slice(0, 12)}-first`;
    if (game.runners[0] === me() && game.freeCards && (network || now - game.startedAt > 20_000) && !game.cards.some((c) => c.key === key)) {
      once(key, () => {
        const id = drawNow();
        if (id) takeCard(id, 0, key);
      });
    }
    for (const held of trapsSet(game.cards)) {
      if (held.firedAt && now - held.firedAt > TRAPS.answerMs + 3_000) once(`miss${held.key}`, () => sendCard(held, 'done'));
    }
    if (game.z) {
      const sensing = myCards().some((w) => w.file.runner?.sensesCompass) && huntedNow();
      if (sensing && !sensed) { banner("You're on a chaser's compass!", 8_000, 'careful', 'earlywarning'); sounds.play(CHIMES.near, [200, 80, 200, 80, 200]); }
      sensed = sensing;
    }
    for (const { held, file } of myCards()) {
      const free = file.runner?.until;
      if (free && safely(held.id, false, () => free(activeOf(held, now)))) once(`free${held.key}`, () => {
        sendCard(held, 'done');
        banner(`${file.title} is over`);
        sounds.play(CHIMES.over, [200, 100, 200]);
      });
      const within = file.runner?.warnsWithinM;
      if (!within || !myFix || problem) continue;
      const close = game.teams.flat().some((id) => { const f = lastFix(id); return f && now - f.at < 45_000 && distanceM(f, myFix!) <= within; });
      if (close) once(`warn${held.key}`, () => {
        banner(`Chasers within ${within} m!`, 10_000, 'careful', 'earlywarning');
        sounds.play(CHIMES.near, [200, 80, 200, 80, 200]);
        sendCard(held, 'done');
      });
    }
    return;
  }
  if (!amChaser() || phase() !== 'run') return;
  const lost = !!problem || !myFix || myFix.acc > TRACKING.maxAccuracyM;
  const nearest = (p: { lat: number; lng: number }) => { const i = network?.nearestStation(p, 400) ?? null; return i === null ? null : network!.stations[i].name; };
  for (const held of trapsSet(game.cards)) {
    const trap = CARDS.get(held.id)!.file.trap;
    const where = held.place && trap && trapWatch.touched({ key: held.key, place: held.place, setAt: held.setAt, firedAt: held.firedAt, ...trap }, now, lost, nearest, travelMode());
    if (!where) continue;
    once(`trap${held.key}`, () => {
      const data = safely<unknown>(held.id, null, () => CARDS.get(held.id)!.file.setUp?.(tableNow([])) ?? null);
      sendCard(held, 'sprung', { data, place: { name: held.place!.name, lat: where.lat, lng: where.lng }, bus: travelMode() === 'bus', ...(game!.z ? { hits: groupWith(me()) } : {}) });
    });
  }
  if (trapsSet(game.cards).length) store.set('trap-fair', trapWatch.fair);
  for (const { held, file } of myCards()) {
    const pays = file.runner?.paysInside;
    const at = world().at;
    if (pays && file.trap && held.place && at && travelMode() !== 'train' && distanceM(at, held.place) <= file.trap.radiusM) {
      const note = (notes[held.key] ??= {});
      const inside = note.inside = (Number(note.inside) || 0) + 1000;
      const every = practice ? 10_000 : pays.everyMs;
      if (inside % every === 0) sendCard(held, 'paid', { data: `${game.teams.findIndex((t) => t.includes(me()))}:${inside / every}` });
    }
    const task = file.chasers?.until;
    if (task && safely(held.id, false, () => task.done(activeOf(held, now)))) once(`free${held.key}`, () => {
      sendCard(held, 'freed');
      banner(`${file.title} is over`);
    });
  }
}

const layers = { trains: false, buses: false };
const busLines = L.layerGroup();
let linesDrawn = '';
const stops = new Stops();
let zoneLine: L.LayerGroup | null = null;
let zoneLineAt = '';

/** Stations and bus stops, with what the runner can afford and what a side can't use just now. */
function drawFares() {
  if (!map) return;
  const on = playing() && !!game && (amRunner() || amChaser()) && game.mode !== 'quick' && !!network;
  // In Zombies the edge moves in.
  const circleNow = on && game!.zombies ? zoneNow(game!, Date.now()) : null;
  const zoneKey = `${circleNow ? Math.round(circleNow.radiusM / 5) : ''}${amRunner()}`;
  if (zoneLine && zoneLineAt !== zoneKey) { zoneLine.remove(); zoneLine = null; }
  if (on && !zoneLine) {
    zoneLineAt = zoneKey;
    const edge = circleNow ? ringOf(circleNow, circleNow.first ? (p) => network!.insideZone(p) : undefined) : network!.edge;
    const world: L.LatLngTuple[] = [[50, -3], [53, -3], [53, 3], [50, 3]];
    zoneLine = L.layerGroup([
      L.polygon([world, edge.map((p): L.LatLngTuple => [p.lat, p.lng])], { stroke: false, className: 'outside', fillOpacity: 0.4, interactive: false }),
      L.polygon(edge, { color: '#c4161c', weight: 4, dashArray: '14 9', fill: false, interactive: false }),
    ]);
    if (amRunner()) {
      // The top of the edge, near the middle, where no buttons cover it.
      const off = (p: LatLng) => Math.abs(p.lng - (circleNow?.lng ?? APP.mapCentre[1]));
      const north = edge.filter((p) => p.lat > (circleNow?.lat ?? APP.mapCentre[0])).reduce((a, b) => (off(b) < off(a) ? b : a));
      const words = Object.assign(document.createElement('div'), { className: 'edge-note', textContent: game!.zombies ? 'Outside: chasers see you' : "Outside: you'd lose your coins" });
      zoneLine.addLayer(L.marker(north, { interactive: false, keyboard: false, zIndexOffset: -900, icon: L.divIcon({ html: words, className: '', iconSize: [250, 30], iconAnchor: [125, 34] }) }));
    }
    zoneLine.addTo(map);
  } else if (!on && zoneLine) { zoneLine.remove(); zoneLine = null; }

  const from = network && myFix && amRunner() && playing() ? network.nearestStation(myFix, TRANSPORT.fareMapStationM) : null;
  show('fares', from !== null && !placing && !handicap('hidesMap') && !challenges.hidden().has('map') && !challenges.hidden().has('me'));
  for (const k of ['trains', 'buses'] as const) $(`show-${k}`).setAttribute('aria-pressed', String(layers[k]));
  const priced = from !== null && !$('fares').hidden;
  const wantTrains = priced && layers.trains, wantBuses = priced && layers.buses;
  show('fares-note', wantTrains || wantBuses);
  // Trap placing has its own stations to tap.
  if (!on || placing || !network || !$('map-cover').hidden) {
    stops.clear();
    busLines.clearLayers().remove();
    linesDrawn = '';
    return;
  }
  const { coins } = purse(game!);
  const runner = amRunner();
  const now = Date.now();
  const top = handicap('topFares');
  const noBuses = runner && (game!.penaltyUntil > now || handicap('noTransport'));
  const noTrains = noBuses || handicap('noTrains');
  // In debt, nothing is affordable until they are back above zero.
  const can = (cost: number) => coins >= 0 && cost <= coins;
  const perStop = top ? RULES.fares.topPerStop : RULES.fares.busPerStop;
  const credit = runner ? busCredit() : 0;
  // Every card limiting this chaser's transport.
  const limits = runner ? [] : myCards().flatMap(({ held, file }) => (file.chasers?.travel ? [{ held, travel: travelOf(file, activeOf(held, now)) }] : []));
  const only = runner ? myCards().flatMap((w) => w.file.runner?.stations ?? []) : [];
  const shutStation = (name: string) => noTrains || only.some((counts) => !counts(name)) || limits.some(({ held, travel: { trains } }) => trains && (trains.no || !!trains.stations && !safely(held.id, true, () => trains.stations!(name, activeOf(held, now)))));
  const shutStop = (i: number) => noBuses || limits.some(({ held, travel: { buses } }) => buses && (buses.no || !!buses.routes && !network!.routesOf(i).some((route) => safely(held.id, true, () => buses.routes!(route)))));

  const list: Stop[] = [];
  const trains = priced ? network.faresFrom(from!, top) : null;
  network.stations.forEach((s, i) => {
    if (!network!.hasTrains(i)) return;
    const fare = trains?.[i];
    const cost = fare ? fare.cost : null;
    const dot = !wantTrains || cost === null ? null : i === from ? 'from' : !noTrains && can(cost) ? 'yes' : 'no';
    list.push({ key: `t${i}`, kind: 'train', at: s, name: s.name, cost, dot, shut: shutStation(s.name) });
  });
  // Prices from a stop depend on where they are, to about 50 metres.
  const buses = new Map(priced ? busFares(perStop).fares.map((f) => [f.stop, Math.max(0, f.cost - credit)]) : []);
  // Bus stops only show from close up, or with their prices on.
  if (wantBuses || map.getZoom() >= SIGNS_FROM.bus) {
    network.stops.forEach((s, i) => {
      const cost = buses.get(i) ?? null;
      list.push({ key: `b${i}`, kind: 'bus', at: s, name: s.name, letter: s.letter, cost, dot: !wantBuses || cost === null ? null : !noBuses && can(cost) ? 'yes' : 'no', shut: shutStop(i) });
    });
  }
  stops.draw(map, list);

  const key = wantBuses ? `${busSpot()}|${perStop}|${coins}|${credit}|${noBuses}` : '';
  if (key !== linesDrawn) {
    linesDrawn = key;
    busLines.clearLayers();
    if (key) {
      busLines.addTo(map);
      const reach = noBuses || coins < 0 ? 0 : Math.floor((coins + credit) / perStop);
      if (reach) for (const [along] of busFares(perStop).lines) L.polyline(along.slice(0, reach + 1), { color: '#0f6b34', weight: 4, opacity: 0.4, interactive: false }).addTo(busLines);
    }
  }
  if (wantTrains || wantBuses) {
    setText($('fares-note'), [wantTrains && `Trains from ${network.stations[from!].name}`, wantBuses && (buses.size ? 'Buses from near you' : 'No bus stops nearby')].filter(Boolean).join('. '));
  }
}
const busSpot = () => `${Math.round(myFix!.lat * 2000)},${Math.round(myFix!.lng * 1300)}`;
let busSaved: { key: string; got: ReturnType<Network['busesFrom']> } | null = null;
function busFares(perStop: number) {
  const key = `${busSpot()}|${perStop}|${new Date().getHours()}`;
  if (busSaved?.key !== key) busSaved = { key, got: network!.busesFrom(myFix!, TRANSPORT.fareMapStopM, new Date().getHours(), perStop) };
  return busSaved.got;
}

/** Counts the balance up or down instead of jumping. */
let counted = { game: '', to: 0 };
let counting = 0;
function countTo(to: number, id: string) {
  if (counted.game === id && counted.to === to) return;
  const from = counted.to;
  const jump = counted.game !== id || !moves();
  counted = { game: id, to };
  cancelAnimationFrame(counting);
  const began = performance.now();
  const step = () => {
    const share = jump ? 1 : Math.min(1, (performance.now() - began) / 800);
    setText($('coins'), Math.round(from + (to - from) * (1 - (1 - share) ** 3)).toLocaleString('en-GB').replace('-', '−'));
    if (share < 1) counting = requestAnimationFrame(step);
  };
  step();
}

function drawPurse(g: Game, runner: boolean) {
  show('purse', runner);
  show('spending', runner);
  if (!runner) return;
  const { coins } = purse(g);
  const minus = (n: number) => n.toLocaleString('en-GB').replace('-', '−');
  countTo(coins, g.id);
  setText($('coins-now'), minus(coins));
  setText($('spending-title'), g.money.length ? `${g.money.length} ${g.money.length === 1 ? 'entry' : 'entries'}` : 'Nothing yet');
  document.querySelector<HTMLElement>('.undo-note')!.hidden = !g.money.some((e) => e.kind === 'trip');
  const list = $('entries');
  // Newest first, ending with the coins everyone starts with.
  const rows = [...g.money].sort((a, b) => b.at - a.at);
  while (list.children.length > rows.length + 1) list.firstElementChild!.remove();
  for (let i = list.children.length; i <= rows.length; i++) {
    const li = document.createElement('li');
    const words = document.createElement('div');
    words.append(document.createElement('strong'), document.createElement('small'));
    const button = Object.assign(document.createElement('button'), { type: 'button' });
    button.append(icon('undo', 24));
    button.addEventListener('click', () => {
      const entry = game?.money.find((e) => e.kind === 'trip' && e.id === li.dataset.trip);
      if (!room || entry?.kind !== 'trip') return;
      const { id, mode, label, cost, undone, at } = entry;
      void room.send({ type: 'trip', game: game!.id, trip: id, mode, label, cost, undone: !undone, at, sent: Date.now() });
    });
    li.append(document.createElement('b'), words, document.createElement('span'), button, document.createElement('details'));
    list.append(li);
  }
  [...rows, null].forEach((e, i) => {
    const li = list.children[i] as HTMLElement;
    const [mark, words, amount, button, journey] = li.children as unknown as HTMLElement[];
    const trip = e?.kind === 'trip' ? e : null;
    const title = !e ? 'Start of the game' : e.kind === 'stray' ? 'Left the map' : e.kind === 'sap' ? e.label : e.kind === 'card' ? `Bought ${e.label.replace(/^[^:]*: /, '')}` : e.label;
    const from = e?.kind === 'earn' ? ([...CHALLENGES.values()].some((c) => c.title === e.label) ? 'Challenge won, ' : pictureOf(e.label) ? 'From a card, ' : '') : trip ? (trip.mode === 'bus' ? 'Bus, ' : 'Train, ') : '';
    const at = e ? e.at - clockStart(g) : null;
    const sum = !e ? game!.startingCoins ?? RULES.startingCoins : e.kind === 'stray' ? null : e.kind === 'earn' ? e.amount : e.kind === 'sap' ? -e.amount : -(e.cost - (e.kind === 'trip' ? e.off ?? 0 : 0));
    li.className = trip?.undone ? 'undone' : sum !== null && sum > 0 ? 'plus' : '';
    li.dataset.trip = trip?.id ?? '';
    drawJourney(journey as HTMLDetailsElement, trip);
    const art = !e ? ICONS.flag : e.kind === 'stray' || e.kind === 'sap' ? ICONS.leave : trip ? ICONS[trip.mode] : (e.kind === 'card' ? pictureOf(e.label.replace(/^[^:]*: /, '')) : pictureOf(title)) ?? ICONS.card;
    if (mark.dataset.art !== art) { mark.dataset.art = art; mark.replaceChildren(drawing(art, 30)); }
    setText(words.children[0], title);
    setText(words.children[1], at === null || $('game').classList.contains('no-clock') ? from.replace(', ', '') : `${from}${at < 0 ? (from ? 'head start' : 'Head start') : timeText(Math.floor(at / 1000) * 1000)}`);
    setText(amount, sum === null ? 'Lost all' : !sum ? 'Free' : `${sum > 0 ? '+' : '−'}${Math.abs(sum).toLocaleString('en-GB')}`);
    button.hidden = !trip;
    button.setAttribute('aria-label', trip?.undone ? 'Put this trip back' : 'This trip is wrong');
  });
}

/** What each line added to a train trip. The app can't tell which way they went, so it goes by the cheapest. */
function drawJourney(el: HTMLDetailsElement, trip: Extract<Game['money'][number], { kind: 'trip' }> | null) {
  const legs = trip?.mode === 'train' && network ? network.legsOf(trip.label, trip.cost) : [];
  el.hidden = !legs.length;
  const key = legs.length ? `${trip!.id}|${trip!.cost}|${trip!.off ?? 0}` : '';
  if (el.dataset.shown === key) return;
  el.dataset.shown = key;
  el.open = false;
  const make = (tag: string, words = '', cls = '') => Object.assign(document.createElement(tag), { textContent: words, className: cls });
  const rows = legs.map(({ line, name, from, to, cost }) => {
    const li = make('li'), stripe = make('i'), words = make('div');
    stripe.style.background = lineColour(line);
    words.append(make('strong', name), make('small', `${from} to ${to}`));
    li.append(stripe, words, make('span', `−${cost.toLocaleString('en-GB')}`));
    return li;
  });
  if (trip?.off) {
    const li = make('li'), words = make('div');
    words.append(make('strong', 'Discount'));
    li.append(make('i'), words, make('span', `+${trip.off.toLocaleString('en-GB')}`));
    rows.push(li);
  }
  const list = make('ul', '', 'legs');
  list.append(...rows);
  el.replaceChildren(make('summary', 'Show the journey'), list);
}

/** The big moments: a flag for the runner, and the exits for everyone. */
let gotFlag = 0;
function announceFlags(before: Game | null) {
  if (!game || before?.id !== game.id || !(amRunner() || amChaser()) || !playing()) return;
  if (game.exits && !before.exits) {
    gotFlag = 0;
    board.add({
      key: `${game.id}exits`, kicker: amRunner() ? 'All three flags' : 'The runner has all three flags', title: 'Exits open', deck: 'exit', icon: ICONS.exit,
      rows: () => [
        ...(game?.exits ?? []).map((e, i): Row => [`Exit ${'ABCD'[i]}`, myFix ? shortDistance(distanceM(e, myFix)) : 'On map', 'good']),
        ...($('game').classList.contains('no-clock') ? [] : [['Time left', timeText(clockEnd(game!) - Date.now()), 'some'] as Row]),
      ],
      words: () => (amRunner() ? 'Get to any exit without being in debt, or hold out until time runs out. The chasers can see the exits too.' + (game && inHand(game.cards).some((c) => spent(c.id)) ? ` Your curses and traps are over: tap one to turn it into ${RULES.tradeIn.least} to ${RULES.tradeIn.most} coins.` : '') : 'Stop the runner reaching an exit. They are all on your map.'),
      live: () => playing() && !!game?.exits,
      button: 'Show me', press: showEveryone,
    });
    sounds.play(CHIMES.exits, [300, 100, 300, 100, 300]);
  } else if (game.flags.length > before.flags.length) {
    if (amRunner() && game.flags.length < RULES.flags) { gotFlag = game.flags.length; challenges.close(); }
    else if (amChaser() && game.flags.length < RULES.flags) banner(`The runner has ${game.flags.length} of ${RULES.flags} flags`, 6_000, 'news', 'flag');
    sounds.play(CHIMES.flag, [200, 100, 200]);
  }
}

const COUNT = ['No', 'One', 'Two', 'Three'];
/** The runner's card for the flag they've just collected. */
function drawGot(g: Game) {
  show('got', gotFlag > 0);
  if (!gotFlag) return;
  const left = RULES.flags - gotFlag;
  setText($('got-title'), `${COUNT[gotFlag]} down`);
  setText($('got-words'), left === 1 ? 'One more and the exits open.' : `${COUNT[left]} more to go.`);
  const pips = $('got-pips');
  if (pips.dataset.got !== String(gotFlag)) {
    pips.dataset.got = String(gotFlag);
    pips.replaceChildren(...Array.from({ length: RULES.flags }, (_, i) => { const b = document.createElement('i'); b.className = i < gotFlag ? 'got' : ''; b.append(icon('flag', 34)); return b; }));
  }
  // The photo is sent just after the flag, and may not have been.
  const photo = photosOf(g).find((p) => p.n === gotFlag)?.jpeg;
  const img = $<HTMLImageElement>('got-photo');
  img.hidden = !photo;
  const src = photo ? `data:image/jpeg;base64,${photo}` : '';
  if (photo && img.src !== src) img.src = src;
}
$('got-ok').addEventListener('click', () => { gotFlag = 0; render(); });

function photosOf(g: Game): { n: number; jpeg: string; at: number }[] {
  const byFlag = new Map<number, string>();
  for (const { from, body } of room?.messages ?? []) {
    if (body.type === 'photo' && body.game === g.id && g.runners.includes(from)) byFlag.set(body.flag, body.jpeg);
  }
  return g.flags.flatMap((f, i) => { const jpeg = byFlag.get(f); return jpeg ? [{ n: i + 1, jpeg, at: g.flagTimes[i] - clockStart(g) }] : []; });
}

// ---------- Map ----------

function startMap() {
  if (map) return;
  map = L.map('map', { zoomControl: true, maxZoom: 19, zoomSnap: 0.25 }).setView(APP.mapCentre, APP.mapZoom);
  void addBasemap(map);
  if (import.meta.env.DEV) (window as unknown as { gameMap: L.Map }).gameMap = map;
  const setFar = () => $('map').classList.toggle('far', map!.getZoom() < 13);
  map.on('zoomend', () => { setFar(); render(); });
  // Only the stops in view are drawn.
  map.on('moveend', () => { if (playing()) drawFares(); });
  map.on('click', () => { if (playing()) closePop(); });
  map.on('move', () => { if (playing()) drawEdges(pinItems()); });
  map.on('click', (e) => { if (picking) pickSpot(e.latlng); });
  setFar();
  new ResizeObserver(() => map?.invalidateSize()).observe($('map'));
}

/** The area this game is played in: Zone 1, or the streets round the start of a quick test. */
function playZone(): LatLng[] {
  if (playing() && game!.mode === 'quick') return [0, 90, 180, 270].map((way) => travel(game!.start, way, 1_500));
  // In Zombies the map closes in too. Everyone on it, and the next circle, still fit.
  const z = playing() && game!.zombies ? zoneNow(game!, Date.now()) : null;
  if (z) return ringOf(z, z.first ? (p) => !!network?.insideZone(p) : undefined);
  return network?.edge ?? [];
}
/** Everyone this phone can see right now, counting dots from the last sweep and anyone live outside the zone. */
const seenNow = (): L.LatLng[] => [...pins.values(), ...[...blips.values()].map((marker) => ({ marker }))].map((p) => p.marker.getLatLng());
/** Nobody on the map is ever out of reach, even if they have left the zone. Neither is this player, or the edge. */
function limitMap() {
  const zone = playZone();
  if (map && zone.length) reinIn(map, [...zone, ...seenNow(), ...spots().map((s) => s.place)]);
}

/** Who should be on this phone's map right now. */
function onMap(id: string): boolean {
  if (!lastFix(id)) return false;
  if (id === me()) return !challenges.hidden().has('me') || !playing();
  if (!playing()) return people.has(id);
  if (!amRunner() && !amChaser()) return false; // arrived mid-game
  if (amRunner()) return game!.runners.includes(id) || (!!holding() && game!.z!.alive.includes(id)) || (game!.teams.flat().includes(id) && myCards().some((w) => w.file.runner?.seesChasers));
  if (!game!.runners.includes(id)) return game!.teams.flat().includes(id);
  if (phase() !== 'run' || lastFix(id)!.at < clockStart(game!)) return false;
  return id === shownRunner();
}

/** Of a pair of runners, the one whose phone updated last. */
function shownRunner(): string | null {
  if (game?.z && amChaser()) return target();
  let best: string | null = null;
  for (const id of game?.runners ?? []) {
    const at = lastFix(id)?.at ?? 0;
    if (at >= clockStart(game!) && at > (best ? lastFix(best)!.at : 0)) best = id;
  }
  return best;
}

const roleOf = (id: string): Role =>
  playing() && game ? (game.runners.includes(id) || game.z?.alive.includes(id) ? 'runner' : 'chaser') : people.get(id)?.role ?? 'chaser';

/** Fixed points to show on this phone. Only runners are ever given flags. */
function spots(): Spot[] {
  if (!game || !playing() || !(amRunner() || amChaser())) return [];
  const s = SPREAD[game.mode];
  const out: Spot[] = [];
  if (phase() === 'head') out.push({ key: 'start', kind: 'start', place: { ...game.start, name: 'Start' }, radius: 0 });
  if (amRunner()) {
    flagsNow()?.forEach((place, i) => {
      if (!game!.flags.includes(i)) out.push({ key: `flag${i}${place.name}`, kind: 'flag', place, radius: upTo(place, s.flagRadiusM) });
    });
  }
  if (amChaser()) seenByMe().marks.forEach((place) => out.push({ key: `closed${place.name}`, kind: 'closed', place, radius: 0 }));
  if (amRunner()) for (const e of game.z?.events ?? []) if (!e.over && e.place && e.who.includes(me())) out.push({ key: `event${e.n}`, kind: 'meet', place: e.place, radius: e.kind === 'showdown' ? 0 : ZOMBIES.pairs.reachM });
  game.exits?.forEach((place, i) => out.push({ key: `exit${i}`, kind: 'exit', place, radius: s.exitRadiusM }));
  return out;
}

const spotPins = new Map<string, L.LayerGroup>();
function drawSpots() {
  const wanted = new Map(spots().map((s) => [`${game!.id}${s.key}`, s]));
  for (const [key, layer] of spotPins) if (!wanted.has(key)) { layer.remove(); spotPins.delete(key); }
  for (const [key, { kind, place, radius }] of wanted) {
    // How far it is, or its name from close up.
    const shown = spotPins.get(key)?.getLayers().map((l) => (l instanceof L.Marker ? l.getElement()?.querySelector('span') : null)).find((e) => e);
    if (shown) setText(shown, kind === 'start' || kind === 'closed' || map!.getZoom() >= 15 || !myFix ? place.name : shortDistance(distanceM(place, myFix)));
    if (spotPins.has(key)) continue;
    const el = document.createElement('div');
    el.className = `pin ${kind}`;
    el.dataset.name = place.name;
    const label = document.createElement('span');
    const mark = document.createElement('b');
    if (kind === 'flag') mark.append(icon('flag', 18));
    if (kind === 'exit') mark.append(icon('exit', 18));
    if (kind === 'meet') mark.append(icon('pin', 18));
    el.append(mark, label);
    const color = { flag: '#10162b', exit: '#0f6b34', start: '#1b3fa0', closed: '#c4161c', meet: '#00706b' }[kind];
    spotPins.set(key, L.layerGroup([
      L.circle(place, { radius, weight: 2.5, color, fillOpacity: 0.12, dashArray: '7 6', interactive: false }),
      L.marker(place, {
        keyboard: false, interactive: false, zIndexOffset: -500,
        icon: L.divIcon({ html: el, className: '', iconSize: [150, 54], iconAnchor: [75, 16] }),
      }),
    ]).addTo(map!));
  }
}

/** A line the runner has to get past. It fades in over the last stretch. */
const LINE_SHOWS_M = 250;
const beyond = new Map<string, { layer: L.LayerGroup; area: L.Polygon; line: L.Polyline; mark: L.Marker; ends: [number, number][] }>();
function drawBeyond() {
  const rows = amRunner() && playing() && myFix ? myCards().filter((w) => w.file.runner?.beyond) : [];
  for (const [key, { layer }] of beyond) if (!rows.some((w) => w.held.key === key)) { layer.remove(); beyond.delete(key); }
  for (const { held, file } of rows) {
    const goal = safely(held.id, null, () => file.runner!.beyond!(activeOf(held, Date.now())));
    if (!goal) continue;
    const { from, bearing, metres } = goal;
    const middle = travel(from, bearing, metres);
    let had = beyond.get(held.key);
    if (!had) {
      // Only the part inside the play zone, or a big square where there isn't one.
      const zone = game!.mode !== 'quick' && network ? network.edge : [-45, 45, 135, 225].map((side) => travel(middle, bearing + side, 2_500));
      const past = pastLine(zone, from, bearing, metres);
      const area = L.polygon(past.area, { stroke: false, fillColor: '#0f6b34', interactive: false });
      const line = L.polyline(past.line, { color: '#0f6b34', weight: 5, dashArray: '1 11', lineCap: 'round', interactive: false });
      const right = (p: LatLng) => distanceM(from, p) * Math.sin(((bearingDeg(from, p) - bearing) * Math.PI) / 180);
      const ends = past.line.map(([a, b]): [number, number] => [right(a), right(b)]);
      const mark = L.marker(middle, { interactive: false, keyboard: false, zIndexOffset: -600, icon: L.divIcon({ html: drawing(file.icon ?? ICONS.flag, 40), className: 'beyond-mark', iconSize: [58, 58], iconAnchor: [29, 29] }) });
      beyond.set(held.key, (had = { area, line, mark, ends, layer: L.layerGroup([area, line, mark]).addTo(map!) }));
    }
    const gone = distanceM(from, myFix!), off = ((bearingDeg(from, myFix!) - bearing) * Math.PI) / 180;
    const share = Math.min(1, Math.max(0, 1 - (metres - gone * Math.cos(off)) / LINE_SHOWS_M));
    had.area.setStyle({ fillOpacity: share * 0.28 });
    had.line.setStyle({ opacity: share });
    had.mark.setOpacity(share);
    // Straight ahead of them, just past the line, or the nearest part of it that's in the zone.
    const ahead = gone * Math.sin(off);
    const aside = had.ends.map(([a, b]) => (b - a < 160 ? (a + b) / 2 : Math.max(a + 80, Math.min(b - 80, ahead))))
      .reduce((a, b) => (Math.abs(b - ahead) < Math.abs(a - ahead) ? b : a), had.ends.length ? Infinity : ahead);
    had.mark.setLatLng(travel(travel(middle, bearing + 90, aside), bearing, 70));
  }
}

function drawMap() {
  if (!map) return;
  drawSpots();
  drawFares();
  drawTrails();
  drawTraps();
  drawBeyond();
  drawArrow();
  drawZone();
  drawBlips();
  drawWaypoints();
  $('map').classList.toggle('turned', playing() && amChaser() && seenByMe().turned);
  const items = pinItems();
  const keys = new Set(items.map((i) => i.key));
  for (const [id, pin] of pins) {
    if (keys.has(id)) continue;
    pin.marker.remove();
    pin.circle.remove();
    pins.delete(id);
  }
  for (const { key, id, dot, old, areaM } of items) {
    const at: L.LatLngTuple = [dot.lat, dot.lng];
    let pin = pins.get(key);
    if (!pin) {
      pin = {
        marker: L.marker(at, { keyboard: false, interactive: false, zIndexOffset: roleOf(id) === 'runner' ? 400 : id === me() ? 100 : 0 }).addTo(map),
        circle: L.circle(at, { radius: dot.acc, weight: 1, fillOpacity: 0.1, interactive: false }).addTo(map),
        look: '',
      };
      pins.set(key, pin);
    }
    pin.marker.setLatLng(at);
    pin.circle.setLatLng(at).setRadius(areaM ?? dot.acc);
    const runner = roleOf(id) === 'runner';
    const chased = runner && id !== me() && !(playing() && amRunner());
    const mate = playing() && id !== me() && !chased && amRunner() === runner;
    const away = myFix ? shortDistance(distanceM(myFix, dot)) : '';
    // Out of date, so say how old it is instead of how far.
    const words = !playing() || !chased ? nameOf(id) : `${nameOf(id)}, ${old ? sightText(id, dot).ago : away}`;
    const mine = id === me();
    // Which way you're facing, when the phone can tell.
    if (mine) {
      const own = pin.marker.getElement()?.firstElementChild as HTMLElement | null | undefined;
      own?.classList.toggle('facing', heading !== null);
      if (heading !== null) own?.style.setProperty('--way', `${Math.round(heading) + ($('map').classList.contains('turned') ? 180 : 0)}deg`);
    }
    const weak = mine && dot.acc > TRACKING.captureAccuracyM;
    const gone = !mine && !areaM && !!live.get(id)?.hidden;
    const hat = areaM || old || gone ? null : hatOn(id);
    const look = `${hat ? hat.hat + hat.ink : ''}|${roleOf(id)}|${nameOf(id)}|${old}|${areaM ?? ''}|${mate}|${chased}|${weak}|${gone}`;
    if (look === pin.look) {
      const label = pin.marker.getElement()?.querySelector('span');
      if (label && !areaM) setText(label, words);
      continue;
    }
    pin.look = look;
    // Names come from other phones, so they are only ever added as plain text.
    const el = document.createElement('div');
    el.className = `pin ${roleOf(id)}${old ? ' old' : ''}${areaM ? ' area' : ''}${mate ? ' mate' : ''}${chased ? ' named' : ''}${gone ? ' offline' : ''}${mine ? ' me' : ''}`;
    const label = document.createElement('span');
    // A plain dot in the middle would look like where they really are.
    const mark = document.createElement('b');
    label.textContent = areaM ? '' : words;
    // Your own marker is plain enough without a label.
    if (id === me()) label.className = 'unseen';
    if (areaM) { mark.textContent = '?'; mark.setAttribute('aria-label', `${nameOf(id)} is somewhere in this circle`); }
    if (hat) mark.append(hatEl(hat));
    el.append(mark, label);
    pin.marker.setIcon(L.divIcon({ html: el, className: '', iconSize: [150, 60], iconAnchor: [75, 18] }));
    pin.circle.setStyle({ color: roleOf(id) === 'runner' ? '#c2410c' : '#1b3fa0', dashArray: areaM ? '9 7' : weak ? '6 6' : undefined, weight: areaM ? 3 : weak ? 2.5 : 1 });
    if (weak) pin.circle.setStyle({ color: '#8a5200' });
    pin.circle.setStyle({ fillColor: weak ? '#ffc21a' : roleOf(id) === 'runner' ? '#c2410c' : '#1b3fa0', fillOpacity: weak ? 0.2 : 0.1 });
  }
  limitMap();
  drawLine(items);
  drawEdges(items);
}

const shortDistance = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

/** A dotted line from a chaser to the runner, when there is just one of them to follow. */
let line: L.Polyline | null = null;
function drawLine(items: PinItem[]) {
  const seen = playing() && amChaser() ? items.filter((i) => i.id !== me() && game!.runners.includes(i.id)) : [];
  const to = seen.length === 1 && !seen[0].areaM && !seen[0].old ? seen[0].dot : null;
  if (!to || !myFix || !map) { line?.remove(); line = null; return; }
  const path: L.LatLngTuple[] = [[myFix.lat, myFix.lng], [to.lat, to.lng]];
  if (line) line.setLatLngs(path);
  else line = L.polyline(path, { color: '#10162b', weight: 3, dashArray: '3 9', interactive: false }).addTo(map);
}

/** Labels at the edge of the map for a runner, flags and exits that are out of view. */
function drawEdges(items: PinItem[]) {
  const box = $('edges');
  if (!map || !playing() || !myFix || !$('map-cover').hidden) return box.replaceChildren();
  const from = myFix;
  const far = [
    ...(amChaser() ? items.filter((i) => game!.runners.includes(i.id) && !i.areaM).map((i) => ({ kind: 'runner', at: i.dot as LatLng, name: `${nameOf(i.id)}, ` })) : []),
    ...outsideWay(),
    ...spots().filter((s) => s.kind === 'flag' || s.kind === 'exit' || s.kind === 'meet').map((s) => ({ kind: s.kind as string, at: s.place as LatLng, name: '' })),
  ];
  const { x: w, y: h } = map.getSize();
  const flip = $('map').classList.contains('turned');
  const rows = far.flatMap(({ kind, at, name }) => {
    let { x, y } = map!.latLngToContainerPoint([at.lat, at.lng]);
    if (flip) { x = w - x; y = h - y; }
    if (x > 0 && x < w && y > 0 && y < h) return [];
    // Slide it along the line from the middle until it is just inside, clear of the buttons.
    const [cx, cy] = [w / 2, h / 2];
    const t = Math.min((w / 2 - 52) / Math.abs(x - cx || 1), ((y < cy ? cy - 22 : h - cy - ($('fares-note').hidden ? 100 : 128))) / Math.abs(y - cy || 1));
    const el = document.createElement('span');
    el.className = kind;
    if (kind !== 'runner') el.append(icon(kind === 'exit' ? 'exit' : kind === 'meet' ? 'pin' : kind === 'zone' ? 'zone' : 'flag', 16));
    const arrow = document.createElement('i');
    arrow.style.transform = `rotate(${Math.atan2(y - cy, x - cx)}rad)`;
    el.append(Object.assign(document.createElement('b'), { textContent: name + shortDistance(distanceM(from, at) - (kind === 'zone' ? zoneNow(game!, Date.now())!.radiusM : 0)) }), arrow);
    el.style.left = `${cx + (x - cx) * t}px`;
    el.style.top = `${cy + (y - cy) * t}px`;
    return [el];
  });
  box.replaceChildren(...rows);
}

/** Every person to draw. Cards can change how the chasers see the runner. */
function pinItems(): PinItem[] {
  return [me(), ...live.keys()].filter((id, i, all) => id && all.indexOf(id) === i).flatMap((id): PinItem[] => {
    const changed = playing() && amChaser() && game!.runners.includes(id);
    if (changed ? id !== (shownRunner() ?? game!.runners[0]) : !onMap(id)) return [];
    if (!changed) return [{ key: id, id, dot: lastFix(id)!, old: id !== me() && placeState(id).old }];
    // With two pairs there's a compass instead.
    if (phase() !== 'run' || touchOnly(game!)) return [];
    return seenByMe().sights.map((s, n) => ({ key: n ? `${id}#${n}` : id, id, dot: s, old: sightText(id, s).old, areaM: s.areaM }));
  });
}

/** Zooms so everything this phone can see is on screen. */
function showEveryone() {
  // In Zombies, the zone everyone has to be in matters more than anything else.
  const zone = game?.z && playing() ? zoneNext(game, Date.now())?.zone ?? zoneNow(game, Date.now()) : null;
  const all = [...seenNow(), ...spots().map((s) => L.latLng(s.place)), ...(zone ? ringOf(zone).map((p) => L.latLng(p)) : [])];
  if (map && all.length) map.fitBounds(L.latLngBounds(all), { paddingTopLeft: [60, 60], paddingBottomRight: [70, 110], maxZoom: 17 });
}

// ---------- Screen ----------

type Tone = 'news' | 'good' | 'careful' | 'trouble';
let said = false;
function banner(text: string, forMs = 6_000, tone: Tone = 'news', art?: Icon) {
  const el = $('banner');
  const mark = (name: Icon) => { const i = icon(name, 32); if (name === 'earlywarning') i.classList.add('bell'); return i; };
  const words = document.createElement('span');
  words.textContent = text;
  el.className = `banner ${tone}`;
  el.replaceChildren(...(art ? [mark(art)] : []), words);
  el.hidden = false;
  said = true;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(hush, forMs);
}
function hush() { said = false; standing = ''; $('banner').hidden = true; if (session) render(); }

/** Messages that stay until whatever is wrong has been put right, or they're tapped. */
let standing = '';
let waved = '';
let wrongSince = 0;
let wrong = '';
function drawStanding(now: number) {
  const offline = !!room && !room.relays().some((r) => r.state === 'open');
  const weak = !problem.startsWith(BLOCKED) && (!!problem || (!!myFix && myFix.acc > TRACKING.captureAccuracyM));
  const now_: [string, Tone, Icon] | null = !playing() || !(amRunner() || amChaser()) ? null
    : problem === BLOCKED ? ["Location is off. Others can't see you.", 'trouble', 'gps']
    : offline ? ["No connection. Others can't see you.", 'trouble', 'deadzone']
    : straySince !== null ? ['You are off the map. Head back in.', 'trouble', 'leave']
    : weak ? [amRunner() ? 'Weak GPS. Flags and exits need a better signal.' : touchOnly(game!) ? 'Weak GPS. Your dot may be wrong.' : 'Weak GPS. The meter is paused.', 'careful', 'gps'] : null;
  const words = now_?.[0] ?? '';
  if (words !== wrong) {
    // Being told it's fixed only helps if they were told it was broken.
    if (!words && standing === wrong && wrong.startsWith('No connection')) { standing = ''; banner('Connected again', 4_000, 'good', 'tick'); }
    wrong = words; wrongSince = now; waved = '';
  }
  if (said) return;
  // Signals come and go, so wait a moment first.
  const on = !!now_ && waved !== words && now - wrongSince > (words.startsWith('You are off') ? 0 : 8_000);
  if (!on) { if (standing) { standing = ''; $('banner').hidden = true; } return; }
  if (standing === words) return;
  const [text, tone, art] = now_!;
  banner(text, 2 ** 30, tone, art);
  $('banner').classList.add('stays');
  said = false;
  standing = text;
}
$('banner').addEventListener('click', () => { if ($('banner').classList.contains('chatty')) return openChat(); if (standing) waved = standing; hush(); });

const isHere = (id: string) => id === me() || Date.now() - (live.get(id)?.heardAt ?? 0) < 45_000;

function placeState(id: string): { text: string; old: boolean } {
  if (id === me()) {
    if (problem) return { text: problem, old: true };
    return myFix ? { text: `GPS ${Math.round(myFix.acc)} m`, old: false } : { text: 'Waiting for GPS…', old: true };
  }
  const fix = lastFix(id);
  const hidden = live.get(id)?.hidden;
  if (!fix) return { text: hidden || !isHere(id) ? 'Offline' : 'No location yet', old: true };
  const age = Date.now() - fix.at;
  if (hidden) return { text: `Offline, last seen ${duration(age)} ago`, old: true };
  if (age > NETWORK.staleAfterMs) return { text: `Last seen ${duration(age)} ago`, old: true };
  return { text: myFix ? `${Math.round(distanceM(myFix, fix))} m away` : 'On the map', old: false };
}

/** Sets text only when it changes, so taps and screen readers aren't disturbed. */
function setText(el: Element, text: string) {
  if (el.textContent !== text) el.textContent = text;
}
function show(id: string, on: boolean) {
  if ($(id).hidden === on) $(id).hidden = !on;
}

function drawList(list: HTMLElement, ids: string[], pairs: boolean) {
  const rows = new Map([...list.children].map((li) => [(li as HTMLElement).dataset.id!, li as HTMLElement]));
  for (const [id, li] of rows) if (!ids.includes(id)) li.remove();
  ids.forEach((id, i) => {
    let li = rows.get(id);
    if (!li) {
      li = document.createElement('li');
      li.dataset.id = id;
      li.append(document.createElement('b'), ...['who', 'state'].map((c) => Object.assign(document.createElement('span'), { className: c })));
      const team = Object.assign(document.createElement('button'), { type: 'button', className: 'team' });
      team.addEventListener('click', () => { pairOf.set(id, 1 - (pairOf.get(id) ?? 0)); render(); });
      li.append(team);
      const off = Object.assign(document.createElement('button'), { type: 'button', className: 'bot-off' });
      off.append(icon('cross', 20), Object.assign(document.createElement('span'), { className: 'unseen', textContent: 'Remove this bot' }));
      off.addEventListener('click', () => bots?.remove(id));
      li.append(off);
    }
    if (list.children[i] !== li) list.insertBefore(li, list.children[i] ?? null);
    const [mark, who, state, team, off] = li.children as unknown as HTMLElement[];
    const { text, old } = placeState(id);
    const role = roleOf(id);
    if (li.className !== role) { li.className = role; mark.dataset.hat = ''; mark.replaceChildren(icon(role, 26)); }
    const hat = hatOn(id), worn = hat ? hat.hat + hat.ink : '';
    if ((mark.dataset.hat ?? '') !== worn) { mark.dataset.hat = worn; mark.querySelector('.hat')?.remove(); if (hat) mark.append(hatEl(hat)); }
    setText(who, id === me() ? `${session!.name} (you)` : nameOf(id));
    if (!isBot(id)) setText(state, text);
    state.className = `state${old ? ' old' : ''}`;
    team.hidden = !(pairs && role === 'chaser');
    off.hidden = playing() || !bots?.has(id);
    if (isBot(id)) state.textContent = '';
    setText(team, `Pair ${pairOf.get(id) ? 'B' : 'A'}`);
  });
}

function timeText(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const [h, m, sec] = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60];
  const two = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`;
}

/** The players a new game would have: everyone in the party who is here now. */
function lineUp() {
  const here = [...people.keys()].filter(isHere);
  // The first runner's phone keeps the accounts, so that has to be a person.
  const runners = here.filter((id) => people.get(id)!.role === 'runner').sort((a, b) => Number(isBot(a)) - Number(isBot(b)));
  const chasers = here.filter((id) => people.get(id)!.role === 'chaser');
  const pairs = chasers.length >= 4 && !zombiesChosen();
  if (pairs) pairUp(chasers).forEach((t, i) => t.forEach((id) => { if (!pairOf.has(id)) pairOf.set(id, i); }));
  const teams = pairs
    ? [0, 1].map((n) => chasers.filter((id) => (pairOf.get(id) ?? 0) === n)).filter((t) => t.length)
    : chasers.length ? [chasers] : [];
  return { runners, chasers, teams, pairs };
}

const modeChosen = (): Mode => (chosenMode() === 'quick' ? 'quick' : $<HTMLSelectElement>('zones').value === '2' ? 'wide' : 'full');
const zombiesChosen = () => chosenMode() === 'zombies' || chosenMode() === 'practiceZombies';
const chosenMode = () => $<HTMLSelectElement>('length').value as keyof typeof LENGTHS;

/** Where a new game would start, or null if that isn't possible. */
function startPlace(): Place | null {
  const value = $<HTMLSelectElement>('start-at').value;
  if (value !== 'here') return STARTS[Number(value)];
  if (!myFix) return null;
  const inZone = placesFor(modeChosen()).some((p) => distanceM(p, myFix!) <= ZONE_EDGE_M);
  if (chosenMode() !== 'quick' && !inZone) return null;
  return { name: 'Where you were', lat: myFix.lat, lng: myFix.lng };
}

function startProblem(): string | null {
  const other = [...people].find(([id, p]) => id !== me() && isHere(id) && p.phone.endsWith(PRACTISING) !== practice);
  if (other) {
    return practice
      ? `${nameOf(other[0])} isn't in practice mode, so you're in different places. Send them your invite link, which turns it on.`
      : `${nameOf(other[0])} is in practice mode and you aren't, so you're in different places. Use their invite link, or the debug menu on the join screen.`;
  }
  const place = startPlace();
  if (!place) return myFix ? `A full game has to start in ${modeChosen() === 'wide' ? 'Zone 1 or 2' : 'Zone 1'}. The 10-minute test works anywhere.` : 'Waiting for your location before you can start here.';
  const away = myFix ? distanceM(place, myFix) : 0;
  return away > 500 ? `You're ${(away / 1000).toFixed(1)} km from ${place.name}. Everyone should be there before you start.` : null;
}

function drawLobby() {
  const { runners, chasers, teams, pairs } = lineUp();
  const box = $('players');
  if (!box.childElementCount) {
    for (const [side, title] of [['runner', 'Runner'], ['chaser', 'Chasers']]) {
      box.append(Object.assign(document.createElement('h3'), { textContent: title }), Object.assign(document.createElement('ul'), { className: 'side' }), Object.assign(document.createElement('p'), { className: `waiting ${side}` }));
    }
  }
  const [, runList, runWait, , chaseList, chaseWait] = box.children as unknown as HTMLElement[];
  const all = [...people.keys()];
  drawList(runList, all.filter((id) => people.get(id)!.role === 'runner'), false);
  drawList(chaseList, all.filter((id) => people.get(id)!.role === 'chaser'), pairs);
  const zom = zombiesChosen(), room4 = runners.length + chasers.length < ZOMBIES.mostPlayers;
  const wait = (el: HTMLElement, words: string) => { el.hidden = !words; setText(el, words); };
  wait(runWait, runners.length ? '' : 'Waiting for a runner');
  wait(chaseWait, !chasers.length ? 'Waiting for chasers' : zom ? '' : chasers.length === 1 || chasers.length === 3 ? 'Waiting for another chaser' : '');
  // Only as many as a game has room for.
  const free = practice && !playing();
  show('bots', free && (zom ? room4 : chasers.length < 4 || runners.length === 1));
  show('bot-chaser', free && (zom ? room4 : chasers.length < 4));
  show('bot-runner', free && (zom ? room4 : runners.length === 1));
  setText($('switch').querySelector('span')!, people.get(me())?.role === 'runner' ? 'Switch to chaser' : 'Switch to runner');
  const chosen = (id: string) => $<HTMLSelectElement>(id).selectedOptions[0]?.dataset.short ?? '';
  // Two pairs have to touch the runner, so there is no distance to choose.
  $('distance').parentElement!.hidden = teams.length > 1 || zom;
  $('zones').parentElement!.hidden = chosenMode() === 'quick';
  for (const id of ['length', 'start-at', 'zones', 'distance']) setText($(id).parentElement!.querySelector('strong')!, chosen(id));
  drawHatNow();
  settleHat();
  const busy = playing();
  const uneven = pairs && teams.some((t) => t.length !== 2) ? 'Each pair needs two chasers. Tap Pair A or B to move someone.' : null;
  setText($('advice'), busy ? 'A game is on. You can join the next one.' : startProblem() ?? (zom ? zombieAdvice : teamAdvice)(runners.length, chasers.length) ?? uneven ?? '');
  $<HTMLButtonElement>('start').disabled = busy || !startPlace() || !runners.length || !chasers.length || (zom ? runners.length < 2 || runners.length + chasers.length > ZOMBIES.mostPlayers || !network : runners.length > 2 || chasers.length > 4);
}

/** The last stretch, when the clock counts down instead of up. */
const LAST_MS = 5 * 60_000;
const lastStretch = (g: Game) => Math.min(LAST_MS, g.timeLimitMs / 4);
let warned = '';

/** How much of the head start is left. It hasn't begun while the start screens are up. */
const headLeft = (g: Game, now: number) => Math.min(g.headStartMs, clockStart(g) - now);
/** What the clock says: the head start left, how long the chase has lasted, or how long is left of it. */
function clockNow(g: Game, now: number): { label: string; text: string; last: boolean; gone: number } {
  if (now < clockStart(g)) return { label: 'Head start', text: timeText(headLeft(g, now)), last: false, gone: headLeft(g, now) / Math.max(1, g.headStartMs) };
  const gone = (now - clockStart(g)) / g.timeLimitMs;
  const left = clockEnd(g) - now;
  if (left <= lastStretch(g)) return { label: 'Time left', text: timeText(left), last: true, gone };
  return { label: 'Time played', text: timeText(Math.floor((now - clockStart(g)) / 1000) * 1000), last: false, gone };
}

/** The bar at the top. */
/** True for the moment the dove takes to leave the clock. */
let flying = false;
function drawHud(g: Game, now: number) {
  const { label, text, last, gone } = clockNow(g, now);
  setText($('clock-label'), label);
  setText($('clock'), text);
  $('clock').parentElement!.classList.toggle('last', last);
  $('gone').style.width = `${(Math.min(1, gone) * 100).toFixed(1)}%`;
  show('grace', label === 'Head start' || flying);
  $('grace').classList.toggle('flying', flying);
  show('zbar', !!g.z);
  show('z-left', !!g.z);
  if (!g.z || !amRunner()) show('found', false);
  if (g.z) void getHunts();
  show('pips', !g.z);
  if (g.z) drawZbar(g, now);
  const got = g.flags.length;
  const pips = $('pips');
  if (pips.dataset.got !== String(got)) {
    const before = Number(pips.dataset.got ?? got);
    pips.dataset.got = String(got);
    pips.setAttribute('aria-label', `${got} of ${RULES.flags} flags. Show them`);
    pips.replaceChildren(...Array.from({ length: RULES.flags }, (_, i) => {
      const box = document.createElement('i');
      if (i < got) box.className = i >= before ? 'got new' : 'got';
      box.append(icon('flag', 17));
      return box;
    }));
  }
  if (last && warned !== g.id) {
    warned = g.id;
    // Only as it happens, not when the page is opened later on.
    if (clockEnd(g) - now > lastStretch(g) - 3_000 && lastStretch(g) >= 60_000) {
      const mins = `${duration(lastStretch(g))} left`;
      banner(amRunner() ? `${mins}. Hold out!` : `${mins} to catch the runner.`, 8_000, 'careful', 'clock');
      sounds.play(CHIMES.last, [200, 100, 200]);
    }
  }
}

/** A square with a picture, or a wide one with a couple of words when something is up. */
function travelTile(name: Icon, what: string, limit: Limit | null, whole = false) {
  const el = document.createElement('div');
  el.className = `tile${limit ? ' wide' : ''}${limit?.no ? ' ban' : ''}${whole ? ' whole' : ''}`;
  el.append(icon(name, 34));
  if (!limit) { el.setAttribute('role', 'img'); el.setAttribute('aria-label', `${what} allowed`); return el; }
  const words = document.createElement('div');
  words.append(Object.assign(document.createElement('strong'), { textContent: limit.big }), Object.assign(document.createElement('small'), { textContent: limit.small }));
  el.append(words);
  return el;
}
/** Which transport the chasers can use, from every card working on them. */
function drawTravel() {
  const limits = myCards().filter((w) => w.file.chasers?.travel).map((w) => travelOf(w.file, activeOf(w.held, Date.now())));
  const pick = (kind: 'trains' | 'buses' | 'both'): Limit | null => {
    const all = limits.flatMap((l) => l[kind] ?? []);
    return all.find((l) => l.no) ?? (all.length > 1 ? { big: `${all.length} rules`, small: 'tap the circles' } : all[0] ?? null);
  };
  const [trains, buses, both] = [pick('trains'), pick('buses'), pick('both')];
  const key = JSON.stringify([trains, buses, both]);
  const box = $('travel');
  if (box.dataset.shown === key) return;
  box.dataset.shown = key;
  box.replaceChildren(...(both ? [travelTile('train', 'Travel', both, true)] : []), travelTile(trains?.no ? 'surfaceonly' : 'train', 'Trains', trains), travelTile(buses?.no ? 'nobus' : 'bus', 'Buses', buses));
}

function drawGame(now: number) {
  const g = game!;
  const head = phase() === 'head';
  const runner = amRunner();
  drawHud(g, now);
  setText($('orders'), runner
    ? g.exits ? 'Get to an exit without being caught.'
      : head ? "Get away. The chasers can't see you yet." : touchOnly(g) ? 'Each pair has a compass that points at you. Collect flags, and keep your distance.' : 'The chasers can see you. Collect flags, and keep your distance.'
    : head ? touchOnly(g) ? 'Stay at the start. Your compass comes on when this reaches zero.' : "Stay at the start. You'll see the runner when this reaches zero." : g.exits ? 'Stop the runner reaching an exit.' : touchOnly(g) ? 'Your compass points at the runner. Ask the other pair where theirs points to work out where they are.' : 'Find the runner, and stay with your partner.');
  if (runner && purse(g).coins < 0) {
    setText($('orders'), "You're in debt. No buses, trains, flags or exits until you've earned it back with challenges.");
  }
  drawFlags(g, runner);
  drawGot(g);
  drawPurse(g, runner);
  if (runner) drawChallenge(g, now);
  drawStrip(g, now);

  drawCards(g, now, runner);
  const gut = runner && !head && myCards().some((w) => w.file.runner?.seesMeter);
  show('chase', gut || !runner);
  show('travel', !runner);
  if (!runner) drawTravel();
  if (gut) drawMeter(meter.game === g.id ? meter.value : 0, meterSent.state || 'unknown', g);
  show('needle', !runner && touchOnly(g));
  if (!runner && touchOnly(g)) drawNeedle(head);
  drawChat(g, now);
  drawPop(now);
  // Runners are never told anything about where the chasers are.
  const mates = runner ? g.runners : g.teams.flat();
  drawList($('mates'), mates, false);
  show('runner-state', !runner && !head);
  if (!runner && head) drawMeter(0, 'far', g);
  if (runner || head) return;

  if (g.z) { show('meter', false); setText($('runner-state'), needleWords()); return $('runner-state').classList.add('plain'); }
  const view = seenByMe();
  const seen = shownRunner() ?? (view.sights.length ? g.runners[0] : null);
  const away = !seen ? null : touchOnly(g) ? needleWords() : view.noMap ? 'out of sight' : view.sights.length > 1 ? `${view.sights.length} dots`
    : view.sights[0]?.areaM ? 'somewhere in the circle' : view.sights[0] ? sightText(seen, view.sights[0]).text : 'out of sight';
  const gone = g.runners.every((id) => live.get(id)?.hidden || !isHere(id));
  setText($('runner-state'), seen ? `${nameOf(seen)}: ${away}` : gone ? 'The runner is offline' : "Waiting for the runner's location…");
  const latest = g.runners
    .map((id) => live.get(id)?.meter)
    .filter((m) => m?.game === g.id && now - m.at < 45_000)
    .sort((a, b) => b!.value - a!.value)[0];
  // Their marker already says how far away they are, so this only shows when there's more to say.
  const plain = !!seen && !view.noMap && view.sights.length === 1 && !!onlyOne(view.sights) && !sightText(seen, view.sights[0]).old;
  // Their compass says it all.
  $('runner-state').classList.toggle('plain', plain || touchOnly(g));
  // Close enough to fill it, but alone.
  const real = plain && !view.noMeter && myFix ? view.sights[0] : null;
  const team = g.teams.find((t) => t.includes(me())) ?? [];
  const behind = real && distanceM(real, myFix!) <= g.captureM
    ? team.map((id) => ({ id, fix: id === me() ? null : lastFix(id) })).filter((p) => p.fix && distanceM(p.fix, real) > g.captureM)[0] : undefined;
  drawMeter(latest?.value ?? 0, latest?.state ?? 'unknown', g, view.noMeter, behind && { name: nameOf(behind.id), away: shortDistance(distanceM(behind.fix!, myFix!)) });
}
const onlyOne = (sights: Sight[]) => sights.length === 1 && !sights[0].areaM;

/** The capture meter: a small square until there's something to say. */
function drawMeter(value: number, state: Closeness, g: Game, hidden = false, behind?: { name: string; away: string }) {
  show('meter', !touchOnly(g));
  if (touchOnly(g)) return;
  const share = hidden ? 0 : Math.round((value / g.captureFillMs) * 100);
  const bar = $('meter');
  if (!bar.querySelector('.icon')) bar.querySelector('b')!.append(icon('capture', 34));
  (bar.firstElementChild as HTMLElement).style.width = `${share}%`;
  bar.setAttribute('aria-valuenow', String(share));
  bar.classList.toggle('paused', state === 'unknown');
  bar.classList.toggle('wide', hidden || share > 0 || state === 'near' || !!behind);
  setText($('meter-state'), hidden ? 'Hidden, still works'
    : state === 'near' ? (share >= 70 && !amRunner() ? 'Stay close!' : 'Capture')
    : behind ? `Wait for ${behind.name}, ${behind.away} away`
    : state === 'unknown' ? (share ? 'Paused: weak GPS' : 'Meter paused: a location is uncertain')
    : share ? (amRunner() ? 'Capture' : `Get within ${g.captureM} m`)
    : `Everyone must be within ${g.captureM} m`);
  setText($('meter-share'), hidden || (behind && !share) ? '' : `${share}%`);
}

function drawSpotList(list: HTMLElement, rows: { kind: 'flag' | 'exit'; name: string; state: string; done: boolean }[]) {
  while (list.children.length > rows.length) list.lastElementChild!.remove();
  rows.forEach((r, i) => {
    let li = list.children[i];
    if (!li) {
      li = document.createElement('li');
      li.append(document.createElement('b'), ...['who', 'state'].map((c) => Object.assign(document.createElement('span'), { className: c })));
      list.append(li);
    }
    const look = `${r.kind}${r.done ? ' done' : ''}`;
    if (li.className !== look) { li.className = look; li.children[0].replaceChildren(icon(r.done ? 'tick' : r.kind, 24)); }
    setText(li.children[1], r.name);
    setText(li.children[2], r.state);
  });
}

const awayFrom = (p: Place) => {
  if (!myFix) return '';
  const d = distanceM(p, myFix);
  return d < 1000 ? `${Math.round(d / 10) * 10} m away` : `${(d / 1000).toFixed(1)} km away`;
};

/** Whether the box with the flags, their photos or the exits is open. */
let flagsOpen = false;
function drawFlags(g: Game, runner: boolean) {
  if (g.z) return drawPlayers(g);
  const flags = runner ? flagsNow() : null;
  if (!playing()) flagsOpen = false;
  show('flags', flagsOpen);
  setText($('flags-title'), g.exits ? 'Exits' : `Flags: ${g.flags.length} of ${RULES.flags}`);
  drawSpotList($('spots'), g.exits
    ? g.exits.map((e) => ({ kind: 'exit' as const, name: e.name, state: awayFrom(e), done: false }))
    : (flags ?? []).map((f, i) => {
        const done = g.flags.includes(i);
        return { kind: 'flag' as const, name: f.name, state: done ? 'Collected' : awayFrom(f), done };
      }));
  const here = runner ? flagHere() : null;
  show('collect', here !== null);

  const photos = photosOf(g);
  const box = $('photos');
  if (box.dataset.shown === `${g.id}${photos.length}`) return;
  box.dataset.shown = `${g.id}${photos.length}`;
  box.replaceChildren(...photos.map(({ n, jpeg, at }) => {
    const button = document.createElement('button');
    button.type = 'button';
    const img = document.createElement('img');
    img.src = `data:image/jpeg;base64,${jpeg}`;
    img.alt = `Photo of flag ${n}`;
    button.append(img, Object.assign(document.createElement('strong'), { textContent: `Flag ${n}, at ${timeText(Math.max(0, at))}` }));
    button.addEventListener('click', () => {
      $('viewer').querySelector('img')!.src = img.src;
      $('viewer').hidden = false;
    });
    return button;
  }));
}

const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const plainName = (id: string) => (id === me() ? session!.name : nameOf(id));
let overShown = '';
function drawOver(now: number) {
  const g = game!;
  keeper.draw(everyone(whole!).filter((id) => people.has(id)));
  const end = endOf(g, now)!;
  if (g.z) return drawZombiesOver(g, end);
  if (overShown === `${g.id}${people.size}${g.money.length}`) return;
  overShown = `${g.id}${people.size}${g.money.length}`;
  const runner = list(g.runners.map(plainName)), chasers = list(g.teams.flat().map(plainName));
  const clock = (ms: number) => timeText(Math.floor(ms / 1000) * 1000);
  const title: Record<Ending, string> = { touch: 'Caught!', meter: 'Caught!', escaped: 'Escaped!', survived: "Time's up", cancelled: 'Game cancelled', last: '' };
  const detail: Record<Ending, string> = {
    touch: `Touched by ${g.teams.flat().length > 1 ? 'one of ' : ''}${chasers}.`,
    meter: 'The capture meter filled up.',
    escaped: `${runner} got away with ${clock(clockEnd(g) - end.at)} to spare.`,
    survived: `${runner} survived the whole game.`,
    cancelled: 'Everyone agreed to stop.', last: '',
  };
  const all = clock(g.timeLimitMs);
  const debt = purse(g).overspent;
  const how = (end.how === 'escaped' ? `${all} for the whole game, plus the ${clock(clockEnd(g) - end.at)} left on the clock` : end.how === 'survived' ? `${all}, the whole game` : `How long ${runner} lasted`)
    + (debt ? `, minus ${clock(debtPenaltyMs(g))} for overspending by ${debt.toLocaleString('en-GB')} coins` : '');
  $('over-top').className = `over-top ${end.how === 'cancelled' ? '' : amRunner() ? 'runner' : 'chaser'}`;
  setText($('over-who'), amRunner() ? `${runner}, the runner${g.runners.length > 1 ? 's' : ''}` : `${chasers}, the chaser${g.teams.flat().length > 1 ? 's' : ''}`);
  setText($('result'), title[end.how]);
  setText($('result-detail'), detail[end.how]);
  show('score', end.how !== 'cancelled');
  setText($('score-time'), clock(scoreOf(g, now)));
  setText($('score-how'), how);
  $('recap').replaceChildren(...recap(g, now).map((s) => {
    const li = document.createElement('li');
    li.append(Object.assign(document.createElement('strong'), { textContent: s.at < 0 ? 'Head start' : clock(s.at) }), drawing(s.icon, 24), Object.assign(document.createElement('span'), { textContent: s.words }));
    return li;
  }));
}

function drawCancel() {
  const on = playing() && (amRunner() || amChaser());
  show('cancel', on);
  if (!on) return;
  const votes = game!.cancelVotes;
  const button = $<HTMLButtonElement>('cancel');
  const voted = votes.includes(me());
  button.disabled = voted;
  if (armed !== button) {
    setText(button.querySelector('strong')!, voted ? 'Waiting for the others' : votes.length ? 'Agree to cancel' : 'Cancel the game');
    setText(button.querySelector('small')!, votes.length ? `${votes.length} of ${everyone(game!).length} have agreed` : '');
  }
}

/** Sounds and screens for the moments when the game changes. */
function onPhaseChange(from: Phase | null, to: Phase) {
  if (from === null || !(amRunner() || amChaser())) return;
  if (to === 'head') {
    sounds.play(CHIMES.start, [300]);
  } else if (to === 'run') {
    if (moves()) { flying = true; setTimeout(() => { flying = false; render(); }, 1_000); }
    shareFix(true);
    sounds.play(CHIMES.on, [200, 100, 200, 100, 400]);
    banner(amRunner() ? (game!.zombies ? 'The chasers have set off' : touchOnly(game!) ? "The chasers' compasses are on" : 'The chasers can see you now') : 'The chase is on!', 6_000, 'good', 'capture');
  } else if (to === 'over') {
    gotFlag = 0;
    hush();
    overShown = '';
    closePages();
    for (const id of ['cover', 'viewer']) $(id).hidden = true;
    $('camera').querySelector<HTMLButtonElement>('[data-back]')!.click();
    sounds.play(['touch', 'meter'].includes(endOf(game!, Date.now())?.how ?? '') ? CHIMES.caught : CHIMES.away, [500, 150, 500, 150, 800]);
    shareFix(true);
  }
}

/** The whole-screen notice as a game begins. The runner's goes when the head start begins, and the chasers' when it ends. */
let splashUp = false;
function drawSplash(now: number) {
  const g = game, runner = amRunner();
  const intro = !!g && now < headStart(g);
  const on = !!g && phase() === 'head' && (runner ? intro : amChaser());
  if (splashUp !== on) {
    splashUp = on;
    const el = $('splash');
    el.classList.toggle('leaving', !on && !el.hidden && moves());
    if (el.classList.contains('leaving')) setTimeout(() => { if (!splashUp) el.hidden = true; el.classList.remove('leaving'); }, 480);
    else el.hidden = !on;
    if (!on && runner && phase() === 'head') {
      sounds.play(CHIMES.start, [300]);
      setTimeout(showEveryone, 200);
    }
  }
  if (!on) return;
  // Chasers can still reach the menu.
  $('splash').hidden = $('game').classList.contains('menu-open');
  const wait = duration(g.headStartMs).replace(' min 0 s', ' minutes').replace(/^1 minutes/, '1 minute').replace(/ s$/, ' seconds');
  const partners = (g.teams.find((t) => t.includes(me())) ?? []).filter((id) => id !== me()).map(nameOf);
  const them = list(g.runners.map(nameOf));
  $('splash').classList.toggle('runner', runner);
  $('splash').classList.toggle('chaser', !runner);
  if (!$('splash-icon').childElementCount) $('splash-icon').append(icon('dove', 110));
  setText($('splash-who'), runner ? "You're the runner" : `You're chasing ${them}`);
  setText($('splash-title'), runner ? 'Get away' : 'Wait here');
  setText($('splash-words'), runner ? `You get a head start of ${wait}, when the chasers can't see you. Walk, never run.` : `${touchOnly(g) ? `When the head start ends, you'll get a compass that points at ${them}. Work with the other pair to find them.` : `You'll see where ${them} is when the head start ends.`}${partners.length ? ` Stay with ${list(partners)}.` : ''}${touchOnly(g) ? ' You have to touch them to catch them.' : ''}`);
  if (g.zombies) {
    setText($('splash-who'), runner ? "You're a runner" : "You're a chaser");
    setText($('splash-words'), runner ? `You're on your own. If you're caught, you join the chasers, and the last one caught wins. You get ${wait} to get away. Walk, never run.` : `Everyone you catch joins you. Sweeps show you where the runners are, and your compass reaches further when you stay together. Touch someone to catch them.`);
  }
  setText($('splash-label'), intro ? 'Starts in' : 'Head start');
  setText($('splash-clock'), timeText((intro ? headStart(g) : clockStart(g)) - now));
  show('splash-acts', !runner);
}
$('splash-lock').addEventListener('click', () => $('pocket').click());
$('splash-menu').addEventListener('click', () => { $('splash').hidden = true; openMenu(true); });

/** Dark from sunset to sunrise, wherever the phone is. Development only: ?sky=day or ?sky=night fixes it. */
const sky = import.meta.env.DEV ? params.get('sky') : null;
let skyChecked = 0;
function drawSky(now: number) {
  if (now - skyChecked < 30_000) return;
  skyChecked = now;
  const dark = sky ? sky === 'night' : isNight(myFix ?? { lat: APP.mapCentre[0], lng: APP.mapCentre[1] }, now);
  document.documentElement.classList.toggle('night', dark);
  setNight(dark);
}

let hadPad = false;
let queued = false;
function render() {
  if (queued) return;
  queued = true;
  setTimeout(() => { queued = false; draw(); }, 50);
}

function draw() {
  if (!session) return;
  pickNetwork();
  const now = Date.now();
  const at = phase();
  if (room && at !== lastPhase) {
    const before = lastPhase;
    lastPhase = at;
    onPhaseChange(before, at);
  }
  const inGame = amRunner() || amChaser();
  const over = at === 'over' && inGame && store.get('seen') !== game!.id;
  const on = playing() && inGame;
  const page = $('game');
  page.classList.toggle('playing', on);
  page.classList.toggle('runner', on ? amRunner() : people.get(me())?.role === 'runner');
  if (!on) openMenu(false);
  page.classList.toggle('ended', over);
  page.classList.toggle('practising', practice);
  for (const id of ['hud', 'dock', 'menu-top', 'working']) show(id, on);
  show('menu-list', !over);
  if (!on || !amChaser()) { show('chat', false); if (!$('chat-page').hidden) closePages(); }
  if (!on) { show('flags', false); show('got', false); show('spending', false); }
  drawSplash(now);
  drawStanding(now);
  show('blocked', problem === BLOCKED && !on);
  show('edges', on);
  show('cards', on && amRunner());
  if (!on || !amChaser()) show('runner-state', false);
  if (!on) { show('pop', false); about = null; cardPanel.open = null; board.clear(); }
  show('bots-still', on && practice && !!bots?.count);
  const skip = on && practice && game!.z && game!.zombies!.pace < 1 ? skipTo(game!, now) : null;
  show('skip', on && practice && !!game!.z && phase() === 'run' && !!zoneNext(game!, now));
  $<HTMLButtonElement>('skip').disabled = !skip;
  if (skip) setText($('skip'), `Skip to zone ${skip.n + 1}`);
  for (const id of ['gift', 'give', 'ask-kind']) show(id, on && practice && amRunner());
  show('view-over', over);
  show('view-lobby', !on && !over);
  if (on) drawGame(now);
  else if (over) drawOver(now);
  else drawLobby();
  if (!on || !amRunner()) {
    stopPlacing();
    if (challenges.busy) { challenges.clear(); store.set('challenge', null); }
    const dark = on && amChaser() ? seenByMe().noMap : '';
    show('map-cover', !!dark);
    if (dark) drawDark(seenByMe());
  }
  $('game').classList.toggle('covered', !$('map-cover').hidden);
  // After the map has been covered or uncovered, so the buttons come and go with it.
  show('walk-pad', on && practice && !$('map-cover').hidden && !$('map-cover').querySelector('.blank-map'));
  // Opened once, as the map goes, so it can still be closed. Folded away again when the map comes back.
  const needsPad = !$('walk-pad').hidden && !$('map-cover').querySelector('.compass');
  if (needsPad !== hadPad) $<HTMLDetailsElement>('practice-bar').open = needsPad;
  hadPad = needsPad;
  drawCancel();
  drawMap();
  // The runner's first location is what chasers have been waiting for.
  if (at === 'run' && !game!.z && amChaser() && framed !== game!.id && shownRunner()) {
    framed = game!.id;
    showEveryone();
  }

  const relays = room?.relays() ?? [];
  const open = relays.filter((r) => r.state === 'open').length;
  setText($('health').querySelector('small')!, [me() ? placeState(me()).text : '', open ? 'connected' : 'not connected', awake.on ? '' : 'screen may lock'].filter(Boolean).join(', '));
  setText($('report'), reportText(
    stats,
    { phone: phoneLabel(), awake: awake.on, heading, relays, unsent: room?.unsent ?? 0 },
    now,
  ));
  const secretTime = on && amRunner() && challenges.hidden().has('clock');
  $('cover-clock').hidden = secretTime;
  setText($('cover-clock'), on ? clockNow(game!, now).text : '');
  setText($('cover-note'), secretTime || !on ? '' : clockNow(game!, now).label);
}

// ---------- Compasses, for two pairs of chasers ----------

/** Within this, the compass changes: it could be about to end. */
const NEARBY_M = 500, ZOMBIES_NEAR_M = 150;
let nearby = false;
/** Which ways this chaser's compass points. More than one means a card has added false ones. */
function bearings(): { ways: number[]; old: string; near: boolean; /** How far, when they're allowed to know. */ far: number | null } | null {
  if (!game || !touchOnly(game) || !amChaser() || phase() !== 'run' || !myFix || problem) return null;
  const v = seenByMe(), id = shownRunner();
  if (v.noCompass || !id || !v.sights.length) return null;
  const age = sightText(id, v.sights[0]);
  // A little further to leave than to arrive, so it doesn't flicker at the edge.
  nearby = v.sights.length === 1 && !v.sights[0].areaM && !age.old && distanceM(v.sights[0], myFix) <= (endgame() ? ZOMBIES.endgameNearM : game.z ? ZOMBIES_NEAR_M : NEARBY_M) * (nearby ? 1.1 : 1);
  return {
    ways: v.sights.map((s) => Math.round(bearingDeg(myFix!, s))),
    old: age.old ? age.ago : '', near: nearby, far: endgame() && !v.sights[0].areaM ? distanceM(v.sights[0], myFix) : null,
  };
}
function needleWords() {
  const b = bearings();
  if (!b) return seenByMe().noCompass ? 'no compass' : 'out of sight';
  return (b.near ? 'nearby, ' : b.far !== null ? `${shortDistance(b.far)} away, ` : '') + b.ways.map(compassPoint).join(' or ') + (b.old ? `, ${b.old}` : '');
}
/** The compass itself, at the bottom of the screen. */
function drawNeedle(head: boolean) {
  const box = $('needle');
  const b = head ? null : bearings();
  const off = head ? '' : seenByMe().noCompass;
  const key = b ? `on${b.ways.length}` : `off${off}`;
  if (box.dataset.shown !== key) {
    box.dataset.shown = key;
    const words = document.createElement('div');
    words.append(document.createElement('strong'), document.createElement('small'));
    box.replaceChildren(...(b ? b.ways.map((way) => dial(way, 56)) : [drawing(off ? CARDS.get('cut-off')?.file.icon ?? ICONS.compass : ICONS.compass, 38)]), words);
  }
  box.classList.toggle('ban', !!off);
  box.classList.toggle('near', !!b?.near);
  const [big, small] = box.lastElementChild!.children;
  // In Zombies nobody is told which runner it is.
  const name = game!.z ? 'a runner' : nameOf(game!.runners[0]);
  if (game!.z && !b && !off) return void needleQuiet(big, small, head);
  setText(big, b ? (b.near ? 'Nearby' : b.far !== null ? shortDistance(b.far) : b.ways.length > 1 ? `${b.ways.length} ways` : capital(compassPoint(b.ways[0]))) : off ? 'No compass' : 'Compass');
  setText(small, b ? (b.old ? `where ${name} was ${b.old}` : b.near ? `${capital(name)} is ${compassPoint(b.ways[0])}` : b.ways.length > 1 ? 'only one is real' : b.far !== null ? `${compassPoint(b.ways[0])}, to the nearest runner` : `to ${name}`)
    : off ? (myCards().some((w) => w.file.chasers?.silent) || game!.z ? 'for now' : 'ask the other pair') : head ? 'after the head start' : !myFix || problem ? 'waiting for GPS' : `waiting for ${name}`);
  turnNeedle();
}
/** Turns it as the phone turns. */
function turnNeedle() {
  const dials = $('needle').querySelectorAll('svg');
  if ($('needle').hidden || !dials.length) return;
  const b = bearings();
  dials.forEach((d, i) => {
    d.querySelector('.dial-north')?.setAttribute('transform', `rotate(${-Math.round(heading ?? 0)} 50 50)`);
    if (b?.ways[i] !== undefined) d.querySelector('.dial-needle')?.setAttribute('transform', `rotate(${Math.round(b.ways[i] - (heading ?? 0))} 50 50)`);
  });
}

/** An arrowhead beside this chaser's own dot. Nobody else sees it. */
let arrow: { marker: L.Marker; look: string } | null = null;
function drawArrow() {
  const b = bearings();
  if (!b || !map) { arrow?.marker.remove(); arrow = null; return; }
  const look = `${b.ways.length}|${b.near}|${!!b.old}`;
  if (arrow?.look !== look) {
    arrow?.marker.remove();
    const head = b.near
      ? '<path class="tip" d="M80 27l9 13-9-4-9 4z"/><path d="M80 39l10 15-10-4.500-10 4.500z"/>'
      : '<path d="M80 43l7 11-7-3-7 3z"/>';
    const el = drawing(b.ways.map(() => `<g>${head}</g>`).join(''), 160, '0 0 160 160');
    el.setAttribute('class', `to-runner${b.near ? ' near' : ''}${b.old ? ' old' : ''}`);
    arrow = { look, marker: L.marker(myFix!, { interactive: false, keyboard: false, zIndexOffset: 350, icon: L.divIcon({ html: el as unknown as HTMLElement, className: '', iconSize: [160, 160], iconAnchor: [80, 80] }) }).addTo(map) };
  }
  arrow.marker.setLatLng(myFix!);
  const flip = $('map').classList.contains('turned') ? 180 : 0;
  arrow.marker.getElement()?.querySelectorAll('g').forEach((g, i) => g.setAttribute('transform', `rotate(${b.ways[i] + flip} 80 80)`));
}

// ---------- Messages between chasers ----------

const chatOn = () => !!game && playing() && amChaser() && (game.teams.length > 1 || !!game.z);
/** Opened messages, so each is only unlocked once. */
const openedChats = new Map<string, Chat | null>();
/** Everything said, and separately, waypoints being locked or let go. */
const saidNow = () => heardAll().filter((m) => !m.keep);
function heardAll(): Said[] {
  if (!room || !game) return [];
  return room.messages.flatMap((m): Said[] => {
    if (m.body.type !== 'chat' || m.body.game !== game!.id) return [];
    if (!openedChats.has(m.id)) openedChats.set(m.id, parseChat(room!.openSealed(m.from, m.body)));
    const chat = openedChats.get(m.id);
    return chat && game!.teams.some((t) => t.includes(m.from)) ? [{ ...chat, id: m.id, from: m.from, at: m.at }] : [];
  });
}
/** Seals a message for the chasers who may read it. During Radio silence that's only their own pair. */
function say(chat: Chat, bot?: { id: string; secret: number[] }) {
  if (!room || !game || !playing()) return;
  const from = bot?.id ?? me();
  const own = game.teams.find((t) => t.includes(from));
  if (!own) return;
  const quiet = working(game.cards, Date.now()).some((w) => w.file.chasers?.silent);
  if (quiet && bot) return;
  void room.send({ type: 'chat', game: game.id, ...room.sealFor(quiet ? own : game.teams.flat(), chat, bot?.secret) }, bot?.secret);
}
const chatOpen = () => !$('chat-page').hidden;
function openChat() { hush(); openPage('chat-page'); chatPage.bottom(); }
function heardChat(m: Message) {
  // Bots can't read, so they answer any message that reached them. Their phone may be the runner's.
  if (m.body.type === 'chat' && playing() && !isBot(m.from) && m.body.to.some((id) => bots?.has(id))) setTimeout(() => bots?.answer(m.from, botView(), (b, c) => say(c, b)), 2_500);
  if (m.from === me() || !chatOn()) return;
  const said = saidNow().find((s) => s.id === m.id);
  if (!said || Date.now() - m.at > 60_000) return;
  sounds.play(CHIMES.alert, [120]);
  if (chatOpen()) return;
  banner(`${nameOf(m.from)}: ${inShort(said)}`, 6_000, 'news', 'chat');
  $('banner').classList.add('chatty');
}
const chatPage = new ChatPage($('chat-body'), {
  said: saidNow,
  send: (chat) => { say(chat); render(); },
  mine: (id) => id === me(),
  nameOf,
  when: (at) => (game && at >= clockStart(game) ? timeText(Math.floor((at - clockStart(game)) / 1000) * 1000) : 'Head start'),
  waypoint: startPicking,
  photo: () => void sendPhoto(),
  look(jpeg) {
    $('viewer').querySelector('img')!.src = `data:image/jpeg;base64,${jpeg}`;
    $('viewer').hidden = false;
  },
  show(m) {
    closePages();
    map?.setView(m.place!, 16);
    aboutWaypoint(m);
  },
});
function drawChat(g: Game, now: number) {
  const on = chatOn();
  show('chat', on);
  if (!on) return;
  const all = saidNow();
  const read = store.get<{ game: string; count: number }>('chat-read');
  if (chatOpen() && (read?.game !== g.id || read.count !== all.length)) store.set('chat-read', { game: g.id, count: all.length });
  const fresh = chatOpen() ? 0 : all.slice(read?.game === g.id ? read.count : 0).filter((m) => m.from !== me()).length;
  const badge = $('chat-new');
  badge.hidden = !fresh;
  setText(badge, fresh > 9 ? '9+' : String(fresh));
  $('chat').setAttribute('aria-label', fresh ? `Messages, ${fresh} new` : 'Messages');
  const hush = working(g.cards, now).find((w) => w.file.chasers?.silent);
  chatPage.update(hush ? `${hush.file.title}: only your partner gets these${hush.until ? ` for ${shortTime(hush.until - now)}` : ''}.` : '');
}

async function sendPhoto() {
  let jpeg: string | null;
  try {
    jpeg = practice ? pretendPhoto('Practice photo') : await takePhoto($('camera'), 'The other chasers', 'Photo for', CHAT.maxJpeg);
  } catch (e) {
    console.error(e);
    return banner("That photo didn't work. Try again.");
  }
  if (jpeg) say({ text: '', jpeg });
  render();
}

/** True while choosing where a waypoint goes. */
let picking = false;
function startPicking() {
  if (!$('map-cover').hidden) return banner('You need your map for that', 4_000, 'careful', 'map');
  closePages();
  closePop();
  picking = true;
  $('map').classList.add('choosing');
  setText($('placing-text'), 'Tap a spot to send');
  show('placing', true);
}
function stopPicking(back = false) {
  picking = false;
  $('map').classList.remove('choosing');
  map?.closePopup();
  show('placing', false);
  if (back) openChat();
}
function pickSpot(at: LatLng) {
  const near = world().streets.length ? streetName(at) : 'here';
  const box = document.createElement('div');
  box.className = 'ask-place';
  const send = (words: string, cls: string, locked: boolean) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: cls, textContent: words });
    b.addEventListener('click', () => void go(locked));
    return b;
  };
  let sent = false;
  const go = async (locked: boolean) => {
    if (sent) return;
    sent = true;
    const place = { name: near.slice(0, 60), lat: at.lat, lng: at.lng };
    const jpeg = await spotPicture(place);
    stopPicking(true);
    say({ text: '', place, ...(jpeg && jpeg.length <= CHAT.maxJpeg ? { jpeg } : {}), ...(locked ? { locked } : {}) });
  };
  box.append(Object.assign(document.createElement('strong'), { textContent: `Near ${near}` }), send('Send it', 'main', false), send('Send and lock', '', true));
  L.popup({ closeButton: false, autoPanPaddingTopLeft: [12, 90], autoPanPaddingBottomRight: [72, 60] }).setLatLng(at).setContent(box).openOn(map!);
}
/** The map around a spot with a pin in it, or a sketch of the stations nearby if the real one can't be copied. */
async function spotPicture(at: Place): Promise<string | null> {
  const [w, h] = [260, 150];
  const pin = (ctx: CanvasRenderingContext2D) => {
    ctx.beginPath();
    ctx.arc(w / 2, h / 2 - 22, 13, Math.PI * 0.85, Math.PI * 2.15);
    ctx.lineTo(w / 2, h / 2);
    ctx.closePath();
    Object.assign(ctx, { fillStyle: '#1b3fa0', strokeStyle: '#fff', lineWidth: 4, lineJoin: 'round' });
    ctx.stroke(); ctx.fill();
    ctx.beginPath(); ctx.arc(w / 2, h / 2 - 22, 5, 0, 7); ctx.fillStyle = '#fff'; ctx.fill();
  };
  const real = await snapMap(map!, at, w, h, pin);
  if (real) return real;
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#e4e8ec';
  ctx.fillRect(0, 0, w, h);
  ctx.font = '800 12px Overpass, sans-serif';
  ctx.textAlign = 'center';
  for (const s of world().stations) {
    const far = distanceM(at, s) / 8, way = (bearingDeg(at, s) * Math.PI) / 180;
    const x = w / 2 + far * Math.sin(way), y = h / 2 - far * Math.cos(way);
    if (x < 10 || x > w - 10 || y < 10 || y > h - 20) continue;
    ctx.fillStyle = '#10162b';
    ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
    ctx.fillText(s.name, x, y + 18);
  }
  pin(ctx);
  return canvas.toDataURL('image/jpeg', 0.7).split(',')[1] ?? null;
}
/** Whether a waypoint is locked, and how much of its time is left, from 1 to 0. */
function waypointState(m: Said, now: number): { locked: boolean; left: number } {
  const last = heardAll().filter((k) => k.keep?.id === m.id).at(-1);
  const locked = last ? last.keep!.on : !!m.locked;
  return { locked, left: locked ? 1 : Math.max(0, 1 - (now - (last?.at ?? m.at)) / CHAT.waypointMs) };
}
const waypointPins = new Map<string, { pin: L.Marker; locked: boolean }>();
function drawWaypoints() {
  const now = Date.now();
  const wanted = new Map((chatOn() ? saidNow() : []).filter((m) => m.place).map((m) => [m.id, { m, ...waypointState(m, now) }] as const).filter(([, w]) => w.left > 0));
  for (const [id, had] of waypointPins) if (wanted.get(id)?.locked !== had.locked) { had.pin.remove(); waypointPins.delete(id); }
  for (const [id, { m, locked, left }] of wanted) {
    let had = waypointPins.get(id);
    if (!had) {
      const el = Object.assign(document.createElement('div'), { className: `pin waypoint${locked ? ' locked' : ''}` });
      const label = document.createElement('span');
      if (locked) label.append(icon('lock', 14));
      label.append(nameOf(m.from));
      el.append(icon('pin', 38), label);
      had = { locked, pin: L.marker(m.place!, { keyboard: false, zIndexOffset: 200, icon: L.divIcon({ html: el, className: '', iconSize: [120, 60], iconAnchor: [60, 35] }) }).on('click', () => aboutWaypoint(m)).addTo(map!) };
      waypointPins.set(id, had);
    }
    // Still easy to see until it goes.
    had.pin.setOpacity(0.3 + 0.7 * left);
  }
}
/** Tapping a waypoint says where it is, and can lock it or let it fade. */
function aboutWaypoint(m: Said) {
  const { locked, left } = waypointState(m, Date.now());
  const box = Object.assign(document.createElement('div'), { className: 'ask-place' });
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'main', textContent: locked ? 'Let it fade' : left ? 'Lock it' : 'Put it back' });
  b.addEventListener('click', () => { say({ text: '', keep: { id: m.id, on: !locked } }); map?.closePopup(); render(); });
  const note = locked ? 'Locked' : left ? `Gone in ${shortTime(left * CHAT.waypointMs)}` : 'It has faded away';
  box.append(Object.assign(document.createElement('strong'), { textContent: `Near ${m.place!.name}` }), Object.assign(document.createElement('span'), { textContent: note }), b);
  L.popup({ closeButton: false, offset: [0, left ? -26 : 0], autoPanPaddingTopLeft: [12, 90], autoPanPaddingBottomRight: [72, 60] }).setLatLng(m.place!).setContent(box).openOn(map!);
}
$('chat').addEventListener('click', openChat);

// ---------- Zombies ----------

let duties: Duties | null = null;
let sensed = false;
/** Whether a place is inside the zone, and with `soon`, inside the next one too once that's been shown. */
function insideNow(p: LatLng, soon = false): boolean {
  if (!network) return true;
  const z = playing() && game!.zombies ? zoneNow(game!, Date.now()) : null;
  const next = soon && playing() && game!.zombies ? zoneNext(game!, Date.now())?.zone : null;
  return (z ? inZone(z, p) && (!z.first || network.insideZone(p)) : network.insideZone(p)) && (!next || inZone(next, p));
}
const spotted = (ids: readonly string[]): Spotted[] => ids.flatMap((id) => { const f = lastFix(id); return f && f.at >= game!.startedAt ? [{ id, lat: f.lat, lng: f.lng }] : []; });
const allChasers = () => (game && whole ? spotted(whole.teams.flat()) : []);
/** The chasers standing with one of them. */
const groupWith = (id: string) => (groupsOf(allChasers()).find((g) => g.some((p) => p.id === id)) ?? [{ id }]).map((p) => p.id);
/** The group a runner's curses hit. */
function nearestGroup(): string[] {
  if (!myFix) return [];
  const far = (g: Spotted[]) => Math.min(...g.map((p) => distanceM(p, myFix!)));
  return groupsOf(allChasers()).sort((a, b) => far(a) - far(b))[0]?.map((p) => p.id) ?? [];
}
const huntedNow = () => !!game?.z && !endgame() && amRunner() && !!myFix && isHunted(myFix, allChasers());

/** Which runner this chaser's compass has hold of. */
let held: { game: string; id: string | null } = { game: '', id: null };
function compassGroup(): Spotted[] {
  const ids = groupWith(me());
  return myCards().some((w) => w.file.chasers?.alone) ? spotted([me()]) : spotted(ids);
}
function target(): string | null {
  if (!game?.z || phase() !== 'run' || !myFix) return null;
  if (held.game !== game.id) held = { game: game.id, id: null };
  // In the endgame it reaches anywhere, and changes to whoever is nearest.
  if (endgame()) return pickTarget([myFix], spotted(game.z.alive), null, Infinity);
  const group = compassGroup();
  held.id = pickTarget(group, spotted(game.z.alive), held.id, rangeOf(group.length));
  return held.id;
}
/** The way back in, for anyone outside the zone. */
function outsideWay(): { kind: string; at: LatLng; name: string }[] {
  const z = game?.z && myFix ? zoneNow(game, Date.now()) : null;
  return z && !inZone(z, myFix!) ? [{ kind: 'zone', at: z, name: '' }] : [];
}
/** What the compass says when it has nobody. */
function needleQuiet(big: Element, small: Element, head: boolean) {
  if (head) { setText(big, 'Compass'); return setText(small, 'after the head start'); }
  const n = compassGroup().length;
  setText(big, 'Nobody near');
  setText(small, `${n > 1 ? `${n} together reach` : 'alone you reach'} ${rangeOf(n)} m`);
}
/** Whoever has the hot potato can see every other runner. */
const holding = () => (amRunner() ? game?.z?.events.find((x) => !x.over && x.holder === me()) : undefined);

const EVENTS: Record<ZEvent['kind'], { title: string; icon: string; words: (e: ZEvent) => string }> = {
  rendezvous: {
    title: 'Rendezvous', icon: '<circle cx="12" cy="11" r="5"/><circle cx="28" cy="11" r="5"/><path d="M6 34l8-14M34 34l-8-14M15 34h10"/>',
    words: (e) => `Meet ${list(e.who.filter((id) => id !== me()).map(nameOf))} at ${e.place!.name}. You both get ${ZOMBIES.rendezvous.coins} coins if you're there together. Skip it if it's too risky.`,
  },
  race: {
    title: 'Race', icon: '<path d="M9 36V5M9 6h22v16H9"/><path d="M16 6v16M24 6v16M9 14h22"/>',
    words: (e) => `You against ${list(e.who.filter((id) => id !== me()).map(nameOf))}. First to ${e.place!.name} gets ${ZOMBIES.race.coins} coins. Walk, never run.`,
  },
  potato: {
    title: 'Hot potato', icon: '<path d="M8 24c0-8 6-9 12-10s13 0 13 8-6 13-13 13S8 32 8 24z"/><path d="M14 9c-2-3 2-4 0-7M22 8c-2-3 2-4 0-7M15 24h.1M22 28h.1" stroke-width="4"/>',
    words: (e) => (e.holder === me() ? `You have it! Get within ${ZOMBIES.potato.passM} m of another runner to pass it on. You can see where they all are. You show up gold in sweeps, and lose ${ZOMBIES.potato.coins} coins if you still have it at the end.`
      : `${nameOf(e.holder!)} has it. Stay more than ${ZOMBIES.potato.passM} m away from the other runners, or you could be given it. Whoever has it at the end loses ${ZOMBIES.potato.coins} coins.`),
  },
  showdown: {
    title: 'Showdown', icon: '<circle cx="20" cy="20" r="15"/><circle cx="20" cy="20" r="7"/><circle cx="20" cy="20" r="1.500" fill="currentColor"/>',
    words: (e) => {
      const { name, hint } = THINGS[e.thing!] ?? { name: 'one' };
      const time = duration(paced(game!, ZOMBIES.showdown.revealMs)).replace(/ 0 s$/, '');
      return e.reached.includes(me()) ? 'You found one, so you’re safe.' : `Find ${name} inside the zone, any one you like, and stand next to it. Then tap the button. Whoever is last is shown to the chasers for ${time}.${hint ? ` ${hint}` : ''}`;
    },
  },
};
function eventRows(g: Game, now: number): AtWork[] {
  return g.z!.events.filter((e) => !e.over && e.who.includes(me())).map((e) => ({
    key: `event${e.n}`, title: EVENTS[e.kind].title, deck: 'event', icon: EVENTS[e.kind].icon, leftMs: Math.max(0, e.until - now), totalMs: e.until - e.at, until: '', words: EVENTS[e.kind].words(e),
    ...(e.holder === me() ? { caption: 'You!' } : e.reached.includes(me()) ? { caption: 'Safe' } : {}),
  }));
}

/** Sometimes a challenge is one with other runners. In practice games it can be picked. */
function askTogether(wanted: string): boolean {
  const g = game!, z = g.z!, now = Date.now();
  const picked = wanted.startsWith(TOGETHER);
  if (picked ? z.alive.length < 2 || z.events.some((e) => !e.over) || isEndgame(g, now) : !!wanted || !eventAllowed(g, now) || Math.random() >= ZOMBIES.events.chance) return picked;
  const others = z.alive.filter((id) => id !== me() && lastFix(id)).sort(() => Math.random() - 0.5);
  if (!others.length) return picked;
  const last = z.events.at(-1)?.kind;
  const kinds = (['rendezvous', 'race', ...(z.alive.length > 2 ? ['potato'] : [])] as EventKind[]).filter((k) => k !== last);
  const kind = picked ? (wanted.slice(TOGETHER.length) as EventKind) : kinds[Math.floor(Math.random() * kinds.length)];
  // Asking for a challenge doesn't mean starting with the potato.
  const who = kind === 'potato' ? [...z.alive].sort(() => Math.random() - 0.5) : [me(), others[0]];
  const place = kind === 'potato' ? null : fairSpot(spotted(who), world().streets, (p) => insideNow(p, true));
  if (kind !== 'potato' && !place) return picked;
  void room!.send({ type: 'zombie', game: g.id, do: 'event', n: z.events.length, at: now, kind, who, place, thing: null });
  return true;
}

/** Tells this player what has just happened. */
function announceZombies(m: Message, before: Game | null) {
  if (!game?.z || !before?.z || before.id !== game.id || !(amRunner() || amChaser())) return;
  const out = game.z.caught.filter((c) => !before.z!.caught.some((b) => b.id === c.id));
  for (const { id } of out) {
    if (id === me()) {
      const g = game;
      hush();
      board.add({
        key: `${g.id}caught`, kicker: 'Caught!', title: "You're a chaser now", deck: 'curse', icon: ICONS.chaser,
        rows: () => [['Runners left', String(game?.z?.alive.length ?? 0), 'good']],
        words: () => 'Find the other chasers and stay with them. The more of you there are together, the further your compasses reach.',
        live: () => playing() && amChaser(),
      });
      sounds.play(CHIMES.caught, [500, 150, 500]);
    } else if (playing()) {
      const left = game.z.alive.length;
      const last = left === 1 ? game.z.alive[0] : null;
      banner(last === me() ? "You're the last one left, so you win! How long can you last?" : last ? `${nameOf(id)} is out. ${nameOf(last)} wins, but isn't caught yet` : `${nameOf(id)} is out. ${left} runners left`, last ? 12_000 : 8_000, amChaser() || last === me() ? 'good' : 'careful', 'white');
      sounds.play(CHIMES.alert, [200, 100, 200]);
    }
  }
  if (m.body.type !== 'zombie' || !playing()) return;
  const b: ZombieBody = m.body;
  const e = game.z.events.find((x) => x.n === b.n);
  const was = before.z.events.find((x) => x.n === b.n);
  if (b.do === 'bonus' && b.to === me() && !before.z.bonus[b.n] && amRunner()) {
    banner(`You were the closest to a chaser: +${bonusNow(game, b.at)}`, 8_000, 'careful', 'capture');
    sounds.play(CHIMES.coins, [150, 80, 250]);
  }
  if (!amRunner() || !e?.who.includes(me())) return;
  const { title, icon: art, words } = EVENTS[e.kind];
  if (b.do === 'event' && !was) {
    const n = e.n;
    const live = () => game?.z?.events.find((x) => x.n === n && !x.over);
    board.add({
      key: `${game.id}event${n}`, kicker: e.kind === 'showdown' || e.kind === 'potato' ? 'Every runner' : `You and ${list(e.who.filter((id) => id !== me()).map(nameOf))}`, title, deck: 'exit', icon: art,
      rows: () => { const x = live(); return x ? [['Ends in', timeText(Math.max(0, x.until - Date.now())), 'some'], ...(x.place && myFix ? [['Distance', shortDistance(distanceM(myFix, x.place)), 'good'] as Row] : []), ...(x.thing ? [['Find', (THINGS[x.thing]?.name ?? '').replace(/^an? /, ''), 'good'] as Row] : []), ...(x.holder ? [['Who has it', x.holder === me() ? 'You' : nameOf(x.holder), x.holder === me() ? 'bad' : 'some'] as Row] : [])] : []; },
      words: () => { const x = live(); return x ? words(x) : ''; },
      live: () => playing() && amRunner() && !!live(),
    });
    sounds.play(CHIMES.hiding, [250, 80, 250]);
  } else if (b.do === 'pass' && was?.holder !== e.holder) {
    if (e.holder === me()) { banner(`${nameOf(m.from)} gave you the hot potato!`, 8_000, 'trouble'); sounds.play(CHIMES.near, [200, 80, 200, 80, 200]); }
    if (m.from === me()) askForPhoto(e);
    if (e.holder !== me()) banner(m.from === me() ? `You gave it to ${nameOf(e.holder!)}` : `${nameOf(e.holder!)} has the hot potato now`, 6_000, m.from === me() ? 'good' : 'news');
  } else if (e.over && was && !was.over) {
    if (e.kind === 'race' ? e.winner === me() : e.kind === 'rendezvous' && e.reached.includes(me())) askForPhoto(e);
    if (e.kind === 'race') banner(e.winner === me() ? `You won the race: +${ZOMBIES.race.coins}` : e.winner ? `${nameOf(e.winner)} won the race` : 'Nobody won the race', 8_000, e.winner === me() ? 'good' : 'news');
    if (e.kind === 'rendezvous') banner(e.reached.length ? `You met up: +${ZOMBIES.rendezvous.coins} each` : 'The rendezvous is over', 8_000, e.reached.length ? 'good' : 'news');
    if (e.kind === 'potato') banner(e.losers[0] === me() ? `The hot potato cost you ${ZOMBIES.potato.coins} coins` : e.losers[0] ? `${nameOf(e.losers[0])} was left with the hot potato` : 'The hot potato is over', 8_000, e.losers[0] === me() ? 'trouble' : 'good');
    if (e.kind === 'showdown') banner(e.losers.includes(me()) ? "You didn't find one in time. The chasers can see you!" : e.losers.length ? `${list(e.losers.map(nameOf))} lost the showdown` : 'The showdown is over', 8_000, e.losers.includes(me()) ? 'trouble' : 'good');
  }
}
/** What to say when asking for a photo, for each shared challenge. */
const ASK: Record<EventKind, [title: string, words: (e: ZEvent) => string]> = {
  rendezvous: ['You met up!', (e) => `Take a selfie with ${list(e.who.filter((id) => id !== me()).map(nameOf))}.`],
  race: ['You won the race!', (e) => `Take a photo, and say something nice about ${list(e.who.filter((id) => id !== me()).map(nameOf))}.`],
  potato: ['You got rid of it!', (e) => `Take a photo for ${nameOf(e.holder ?? '')}.`],
  showdown: ['You found one!', (e) => `Take a photo with ${(THINGS[e.thing ?? '']?.name ?? 'it').replace(/^an? /, 'the ')}.`],
};
/** Offers to take a photo after a shared challenge. It's never needed, and nobody sees it until the replay. */
let askedIn = '';
function askForPhoto(e: ZEvent) {
  // The endgame can have a showdown every few minutes, and that's no time to be asked again and again.
  if (e.kind === 'showdown') { if (askedIn === game!.id) return; askedIn = game!.id; }
  const until = Date.now() + PHOTO.askMs, id = game!.id, [title, words] = ASK[e.kind];
  board.add({
    key: `${id}snap${e.n}`, kicker: 'For the replay', title, deck: 'exit', icon: ICONS.camera, rows: () => [],
    words: () => `${words(e)} Nobody sees it until the game is over.`, live: () => playing() && game?.id === id && Date.now() < until,
    button: 'Take a photo', press: () => void takeSnap(id, e), skip: 'Not now',
  });
}
async function takeSnap(id: string, e: ZEvent) {
  let jpeg: string | null;
  try { jpeg = practice ? pretendSelfie(e.kind === 'rendezvous' ? 2 : 1) : await takePhoto($('camera'), EVENTS[e.kind].title, 'For the replay', PHOTO.maxChars, e.kind !== 'showdown'); }
  catch (err) { console.error(err); return banner("That photo didn't work."); }
  if (!jpeg) return;
  $<HTMLImageElement>('snap-img').src = `data:image/jpeg;base64,${jpeg}`;
  const box = $<HTMLTextAreaElement>('snap-words');
  openPage('snap-page');
  $('snap-keep').onclick = () => { keeper.snap({ game: id, n: e.n, caption: box.value.replace(/\s+/g, ' ').trim().slice(0, PHOTO.maxCaption), jpeg }); box.value = ''; closePages(); banner('Saved for the replay', 4_000, 'good', 'camera'); };
  $('snap-again').onclick = () => { closePages(); void takeSnap(id, e); };
  $('snap-drop').onclick = () => { box.value = ''; closePages(); };
}
/** Cards that were waiting for a sweep are used up by it. */
function swept(id: string) {
  for (const c of whole?.cards ?? []) {
    const r = CARDS.get(c.id)?.file.runner;
    if (id === me() && c.owner === id && c.state === 'played' && (r?.skipsSweep || r?.fakesSweep)) sendCard(c, 'done');
  }
}
let sweptAt = -2;
let sweptGame = '';
let zoneSaid = '';
function runDuties(now: number) {
  if (!room || !whole?.z || phase() !== 'run' || !(amRunner() || amChaser())) return;
  const g = game!, mine = myCards();
  const has = (what: 'skipsSweep' | 'fakesSweep' | 'crossesBorder') => mine.some((w) => w.file.runner?.[what]);
  // The first person who is here acts for everyone. Bots can't, because their phone already does.
  const keeper = whole.z!.all.filter((id) => !isBot(id) && isHere(id)).sort()[0] === me();
  const skipped = has('skipsSweep');
  duties?.tick(whole, now, [
    ...(amRunner() ? [{ id: me(), at: myFix, skips: has('skipsSweep'), fakes: has('fakesSweep'), crosses: has('crossesBorder') }] : []),
    ...(bots?.everyone ?? []),
  ], { chasers: allChasers(), runners: spotted(whole.runners), inside: (p) => insideNow(p), onMap: (p) => !!network?.insideZone(p), edge: network?.edge ?? [], streets: world().streets, ground: ground ? (p) => groundAt(ground!, p) : null, hunts, keeper });
  if (isEndgame(g, now)) lookAround(now);

  const n = sweepNow(g, now);
  if (sweptGame !== g.id) { sweptGame = g.id; sweptAt = n - 1; }
  if (n > sweptAt) {
    sweptAt = n;
    // There are no sweeps in the endgame.
    // Only as it happens, not when the page is opened later.
    if (!isEndgame(g, now) && paced(g, ZOMBIES.sweepMs) - sweepIn(g, now) < 4_000) {
      // Staying out of a sweep means there's nothing to show.
      if (amChaser()) startWave(n); else if (!skipped) pulse();
      sounds.play(CHIMES.sonar, [80]);
    }
  }
  const next = zoneNext(g, now), at = zoneNow(g, now);
  const say = `${g.id}${next ? next.n * 3 + (at?.moving ? 2 : next.zone ? 1 : 0) : 99}`;
  if (zoneSaid && zoneSaid !== say && zoneSaid.startsWith(g.id)) {
    const last = next?.n === g.zombies!.radiiM.length - 1;
    if (at?.moving && last) {
      board.add({
        key: `${g.id}endgame`, kicker: 'The last zone', title: 'Endgame', deck: 'exit', icon: ICONS.zone,
        rows: () => (amRunner()
          ? [['Trains', 'No service', 'bad'], ['Buses', `${RULES.fares.topPerStop} a stop`, 'some'], ['Curses, traps', 'Over', 'bad'], ['Chasers', 'On your map', 'good']]
          : [['Compass', 'Always on', 'good'], ['Sweeps', 'Over', 'bad'], ['Trains, buses', 'Running', 'good']]),
        words: () => (amRunner() ? `You see where the chasers are every ${ZOMBIES.endgamePingMs / 1000} seconds. Their compasses always point at whichever runner is nearest. If you're on a train, get off at the next stop. Tap a card that's gone grey to turn it into ${RULES.tradeIn.least} to ${RULES.tradeIn.most} coins.`
          : `Your compass now points at whichever runner is nearest to you, from anywhere, and says how far away they are. The runners see where you are every ${ZOMBIES.endgamePingMs / 1000} seconds.`),
        live: () => playing() && (amRunner() || amChaser()),
      });
      sounds.play(CHIMES.exits, [300, 100, 300, 100, 300]);
    } else if (at?.moving) { banner('The zone is closing in!', 8_000, 'trouble', 'map'); sounds.play(CHIMES.careful, [200, 100, 200]); }
    else if (next?.zone) banner(`The next zone is on your map. It starts closing in ${next.inMs > 1_000 ? `in ${shortTime(next.inMs)}` : 'now'}`, 8_000, 'news', 'map');
  }
  zoneSaid = say;
}
/** Things to look for in showdowns. Only fetched for a game of Zombies. */
let hunts: Hunts = {};
/** How good the streets are for a last circle. Without it, bus stops have to do. */
let ground: Ground | null = null;
let huntsFor = '';
let huntsAsked = 0;
async function getHunts() {
  const file = game!.mode === 'wide' ? 'hunts-2.json' : 'hunts.json';
  if (huntsFor === file || Date.now() - huntsAsked < 20_000) return;
  huntsAsked = Date.now();
  if (!ground) void fetch(`${import.meta.env.BASE_URL}ground.json`).then(async (got) => { ground = readGround(await got.json()); }).catch((e) => console.warn('No street scores yet:', e));
  try {
    const got = await fetch(`${import.meta.env.BASE_URL}${file}`);
    hunts = readHunts(await got.json());
    huntsFor = file;
  } catch (e) { console.warn('No showdowns yet:', e); }
}

const WAVE_MS = 3_600;
/** The ring from a sweep, spreading out from this player. Phones get a moment to report in first. */
let wave: { n: number; began: number } | null = null;
const waveNow = () => {
  const { x, y } = map!.getSize();
  return wave ? Math.max(0, (performance.now() - wave.began) / WAVE_MS) * Math.max(x, y) * 1.25 : Infinity;
};
/** Where a place is on the screen, whichever way up the map is. */
function onScreen(p: LatLng): L.Point {
  const at = map!.latLngToContainerPoint([p.lat, p.lng]), size = map!.getSize();
  return $('map').classList.contains('turned') ? L.point(size.x - at.x, size.y - at.y) : at;
}
function startWave(n: number, waitMs = 1_500) {
  if (!moves() || !map || !myFix || !$('map-cover').hidden) return;
  const mine = wave = { n, began: performance.now() + waitMs };
  const el = $('radar');
  el.className = `radar wave${amRunner() ? ' soft' : ''}`;
  const step = () => {
    const share = (performance.now() - mine.began) / WAVE_MS;
    if (wave !== mine || share >= 1 || !myFix || !playing()) {
      if (wave === mine) wave = null;
      if (!wave) el.hidden = true;
      return void drawBlips();
    }
    el.hidden = share <= 0;
    const at = onScreen(myFix), r = waveNow();
    el.style.setProperty('--x', `${at.x}px`);
    el.style.setProperty('--y', `${at.y}px`);
    el.style.setProperty('--r', `${r}px`);
    el.style.opacity = String(Math.min(1, (1 - share) * 2.5));
    drawBlips();
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
/** A runner's dot pulses when they've just been seen. */
function pulse() {
  const el = $('radar');
  if (!moves() || !map || !myFix || !$('map-cover').hidden) return;
  const { x, y } = onScreen(myFix);
  el.style.opacity = '';
  el.style.setProperty('--x', `${x}px`);
  el.style.setProperty('--y', `${y}px`);
  el.className = 'radar seen';
  el.hidden = true;
  void el.offsetWidth;
  el.hidden = false;
  setTimeout(() => { if (el.classList.contains('seen')) el.hidden = true; }, 1_800);
}
/** In the endgame it's the runners who see the chasers, every so often. */
let looks: { n: number; at: Spotted[]; before: Spotted[] } | null = null;
function lookAround(now: number) {
  if (!amRunner()) { looks = null; return; }
  const n = Math.floor(now / ZOMBIES.endgamePingMs);
  if (looks?.n === n) return;
  looks = { n, at: allChasers(), before: looks?.at ?? [] };
  startWave(n, 0);
}

let nextZone: { n: number; layer: L.Polygon } | null = null;
/** The next circle, once it's been shown. The one in force is drawn with the fares. */
function drawZone() {
  const next = game?.zombies && playing() && (amRunner() || amChaser()) ? zoneNext(game, Date.now()) : null;
  const at = next?.zone ? next.n : null;
  if (nextZone && nextZone.n !== at) { nextZone.layer.remove(); nextZone = null; }
  if (at !== null && !nextZone && map) nextZone = { n: at, layer: L.polygon(ringOf(next!.zone!), { color: '#00706b', weight: 4, dashArray: '2 9', lineCap: 'round', fillColor: '#00706b', fillOpacity: 0.07, interactive: false }).addTo(map) };
}
const blips = new Map<string, L.Marker>();
/** Dots that aren't quite live: for chasers, each runner at the last sweep and anyone they can see, and in the endgame, the chasers for each runner. */
function drawBlips() {
  const wanted = new Map<string, { at: LatLng; kind: string; fade: number }>();
  const now = Date.now();
  if (game?.z && map && phase() === 'run') {
    // While the ring is spreading, places it hasn't reached yet still show what was there before.
    const me_ = myFix && wave ? onScreen(myFix) : null, reach = me_ ? waveNow() : Infinity;
    const passed = (p: LatLng) => !me_ || onScreen(p).distanceTo(me_) <= reach;
    const end = isEndgame(game, now);
    if (amRunner() && end && looks) {
      const fade = 0.4 + 0.6 * (1 - (now % ZOMBIES.endgamePingMs) / ZOMBIES.endgamePingMs);
      const { n, at, before } = looks;
      for (const p of at) if (passed(p)) wanted.set(`${p.id}${n}c`, { at: p, kind: 'hunter', fade });
      for (const p of before) if (!passed(p)) wanted.set(`${p.id}${n - 1}c`, { at: p, kind: 'hunter', fade: 0.4 });
    }
    if (amChaser()) {
      const { z } = game, n = sweepNow(game, now);
      const live = z.alive.filter((id) => z.outside[id] || (z.revealed[id] ?? 0) > now);
      const fade = 0.35 + 0.65 * (sweepIn(game, now) / paced(game, ZOMBIES.sweepMs));
      if (!end) {
        for (const p of z.pings) {
          if (!z.alive.includes(p.by) || live.includes(p.by) || (p.n !== n && !(wave && p.n === n - 1))) continue;
          p.spots.forEach((at, i) => { if (passed(at) === (p.n === n)) wanted.set(`${p.by}${p.n}${i}`, { at, kind: p.gold ? 'gold' : '', fade: p.n === n ? fade : 0.35 }); });
        }
      }
      for (const p of spotted(live)) wanted.set(`${p.id}live`, { at: p, kind: 'live', fade: 1 });
    }
  }
  for (const [key, pin] of blips) if (!wanted.has(key)) { pin.remove(); blips.delete(key); }
  for (const [key, { at, kind, fade }] of wanted) {
    let pin = blips.get(key);
    if (!pin) {
      const el = Object.assign(document.createElement('div'), { className: `pin blip ${kind}` });
      el.append(document.createElement('b'));
      if (kind && kind !== 'hunter') el.append(Object.assign(document.createElement('span'), { textContent: kind === 'live' ? 'Live' : 'Hot potato' }));
      pin = L.marker(at, { interactive: false, keyboard: false, zIndexOffset: 390, icon: L.divIcon({ html: el, className: '', iconSize: [120, 50], iconAnchor: [60, 15] }) }).addTo(map!);
      blips.set(key, pin);
    }
    pin.setLatLng(at).setOpacity(fade);
  }
}
/** The second line of the top bar: the next sweep and the next zone. How many runners are left is beside the clock. */
function drawZbar(g: Game, now: number) {
  const next = zoneNext(g, now);
  const end = isEndgame(g, now);
  $('z-sweep').parentElement!.hidden = end && amChaser();
  const sweep = end ? ZOMBIES.endgamePingMs - (now % ZOMBIES.endgamePingMs) : sweepIn(g, now);
  setText($('z-sweep'), timeText(sweep));
  $('z-sweep').parentElement!.classList.toggle('soon', phase() === 'run' && !end && sweep < 11_000);
  show('z-zone-box', !!next);
  if (next) setText($('z-zone'), !next.inMs ? 'closing' : next.inMs > 60_000 ? shortTime(next.inMs) : timeText(next.inMs));
  $('z-zone-box').classList.toggle('soon', !!next && !next.inMs);
  if (end && amChaser() && !next) show('zbar', false);
  // A glow round this runner's dot says they'd get the coins if the sweep came now.
  const closest = amRunner() && phase() === 'run' && !end && g.z!.alive.length > 1 && closestNow() === me();
  pins.get(me())?.marker.getElement()?.firstElementChild?.classList.toggle('closest', closest);
  setText($('z-left').querySelector('b')!, `${g.z!.alive.length} left`);
}
/** Which runner is the closest to any chaser right now. */
function closestNow(): string | null {
  const chasers = allChasers();
  if (!chasers.length) return null;
  const far = (r: Spotted) => Math.min(...chasers.map((c) => distanceM(c, r)));
  return spotted(game!.z!.alive).map((r) => ({ id: r.id, m: far(r) })).sort((a, b) => a.m - b.m)[0]?.id ?? null;
}
/** The button for saying you've found what a showdown asked for. */
let wrongUntil = 0;
function drawFound(g: Game) {
  const e = amRunner() ? g.z!.events.find((x) => x.thing && !x.over && !x.reached.includes(me())) : undefined;
  show('found', !!e);
  if (!e) return;
  const wait = wrongUntil - Date.now();
  $<HTMLButtonElement>('found').disabled = wait > 0;
  setText($('found'), wait > 0 ? `Try again in ${shortTime(wait)}` : `I've found ${THINGS[e.thing!]?.name ?? 'one'}`);
}
$('found').addEventListener('click', () => {
  const e = game?.z && amRunner() ? game.z.events.find((x) => x.thing && !x.over && !x.reached.includes(me())) : undefined;
  if (!e || !game) return;
  if (!myFix || problem || myFix.acc > TRACKING.maxAccuracyM) return banner('Waiting for a good GPS signal', 4_000, 'careful', 'gps');
  if (!insideNow(myFix)) return banner('It has to be inside the zone', 5_000, 'careful', 'zone');
  if (nearest(hunts[e.thing!], myFix).m > FOUND_M) {
    wrongUntil = Date.now() + ZOMBIES.showdown.wrongMs;
    banner(`There isn't one here on OpenStreetMap. Get closer, or find another.`, 7_000, 'careful', 'cross');
    return render();
  }
  void room?.send({ type: 'zombie', game: game.id, do: 'reach', n: e.n, at: Date.now() });
  banner("Found it! You're safe.", 6_000, 'good', 'tick');
  askForPhoto(e);
  sounds.play(CHIMES.coins, [150, 80, 250]);
});
/** The list behind the number of runners left. */
function drawPlayers(g: Game) {
  if (!playing()) flagsOpen = false;
  show('flags', flagsOpen);
  show('collect', false);
  drawFound(g);
  setText($('orders'), endgame() ? (amRunner() ? 'Be the last one caught. You see where the chasers are every 15 seconds.' : 'Catch every runner. Your compass always points at the nearest one.') : amRunner() ? 'Be the last one caught. Every sweep shows the chasers where you are. Your dot glows while you are the closest to a chaser, and at the next sweep that is worth ' + bonusNow(g, Date.now() + sweepIn(g, Date.now())) + ' coins.' : 'Catch every runner. Stay together, and your compasses reach further.');
  setText($('flags-title'), `Runners left: ${g.z!.alive.length}`);
  const out = [...g.z!.caught].reverse();
  drawSpotList($('spots'), [
    ...g.z!.alive.map((id) => ({ kind: 'flag' as const, name: nameOf(id), state: 'Still running', done: false })),
    ...out.map((c) => ({ kind: 'flag' as const, name: nameOf(c.id), state: `Caught at ${timeText(Math.max(0, Math.floor((c.at - clockStart(g)) / 1000) * 1000))}`, done: true })),
  ]);
  if ($('photos').childElementCount) $('photos').replaceChildren();
}
function drawZombiesOver(g: Game, end: NonNullable<Game['end']>) {
  if (overShown === `${g.id}${people.size}`) return;
  overShown = `${g.id}${people.size}`;
  const clock = (ms: number) => timeText(Math.max(0, Math.floor(ms / 1000) * 1000));
  const rows = [
    ...g.z!.alive.map((id) => ({ id, ms: end.at - clockStart(g), won: end.how !== 'cancelled' })),
    ...[...g.z!.caught].reverse().map((c) => ({ id: c.id, ms: c.at - clockStart(g), won: false })),
  ];
  // With everyone caught, the last of them wins.
  if (end.how === 'last' && rows[0]) rows[0].won = true;
  const winners = rows.filter((r) => r.won), mine = rows.find((r) => r.id === me());
  const cancelled = end.how === 'cancelled';
  $('over-top').className = `over-top ${cancelled ? '' : mine?.won ? 'runner' : 'chaser'}`;
  setText($('over-who'), 'Zombies');
  setText($('result'), cancelled ? 'Game cancelled' : mine?.won ? 'You win!' : winners.length === 1 ? `${plainName(winners[0].id)} wins` : winners.length ? 'They got away' : 'Everyone was caught');
  setText($('result-detail'), cancelled ? 'Everyone agreed to stop.' : end.how === 'last' ? 'The last one to be caught.' : winners.length ? `${list(winners.map((w) => plainName(w.id)))} lasted the whole game.` : '');
  show('score', !cancelled && !!mine);
  if (mine) { setText($('score-time'), clock(mine.ms)); setText($('score-how'), 'How long you lasted as a runner'); }
  $('recap').replaceChildren(...rows.map((r, i) => {
    const li = document.createElement('li');
    li.append(Object.assign(document.createElement('strong'), { textContent: clock(r.ms) }), icon(r.won ? 'flag' : 'white', 24), Object.assign(document.createElement('span'), { textContent: `${i + 1}. ${plainName(r.id)}` }));
    return li;
  }));
}

/** What bots know. */
function botsInZombies(): NonNullable<BotView['zombies']> {
  const g = whole!, now = Date.now();
  return {
    inside: (p) => insideNow(p, true), sweep: sweepNow(g, now), endgame: isEndgame(g, now), fast: Math.max(1, ZOMBIES.practicePace / g.zombies!.pace),
    dots: g.z!.pings.filter((p) => p.n === sweepNow(g, now) && g.runners.includes(p.by)).flatMap((p) => p.spots),
    wander() {
      const z = zoneNext(g, now)?.zone ?? zoneNow(g, now);
      const about = z ?? { lat: APP.mapCentre[0], lng: APP.mapCentre[1], radiusM: 1_800 };
      return travel(about, Math.random() * 360, Math.sqrt(Math.random()) * about.radiusM * 0.85);
    },
    goal(id) {
      const e = g.z!.events.find((x) => !x.over && x.who.includes(id));
      if (e?.holder === id) return spotted(g.runners.filter((r) => mayPass(g, e, r, now))).sort((a, b) => distanceM(a, lastFix(id)!) - distanceM(b, lastFix(id)!))[0] ?? null;
      if (e?.thing) return e.reached.includes(id) ? null : nearest(hunts[e.thing], lastFix(id)!, (p) => insideNow(p)).at;
      return e?.place ?? null;
    },
  };
}
const caughtFor = new Map<string, number>();
/** Bots own up when a chaser has been right beside them, and a person is told when a bot has caught them. */
function catchBots(now: number) {
  const hunters = allChasers();
  for (const b of bots!.everyone) {
    if (!b.at || !whole!.runners.includes(b.id)) continue;
    const near = hunters.some((c) => distanceM(c, b.at!) <= 25);
    const secs = near ? (caughtFor.get(b.id) ?? 0) + 1 : 0;
    caughtFor.set(b.id, secs);
    if (secs === 4) void room!.send({ type: 'caught', game: game!.id, how: 'touch', at: now }, b.secret);
  }
  // Two seconds in a row, so it isn't just passing by.
  if (amRunner() && myFix && hunters.some((c) => isBot(c.id) && distanceM(c, myFix!) <= 15)) {
    if (now - botCaughtMe > 12_000) { botCaughtMe = now; banner('A bot has touched you. Tap the white flag twice.', 10_000, 'trouble', 'white'); }
  }
}
let botCaughtMe = 0;

// ---------- Bots ----------

const botView = (): BotView => ({
  game: playing() ? whole : null, phase: phase(), zombies: game?.z && playing() ? botsInZombies() : undefined, here: problem ? null : myFix, placeOf: (id) => lastFix(id), near: streetName,
  compass: (team) => touchOnly(game!) && !working(game!.cards, Date.now()).some(({ held, file }) => {
    const active = activeOf(held, Date.now(), team);
    const hides = isFor(file, active) && file.chasers?.hides;
    return hides && (typeof hides === 'function' ? [] : hides).some((h) => h !== 'meter');
  }),
});
function runBots(now: number) {
  runDuties(now);
  if (!bots?.count) return;
  bots.tick(now, botView(), (b, c) => say(c, b));
  if (!game || phase() !== 'run') return;
  if (game.z) catchBots(now);
  // They walk into traps like anyone else.
  for (const held of trapsSet(whole!.cards)) {
    const { file } = CARDS.get(held.id)!;
    if (!held.place || !file.trap || (file.trap.manual && !held.firedAt)) continue;
    const bot = bots.placed.find((b) => whole!.teams.flat().includes(b.id) && distanceM(b.at, held.place!) <= file.trap!.radiusM);
    if (!bot) continue;
    once(`bot${held.key}`, () => {
      const data = safely<unknown>(held.id, null, () => file.setUp?.(tableNow([], Math.max(0, game!.teams.findIndex((t) => t.includes(bot.id))))) ?? null);
      void room!.send({ type: 'card', game: game!.id, key: held.key, step: 'sprung', deck: held.deck, card: held.id, cost: 0, data, locked: null, bus: false, at: Math.max(now, held.changedAt + 1),
        place: { name: held.place!.name, lat: bot.at.lat, lng: bot.at.lng }, ...(game!.z ? { hits: groupWith(bot.id) } : {}) }, bot.secret);
    });
  }
}

// ---------- Buttons ----------

/** A button that asks for a second tap, so a stray one can't end the game. */
let armed: HTMLButtonElement | null = null;
function tapTwice(id: string, question: string, action: () => void) {
  const button = $<HTMLButtonElement>(id);
  let timer: ReturnType<typeof setTimeout>;
  button.addEventListener('click', () => {
    clearTimeout(timer);
    if (armed === button) {
      armed = null;
      action();
      return render();
    }
    armed = button;
    setText(button.querySelector('strong') ?? button, question);
    timer = setTimeout(() => { if (armed === button) { armed = null; if (id === 'leave') setText(button.querySelector('strong')!, 'Leave the party'); } render(); }, 4_000);
  });
}
sure($('caught'), () => {
  if (game && playing()) void room?.send({ type: 'caught', game: game.id, how: 'touch', at: Date.now() });
}, () => banner(`Been caught? Tap the flag again to ${game?.z ? 'join the chasers' : 'end the game'}.`, 4_000, 'careful'));
tapTwice('leave', 'Tap again to leave', () => void leave());
tapTwice('cancel', 'Tap again to confirm', () => {
  if (game && playing()) void room?.send({ type: 'cancel', game: game.id });
});

/** What a setting's tile shows once an option is picked. */
const short = (o: HTMLOptionElement, words: string) => { o.dataset.short = words; return o; };
const SHORT: Record<string, string> = { full: '2 hours', quick: '10 min', zombies: 'Zombies', practice: 'Practice', practiceZombies: 'Zombies' };
for (const [value, l] of Object.entries(LENGTHS)) if (practice || !value.startsWith('practice')) $<HTMLSelectElement>('length').add(short(new Option(l.label, value), SHORT[value]));
for (const m of [RULES.captureDistanceM, RULES.captureFallbackM]) $<HTMLSelectElement>('distance').add(short(new Option(`${m} m`, String(m)), `${m} m`));

$<HTMLSelectElement>('start-at').add(short(new Option('Where we are now', 'here'), 'Here'));
for (const [value, label, words] of [['1', 'Zone 1', 'Zone 1'], ['2', 'Zones 1 and 2', '1 and 2']]) $<HTMLSelectElement>('zones').add(short(new Option(label, value), words));
STARTS.forEach((p, i) => $<HTMLSelectElement>('start-at').add(short(new Option(p.name, String(i)), p.name)));
$('collect').addEventListener('click', () => void collect());

/** Fills the buttons that are pictures. */
function drawButtons() {
  const put = (id: string, name: Icon, size = 26, label = '', again = '') => {
    if (label) $(id).append(Object.assign(document.createElement('span'), { className: 'unseen', textContent: label }));
    $(id).append(icon(name, size));
    if (again) $(id).append(Object.assign(document.createElement('span'), { className: 'sure', textContent: again }));
  };
  put('fit', 'all'); put('show-trains', 'train'); put('show-buses', 'bus'); put('pocket', 'lock'); put('menu', 'menu'); put('chat', 'chat');
  put('z-ping', 'sweep', 20); put('z-ring', 'zone', 20);
  $('z-left').prepend(icon('white', 24));
  put('pop-close', 'cross', 18); put('menu-close', 'cross', 24); put('grace', 'dove', 36);
  put('ask', 'deck', 38, 'Get a challenge', 'Tap again');
  put('caught', 'white', 34, "I've been caught", 'Tap again');
  put('join-how', 'help', 34); put('share', 'share', 34); put('flags-close', 'cross', 18); put('cover-ring', 'lock', 60); put('tool-move', 'pin', 24); put('tool-ask', 'deck', 24); put('tool-give', 'card', 24); put('tool-top', 'runner', 22); put('snap-drop', 'cross', 24);
  const before = (el: Element, name: Icon, size: number) => el.prepend(icon(name, size));
  before($('switch'), 'swap', 28); before($('collect'), 'camera', 28);
  (['clock', 'pin', 'map', 'capture'] as const).forEach((name, i) => document.querySelectorAll('.options label > b')[i].append(icon(name, 30)));
  for (const [id, name] of [['spending', 'swap'], ['how', 'help'], ['health', 'gps'], ['alert', 'earlywarning'], ['cancel', 'warn'], ['leave', 'leave']] as const) before($(id), name, 32);
  for (const b of document.querySelectorAll('[data-close]')) b.append(icon('cross', 24));
  for (const [role, name] of [['runner', 'runner'], ['chaser', 'chaser']] as const) before(document.querySelector(`.pick.${role} span`)!, name, 30);
  document.querySelector('.alarm b')!.append(icon('gps', 50));
  document.querySelector('.undo-note b')!.append(icon('undo', 26));
  document.querySelector('#camera .top b')!.append(icon('flag', 34));
  document.querySelector('[data-back]')!.append(icon('back', 32));
  document.querySelector('[data-turn]')!.append(icon('swap', 32));
}
drawButtons();
function openMenu(on: boolean) {
  if (on !== $('game').classList.contains('menu-open')) render();
  $('game').classList.toggle('menu-open', on);
  $('menu').setAttribute('aria-expanded', String(on));
  if (on) $('panel').scrollTo({ top: 0 });
}
$('menu').addEventListener('click', () => openMenu(!$('game').classList.contains('menu-open')));
$('menu-close').addEventListener('click', () => openMenu(false));
document.querySelector('.map-area')!.addEventListener('pointerdown', (e) => { if (!(e.target as Element).closest('#menu')) openMenu(false); });
$('pips').addEventListener('click', () => { const on = !flagsOpen; closePop(); openMenu(false); flagsOpen = on; render(); });
for (const id of ['zbar', 'z-left']) $(id).addEventListener('click', () => { const on = !flagsOpen; closePop(); openMenu(false); flagsOpen = on; render(); });
$('flags-close').addEventListener('click', () => { flagsOpen = false; render(); });

/** Pages that cover the whole screen, opened from the menu. */
const PAGES = ['chat-page', 'coins-page', 'how-page', 'hat-page', 'snap-page', 'rules-page', 'phone-page'];
function closePages() { if (!$('hat-page').hidden) turntable?.stop(); for (const id of PAGES) $(id).hidden = true; }
function openPage(id: string) { closePages(); openMenu(false); $(id).hidden = false; $(id).scrollTo({ top: 0 }); render(); }
for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click', closePages);

$('spending').addEventListener('click', () => openPage('coins-page'));
$('purse').addEventListener('click', () => openPage('coins-page'));
$('health').addEventListener('click', () => openPage('phone-page'));
$('unblock').addEventListener('click', () => location.reload());

/** Opens the whole rulebook, which is only built the first time. */
function fullRules() {
  const b = Object.assign(document.createElement('button'), { type: 'button', id: 'all-rules', className: 'main wide', textContent: 'Read the full rules' });
  b.addEventListener('click', () => {
    if (!$('rules-body').childElementCount) $('rules-body').append(...rulebook());
    openPage('rules-page');
  });
  return b;
}
function howToPlay() {
  const box = $('how-body');
  if (!box.childElementCount) {
    const row = (tone: string, name: Icon, title: string, words: string) => {
      const div = Object.assign(document.createElement('div'), { className: `how-row ${tone}` });
      const text = document.createElement('div');
      text.append(Object.assign(document.createElement('strong'), { textContent: title }), Object.assign(document.createElement('span'), { textContent: words }));
      const mark = document.createElement('b');
      mark.append(icon(name, 34));
      div.append(mark, text);
      return div;
    };
    const title = (tone: string, textContent: string) => Object.assign(document.createElement('h3'), { className: tone, textContent });
    box.append(
      title('runner', 'Runner'),
      row('runner', 'flag', 'Get three flags, then an exit', 'Take a photo at each flag. The third one opens the exits.'),
      row('runner', 'clock', 'Or last two hours', 'Escaping early scores more.'),
      row('gold', 'deck', 'Do challenges for coins', 'Spend them on trains, buses and cards.'),
      document.createElement('hr'),
      title('chaser', 'Chasers'),
      row('chaser', 'capture', 'Fill the capture meter', `Both of you need to stay within ${RULES.captureDistanceM} m of the runner. Touching them works too.`),
      row('chaser', 'compass', 'Two pairs? Use your compass', "It points at the runner. Ask the other pair which way theirs points to work out where they are, then touch them."),
      row('curse', 'deadzone', 'Watch for curses', "Circles on your map show what's stopping you."),
      document.createElement('hr'),
      title('gold', 'Zombies, for 7 or more'),
      row('runner', 'flag', 'Be the last one caught', 'Everyone runs alone, with their own coins and cards. Get caught and you join the chasers.'),
      row('gold', 'sweep', 'Watch the sweep', `Every ${ZOMBIES.sweepMs / 60_000} minutes chasers see a dot for every runner. The runner closest to a chaser gets coins, and your dot glows gold if that's you.`),
      row('runner', 'zone', 'Stay in the zone', 'It keeps shrinking, and sooner as people are caught. Outside it, chasers see you live and you lose coins.'),
      row('chaser', 'compass', 'Chasers, stay together', `Your compass reaches ${ZOMBIES.compass.aloneM} m alone, and up to ${ZOMBIES.compass.mostM} m in a group.`),
      Object.assign(document.createElement('p'), { className: 'safe', textContent: 'Walk, never run. Look up near roads and platforms.' }),
      fullRules(),
    );
  }
  openPage('how-page');
}
$('how').addEventListener('click', howToPlay);
$('join-how').addEventListener('click', howToPlay);
$('grace').addEventListener('click', () => { cardPanel.show(null); about = about === 'grace' ? null : 'grace'; render(); });
for (const k of ['trains', 'buses'] as const) $(`show-${k}`).addEventListener('click', () => { layers[k] = !layers[k]; render(); });
$('viewer').addEventListener('click', () => { $('viewer').hidden = true; });

$('fit').addEventListener('click', showEveryone);

// ---------- Hats ----------

/** What this player wears, kept for next time. It goes along with their name when they join. */
let wearing: Wearing | null = (() => { try { return readHat(JSON.parse(localStorage.getItem('ctf-hat') ?? 'null')); } catch { return null; } })();
const dressed = () => (wearing ? { hat: wearing } : {});
/**
 * The hat to draw on someone's dot, if this player may see it. In Zombies everyone on the other side looks the same,
 * and so do all the runners, even to each other. Your own screen always shows yours.
 */
function hatOn(id: string): Wearing | null {
  const hat = people.get(id)?.hat ?? null;
  if (!playing() || id === me() || !game!.z) return hat;
  return amChaser() && !game!.runners.includes(id) ? hat : null;
}
/** Whether someone else already has this hat in this colour, or one so close that nobody could tell. Whoever had it first keeps it. */
const close_ = (a: string, b: string) => [1, 3, 5].reduce((n, i) => n + Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)), 0) < 60;
const wornBy = (w: Wearing): string | null => [...people].find(([id, p]) => id !== me() && p.hat?.hat === w.hat && close_(p.hat.ink, w.ink))?.[0] ?? null;
/** The same hat in the first colour that's free, starting with its usual one. */
const freeInk = (hat: Hat): string => [HATS[hat].ink, ...INKS].find((ink) => !wornBy({ hat, ink })) ?? HATS[hat].ink;
/** Two people can choose at the same moment, or arrive already wearing the same thing. Then the later one changes colour. */
function settleHat() {
  const mine = people.get(me())?.hat, other = mine && wornBy(mine);
  if (!mine || !other || playing() || !$('hat-page').hidden) return;
  const [a, b] = [people.get(me())!.hatAt ?? 0, people.get(other)!.hatAt ?? 0];
  if (a < b || (a === b && me() < other)) return;
  wearing = { hat: mine.hat, ink: freeInk(mine.hat) };
  try { localStorage.setItem('ctf-hat', JSON.stringify(wearing)); } catch { /* storage blocked */ }
  sendHat();
  banner(`${nameOf(other)} already has that hat, so yours has changed colour`, 7_000, 'news', 'swap');
}
let turntable: import('./replay/turntable').Turntable | null = null;
function drawHats() {
  const cell = (label: string, on: boolean, press: () => void) => { const b = Object.assign(document.createElement('button'), { type: 'button' }); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(on)); b.setAttribute('aria-label', label); b.addEventListener('click', press); return b; };
  const wear = (next: Wearing | null) => { wearing = next; try { localStorage.setItem('ctf-hat', JSON.stringify(next)); } catch { /* storage blocked */ } drawHats(); };
  const keep = document.activeElement?.getAttribute('aria-label'), ink = wearing?.ink ?? null;
  $('hat-list').replaceChildren(...[null, ...(Object.keys(HATS) as Hat[])].map((hat) => {
    const b = cell(hat ? HATS[hat].name : 'No hat', (wearing?.hat ?? null) === hat, () => wear(hat && { hat, ink: freeInk(hat) }));
    b.append(hat ? hatEl({ hat, ink: wearing?.hat === hat ? ink! : HATS[hat].ink }) : icon('cross', 26), Object.assign(document.createElement('span'), { textContent: hat ? HATS[hat].name : 'No hat' }));
    return b;
  }));
  $('hat-inks').hidden = !wearing;
  const own = Object.assign(document.createElement('input'), { type: 'color', value: ink ?? '#ffffff' }), other = Object.assign(document.createElement('label'), { className: ink && !INKS.includes(ink) ? 'on' : '' });
  own.setAttribute('aria-label', 'Any other colour');
  own.addEventListener('input', () => { if (wearing) { wearing = { ...wearing, ink: own.value.toLowerCase() }; if (turntable) turntable.wearing = wearing; } });
  own.addEventListener('change', () => { const next = wearing && { ...wearing, ink: own.value.toLowerCase() }, owner = next && wornBy(next); if (owner) banner(`${nameOf(owner)} already has that hat in that colour`, 5_000, 'careful', 'swap'); wear(owner ? { hat: next!.hat, ink: freeInk(next!.hat) } : next); });
  other.append(own, '+');
  $('hat-inks').replaceChildren(...INKS.map((c) => { const owner = wearing && wornBy({ ...wearing, ink: c }), b = cell(owner ? `${c}, taken by ${nameOf(owner)}` : c, ink === c, () => wear(wearing && { ...wearing, ink: c })); b.style.background = c; b.disabled = !!owner; return b; }), other);
  if (keep) document.querySelector<HTMLElement>(`#hat-page [aria-label="${CSS.escape(keep)}"]`)?.focus({ preventScroll: true });
  if (turntable) { turntable.wearing = wearing; turntable.chaser = people.get(me())?.role !== 'runner'; }
  drawHatNow();
}
function drawHatNow() {
  const el = $('hat-now'), look = JSON.stringify([wearing, people.get(me())?.role]);
  if (el.dataset.look === look) return;
  el.dataset.look = look;
  el.className = `hat-dot ${people.get(me())?.role ?? 'chaser'}`;
  el.replaceChildren(...(wearing ? [hatEl(wearing)] : []));
  setText($('hat').querySelector('span')!, wearing ? 'Change your hat' : 'Choose a hat');
}
$('hat').addEventListener('click', async () => {
  openPage('hat-page');
  drawHats();
  try {
    const { Turntable } = await import('./replay/turntable');
    turntable ??= new Turntable($<HTMLCanvasElement>('hat-turn'));
    drawHats();
    if (!$('hat-page').hidden) turntable.start();
  } catch (e) { console.warn('No 3D hats:', e); document.querySelector('.hat-show')!.classList.add('none'); }
});
/** Tells everyone, if it changed. */
function sendHat() {
  const now = people.get(me());
  if (!room || !session || !now || JSON.stringify(now.hat ?? null) === JSON.stringify(wearing)) return;
  void room.send({ type: 'join', name: session.name, role: now.role, phone: phoneLabel(), ...dressed() });
}
$('hat-done').addEventListener('click', closePages);
new MutationObserver(() => { if ($('hat-page').hidden) sendHat(); }).observe($('hat-page'), { attributeFilter: ['hidden'] });

$('switch').addEventListener('click', () => {
  if (!room || !session) return;
  session.role = people.get(me())?.role === 'runner' ? 'chaser' : 'runner';
  store.set('session', session);
  void room.send({ type: 'join', name: session.name, role: session.role, phone: phoneLabel(), ...dressed() });
});
$('start').addEventListener('click', () => {
  const { runners, teams } = lineUp();
  const start = startPlace();
  if (!room || playing() || !start || !runners.length || !teams.length) return;
  const length = chosenMode();
  const mode = modeChosen();
  const { headStartMs: usual, startingCoins, freeCards, touchOnly: touch } = balance(teams.length, mode);
  const { headStartMs, timeLimitMs, captureFillMs } = FAST ?? LENGTHS[length];
  const introMs = FAST?.introMs ?? (import.meta.env.DEV && params.has('brisk') ? 1_500 : RULES.introMs);
  const setup: Setup = {
    mode, start,
    // Cancelling is only timed to the second, so a very quick restart must still come after it.
    startedAt: Math.max(Date.now(), game?.end?.how === 'cancelled' ? game.end.at + 1_000 : 0), introMs, headStartMs: !FAST && length === 'full' ? usual : headStartMs, timeLimitMs, captureFillMs, startingCoins, freeCards,
    captureM: touch ? 0 : Number($<HTMLSelectElement>('distance').value), runners, teams,
  };
  if (zombiesChosen() && network) {
    const net = network;
    const pace = import.meta.env.DEV && params.has('pace') ? Number(params.get('pace')) : length === 'practiceZombies' ? ZOMBIES.practicePace : 1;
    Object.assign(setup, { captureM: 0, freeCards: 1, headStartMs: length === 'zombies' && mode === 'wide' ? RULES.longHeadStartMs : LENGTHS[length].headStartMs, timeLimitMs: ZOMBIES.timeLimitMs * pace, zombies: { pace, radiiM: radiiFor(net.edge, runners.length + teams.flat().length), fromM: Math.ceil(reachOf(net.edge, { lat: APP.mapCentre[0], lng: APP.mapCentre[1] })) } });
  }
  void room.send({ type: 'start', setup });
});
$('again').addEventListener('click', () => { if (game) store.set('seen', game.id); keeper.forget(); render(); });
$('alert').addEventListener('click', () => {
  void room?.send({ type: 'alert', text: 'Test alert!' });
  banner('Test alert sent', 6_000, 'news', 'earlywarning');
});
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('report').textContent ?? '');
    banner('Report copied');
  } catch {
    banner('Could not copy. Press and hold the report to select it.');
  }
});
for (const role of ['runner', 'chaser'] as const) $(`bot-${role}`).addEventListener('click', () => { bots?.add(role); render(); });
$('skip').addEventListener('click', () => {
  const to = game?.z && playing() ? skipTo(game, Date.now()) : null;
  if (to) void room?.send({ type: 'zombie', game: game!.id, do: 'skip', n: to.n, at: Date.now(), ms: to.ms });
});
$('bots-still').addEventListener('click', () => {
  if (!bots) return;
  bots.still = !bots.still;
  setText($('bots-still'), bots.still ? 'Move the bots' : 'Stop the bots');
});
$('share').addEventListener('click', async () => {
  const url = location.href;
  if (navigator.share) {
    await navigator.share({ title: 'Cap the Flag', text: 'Join my party', url }).catch(() => {});
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    banner('Invite link copied');
  } catch {
    banner('Read out the party code instead');
  }
});

// ---------- Pocket mode ----------

const cover = $('cover');
let holdTimer: ReturnType<typeof setTimeout>;
const letGo = () => { clearTimeout(holdTimer); cover.classList.remove('holding'); };

$('pocket').addEventListener('click', () => { cover.hidden = false; tick(); });
cover.addEventListener('pointerdown', () => {
  cover.classList.add('holding');
  clearTimeout(holdTimer);
  holdTimer = setTimeout(() => { letGo(); cover.hidden = true; }, APP.pocketHoldMs);
});
for (const name of ['pointerup', 'pointercancel', 'pointerleave']) cover.addEventListener(name, letGo);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cover.hidden = true; });
cover.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- Locked phones ----------

document.addEventListener('visibilitychange', () => {
  if (!room || !session) return;
  if (document.visibilityState === 'hidden') {
    hiddenSince = Date.now();
    // Often the last thing a phone manages to send before it sleeps.
    void room.send({ type: 'status', hidden: true });
    keeper.save();
    store.set(`stats:${session.code}`, stats);
    return;
  }
  if (hiddenSince !== null) stats.pauses.push({ from: hiddenSince, to: Date.now() });
  // Time spent asleep is not the network's fault, so start the gap count again.
  for (const l of live.values()) l.fixHeardAt = 0;
  hiddenSince = null;
  room.wake();
  void room.send({ type: 'status', hidden: false });
  if (!practice) {
    // iPhones can stop GPS for good after a lock, so always start it again.
    stopLocation();
    stopLocation = watchLocation(onMyFix, (why) => { problem = why; render(); });
  }
  shareFix(true);
});
window.addEventListener('online', () => room?.wake());

function tick() {
  drawSky(Date.now());
  if (!room) return;
  referee(Date.now());
  checkEscape(Date.now());
  checkStray(Date.now());
  stillHere(Date.now());
  runCards(Date.now());
  runBots(Date.now());
  keeper.tick();
  shareFix(false);
  render();
}
setInterval(tick, 1_000);
setInterval(() => { if (session) store.set(`stats:${session.code}`, stats); }, 15_000);

APP.practiceSpeeds.forEach((s, i) => $<HTMLSelectElement>('speed').add(new Option(s.label, String(i))));
const toggle = $<HTMLInputElement>('practice');
toggle.checked = practice;
toggle.closest('details')!.open = practice;
toggle.addEventListener('change', () => {
  // Practice mode keeps its own saved party, so carry over what's been typed.
  const draft = {
    name: $<HTMLInputElement>('name').value,
    role: document.querySelector<HTMLInputElement>('input[name="role"]:checked')!.value,
  };
  try { sessionStorage.setItem('ctf-draft', JSON.stringify(draft)); } catch { /* storage blocked */ }
  const next = new URLSearchParams(location.search);
  if (toggle.checked) next.set('practice', ''); else next.delete('practice');
  const query = next.toString().replace('practice=', 'practice');
  const code = tidyCode($<HTMLInputElement>('code').value);
  location.replace(`${location.pathname}${query ? `?${query}` : ''}${isPartyCode(code) ? `#${code}` : ''}`);
});

/** Puts back a name and side typed just before practice mode was switched. */
function restoreDraft() {
  try {
    const draft = JSON.parse(sessionStorage.getItem('ctf-draft') ?? 'null') as { name: string; role: string } | null;
    sessionStorage.removeItem('ctf-draft');
    if (!draft) return;
    $<HTMLInputElement>('name').value = draft.name;
    document.querySelector<HTMLInputElement>(`input[name="role"][value="${draft.role === 'runner' ? 'runner' : 'chaser'}"]`)!.checked = true;
  } catch { /* storage blocked */ }
}

/** Makes up a whole game and plays its replay, without anyone having to play one. */
for (const kind of ['zombies', 'classic'] as const) $(`made-up-${kind}`).addEventListener('click', async (e) => {
  const button = e.currentTarget as HTMLButtonElement, words = button.textContent;
  button.disabled = true; button.textContent = 'Making up a game…';
  try {
    const get = async (name: string) => (await fetch(`${import.meta.env.BASE_URL}${name}.json`)).json();
    const [{ madeUpGame }, net, walks, streets] = await Promise.all([import('./replay/example'), loadNetwork(), get('streets'), get('ground').catch(() => null)]);
    const seed = import.meta.env.DEV ? Number(params.get('seed')) : 0;
    let s = seed;
    const { replay: r } = madeUpGame(kind, { net, ground: streets && readGround(streets), walks, things: Object.keys(THINGS), thing: (id) => THINGS[id]?.name ?? 'something nearby', near: (p) => nearTo(p, net.stations), photo: pretendPhoto, selfie: pretendSelfie }, seed ? () => { s = (s * 1_664_525 + 1_013_904_223) % 4_294_967_296; return s / 4_294_967_296; } : Math.random);
    const film = new Film(r, { sounds, closed: () => {} });
    if (import.meta.env.DEV) Object.assign(window, { film });
    void film.open();
  } catch (err) { console.warn('No made-up game:', err); $('made-up-note').textContent = 'That needs the internet. Check your connection and try again.'; }
  button.disabled = false; button.textContent = words;
});

drawSky(Date.now());
showChecks();
const resume = prefill();
if (!practice) tidyUp('ctf:', store.get<Session>('session')?.code ?? null);
restoreDraft();
if (resume) void enter(resume, false);
else doneLoading();
