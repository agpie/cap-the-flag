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
