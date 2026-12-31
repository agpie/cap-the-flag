/** Plays a whole game with one runner and two pairs of chasers. */
import type { Page } from 'playwright-core';
import { base, browser, check, errors, has, join, move, phone, relay, shots, site } from './phones';

const shot = (page: Page, name: string) => (shots ? page.screenshot({ path: `${shots}/${name}.png` }) : null);
const at = 51.5145;
const names = ['Amy', 'Bob', 'Cat', 'Dev'];
const run = await phone(at, -0.1240);
const chasers = await Promise.all(names.map((_, i) => phone(at + (i + 1) * 0.00001, -0.1240)));
const r = run.page, [a, b, c, d] = chasers.map((p) => p.page);
// Jumping about looks like taking trains, so this is played without fares.
await run.ctx.route('**/transport.json', (route) => route.abort());
await join(r, `${base}&fast=1500000`, 'Rae', 'Runner');
for (const [i, p] of chasers.entries()) await join(p.page, r.url(), names[i], 'Chaser');
await r.waitForFunction(() => document.querySelectorAll('#players li').length === 5 && !(document.getElementById('start') as HTMLButtonElement).disabled, null, { timeout: 20_000 });
check((await r.locator('#players .team:visible').allInnerTexts()).sort().join() === 'Pair A,Pair A,Pair B,Pair B', 'four chasers are split into two pairs');
check((await r.innerText('#advice')) === '', 'one runner and two pairs is a proper game');
check(!(await r.locator('#distance').isVisible()) && await r.locator('#zones').isVisible(), 'there is a choice of map, and no capture distance');
await shot(r, '5-lobby');

await r.selectOption('#start-at', { index: 0 });
await r.click('#start');
await a.waitForSelector('#splash:not([hidden])');
await Promise.all([a, b, c, d].map((p) => has(p, 'splash-words', 'touch them')));
await shot(a, '5-splash');
const mates = await Promise.all([a, b, c, d].map(async (p) => (await p.innerText('#splash-words')).match(/Stay with (\w+)/)?.[1]));
check(mates.every((m, i) => m && mates[names.indexOf(m)] === names[i]), `each chaser is told their partner (${mates.join()})`);
await has(r, 'clock-label', 'Time played', 15_000);
await has(r, 'coins', '1,000');
await r.waitForSelector('#tiles .tile-card, #hand .accept');
check(true, 'the runner starts with 1,000 coins and a free card');
if (await r.isVisible('#hand .accept')) await r.click('#hand .accept');
// Everyone is standing together, for far longer than a meter would take to fill.
await r.waitForTimeout(7_000);
check((await r.innerText('#clock-label')) === 'Time played' && !(await a.isVisible('#meter')), 'standing next to the runner is not enough, and there is no meter');
check((await a.locator('.pin.runner').count()) === 0 && await a.isVisible('#needle'), 'chasers have a compass instead of a dot');
await shot(a, '5-chaser');

const plan = await r.evaluate(() => JSON.parse(localStorage.getItem('ctf:plan')!).flags as { lat: number; lng: number }[]);
for (const [i, f] of plan.entries()) {
  await move(run, f.lat, f.lng);
  await r.waitForSelector('#collect', { timeout: 9_000 });
  await r.click('#collect');
  await r.waitForSelector('#camera:not([hidden])');
  await r.waitForTimeout(600);
  await r.click('[data-snap]');
  if (i < 2) { await has(r, 'got-title', i ? 'Two down' : 'One down'); await r.click('#got-ok'); }
}
for (const p of [r, a, d]) await has(p, 'board', 'Exits open', 15_000);
await shot(r, '5-exits');
check((await r.locator('.pin.exit').count()) === 3 && (await d.locator('.pin.exit').count()) === 3, 'two pairs mean three exits');
await r.click('#board button');
await r.waitForTimeout(500);
await shot(r, '5-map');
await r.click('#caught');
await r.click('#caught');
for (const p of [r, a, b, c, d]) await has(p, 'result', 'Caught', 15_000);
check(new Set(await Promise.all([r, a, b, c, d].map((p) => p.innerText('#score')))).size === 1, 'a touch by either pair ends it, with the same score on all five phones');
check(!errors.length, `no errors ${errors.join(' ')}`);
await browser.close();
await site.close();
await relay.stop();
process.exit();
