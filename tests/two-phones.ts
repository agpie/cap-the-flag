/** Drives the real app as two phones: `npm run test:phones` (needs Chrome). */
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { createServer } from 'vite';
import { fakeRelay } from './fake-relay';

const shots = process.env.SHOTS;
const relay = fakeRelay();
await relay.ready;
const site = await createServer({ server: { port: 5199 }, logLevel: 'error' });
await site.listen();
const base = `http://localhost:5199/?relay=${relay.url}`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errors: string[] = [];
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'pass' : 'FAIL'}  ${what}`);
  if (!ok) process.exitCode = 1;
};

async function phone(lat: number, lng: number): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
    geolocation: { latitude: lat, longitude: lng, accuracy: 9 }, permissions: ['geolocation'],
  });
  // Map pictures come from the internet, which tests should not rely on.
  await ctx.route('**/tile.openstreetmap.org/**', (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  return { ctx, page };
}
async function join(page: Page, url: string, name: string, role: string) {
  await page.goto(url);
  await page.fill('#name', name);
  await page.getByText(role, { exact: true }).click();
  if (shots && name === 'Sam') await page.screenshot({ path: `${shots}/join.png` });
  await page.click('button[type=submit]');
  await page.waitForSelector('#game:not([hidden])');
}
const setVisible = (page: Page, state: string) =>
  page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { value: s, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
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
check((await a.page.locator('#players img, .pin img').count()) === 0, 'names are shown as plain text');

await a.ctx.setGeolocation({ latitude: 51.5122, longitude: -0.1233, accuracy: 9 });
await b.page.waitForFunction(() => /\b4\d m away/.test(document.getElementById('players')!.innerText), null, { timeout: 12000 });
check((await b.page.locator('.pin').allInnerTexts()).includes('You'), 'your own marker is on the map');
check(true, 'a move shows up on the other phone');
if (shots) await b.page.screenshot({ path: `${shots}/game.png` });

await a.page.click('#health');
await a.page.click('#alert');
await b.page.waitForSelector('#banner:has-text("Test alert!")', { timeout: 5000 });
check(true, 'an alert arrives');

await b.page.click('#pocket');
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
const has = (page: Page, id: string, text: string | RegExp, ms = 9000) =>
  page.waitForFunction(([i, t]) => new RegExp(t).test(document.getElementById(i)!.innerText), [id, text instanceof RegExp ? text.source : text] as const, { timeout: ms });
const move = (p: { ctx: BrowserContext }, lat: number) => p.ctx.setGeolocation({ latitude: lat, longitude: -0.1233, accuracy: 9 });
const pins = async (page: Page) => (await page.locator('.pin').allInnerTexts()).map((t) => t.trim()).sort().join(',');

const party = async (limit: number) => {
  const run = await phone(51.5117, -0.1233);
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
await has(g.c1.page, 'clock-label', 'Time left');
await has(g.c1.page, 'runner-state', /3[0-9]{2} m away/);
check((await pins(g.c1.page)).includes('Rae'), 'the runner appears when the chase starts');
await g.c1.page.waitForTimeout(600);
const box = await g.c1.page.locator('.pin.runner').boundingBox();
const area = await g.c1.page.locator('#map').boundingBox();
check(!!box && !!area && box.y >= 0 && box.y < area.height, 'the chaser’s map zooms to show the runner');
check((await pins(g.run.page)) === 'You', 'the runner never sees the chasers');
check(!/meter|Cat|Dev/i.test(await g.run.page.innerText('.panel')), 'the runner is told nothing about chasers or the meter');

await move(g.c1, 51.5151);
await g.c1.page.waitForTimeout(6000);
check(/within 40 m/.test(await g.c1.page.innerText('#meter-state')), 'one chaser alone cannot fill the meter');
await setVisible(g.run.page, 'hidden');
await setVisible(g.run.page, 'visible');
await g.run.page.reload();
await has(g.run.page, 'clock-label', 'Time left');
check(await g.run.page.isVisible('#caught'), 'reopening the runner’s page returns to the game');
await move(g.c2, 51.5149);
await has(g.c2.page, 'meter-state', 'Filling', 25_000);
if (shots) { await g.c2.page.screenshot({ path: `${shots}/chaser.png` }); await g.run.page.screenshot({ path: `${shots}/runner.png` }); }
await has(g.run.page, 'result', 'Caught!', 15_000);
await has(g.c1.page, 'result', 'Caught!');
await has(g.c2.page, 'result-detail', 'capture meter filled');
check((await g.run.page.innerText('#result-detail')) === (await g.c2.page.innerText('#result-detail')), 'everyone sees the same result');
if (shots) await g.run.page.screenshot({ path: `${shots}/over.png` });

// Straight into a second game, ended by touch.
for (const p of [g.run, g.c1, g.c2]) await p.page.click('#again');
await move(g.run, 51.5190);
await g.c2.page.click('#start');
await has(g.run.page, 'clock-label', 'Time left');
await g.run.page.click('#caught');
check((await g.run.page.innerText('#caught')) === 'Tap again to end the game', 'being caught needs a second tap');
await g.run.page.click('#caught');
await has(g.c1.page, 'result-detail', 'Touched');
check(true, 'a touch ends the game for everyone');

// A third, cancelled by agreement, and a fourth that runs out of time.
for (const p of [g.run, g.c1, g.c2]) await p.page.click('#again');
await g.c1.page.click('#start');
await has(g.run.page, 'clock-label', 'Head start');
await has(g.c2.page, 'clock-label', 'Head start');
for (const p of [g.run, g.c1]) { await p.page.click('#cancel'); await p.page.click('#cancel'); }
await has(g.c2.page, 'cancel', /2 of 3/);
check(await g.c2.page.isVisible('#view-game'), 'two of three is not enough to cancel');
await g.c2.page.click('#cancel');
await g.c2.page.click('#cancel');
await has(g.run.page, 'result', 'cancelled');
check(true, 'everyone agreeing cancels the game');

const h = await party(4_000);
await move(h.run, 51.5190);
await h.run.page.click('#start');
await has(h.c1.page, 'result', 'survived', 15_000);
await has(h.run.page, 'result', 'survived');
check(true, 'running out the clock is a win for the runner');

const p1 = await browser.newContext({ viewport: { width: 390, height: 780 } });
const [t1, t2] = [await p1.newPage(), await p1.newPage()];
await join(t1, 'http://localhost:5199/?practice', 'One', 'Runner');
await join(t2, t1.url(), 'Two', 'Chaser');
await t1.waitForFunction(() => /\d+ m away/.test(document.getElementById('players')!.innerText), null, { timeout: 8000 });
await t2.waitForFunction(() => /\d+ m away/.test(document.getElementById('players')!.innerText), null, { timeout: 8000 });
check(true, 'practice mode links two tabs');

check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
await browser.close();
await site.close();
await relay.stop();
process.exit();
