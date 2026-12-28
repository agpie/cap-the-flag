/** Shared by the browser tests: a local relay, the site, and simulated phones. */
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { createServer } from 'vite';
import { fakeRelay } from './fake-relay';

export const shots = process.env.SHOTS;
export const relay = fakeRelay();
await relay.ready;
export const site = await createServer({ server: { port: 5199 }, logLevel: 'error' });
await site.listen();
export const base = `http://localhost:5199/?sky=${process.env.SKY ?? 'day'}&relay=${relay.url}`;
export const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
export const errors: string[] = [];
export const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'pass' : 'FAIL'}  ${what}`);
  if (!ok) process.exitCode = 1;
};

export async function phone(lat: number, lng: number): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
    geolocation: { latitude: lat, longitude: lng, accuracy: 9 }, permissions: ['geolocation', 'camera'], reducedMotion: process.env.MOVE ? 'no-preference' : 'reduce',
  });
  // Map pictures come from the internet, which tests should not rely on.
  await ctx.route(/tile\.openstreetmap\.org|openfreemap\.org/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  return { ctx, page };
}
export async function join(page: Page, url: string, name: string, role: string) {
  await page.goto(url);
  await page.fill('#name', name);
  await page.getByText(role, { exact: true }).click();
  if (shots && name === 'Sam') await page.screenshot({ path: `${shots}/join.png` });
  await page.click('button[type=submit]');
  await page.waitForSelector('#game:not([hidden])');
  await page.waitForSelector('#loading', { state: 'hidden' });
}
export const setVisible = (page: Page, state: string) =>
  page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { value: s, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
export const has = (page: Page, id: string, text: string | RegExp, ms = 9000) =>
  page.waitForFunction(([i, t]) => new RegExp(t).test(document.getElementById(i)!.innerText), [id, text instanceof RegExp ? text.source : text] as const, { timeout: ms })
    .catch(async (e) => {
      // Says what was on screen instead, since that's usually the answer.
      console.log(`stuck  waiting for "${text}" in #${id}. On screen:\n${await page.innerText('body')}`);
      throw e;
    });
export const move = (p: { ctx: BrowserContext }, lat: number, lng = -0.1233) => p.ctx.setGeolocation({ latitude: lat, longitude: lng, accuracy: 9 });
export const pins = async (page: Page) => (await page.locator('.pin').allInnerTexts()).map((t) => t.trim()).sort().join(',');

