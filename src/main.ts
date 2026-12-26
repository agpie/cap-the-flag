import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './style.css';
import { KeepAwake, phoneName, pretendLocation, startCompass, watchLocation } from './device';
import { distanceM } from './geo';
import { CODE_LENGTH, isPartyCode, newPartyCode, showCode, tidyCode } from './net/crypto';
import { practiceTransport } from './net/practice';
import { Room, type Fix, type Message, type Role } from './net/room';
import { countFix, duration, newStats, reportText, type Stats } from './report';
import { APP, NETWORK } from './settings';
import { phoneStorage } from './storage';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Add ?practice to the address to try the app with fake GPS and no internet. */
const practice = new URLSearchParams(location.search).has('practice');
// Practice tabs each need their own identity; real phones remember theirs.
const store = phoneStorage('ctf:', practice ? () => sessionStorage : undefined);

interface Session { code: string; name: string; role: Role }
interface Player {
  name: string; role: Role; phone: string;
  fix?: Fix; heardAt: number; hidden: boolean;
  marker?: L.Marker; circle?: L.Circle;
}

const players = new Map<string, Player>();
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
const awake = new KeepAwake(() => render());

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
  stopLocation = practice
    ? pretendLocation(onMyFix)
    : watchLocation(onMyFix, (why) => { problem = why; render(); });
  try {
    room = await Room.join(next.code, store, { onMessage, onNetwork: render, onConnected: () => shareFix(true) }, practice ? practiceTransport : undefined);
  } catch (e) {
    problem = 'Could not join the party. Reload the page to try again.';
    console.error(e);
    return render();
  }
  const mine = players.get(room.me);
  if (announce || !mine) await room.send({ type: 'join', name: next.name, role: next.role, phone: phoneName() });
  // GPS may have answered while the party was still connecting.
  if (myFix) placePlayer(room.me, myFix);
  shareFix(true);
  render();
}

function leave() {
  if (!confirm('Leave the party and stop sharing your location?')) return;
  stopLocation();
  room?.leave();
  awake.stop();
  store.set('session', null);
  location.href = location.pathname + location.search;
}

// ---------- Locations ----------

function onMyFix(fix: Fix) {
  problem = '';
  myFix = fix;
  countFix(stats, fix.acc);
  if (room) placePlayer(room.me, fix);
  shareFix(false);
  if (!centred && map) {
    centred = true;
    map.setView([fix.lat, fix.lng], 16);
  }
}

function shareFix(force: boolean) {
  if (!room || !myFix) return;
  const since = Date.now() - sentAt;
  const moved = !sentFix || distanceM(sentFix, myFix) >= NETWORK.minMoveM;
  if (!force && !(moved && since >= NETWORK.locationEveryMs) && since < NETWORK.heartbeatMs) return;
  sentAt = Date.now();
  sentFix = myFix;
  // A phone standing still may get no new readings, so vouch for the last one
  // unless GPS has reported a problem. Then its age should show.
  void room.send({ type: 'location', fix: problem ? myFix : { ...myFix, at: Date.now() } });
}

function onMessage(m: Message, replayed: boolean) {
  const known = players.get(m.from);
  const { body } = m;
  if (body.type === 'join') {
    players.set(m.from, { ...(known ?? { heardAt: 0, hidden: false }), name: body.name, role: body.role, phone: body.phone });
    if (known?.marker) drawPin(m.from);
    if (!replayed && !known && m.from !== room?.me) banner(`${body.name} joined`);
  } else if (body.type === 'alert') {
    if (!replayed && m.from !== room?.me) {
      const late = Date.now() - m.at;
      banner(`${known?.name ?? 'Someone'}: ${body.text}${late > 15_000 ? ` (sent ${duration(late)} ago)` : ''}`);
    }
  } else if (body.type === 'hello') {
    // Always answer a newcomer, but once for a burst of them.
    if (m.from !== room?.me) {
      clearTimeout(answerTimer);
      answerTimer = setTimeout(() => shareFix(true), 300);
    }
  } else if (body.type === 'status') {
    if (known) known.hidden = body.hidden;
  } else if (body.type === 'location' && m.from !== room?.me) {
    // Relays can deliver out of order, so never step back to an older place.
    if (known?.fix && known.fix.at >= body.fix.at) return;
    const now = Date.now();
    if (known?.heardAt && hiddenSince === null) {
      stats.longestSilenceMs = Math.max(stats.longestSilenceMs, now - known.heardAt);
    }
    stats.received++;
    const p = known ?? { name: 'Joining…', role: 'chaser' as Role, phone: '', heardAt: 0, hidden: false };
    p.heardAt = now;
    p.hidden = false;
    players.set(m.from, p);
    placePlayer(m.from, body.fix);
  }
  render();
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

function placePlayer(id: string, fix: Fix) {
  const p = players.get(id);
  if (!p || !map) return;
  p.fix = fix;
  const at: L.LatLngTuple = [fix.lat, fix.lng];
  if (!p.marker) {
    p.marker = L.marker(at, { keyboard: false }).addTo(map);
    p.circle = L.circle(at, { radius: fix.acc, weight: 1, fillOpacity: 0.1, interactive: false }).addTo(map);
    drawPin(id);
  }
  p.marker.setLatLng(at);
  p.circle!.setLatLng(at).setRadius(fix.acc);
}

function drawPin(id: string) {
  const p = players.get(id)!;
  // Names come from other phones, so they are only ever added as plain text.
  const pin = document.createElement('div');
  pin.className = `pin ${p.role}`;
  const label = document.createElement('span');
  label.textContent = id === room?.me ? 'You' : p.name;
  pin.append(document.createElement('b'), label);
  p.marker!.setIcon(L.divIcon({ html: pin, className: '', iconSize: [120, 44], iconAnchor: [60, 11] }));
  p.circle!.setStyle({ color: p.role === 'runner' ? '#c2410c' : '#1d4ed8' });
}

// ---------- Screen ----------

function banner(text: string) {
  const el = $('banner');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { el.hidden = true; }, 6_000);
}

function playerState(id: string, p: Player): { text: string; old: boolean } {
  if (id === room?.me) {
    if (problem) return { text: problem, old: true };
    return myFix ? { text: `You, GPS within ${Math.round(myFix.acc)} m`, old: false } : { text: 'Waiting for GPS…', old: true };
  }
  if (!p.fix) return { text: 'No location yet', old: true };
  const age = Date.now() - p.fix.at;
  const away = myFix ? `${Math.round(distanceM(myFix, p.fix))} m away` : 'On the map';
  if (p.hidden) return { text: `Offline, last seen ${duration(age)} ago`, old: true };
  if (age > NETWORK.staleAfterMs) return { text: `Last seen ${duration(age)} ago`, old: true };
  return { text: away, old: false };
}

let queued = false;
function render() {
  if (queued) return;
  queued = true;
  setTimeout(() => { queued = false; draw(); }, 50);
}

function draw() {
  if (!session) return;
  const list = [...players].map(([id, p]) => {
    const { text, old } = playerState(id, p);
    if (id !== room?.me) p.marker?.getElement()?.querySelector('.pin')?.classList.toggle('old', old);
    const li = document.createElement('li');
    const dot = document.createElement('span');
    dot.className = `dot ${p.role}`;
    const who = document.createElement('span');
    who.className = 'who';
    who.textContent = p.name;
    const state = document.createElement('span');
    state.className = `state${old ? ' old' : ''}`;
    state.textContent = text;
    li.append(dot, who, state);
    return li;
  });
  $('players').replaceChildren(...list);

  const relays = room?.relays() ?? [];
  const open = relays.filter((r) => r.state === 'open').length;
  $('health').textContent =
    `${open ? `Connected to ${open} of ${relays.length} relays` : 'Not connected, trying again…'} · ` +
    (awake.on ? 'screen staying on' : 'screen may lock') +
    (room?.unsent ? ` · ${room.unsent} waiting to send` : '');
  $('report').textContent = reportText(
    stats,
    { phone: phoneName(), awake: awake.on, heading, relays, unsent: room?.unsent ?? 0 },
    Date.now(),
  );
}

$('leave').addEventListener('click', leave);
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
  for (const p of players.values()) if (p.heardAt) p.heardAt = Date.now();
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
  shareFix(false);
  render();
}
setInterval(tick, 1_000);
setInterval(() => { if (session) store.set(`stats:${session.code}`, stats); }, 15_000);

showChecks();
const resume = prefill();
if (resume) void enter(resume, false);
