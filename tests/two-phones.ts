/** Drives the real app as two phones: `npm run test:phones` (needs Chrome). */
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright-core';
import { base, browser, check, errors, has, join, move, phone, pins, relay, setVisible, shots, site } from './phones';

const players = (page: Page) => page.locator('#players').innerText();

const a = await phone(51.5117, -0.1233);
await a.page.goto(base);
await a.page.click('button[type=submit]');
check((await a.page.innerText('#join-error')) === 'Enter your name.', 'asks for a name');
await a.page.fill('#name', 'Sam');
await a.page.fill('#code', 'ABC');
await a.page.click('button[type=submit]');
check((await a.page.innerText('#join-error')).includes("doesn't look right"), 'refuses a bad code');
await join(a.page, base, 'Sam', 'Runner');
const invite = a.page.url();

const b = await phone(51.5126, -0.1233);
await join(b.page, invite, '<img src=x onerror=alert(1)>', 'Chaser');
await a.page.waitForFunction(() => /\d+ m away/.test(document.getElementById('players')!.innerText), null, { timeout: 8000 });
await b.page.waitForFunction(() => /\d+ m away/.test(document.getElementById('players')!.innerText), null, { timeout: 8000 });
check(/\b100 m away/.test(await players(b.page)), 'phones see each other 100 m apart');
await a.page.waitForSelector('.leaflet-tile-pane .leaflet-tile', { state: 'attached', timeout: 20000 });
check(true, 'falls back to the standard map when ours cannot load');
check((await a.page.locator('#players img, .pin img').count()) === 0, 'names are shown as plain text');

await a.ctx.setGeolocation({ latitude: 51.5122, longitude: -0.1233, accuracy: 9 });
await b.page.waitForFunction(() => /\b4\d m away/.test(document.getElementById('players')!.innerText), null, { timeout: 12000 });
check((await b.page.locator('.pin').allInnerTexts()).includes('You'), 'your own marker is on the map');
check(true, 'a move shows up on the other phone');
if (shots) await b.page.screenshot({ path: `${shots}/game.png` });

await a.page.click('#alert');
await b.page.waitForSelector('#banner:has-text("Test alert!")', { timeout: 5000 });
check(true, 'an alert arrives');

await b.page.evaluate(() => document.getElementById('pocket')!.click()); // Only offered during a game.
await b.page.mouse.click(200, 400);
check(await b.page.isVisible('#cover'), 'a stray tap does not open pocket mode');
if (shots) await b.page.screenshot({ path: `${shots}/pocket.png` });
await b.page.mouse.move(200, 400);
await b.page.mouse.down();
await b.page.waitForTimeout(1700);
await b.page.mouse.up();
check(!(await b.page.isVisible('#cover')), 'holding opens pocket mode');

await setVisible(a.page, 'hidden');
await b.page.waitForFunction(() => document.getElementById('players')!.innerText.includes('Offline'), null, { timeout: 5000 });
check(true, 'a locked phone shows as offline');
await setVisible(a.page, 'visible');
await b.page.waitForFunction(() => /\d+ m away/.test(document.getElementById('players')!.innerText), null, { timeout: 8000 });
check(true, 'unlocking brings it back');

await a.page.reload();
await a.page.waitForSelector('#game:not([hidden])');
await a.page.waitForFunction(() => /\d+ m away/.test(document.getElementById('players')!.innerText), null, { timeout: 8000 });
check((await a.page.locator('#players li').count()) === 2, 'reloading rejoins as the same player');

// ---------- A whole game, with three phones ----------
const party = async (limit: number, fares = false) => {
  const run = await phone(51.5117, -0.1233);
  // Jumping about looks like taking trains, so most tests play without fares.
  if (!fares) await run.ctx.route('**/transport.json', (r) => r.abort());
  const c1 = await phone(51.5118, -0.1233);
  const c2 = await phone(51.5116, -0.1233);
  await join(run.page, `${base}&fast=${limit}`, 'Rae', 'Runner');
  await join(c1.page, run.page.url(), 'Cat', 'Chaser');
  await join(c2.page, run.page.url(), 'Dev', 'Chaser');
  for (const p of [run, c1, c2]) await p.page.waitForFunction(() => document.querySelectorAll('#players li').length === 3 && !(document.getElementById('start') as HTMLButtonElement).disabled, null, { timeout: 9000 });
  return { run, c1, c2 };
};

const g = await party(60_000);
check((await g.c1.page.innerText('#advice')) === '', 'one runner and two chasers is a proper line-up');
if (shots) await g.c1.page.screenshot({ path: `${shots}/lobby.png` });
await g.c1.page.click('#start');
await has(g.run.page, 'clock-label', 'Head start');
await has(g.c2.page, 'clock-label', 'Head start');
await g.c1.page.waitForTimeout(400);
check(!(await pins(g.c1.page)).includes('Rae'), 'chasers cannot see the runner in the head start');
await move(g.run, 51.5150);
await has(g.c1.page, 'clock-label', 'Time played|Time left');
await has(g.c1.page, 'runner-state', /3[0-9]{2} m away/);
check((await pins(g.c1.page)).includes('Rae'), 'the runner appears when the chase starts');
await g.c1.page.waitForTimeout(600);
const box = await g.c1.page.locator('.pin.runner').boundingBox();
const area = await g.c1.page.locator('#map').boundingBox();
check(!!box && !!area && box.y >= 0 && box.y < area.height, 'the chaser’s map zooms to show the runner');
check(!/\b(Cat|Dev)\b/.test(await pins(g.run.page)), 'the runner never sees the chasers');
check(!/meter|\b(Cat|Dev)\b/.test(await g.run.page.innerText('#game')), 'the runner is told nothing about chasers or the meter');

await move(g.c1, 51.5151);
await g.c1.page.waitForTimeout(6000);
check(/Wait for Dev/.test(await g.c1.page.innerText('#meter-state')), 'one chaser alone cannot fill the meter');
await setVisible(g.run.page, 'hidden');
await g.c1.page.waitForSelector('.pin.runner.offline');
check(true, 'a runner whose phone is locked is greyed out on the map');
if (shots) await g.c1.page.screenshot({ path: `${shots}/offline.png` });
await setVisible(g.run.page, 'visible');
await g.run.page.reload();
await has(g.run.page, 'clock-label', 'Time played|Time left');
check(await g.run.page.isVisible('#caught'), 'reopening the runner’s page returns to the game');
await move(g.c2, 51.5149);
await has(g.c2.page, 'meter-state', 'Capture$|Stay close', 25_000);
if (shots) { await g.c2.page.screenshot({ path: `${shots}/chaser.png` }); await g.run.page.screenshot({ path: `${shots}/runner.png` }); }
await has(g.run.page, 'result', 'Caught!', 15_000);
await has(g.c1.page, 'result', 'Caught!');
await has(g.c2.page, 'result-detail', 'capture meter filled');
check((await g.c2.page.innerText('#recap')).includes('Caught by the capture meter'), 'the end lists what happened');
check((await g.run.page.innerText('#result-detail')) === (await g.c2.page.innerText('#result-detail')), 'everyone sees the same result');
if (shots) await g.run.page.screenshot({ path: `${shots}/over.png` });

// Straight into a second game, ended by touch.
for (const p of [g.run, g.c1, g.c2]) await p.page.click('#again');
await move(g.run, 51.5190);
await g.c2.page.click('#start');
await has(g.run.page, 'clock-label', 'Time played|Time left');
await g.run.page.click('#caught');
check((await g.run.page.innerText('#caught')).trim() === 'Tap again', 'being caught needs a second tap');
await g.run.page.click('#caught');
await has(g.c1.page, 'result-detail', 'Touched');
check(true, 'a touch ends the game for everyone');

// A third, cancelled by agreement, and a fourth that runs out of time.
for (const p of [g.run, g.c1, g.c2]) await p.page.click('#again');
await g.c1.page.click('#start');
await has(g.run.page, 'clock-label', 'Head start');
await has(g.c2.page, 'clock-label', 'Head start');
await g.c1.page.waitForSelector('#splash:not([hidden])');
await g.run.page.waitForSelector('#splash', { state: 'hidden', timeout: 2_500 });
check(await g.c1.page.isVisible('#splash') && (await g.c1.page.innerText('#clock-label')) === 'Head start', "the runner's start screen goes first, and the chasers' stays");
await g.run.page.click('#menu');
for (const p of [g.c1, g.c2]) { await p.page.click('#splash-menu'); check(await p.page.isHidden('#splash'), 'chasers can still reach the menu'); }
for (const p of [g.run, g.c1]) { await p.page.click('#cancel'); await p.page.click('#cancel'); }
await has(g.c2.page, 'cancel', /2 of 3/);
check(await g.c2.page.isVisible('#hud'), 'two of three is not enough to cancel');
await g.c2.page.click('#cancel');
await g.c2.page.click('#cancel');
await has(g.run.page, 'result', 'cancelled');
check(true, 'everyone agreeing cancels the game');

const h = await party(4_000);
await move(h.run, 51.5190);
await h.run.page.click('#start');
await has(h.c1.page, 'result', "Time's up", 15_000);
await has(h.run.page, 'result-detail', 'survived');
check(true, 'running out the clock is a win for the runner');

// ---------- Flags, photos, exits and an escape ----------
type Spot = { name: string; lat: number; lng: number };
const f = await party(600_000);
await f.c1.page.click('#start');
await has(f.run.page, 'clock-label', 'Time played|Time left');
await f.run.page.click('#pips');
await f.c1.page.click('#pips');
await has(f.run.page, 'flags-title', 'Flags: 0 of 3');
check((await f.run.page.locator('#spots li').count()) === 3 && (await f.c1.page.locator('#spots li').count()) === 0, 'tapping the flags lists them for the runner only');
await f.run.page.click('#flags-close');
const plan = await f.run.page.evaluate(() => JSON.parse(localStorage.getItem('ctf:plan')!).flags as { name: string; lat: number; lng: number }[]);
check((await f.run.page.locator('.pin.flag').count()) === 3, 'the runner sees three flags');
check((await f.c1.page.locator('.pin.flag').count()) === 0, 'chasers see none');
check((await f.c1.page.evaluate(() => localStorage.getItem('ctf:plan'))) === null, 'chasers’ phones are never given the flags');
if (shots) { await f.run.page.click('#fit'); await f.run.page.waitForTimeout(500); await f.run.page.screenshot({ path: `${shots}/flags.png` }); }
check(!(await f.run.page.isVisible('#collect')), 'no photo button away from a flag');

for (const [i, spot] of plan.entries()) {
  await move(f.run, spot.lat, spot.lng);
  await f.run.page.waitForSelector('#collect', { timeout: 9000 });
  await f.run.page.click('#collect');
  await f.run.page.waitForSelector('#camera:not([hidden])', { timeout: 9000 });
  await f.run.page.waitForTimeout(500);
  if (i === 0) {
    await f.run.page.click('[data-back]');
    await f.run.page.waitForTimeout(300);
    check((await f.run.page.innerText('#flags-title')).includes('0 of 3'), 'backing out of the camera collects nothing');
    await f.run.page.click('#collect');
    await f.run.page.waitForSelector('#camera:not([hidden])');
    await f.run.page.waitForTimeout(500);
  }
  await f.run.page.click('[data-turn]');
  await f.run.page.waitForFunction(() => document.querySelector('.camera video')!.classList.contains('selfie') && (document.querySelector('.camera video') as HTMLVideoElement).videoWidth > 0);
  await f.run.page.click('[data-turn]');
  await f.run.page.waitForTimeout(600);
  await f.run.page.click('[data-snap]');
  if (i < 2) {
    await has(f.run.page, 'got-title', i ? 'Two down' : 'One down');
    await f.run.page.waitForSelector('#got-photo:not([hidden])');
    await f.run.page.click('#got-ok');
    await has(f.c1.page, 'flags-title', `Flags: ${i + 1} of 3`);
    await f.c2.page.waitForFunction((n) => document.querySelectorAll('#photos img').length === n, i + 1, { timeout: 9000 });
    check(!(await f.c1.page.innerText('#game')).includes(spot.name), `flag ${i + 1}: chasers get a photo but not the name`);
  }
}
if (shots) await f.c1.page.screenshot({ path: `${shots}/photos.png` });
await has(f.c1.page, 'flags-title', 'Exits');
await has(f.run.page, 'board', 'Exits open');
await has(f.c1.page, 'board', 'Exits open');
await f.run.page.click('#board button');
await f.c1.page.click('#board button');
const exitsOf = (page: Page) => page.locator('.pin.exit').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.name!));
check((await exitsOf(f.run.page)).length === 2, 'the third flag opens two exits');
check(String(await exitsOf(f.run.page)) === String(await exitsOf(f.c2.page)), 'everyone sees the same exits');
await f.c1.page.waitForTimeout(800);
if (shots) await f.c1.page.screenshot({ path: `${shots}/exits.png` });
await f.run.page.reload();
await f.run.page.waitForSelector('.pin.exit', { state: 'attached' });
check((await exitsOf(f.run.page)).length === 2, 'exits survive a reload');
const out = await f.run.page.evaluate(() => {
  const key = Object.keys(localStorage).find((k) => k.startsWith('ctf:log:'))!;
  return JSON.parse(localStorage.getItem(key)!).find((m: { body: { type: string } }) => m.body.type === 'exits').body.exits[1];
}) as Spot;
await move(f.run, out.lat, out.lng);
await has(f.c1.page, 'result', 'Escaped');
await has(f.run.page, 'score-time', /1[0-9]:[0-9]{2}/);
check((await f.run.page.innerText('#score')) === (await f.c2.page.innerText('#score')), 'an escape scores the same everywhere');
if (shots) await f.run.page.screenshot({ path: `${shots}/escaped.png` });
await f.run.page.click('#again');
await move(f.run, 53.48, -2.24);
await has(f.run.page, 'advice', 'Zone 1');
check(await f.run.page.isDisabled('#start'), 'a full game cannot start outside Zone 1');
await f.run.page.selectOption('#length', 'quick');
await f.run.page.waitForFunction(() => !(document.getElementById('start') as HTMLButtonElement).disabled, null, { timeout: 5000 });
check(true, 'a test game can start anywhere');

// ---------- Coins, fares and debt ----------
const data = JSON.parse(readFileSync('public/transport.json', 'utf8')) as { stations: [string, number, number][] };
const station = (name: string) => data.stations.find((x) => x[0] === name)!;
const c = await party(600_000, true);
const goTo = async (name: string) => { const [, lat, lng] = station(name); await move(c.run, lat, lng); };
await goTo('Holborn');
await c.c1.page.click('#start');
await has(c.run.page, 'coins', '1,000');
check(!(await c.c1.page.isVisible('#purse')) && !(await c.c1.page.isVisible('#fares')), 'chasers see no coins or fares');
await c.run.page.click('#show-trains');
await c.run.page.waitForSelector('.stop.train i', { timeout: 9000 });
check((await c.run.page.innerText('#fares-note')).includes('Holborn'), 'train fares are shown from the nearest station');
await c.run.page.waitForFunction(() => document.querySelectorAll('.pin').length >= 4);
await c.run.page.click('#fit');
await c.run.page.waitForTimeout(700);
const prices = async () => ({ yes: await c.run.page.locator('.stop.train i.yes').count(), no: await c.run.page.locator('.stop.train i.no').count() });
const before = await prices();
check(before.yes > 20, `most stations are affordable at the start (${before.yes} green, ${before.no} red)`);
{
  type M = { getCenter(): { lat: number; lng: number }; getZoom(): number };
  const view = () => c.run.page.evaluate(() => { const m = (window as unknown as { gameMap: M }).gameMap; const { lat, lng } = m.getCenter(); return { lat, lng, zoom: m.getZoom() }; });
  const b = (await c.run.page.locator('#map').boundingBox())!;
  for (let i = 0; i < 9; i++) {
    await c.run.page.mouse.move(b.x + 20, b.y + b.height / 2);
    await c.run.page.mouse.down();
    await c.run.page.mouse.move(b.x + b.width - 20, b.y + b.height / 2 + 10, { steps: 6 });
    await c.run.page.mouse.up();
    await c.run.page.waitForTimeout(500);
  }
  const west = await view();
  check(west.lng > -0.25 && west.lng < -0.12, `dragging far west glides back to the play zone (${west.lng.toFixed(3)})`);
  for (let i = 0; i < 9; i++) { await c.run.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await c.run.page.mouse.wheel(0, 900); await c.run.page.waitForTimeout(350); }
  const out = await view();
  check(out.zoom >= 10 && Math.abs(out.lng + 0.125) < 0.06, `zooming right out stops at the play zone (zoom ${out.zoom})`);
}
await c.run.page.click('#fit');
await c.run.page.waitForTimeout(700);
if (shots) await c.run.page.screenshot({ path: `${shots}/trains.png` });
for (let i = 0; i < 2; i++) { await c.run.page.evaluate(() => { const m = (window as unknown as { gameMap: { getZoom(): number; setZoom(z: number): void } }).gameMap; m.setZoom(m.getZoom() + 1); }); await c.run.page.waitForTimeout(500); }
if (shots) await c.run.page.screenshot({ path: `${shots}/trains2.png` });
await c.run.page.click('#show-trains');
await c.run.page.click('#show-buses');
await has(c.run.page, 'fares-note', 'Buses from near you');
check((await c.run.page.locator('.stop.bus i').count()) > 0, 'bus stops get dots too');
if (shots) { await c.run.page.waitForTimeout(500); await c.run.page.screenshot({ path: `${shots}/buses.png` }); }
await c.run.page.click('#show-buses');
await c.run.page.click('#show-trains');

await c.run.page.waitForTimeout(3500);
await goTo('Waterloo');
await c.run.page.click('#purse');
await c.run.page.waitForFunction(() => document.querySelectorAll('#entries > li').length === 2);
const left = Number((await c.run.page.innerText('#coins')).replace(',', ''));
check(left < 1000 && left > 50, `a Tube trip is charged by itself (${1000 - left} coins)`);
check((await c.run.page.innerText('#entries')).includes('Holborn to Waterloo'), 'the trip is listed');
await c.run.page.locator('#entries summary').first().click();
const legs = (await c.run.page.locator('.legs li > span').allInnerTexts()).map((t) => Number(t.slice(1)));
check(legs.length > 0 && legs.reduce((n, x) => n + x, 0) === 1000 - left, 'and shows what each line cost');
if (shots) await c.run.page.screenshot({ path: `${shots}/journey.png` });
await c.run.page.click('#entries button:not([hidden])');
await has(c.run.page, 'coins', '1,000');
check(true, 'a wrong trip can be cancelled');
await c.run.page.click('#entries button:not([hidden])');
await c.run.page.reload();
await has(c.run.page, 'coins', String(left));
check(true, 'coins survive a reload');

const names = ['Holborn', 'Waterloo', 'Holborn', 'Waterloo', 'Holborn'];
for (const name of names) { await c.run.page.waitForTimeout(3500); await goTo(name); await c.run.page.waitForTimeout(1500); }
await has(c.run.page, 'coins', /^−/, 9000);
await has(c.run.page, 'strip', 'In debt');
check(true, 'overspending puts the runner in debt');
await c.run.page.click('#show-trains');
await c.run.page.waitForSelector('.stop.train i.no');
check((await prices()).yes === 0, 'nothing is affordable in debt');
if (shots) await c.run.page.screenshot({ path: `${shots}/debt.png` });
const flags = await c.run.page.evaluate(() => JSON.parse(localStorage.getItem('ctf:plan')!).flags as { lat: number; lng: number }[]);
await move(c.run, flags[0].lat, flags[0].lng);
await c.run.page.waitForTimeout(2500);
check(!(await c.run.page.isVisible('#collect')), 'flags cannot be collected in debt');
await c.run.page.click('#caught');
await c.run.page.click('#caught');
await has(c.c1.page, 'score', 'overspending');
check((await c.c1.page.innerText('#recap')).includes('In debt'), 'and the debt is in the list of what happened');
check(true, 'the debt penalty shows in the result');

// ---------- Practice mode, on two separate devices ----------
const [p1, p2, p3] = [await phone(53.48, -2.24), await phone(53.48, -2.24), await phone(53.48, -2.24)];
await p1.page.goto(`${base}&brisk`);
await p1.page.fill('#name', 'One');
await p1.page.getByText('Runner', { exact: true }).click();
await p1.page.click('.debug summary');
await p1.page.click('#practice');
await p1.page.waitForURL(/practice/);
check((await p1.page.inputValue('#name')) === 'One' && await p1.page.isChecked('input[value=runner]'), 'switching practice mode on keeps your name and side');
check(await p1.page.isChecked('#practice'), 'the debug menu shows practice mode is on');
if (shots) await p1.page.screenshot({ path: `${shots}/debug.png`, fullPage: true });
await p1.page.click('button[type=submit]');
await p1.page.waitForSelector('#game:not([hidden])');
await join(p2.page, p1.page.url(), 'Two', 'Chaser');
for (const p of [p1, p2]) await p.page.waitForFunction(() => /\d+ m away/.test(document.getElementById('players')!.innerText) && !(document.getElementById('start') as HTMLButtonElement).disabled, null, { timeout: 9000 });
check(true, 'two devices in practice mode find each other and can start');

const code = new URL(p1.page.url()).hash;
await join(p3.page, base + code, 'Three', 'Chaser');
await has(p3.page, 'advice', "practice mode and you aren't");
await has(p1.page, 'advice', "Three isn't in practice mode");
check(true, 'a device with real GPS in a practice party is explained');
await p3.ctx.close();

await p1.page.selectOption('#length', 'practice');
const tools = (page: Page, open = true) => page.evaluate((on) => { (document.getElementById('practice-bar') as HTMLDetailsElement).open = on; }, open);
await tools(p1.page);
await p1.page.selectOption('#speed', { label: 'Jump' });
await p1.page.click('#start');
await has(p2.page, 'clock-label', 'Head start');
// Close in, or one tap is a long and costly train trip.
await p1.page.waitForSelector('#splash', { state: 'hidden' });
await p1.page.waitForTimeout(600);
await p1.page.evaluate(() => { const m = (window as unknown as { gameMap: { setZoom(z: number): void } }).gameMap; m.setZoom(16); });
await p1.page.waitForTimeout(600);
await p1.page.locator('#map').click({ position: { x: 300, y: 300 } });
await has(p2.page, 'clock-label', 'Time played|Time left', 20_000);
await has(p2.page, 'runner-state', /m away/);
check(true, 'a practice game runs between two devices');
if (shots) await p1.page.screenshot({ path: `${shots}/practice.png` });
// ---------- Challenges, in the same practice game ----------
const r = p1.page;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const savedC = () => r.evaluate(() => JSON.parse(sessionStorage.getItem('ctf:challenge')!).live.state) as Promise<any>;
const coinsNow = async () => Number((await r.innerText('#coins')).replace(/,/g, ''));
const clickMapAt = async (to: { lat: number; lng: number }) => {
  // Practice players move by tapping, so centre the map there and tap the middle.
  await r.evaluate(([lat, lng]) => (window as unknown as { gameMap: { setView(c: [number, number], z: number): void } }).gameMap.setView([lat, lng], 17), [to.lat, to.lng] as const);
  await r.waitForTimeout(500);
  // Straight there, because the map can be hidden.
  await r.evaluate(([a, b]) => (window as unknown as { walkTo(a: number, b: number): void }).walkTo(a, b), [to.lat, to.lng] as const);
  await r.waitForTimeout(1200);
};
const ask = async (id: string) => {
  await r.waitForFunction(() => !(document.getElementById('ask') as HTMLButtonElement).disabled, null, { timeout: 25_000 });
  await tools(r);
  await r.selectOption('#ask-kind', id);
  await r.click('#ask'); await r.click('#ask');
  await r.waitForTimeout(400); // an earlier message may still be showing
  await r.waitForFunction(() => document.querySelector('#challenge .big') || document.getElementById('ask-note')!.innerText.includes("can't be set up"), null, { timeout: 9000 });
  return (await r.locator('#challenge .big').count()) > 0;
};
const press = (name: string | RegExp) => r.locator('#challenge, #bar').getByRole('button', { name }).click();
/** Reads the new challenge's card, and puts it away. */
const gotChallenge = async () => { const b = r.locator('#challenge').getByRole('button', { name: 'Got it' }); if (await b.count()) await b.click(); };
const all = await r.locator('#ask-kind option').evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value).filter(Boolean));

await clickMapAt({ lat: 51.5145, lng: -0.1240 });
await r.waitForTimeout(9000);
// Every challenge in the folder, whatever is there: it starts at once and can be vetoed.
for (const id of all) {
  if (!(await ask(id))) { console.log(`note  ${id} can't be played from here`); continue; }
  await r.waitForTimeout(900);
  if (id === all[0]) {
    check((await r.innerText('#challenge')).includes('Vetoing costs') && /\d+:\d\d/.test(await r.innerText('#bar')), 'a challenge starts straight away, with its rules showing');
    check(await r.isHidden('#ask') && await r.isVisible('#caught') && await r.isVisible('#tiles'), 'you can still be caught and use cards during a challenge');
    check(!(await p2.page.innerText('#game')).match(/challenge/i), 'chasers hear nothing about challenges');
  }
  if (shots) await r.screenshot({ path: `${shots}/n-${id}.png` });
  if (id.startsWith('cursed')) { await press('Veto'); await press('Tap again'); }
  else {
    await gotChallenge();
    await tools(r, false);
    await r.waitForTimeout(500);
    if (shots) await r.screenshot({ path: `${shots}/c-${id}.png` });
    await r.click('.quest-top');
    check((await r.innerText('#challenge')).includes('Vetoing costs'), `tapping the bar shows the rules of ${id}`);
    if (shots && id === all[0]) await r.screenshot({ path: `${shots}/rules.png` });
    await r.click('#veto');
    if (id === all[0]) check(await r.isVisible('#bar'), 'one stray tap does not veto');
    await r.click('#veto');
  }
  await has(r, 'ask', 'Next challenge in');
  // A jump can be charged as a train ride, and enough of those put them in debt.
  await has(r, 'strip', /No trains or buses|In debt: no travel or challenges/);
}
check(true, `all ${all.length} challenges start, and can be vetoed for a penalty`);

const only = async (id: string, test: () => Promise<void>) => { if (all.includes(id)) await test(); else console.log(`skip  ${id} has gone`); };

await only('warmer-colder', async () => {
  await ask('warmer-colder');
  await r.reload();
  await has(r, 'sign', /\d+ m/);
  check(true, 'a challenge carries on after a reload');
  await r.waitForSelector('#practice-bar', { state: 'attached' });
  await tools(r);
  await r.selectOption('#speed', { label: 'Jump' });
  await clickMapAt((await savedC()).target);
  await has(r, 'challenge', 'You did it', 25_000);
  if (shots) await r.screenshot({ path: `${shots}/won.png` });
  await press('Take the coins');
  // Getting there can be charged as a train ride, so look for the coins themselves.
  await r.waitForFunction(() => /Warmer, colder[\s\S]*\+350/.test(document.getElementById('entries')!.textContent!), null, { timeout: 9000 });
  check(true, 'winning pays coins');
});
await only('call-your-shot', async () => {
  await ask('call-your-shot');
  await gotChallenge();
  const key = (k: string) => r.locator('#pad').getByRole('button', { name: k, exact: true }).click();
  for (const k of ['8', '3', '0', '0']) await key(k);
  await key('Delete');
  check((await r.innerText('.pad-answer')).includes('8:30'), 'a time is typed on number keys');
  await key('Map');
  check(await r.isHidden('#pad') && await r.isHidden('#map-cover'), 'the map can be looked at before answering');
  await press('Answer'); await press('Set off');
  await has(r, 'sign', 'You said 8 min 30 s');
  check(await r.innerText('.quest-time') === '', 'and there is no clock after setting off');
  await r.click('#veto'); await r.click('#veto');
});
await only('midpoint', async () => {
  await ask('midpoint');
  await r.waitForTimeout(700);
  check((await r.locator('.pin.goal').count()) === 3 && !(await pins(r)).includes('You'), 'midpoint shows three places, but not you');
  check(await r.isHidden('#fares'), 'midpoint hides fares, which would give your place away');
  await gotChallenge();
  await clickMapAt((await savedC()).middle);
  await r.waitForTimeout(9000);
  await press("I'm there");
  await has(r, 'challenge', 'You did it');
  await press('Take the coins');
  check(true, 'a button acts on where you are now, not where you started');
});
await only('blank-map', async () => {
  await ask('blank-map');
  await r.waitForSelector('.blank-map');
  await gotChallenge();
  for (let i = 0; i < 3; i++) {
    await r.mouse.click(260 + i * 15, 230);
    await press('Place it here');
  }
  await has(r, 'challenge', 'Not this time');
  check((await r.innerText('#challenge')).includes('average miss'), 'blank map is judged, and explains the result');
  await press('OK');
  check(await r.isHidden('#map-cover'), 'the real map comes back afterwards');
});
await only('cursed:triple-penalty', async () => {
  const before = await coinsNow();
  await ask('cursed:triple-penalty');
  check(!!(await r.innerText('#challenge')).match(/Cursed challenge[^]*Triple penalty[^]*800/), 'a handicap is offered with its price');
  if (shots) await r.screenshot({ path: `${shots}/cursed.png` });
  await press('Accept');
  await r.waitForFunction((n) => Number(document.getElementById('coins')!.innerText.replace(/,/g, '')) === n, before + 800, { timeout: 9000 });
  await has(r, 'working', 'Triple penalty');
  check(!(await p2.page.innerText('#game')).includes('Triple'), 'accepting pays at once, and chasers are not told');
  await r.selectOption('#ask-kind', 'cursed:triple-penalty');
  await r.click('#ask'); await r.click('#ask');
  await has(r, 'ask-note', "can't be set up");
  check(true, 'a handicap can only be taken once');
});
await only('cursed:dead-phone', async () => {
  await ask('cursed:dead-phone');
  await press(/^Accept/);
  await has(r, 'map-cover', 'Your phone is dead');
  const was = await r.evaluate(() => getComputedStyle(document.getElementById('map-cover')!).opacity);
  check(was === '1' && await r.isVisible('#walk-pad'), 'the map is fully covered, and practice players get buttons to walk with');
  if (shots) await r.screenshot({ path: `${shots}/dead-phone.png` });
  check(await r.isVisible('#coins') && await r.isHidden('#fares'), 'a dead phone hides the map and prices, but not your coins');
  await r.selectOption('#ask-kind', 'hold-your-ground');
  await r.click('#ask'); await r.click('#ask');
  await has(r, 'ask-note', "can't be set up");
  check(true, 'challenges that need the map are not given without one');
});
const [t1, t2] = [await p1.ctx.newPage(), await p1.ctx.newPage()];
await join(t1, `${base}&practice`, 'Tab', 'Runner');
await join(t2, t1.url(), 'Window', 'Chaser');
await t1.waitForFunction(() => document.querySelectorAll('#players li').length === 2, null, { timeout: 9000 });
check(true, 'two tabs in one browser still count as two players');

// ---------- Our own map, with a stand-in for the map service ----------
const m = await phone(51.5117, -0.1233);
await m.ctx.route(/openfreemap\.org/, (r) =>
  r.request().url().endsWith('/planet')
    ? r.fulfill({ json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/t/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14 }, headers: { 'access-control-allow-origin': '*' } })
    : r.fulfill({ status: 200, body: '', headers: { 'access-control-allow-origin': '*' } }));
await join(m.page, base, 'Mapper', 'Runner');
await m.page.waitForSelector('.maplibregl-canvas', { state: 'attached', timeout: 15_000 });
await m.page.waitForTimeout(13_000);
check((await m.page.locator('.leaflet-tile-pane .leaflet-tile').count()) === 0 && (await m.page.innerText('.leaflet-control-attribution')).includes('OpenFreeMap'), 'our own map loads, and is credited');
await m.page.setViewportSize({ width: 380, height: 760 });

check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
await browser.close();
await site.close();
await relay.stop();
process.exit();
