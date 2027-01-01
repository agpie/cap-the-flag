/** Replays, from a real game on three phones: routes are swapped, the same film plays for everyone, and the lobby deletes it. */
import type { Page } from 'playwright-core';
import { base, browser, check, errors, has, join, move, phone, relay, shots, site } from './phones';

const shot = (p: Page, name: string) => (shots ? p.screenshot({ path: `${shots}/${name}.png` }) : null);
const saved = (p: Page, type: string) => p.evaluate((t) => Object.entries({ ...localStorage }).filter(([k]) => k.startsWith('ctf:log')).flatMap(([, v]) => JSON.parse(v) as { body: { type: string } }[]).filter((m) => m.body.type === t).length, type);
const [r, c, d] = [await phone(51.5117, -0.1233), await phone(51.5119, -0.1233), await phone(51.5119, -0.1236)];
const url = base.replace('?', '?fast=60000&');
await join(r.page, url, 'Rae', 'Runner');
await join(c.page, r.page.url(), 'Kit', 'Chaser');
await join(d.page, r.page.url(), 'Lou', 'Chaser');
await r.page.waitForFunction(() => document.querySelectorAll('#players li').length === 3);
await r.page.selectOption('#length', 'quick');
await r.page.selectOption('#start-at', 'here');
const play = async () => {
  await r.page.click('#start');
  await has(c.page, 'clock-label', 'Time played', 30_000);
  for (let i = 1; i <= 6; i++) { await move(r, 51.5117 + i * 0.0003, -0.1233 - i * 0.0002); await move(c, 51.5119 + i * 0.0002); await move(d, 51.5119, -0.1236 + i * 0.0002); await r.page.waitForTimeout(3_100); }
};
await play();
check((await saved(c.page, 'route')) === 0, 'nobody sends their route while the game is on');
await r.page.click('#caught'); await r.page.click('#caught');
for (const p of [r, c, d]) await p.page.waitForFunction(() => { const b = document.querySelector<HTMLButtonElement>('#keep .watch'); return b && !b.disabled; }, null, { timeout: 30_000 });
check((await saved(c.page, 'route')) === 3 && (await saved(r.page, 'route')) === 3, `afterwards, everyone has all three routes (${await saved(c.page, 'route')}, ${await saved(r.page, 'route')})`);
await c.page.locator('#keep').scrollIntoViewIfNeeded();
await shot(c.page, 'r-keep');

const cutOf = async (p: Page) => {
  await p.locator('#keep .watch').click();
  await p.waitForSelector('.film-wait', { state: 'hidden', timeout: 30_000 });
  const marks = await p.locator('.film-track i').evaluateAll((all) => all.map((e) => (e as HTMLElement).style.cssText).join('|'));
  const length = await p.locator('.film-slide').getAttribute('max');
  return `${length} ${marks}`;
};
const [one, two] = [await cutOf(c.page), await cutOf(r.page)];
check(one === two && one.length > 20, 'the runner and a chaser get the very same film');
await c.page.locator('.film-slide').evaluate((e: HTMLInputElement) => { e.value = String(Number(e.max) - 300); e.dispatchEvent(new Event('input')); });
await c.page.click('.film-play');
await c.page.waitForSelector('.film-end:not([hidden])', { timeout: 8_000 });
const swipe = async (way: 'first' | 'last') => { await c.page.click(`.film-turn:${way}-child`); await c.page.waitForTimeout(900); return c.page.evaluate(() => ({ name: document.querySelector<HTMLElement>('.film-who li:not([inert]) h3')!.textContent, time: document.querySelector('.film-board')!.textContent, up: document.querySelector('.film-board')!.classList.contains('up') })); };
const round = [await swipe('last'), await swipe('last'), await swipe('last')];
check(round.slice(0, 2).map((p) => p.name).sort().join() === 'Kit,Lou' && round[2].name === 'Rae' && round.map((p) => p.up).join() === 'true,true,false', `swiping past the last player comes back to the first, and only the runner has a time (${round.map((p) => p.name).join()})`);
check((await swipe('first')).name === round[1].name && (await swipe('last')).name === 'Rae', 'and the same backwards');
check(/^\d+:\d\d$/.test((await swipe('last'), await swipe('last'), await swipe('last')).time!), 'the board settles on a time');
await c.page.click('.film-board');
await c.page.waitForTimeout(900);
const ranks = await c.page.innerText('.film-ranks');
check(/Runners[\s\S]*1[\s\S]*Rae[\s\S]*Chasers/.test(ranks) && (await c.page.locator('.ranks-board .me span').innerText()) === 'Kit', `pressing the board opens the leaderboard, with your own place on it`);
await shot(c.page, 'r-ranks');
await c.page.keyboard.press('Escape');
await c.page.waitForTimeout(700);
check(!(await c.page.isVisible('.film-ranks')) && (await c.page.isVisible('.film-end')), 'and it goes away again');
await c.page.click('.film-who li:not([inert]) .film-badge');
check(/Distance covered/.test(await c.page.innerText('.film-who li:not([inert]) .film-more')), 'tapping a badge says what it is for');
await c.page.click('.film-who li:not([inert]) .film-badge');
check(/Rae was caught[\s\S]*Rae[\s\S]*km/.test(await c.page.innerText('.film-end')), 'it ends with how everyone did');
await shot(c.page, 'r-over');
for (const p of [c.page, r.page]) await p.locator('.film-x').evaluate((b: HTMLElement) => b.click());
check((await c.page.locator('.film').count()) === 0, 'and can be closed');

// ---------- Deleting ----------
await c.page.reload();
await c.page.waitForFunction(() => { const b = document.querySelector<HTMLButtonElement>('#keep .watch'); return b && !b.disabled; }, null, { timeout: 30_000 });
check((await cutOf(c.page)).split(' ')[0] === one.split(' ')[0], 'it is still there after a reload');
await c.page.keyboard.press('Escape');
await c.page.click('#again');
await c.page.waitForTimeout(400);
const kept = (p: Page) => p.evaluate(() => JSON.stringify([localStorage.getItem('ctf:route')]).includes('points'));
check((await saved(c.page, 'route')) === 0 && !(await kept(c.page)) && !(await c.page.isVisible('#keep')), 'going back to the lobby deletes every route on the phone');
await c.page.reload();
await c.page.waitForSelector('#loading', { state: 'hidden' });
await c.page.waitForTimeout(3_500);
check((await saved(c.page, 'route')) === 0 && !(await c.page.isVisible('#keep')), 'and they never come back');
check((await saved(r.page, 'route')) === 3 && await r.page.isVisible('#keep .watch'), 'anyone still on the last screen can keep watching');
for (const p of [r, d]) await p.page.click('#again');
await move(r, 51.5117);
await play();
await r.page.click('#caught'); await r.page.click('#caught');
await c.page.waitForFunction(() => { const b = document.querySelector<HTMLButtonElement>('#keep .watch'); return b && !b.disabled; }, null, { timeout: 30_000 });
check((await saved(c.page, 'route')) === 3, 'the next game has a replay of its own');

// ---------- Made-up games ----------
const solo = await phone(51.5117, -0.1233);
await solo.page.goto(`${base}&seed=4`);
await solo.page.click('.debug summary');
await shot(solo.page, 'r-debug');
for (const kind of ['zombies', 'classic']) {
  await solo.page.click(`#made-up-${kind}`);
  await solo.page.waitForSelector('.film', { timeout: 30_000 });
  await solo.page.waitForSelector('.film-wait', { state: 'hidden', timeout: 60_000 });
  const clips = await solo.page.locator('.film-track i').count(), long = Number(await solo.page.locator('.film-slide').getAttribute('max'));
  check(clips >= 9 && long > 60_000, `a made-up ${kind} game plays a long film (${clips} clips, ${Math.round(long / 1000)} s)`);
  await solo.page.locator('.film-slide').evaluate((e: HTMLInputElement) => { e.value = String(Number(e.max) - 300); e.dispatchEvent(new Event('input')); });
  await solo.page.click('.film-play');
  await solo.page.waitForSelector('.film-end:not([hidden])', { timeout: 15_000 });
  await solo.page.click('.film-whole');
  await solo.page.waitForSelector('.atlas-pin', { state: 'attached', timeout: 15_000 });
  const shown = () => solo.page.locator('.atlas-pin:not([hidden])').count(), all = await shown();
  await solo.page.locator('.atlas-row').nth(1).locator('button').first().click();
  check(all > 5 && (await shown()) < all, `the map of the whole game has a pin for everything, and switches to hide them (${all}, then ${await shown()})`);
  await solo.page.locator('.atlas-row').first().locator('button').first().click();
  check((await solo.page.locator('.atlas-pin:not([hidden])').evaluateAll((list) => list.filter((b) => !/^(Exit|.*Square|.*Street)/.test(b.getAttribute('aria-label')!)).length)) < all, 'and each player can be hidden');
  await shot(solo.page, `r-atlas-${kind}`);
  await solo.page.keyboard.press('Escape');
  check((await solo.page.locator('.atlas').count()) === 0 && (await solo.page.isVisible('.film-end')), 'closing it goes back to the last screen');
  await solo.page.locator('.film-x').evaluate((b: HTMLElement) => b.click());
}
check(!(await solo.page.isVisible('#game')) && (await saved(solo.page, 'route')) === 0, 'and leaves nothing behind');
check(!errors.length, `no errors ${errors.join(' ')}`);
await browser.close(); await site.close(); await relay.stop();
process.exit();
