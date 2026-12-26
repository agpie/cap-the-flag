import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './style.css';
import { KeepAwake, phoneName, pretendLocation, Sounds, startCompass, watchLocation } from './device';
import {
  clockEnd, clockStart, closeness, endOf, everyone, pairUp, phaseOf, replay, scoreOf, steadyPosition, stepMeter,
  teamAdvice, type Closeness, type Ending, type Game, type Person, type Phase, type Setup,
} from './game';
import { distanceM } from './geo';
import { CODE_LENGTH, isPartyCode, newPartyCode, showCode, tidyCode } from './net/crypto';
import { practiceTransport } from './net/practice';
import { Room, type Fix, type Message, type Role } from './net/room';
import { countFix, duration, newStats, reportText, type Stats } from './report';
import { APP, LENGTHS, NETWORK, RULES, TRACKING } from './settings';
import { phoneStorage } from './storage';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Add ?practice to the address to try the app with fake GPS and no internet. */
const params = new URLSearchParams(location.search);
const practice = params.has('practice');
/** Development only: ?fast plays a whole game in under a minute. */
const FAST = import.meta.env.DEV && params.has('fast')
  ? { headStartMs: 3_000, timeLimitMs: Number(params.get('fast')) || 40_000, captureFillMs: 4_000 }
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

const live = new Map<string, Live>();
const pins = new Map<string, Pin>();
const names = new Map<string, string>();
let people = new Map<string, Person>();
let game: Game | null = null;
let room: Room | null = null;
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

// ---------- Joining ----------

function showChecks() {
  const list = $('checks');
  const add = (ok: boolean | null, text: string) => {
    const li = document.createElement('li');
    li.className = ok === null ? 'todo' : ok ? '' : 'warn';
    li.textContent = text;
    list.append(li);
  };
  add('geolocation' in navigator && isSecureContext, 'Location is supported');
  add(KeepAwake.supported, KeepAwake.supported
    ? 'This phone can keep its screen on'
    : 'This browser cannot keep the screen on. Update your phone, or set auto-lock to never while you play.');
  add(null, 'Turn off Low Power Mode or Battery Saver before you play');
}

function prefill() {
  const saved = store.get<Session>('session');
  const invited = tidyCode(location.hash.slice(1));
  if (saved) {
    $<HTMLInputElement>('name').value = saved.name;
    document.querySelector<HTMLInputElement>(`input[value="${saved.role}"]`)?.click();
  }
  if (isPartyCode(invited)) $<HTMLInputElement>('code').value = showCode(invited);
  return saved && (!invited || invited === saved.code) ? saved : null;
}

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
  startCompass((d) => { heading = d; });
  const next = { code: typed || newPartyCode(), name, role };
  void enter(next, true);
});

async function enter(next: Session, announce: boolean) {
  session = next;
  store.set('session', next);
  history.replaceState(null, '', `${location.pathname}${location.search}#${next.code}`);
  stats = store.get<Stats>(`stats:${next.code}`) ?? newStats(Date.now());
  $('join').hidden = true;
  $('game').hidden = false;
  $('party').textContent = showCode(next.code);
  startMap();
  awake.start();
  if (practice) {
    const walker = pretendLocation(onMyFix);
    stopLocation = walker.stop;
    map!.on('click', (e) => walker.walkTo(e.latlng));
  } else {
    stopLocation = watchLocation(onMyFix, (why) => { problem = why; render(); });
  }
  try {
    room = await Room.join(next.code, store, { onMessage, onNetwork: render, onConnected: () => shareFix(true) }, practice ? practiceTransport : undefined);
  } catch (e) {
    problem = 'Could not join the party. Reload the page to try again.';
    console.error(e);
    return render();
  }
  sync();
  if (announce || !people.has(room.me)) await room.send({ type: 'join', name: next.name, role: next.role, phone: phoneName() });
  shareFix(true);
  render();
}

async function leave() {
  const warning = playing() && (amRunner() || amChaser())
    ? 'A game is on. Leave it and stop sharing your location?'
    : 'Leave the party and stop sharing your location?';
  if (!confirm(warning)) return;
  stopLocation();
  awake.stop();
  await room?.send({ type: 'leave' });
  // Give the relays a moment to hear it before the page goes.
  await new Promise((r) => setTimeout(r, 600));
  room?.leave();
  store.set('session', null);
  location.href = location.pathname + location.search;
}

// ---------- Locations ----------

function onMyFix(fix: Fix) {
  problem = '';
  myFix = fix;
  if (room) keepFix(liveOf(room.me), fix);
  countFix(stats, fix.acc);
  shareFix(false);
  if (!centred && map) {
    centred = true;
    map.setView([fix.lat, fix.lng], 16);
  }
}

function keepFix(l: Live, fix: Fix) {
  l.fixes.push(fix);
  const oldest = Date.now() - TRACKING.averageOverMs;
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
  ({ people, game } = replay(room.messages));
  for (const [id, p] of people) names.set(id, p.name);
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
    case 'caught':
    case 'cancel':
      sync();
      if (mine) break;
      if (body.type === 'join' && !known) banner(`${body.name} joined`);
      if (body.type === 'leave' && known) banner(`${nameOf(m.from)} left`);
      if (body.type === 'cancel' && playing() && game?.id === body.game) {
        banner(`${nameOf(m.from)} wants to cancel the game`);
        sounds.play([440, 440]);
      }
      break;
    case 'alert':
      if (!mine) {
        const late = Date.now() - m.at;
        banner(`${nameOf(m.from)}: ${body.text}${late > 15_000 ? ` (sent ${duration(late)} ago)` : ''}`);
        sounds.play([660, 880]);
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
    }
  }
  render();
}

// ---------- The runner's phone is the referee ----------

let meter = { game: '', value: 0 };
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
  if (since < 5_000) meter.value = stepMeter(meter.value, since, state, game.captureFillMs);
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

// ---------- Map ----------

function startMap() {
  if (map) return;
  map = L.map('map', { zoomControl: true }).setView(APP.mapCentre, APP.mapZoom);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  new ResizeObserver(() => map?.invalidateSize()).observe($('map'));
}

/** Who should be on this phone's map right now. */
function onMap(id: string): boolean {
  if (!lastFix(id)) return false;
  if (id === me()) return true;
  if (!playing()) return people.has(id);
  if (!amRunner() && !amChaser()) return false; // arrived mid-game
  if (amRunner()) return game!.runners.includes(id);
  if (!game!.runners.includes(id)) return everyone(game!).includes(id);
  if (phase() !== 'run' || lastFix(id)!.at < clockStart(game!)) return false;
  return id === shownRunner();
}

/** Of a pair of runners, the one whose phone updated last. */
function shownRunner(): string | null {
  let best: string | null = null;
  for (const id of game?.runners ?? []) {
    const at = lastFix(id)?.at ?? 0;
    if (at >= clockStart(game!) && at > (best ? lastFix(best)!.at : 0)) best = id;
  }
  return best;
}

const roleOf = (id: string): Role =>
  playing() && game ? (game.runners.includes(id) ? 'runner' : 'chaser') : people.get(id)?.role ?? 'chaser';

function drawMap() {
  if (!map) return;
  const ids = new Set([me(), ...live.keys()].filter((id) => id && onMap(id)));
  for (const [id, pin] of pins) {
    if (ids.has(id)) continue;
    pin.marker.remove();
    pin.circle.remove();
    pins.delete(id);
  }
  for (const id of ids) {
    const fix = lastFix(id)!;
    const at: L.LatLngTuple = [fix.lat, fix.lng];
    let pin = pins.get(id);
    if (!pin) {
      pin = {
        marker: L.marker(at, { keyboard: false, interactive: false }).addTo(map),
        circle: L.circle(at, { radius: fix.acc, weight: 1, fillOpacity: 0.1, interactive: false }).addTo(map),
        look: '',
      };
      pins.set(id, pin);
    }
    pin.marker.setLatLng(at);
    pin.circle.setLatLng(at).setRadius(fix.acc);
    const old = id !== me() && placeState(id).old;
    const look = `${roleOf(id)}|${nameOf(id)}|${old}`;
    if (look === pin.look) continue;
    pin.look = look;
    // Names come from other phones, so they are only ever added as plain text.
    const el = document.createElement('div');
    el.className = `pin ${roleOf(id)}${old ? ' old' : ''}`;
    const label = document.createElement('span');
    label.textContent = nameOf(id);
    el.append(document.createElement('b'), label);
    pin.marker.setIcon(L.divIcon({ html: el, className: '', iconSize: [120, 44], iconAnchor: [60, 11] }));
    pin.circle.setStyle({ color: roleOf(id) === 'runner' ? '#c2410c' : '#1d4ed8' });
  }
}

/** Zooms so everyone this phone can see is on screen. */
function showEveryone() {
  const spots = [...pins.values()].map((p) => p.marker.getLatLng());
  if (map && spots.length) map.fitBounds(L.latLngBounds(spots), { padding: [50, 50], maxZoom: 17 });
}

// ---------- Screen ----------

function banner(text: string) {
  const el = $('banner');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { el.hidden = true; }, 6_000);
}

const isHere = (id: string) => id === me() || Date.now() - (live.get(id)?.heardAt ?? 0) < 45_000;

function placeState(id: string): { text: string; old: boolean } {
  if (id === me()) {
    if (problem) return { text: problem, old: true };
    return myFix ? { text: `GPS within ${Math.round(myFix.acc)} m`, old: false } : { text: 'Waiting for GPS…', old: true };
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
      const make = (tag: string, cls: string) => {
        const el = document.createElement(tag);
        el.className = cls;
        li!.append(el);
        return el;
      };
      make('span', 'dot');
      make('span', 'who');
      make('span', 'state');
      const team = make('button', 'team') as HTMLButtonElement;
      team.type = 'button';
      team.addEventListener('click', () => { pairOf.set(id, 1 - (pairOf.get(id) ?? 0)); render(); });
    }
    if (list.children[i] !== li) list.insertBefore(li, list.children[i] ?? null);
    const [dot, who, state, team] = li.children as unknown as HTMLElement[];
    const { text, old } = placeState(id);
    dot.className = `dot ${roleOf(id)}`;
    setText(who, id === me() ? `${session!.name} (you)` : nameOf(id));
    setText(state, text);
    state.className = `state${old ? ' old' : ''}`;
    team.hidden = !(pairs && roleOf(id) === 'chaser');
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
  const runners = here.filter((id) => people.get(id)!.role === 'runner');
  const chasers = here.filter((id) => people.get(id)!.role === 'chaser');
  const pairs = chasers.length >= 4;
  if (pairs) pairUp(chasers).forEach((t, i) => t.forEach((id) => { if (!pairOf.has(id)) pairOf.set(id, i); }));
  const teams = pairs
    ? [0, 1].map((n) => chasers.filter((id) => (pairOf.get(id) ?? 0) === n)).filter((t) => t.length)
    : chasers.length ? [chasers] : [];
  return { runners, chasers, teams, pairs };
}

function drawLobby() {
  const { runners, chasers, teams, pairs } = lineUp();
  drawList($('players'), [...people.keys()], pairs);
  setText($('switch'), people.get(me())?.role === 'runner' ? 'Be a chaser instead' : 'Be a runner instead');
  const busy = playing();
  const uneven = pairs && teams.some((t) => t.length !== 2) ? 'Each pair needs two chasers. Tap Pair A or B to move someone.' : null;
  setText($('advice'), busy ? 'A game is on. You can join the next one.' : teamAdvice(runners.length, chasers.length) ?? uneven ?? '');
  $<HTMLButtonElement>('start').disabled = busy || !runners.length || !chasers.length || runners.length > 2 || chasers.length > 4;
}

function drawGame(now: number) {
  const g = game!;
  const head = phase() === 'head';
  const runner = amRunner();
  setText($('clock-label'), head ? 'Head start' : 'Time left');
  setText($('clock'), timeText((head ? clockStart(g) : clockEnd(g)) - now));
  setText($('orders'), runner
    ? head ? "Get away. The chasers can't see you yet." : 'The chasers can see you. Keep your distance.'
    : head ? "Stay at the start. You'll see the runner when this reaches zero." : 'Find the runner, and stay with your partner.');
  show('caught', runner);
  show('chase', !runner && !head);
  // Runners are never told anything about where the chasers are.
  const mates = runner ? g.runners : g.teams.flat();
  drawList($('mates'), mates, false);
  if (runner || head) return;

  const seen = shownRunner();
  const away = seen ? placeState(seen) : null;
  const gone = g.runners.every((id) => live.get(id)?.hidden || !isHere(id));
  setText($('runner-state'), seen ? `${nameOf(seen)}: ${away!.text}` : gone ? 'The runner is offline' : "Waiting for the runner's location…");
  const latest = g.runners
    .map((id) => live.get(id)?.meter)
    .filter((m) => m?.game === g.id && now - m.at < 45_000)
    .sort((a, b) => b!.value - a!.value)[0];
  const share = Math.round(((latest?.value ?? 0) / g.captureFillMs) * 100);
  const bar = $('meter');
  (bar.firstElementChild as HTMLElement).style.width = `${share}%`;
  bar.setAttribute('aria-valuenow', String(share));
  const paused = !latest || latest.state === 'unknown';
  bar.classList.toggle('paused', paused);
  setText($('meter-state'),
    paused ? 'Meter paused: a location is uncertain'
    : latest.state === 'near' ? `Filling: ${share}%`
    : `Everyone must be within ${g.captureM} m`);
}

function drawOver(now: number) {
  const g = game!;
  const end = endOf(g, now)!;
  const score = duration(scoreOf(g, now));
  const title: Record<Ending, string> = {
    touch: 'Caught!', meter: 'Caught!', survived: 'The runner survived!', cancelled: 'Game cancelled',
  };
  const detail: Record<Ending, string> = {
    touch: `Touched by a chaser. Score: ${score}`,
    meter: `The capture meter filled up. Score: ${score}`,
    survived: `They lasted the whole game. Score: ${score}`,
    cancelled: 'Everyone agreed to stop.',
  };
  setText($('result'), title[end.how]);
  setText($('result-detail'), detail[end.how]);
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
    const count = `(${votes.length} of ${everyone(game!).length})`;
    setText(button, voted ? `Waiting for others ${count}` : votes.length ? `Agree to cancel ${count}` : 'Cancel game');
  }
}

/** Sounds and screens for the moments when the game changes. */
function onPhaseChange(from: Phase | null, to: Phase) {
  if (from === null || !(amRunner() || amChaser())) return;
  if (to === 'head') {
    sounds.play([523, 659, 784], [300]);
  } else if (to === 'run') {
    shareFix(true);
    sounds.play([784, 784, 1047], [200, 100, 200, 100, 400]);
    banner(amRunner() ? 'The chasers can see you now' : 'The chase is on!');
  } else if (to === 'over') {
    $('cover').hidden = true;
    sounds.play([784, 659, 523, 392], [500, 150, 500, 150, 800]);
    shareFix(true);
  }
}

let queued = false;
function render() {
  if (queued) return;
  queued = true;
  setTimeout(() => { queued = false; draw(); }, 50);
}

function draw() {
  if (!session) return;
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
  show('view-game', on);
  show('view-over', over);
  show('view-lobby', !on && !over);
  if (on) drawGame(now);
  else if (over) drawOver(now);
  else drawLobby();
  drawCancel();
  if (armed !== $('caught')) setText($('caught'), "I've been caught");
  drawMap();
  // The runner's first location is what chasers have been waiting for.
  if (at === 'run' && amChaser() && framed !== game!.id && shownRunner()) {
    framed = game!.id;
    showEveryone();
  }

  const relays = room?.relays() ?? [];
  const open = relays.filter((r) => r.state === 'open').length;
  setText($('health'),
    `${open ? `Connected to ${open} of ${relays.length} relays` : 'Not connected, trying again…'} · ` +
    (awake.on ? 'screen staying on' : 'screen may lock') +
    (room?.unsent ? ` · ${room.unsent} waiting to send` : ''));
  setText($('report'), reportText(
    stats,
    { phone: phoneName(), awake: awake.on, heading, relays, unsent: room?.unsent ?? 0 },
    now,
  ));
  setText($('cover-note'), on ? `${at === 'head' ? 'Head start' : 'Time left'} ${timeText((at === 'head' ? clockStart(game!) : clockEnd(game!)) - now)}` : '');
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
    setText(button, question);
    timer = setTimeout(() => { if (armed === button) armed = null; render(); }, 4_000);
  });
}
tapTwice('caught', 'Tap again to end the game', () => {
  if (game && playing()) void room?.send({ type: 'caught', game: game.id, how: 'touch', at: Date.now() });
});
tapTwice('cancel', 'Tap again to confirm', () => {
  if (game && playing()) void room?.send({ type: 'cancel', game: game.id });
});

for (const [value, l] of Object.entries(LENGTHS)) $<HTMLSelectElement>('length').add(new Option(l.label, value));
for (const m of [RULES.captureDistanceM, RULES.captureFallbackM]) $<HTMLSelectElement>('distance').add(new Option(`${m} m`, String(m)));

$('fit').addEventListener('click', showEveryone);
$('switch').addEventListener('click', () => {
  if (!room || !session) return;
  session.role = people.get(me())?.role === 'runner' ? 'chaser' : 'runner';
  store.set('session', session);
  void room.send({ type: 'join', name: session.name, role: session.role, phone: phoneName() });
});
$('start').addEventListener('click', () => {
  const { runners, teams } = lineUp();
  if (!room || playing() || !runners.length || !teams.length) return;
  const { headStartMs, timeLimitMs, captureFillMs } = FAST ?? LENGTHS[$<HTMLSelectElement>('length').value as keyof typeof LENGTHS];
  const setup: Setup = {
    startedAt: Date.now(), headStartMs, timeLimitMs, captureFillMs,
    captureM: Number($<HTMLSelectElement>('distance').value), runners, teams,
  };
  void room.send({ type: 'start', setup });
});
$('again').addEventListener('click', () => { if (game) store.set('seen', game.id); render(); });
$('leave').addEventListener('click', () => void leave());
$('alert').addEventListener('click', () => {
  void room?.send({ type: 'alert', text: 'Test alert!' });
  banner('Test alert sent');
});
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('report').textContent ?? '');
    banner('Report copied');
  } catch {
    banner('Could not copy. Press and hold the report to select it.');
  }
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
  $('cover-clock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (!room) return;
  referee(Date.now());
  shareFix(false);
  render();
}
setInterval(tick, 1_000);
setInterval(() => { if (session) store.set(`stats:${session.code}`, stats); }, 15_000);

showChecks();
const resume = prefill();
if (resume) void enter(resume, false);
