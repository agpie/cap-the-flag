/** Two phones and three bots play a practice game with two pairs: compasses, messages, and the cards that need two pairs. */
import type { Page } from 'playwright-core';
import { base, browser, check, errors, has, join, phone, relay, shots, site } from './phones';

const shot = (page: Page, name: string) => (shots ? page.screenshot({ path: `${shots}/${name}.png` }) : null);
const run = await phone(53.48, -2.24), chase = await phone(53.48, -2.24);
const r = run.page, c = chase.page;
const walk = (p: Page, lat: number, lng: number) => p.evaluate(([a, b]) => (window as unknown as { walkTo: (a: number, b: number) => void }).walkTo(a, b), [lat, lng]);
const tools = (p: Page, open: boolean) => p.evaluate((on) => { (document.getElementById('practice-bar') as HTMLDetailsElement).open = on; }, open);
const text = (p: Page, id: string) => p.innerText(`#${id}`);
const view = (p: Page, lat: number, lng: number, zoom: number) => p.evaluate(([a, b, z]) => (window as unknown as { gameMap: { setView(at: number[], z: number, o: object): void } }).gameMap.setView([a, b], z, { animate: false }), [lat, lng, zoom]);
await join(r, `${base}&practice&brisk`, 'Rae', 'Runner');
await join(c, r.url(), 'Zed', 'Chaser');
await r.waitForFunction(() => document.querySelectorAll('#players li').length === 2);

check(await r.isVisible('#bot-chaser') && await r.isVisible('#bot-runner'), 'a practice lobby can add bots');
await r.click('#bot-chaser');
await c.waitForFunction(() => document.querySelectorAll('#players li').length === 3);
check((await text(r, 'advice')) === '', 'one bot makes a game for three');
await shot(r, 'bots-3');
await r.click('#bot-chaser');
await r.waitForFunction(() => document.querySelectorAll('#players li').length === 4);
await r.click('#bot-chaser');
await c.waitForFunction(() => document.querySelectorAll('#players li').length === 5);
check(!(await r.isVisible('#bot-chaser')) && (await text(r, 'advice')) === '', 'three make a game for five, and then it is full');
check((await r.locator('.bot-off:visible').count()) === 3 && (await c.locator('.bot-off:visible').count()) === 0, 'only the phone that added them can take them out');
await r.locator('.bot-off:visible').last().click();
await c.waitForFunction(() => document.querySelectorAll('#players li').length === 4);
await r.click('#bot-chaser');
await c.waitForFunction(() => document.querySelectorAll('#players li').length === 5);
await shot(r, 'bots-lobby');

for (const p of [r, c]) { await tools(p, true); await p.selectOption('#speed', { label: 'Jump' }); await tools(p, false); }
await r.selectOption('#length', 'practice');
await r.click('#start');
await has(c, 'splash-words', 'compass');
await shot(c, 'bots-splash');
await has(r, 'coins', '1,000', 20_000);
await has(c, 'clock-label', 'Time played', 30_000);
if (await r.isVisible('#hand .accept')) await r.click('#hand .accept');
await tools(r, true);
await r.click('#bots-still');
await tools(r, false);
await walk(c, 51.5080, -0.1280);
await walk(r, 51.5180, -0.1120);
await has(c, 'needle', 'North-east');
check((await c.locator('.pin.runner').count()) === 0, 'chasers get a compass and no dot');
check(!(await c.isVisible('#meter')) && await c.isVisible('#chat') && !(await r.isVisible('#chat')), 'chasers have messages, and the runner does not');
await view(c, 51.512, -0.121, 14);
await c.waitForTimeout(1_200);
await shot(c, 'bots-compass');

// ---------- Messages ----------
// The bots say something of their own as the chase begins, and don't repeat themselves straight away.
await c.waitForTimeout(8_000);
check(await c.isVisible('#chat-new') && (await text(c, 'chat-new')) === '1', 'a new message is counted on the button');
await c.click('#chat');
await c.getByRole('button', { name: 'Compass', exact: true }).click();
await has(c, 'chat-body', /from you[\s\S]*bot[\s\S]*\d+° from them/, 15_000);
check(true, 'sending your compass gets one back from the other pair');
await c.fill('.chat-form input', 'Meet at Holborn <b>now</b>');
await c.press('.chat-form input', 'Enter');
await has(c, 'chat-body', 'Meet at Holborn <b>now</b>');
await c.getByRole('button', { name: 'Waypoint' }).click();
await view(c, 51.5150, -0.1200, 15);
await c.waitForTimeout(400);
await c.mouse.click(190, 330);
await c.getByRole('button', { name: 'Send it' }).click();
await c.waitForSelector('.said img');
await c.waitForTimeout(700);
await shot(c, 'bots-chat');
check((await c.locator('.said img').count()) === 1, 'a waypoint goes as a picture of the map');
const at = await c.evaluate(() => JSON.stringify((window as unknown as { gameMap: { getCenter(): object } }).gameMap.getCenter()));
await c.locator('.said:has(img)').click();
check(!(await c.isVisible('#chat-page')) && (await c.locator('.pin.waypoint').count()) === 1 && !!at, 'tapping it shows it on the map');
await view(c, 51.512, -0.121, 13.5);
await c.waitForTimeout(700);
await shot(c, 'bots-map');
const log = await r.evaluate(() => Object.entries({ ...sessionStorage }).filter(([k]) => k.startsWith('ctf:log')).map(([, v]) => v).join());
check(log.includes('"chat"') && !log.includes('Meet at Holborn'), "the runner's phone can't read any of it");

// ---------- Cards ----------
const give = async (id: string) => {
  await tools(r, true);
  await r.selectOption('#give', id);
  await tools(r, false);
  await r.click('#hand .accept');
  await r.waitForSelector('#hand', { state: 'hidden' });
};
const open = async (title: string) => { await r.locator('#tiles .tile-card', { hasText: title }).first().click(); };
const playCard = async (id: string, title: string, pair?: RegExp) => {
  await give(id);
  await open(title);
  if (pair) await r.locator('#hand .picks button', { hasText: pair }).click();
  if (id === 'cut-off') await shot(r, 'bots-choose');
  await r.locator('#hand .main').click();
  await r.locator('#hand .main').click();
};
const board = async (words: RegExp, name: string) => { await has(c, 'board', words); await c.waitForTimeout(400); await shot(c, name); await c.click('#board button'); };
/** Room for another card, by trading in whatever the free one was. */
await playCard('cut-off', 'Cut off', /Zed/);
await board(/Compass/, 'bots-cutoff');
await has(c, 'needle', 'No compass');
await c.waitForTimeout(400);
await shot(c, 'bots-cutoff-map');
check(!(await c.evaluate(() => !!document.querySelector('#needle .dial-needle'))), 'Cut off stops the compass');
await playCard('radio-silence', 'Radio silence');
await board(/No contact/, 'bots-radio');
await c.click('#chat');
await has(c, 'chat-body', /only your partner gets these/i);
await shot(c, 'bots-silent');
await c.click('#chat-page [data-close]');
await playCard('grounded', 'Grounded', /Zed/);
await board(/Trains/, 'bots-grounded');
await has(c, 'travel', /No\s*trains/);
await playCard('split-network', 'Split network', /Zed/);
await board(/Buses/, 'bots-split');
await c.waitForTimeout(500);
await shot(c, 'bots-dock');

// Where they are is saved every five seconds.
await r.waitForTimeout(5_500);
// The bots stood still, so a trap by them hits the other pair, which is Zed's.
const bot = await r.evaluate(() => { const b = JSON.parse(sessionStorage.getItem('ctf:bots')!).bots as { id: string; at: { lat: number; lng: number } }[]; const g = JSON.parse(Object.entries({ ...sessionStorage }).find(([k]) => k.startsWith('ctf:log'))![1] as string).filter((m: { body: { type: string } }) => m.body.type === 'start').at(-1).body.setup.teams as string[][]; const pair = g.find((t) => t.every((id) => b.some((x) => x.id === id)))!; return b.find((x) => x.id === pair[0])!.at; });
await give('ricochet');
await open('Ricochet');
await r.locator('#hand .main').click();
await view(r, bot.lat, bot.lng, 16);
await r.waitForTimeout(400);
const box = (await r.locator('#map').boundingBox())!;
await r.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
await r.getByRole('button', { name: 'Place it' }).click();
await board(/Ricochet[\s\S]*Map/, 'bots-ricochet');
await c.waitForSelector('#map-cover:not([hidden])');
await c.waitForTimeout(400);
await shot(c, 'bots-ricochet-map');
check(true, 'Ricochet hits the pair that did not walk into it');

await r.click('#pop-close');
await r.click('#menu');
await c.click('#menu');
await c.click('#cancel'); await c.click('#cancel');
await r.click('#cancel'); await r.click('#cancel');
for (const p of [r, c]) await has(p, 'result', 'cancelled', 15_000);
check(true, 'bots agree when people cancel');
check(!errors.length, `no errors ${errors.join(' ')}`);
await browser.close();
await site.close();
await relay.stop();
process.exit();
