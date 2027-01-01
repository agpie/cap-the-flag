/** Two phones and seven bots play Zombies, twenty times faster than a real game. */
import type { Page } from 'playwright-core';
import { base, browser, check, errors, has, join, phone, relay, shots, site } from './phones';

const shot = (page: Page, name: string) => (shots ? page.screenshot({ path: `${shots}/${name}.png` }) : null);
const r = (await phone(53.48, -2.24)).page, c = (await phone(53.48, -2.24)).page;
const walk = (p: Page, at: { lat: number; lng: number }) => p.evaluate(([a, b]) => (window as unknown as { walkTo: (a: number, b: number) => void }).walkTo(a, b), [at.lat, at.lng]);
const tools = (p: Page, open: boolean) => p.evaluate((on) => { (document.getElementById('practice-bar') as HTMLDetailsElement).open = on; }, open);
const text = (p: Page, id: string) => p.innerText(`#${id}`);
/** Everything a phone has heard that's kept. */
const log = (p: Page) => p.evaluate(() => JSON.parse(Object.entries({ ...sessionStorage }).find(([k]) => k.startsWith('ctf:log'))![1] as string) as { from: string; body: Record<string, any> }[]);
const bots = () => r.evaluate(() => JSON.parse(sessionStorage.getItem('ctf:bots')!).bots as { id: string; name: string; role: string; at: { lat: number; lng: number } }[]);
await join(r, `${base}&practice&brisk&pace=0.05`, 'Rae', 'Runner');
await join(c, r.url(), 'Zed', 'Chaser');
await r.waitForFunction(() => document.querySelectorAll('#players li').length === 2);
await r.selectOption('#length', 'practiceZombies');
await has(r, 'advice', 'at least two runners');
check(await r.isVisible('label:has(#zones)') && !(await r.isVisible('label:has(#distance)')), 'Zombies has its own settings and advice');
for (let i = 0; i < 6; i++) await r.click('#bot-runner');
await r.click('#bot-chaser');
await r.waitForFunction(() => document.querySelectorAll('#players li').length === 9 && !(document.getElementById('start') as HTMLButtonElement).disabled, null, { timeout: 20_000 });
check((await text(r, 'advice')) === '' && (await r.locator('.team:visible').count()) === 0, 'nine players with two chasers is a proper game, with no pairs');
await shot(r, 'z-lobby');
for (const p of [r, c]) { await tools(p, true); await p.selectOption('#speed', { label: 'Jump' }); await tools(p, false); }
// They still spread out during the head start, and then hold still.
await r.locator('#bots-still').evaluate((e: HTMLElement) => e.click());
await r.click('#start');
await has(r, 'splash-words', 'last one caught wins');
await shot(r, 'z-splash');
await has(c, 'splash-words', 'Everyone you catch joins you');
await has(r, 'coins', '1,000', 20_000);
await walk(r, { lat: 51.5195, lng: -0.1500 });
await has(c, 'clock-label', 'Time played', 30_000);
if (await r.isVisible('#hand .accept')) await r.click('#hand .accept');
check(!(await c.isVisible('#pips')) && (await text(c, 'z-left')).startsWith('7 left') && (await text(r, 'z-left')).startsWith('7 left'), 'both sides see how many runners are left');
await c.waitForFunction(() => document.querySelectorAll('.pin.blip').length === 7);
check((await r.locator('.pin.blip').count()) === 0 && !/Rae|bot/.test((await c.locator('.pin.blip').allInnerTexts()).join()), 'the first sweep shows the chasers seven dots with no names');
await shot(c, 'z-sweep');
await shot(r, 'z-runner');
check(/Nobody near[\s\S]*250 m|reach 300 m/.test(await text(c, 'needle')), 'a compass only reaches so far');

// ---------- Catching ----------
await walk(c, await bots().then((all) => { const b = all.find((x) => x.role === 'runner')!; return { lat: b.at.lat - 0.0012, lng: b.at.lng }; }));
await has(c, 'needle', /Nearby|North/);
await c.waitForTimeout(400);
await shot(c, 'z-compass');
check((await c.locator('.to-runner').count()) === 1, 'it points at a runner nearby');
const first = (await bots()).find((x) => x.role === 'runner')!;
await walk(c, first.at);
await has(c, 'z-left', '6 left', 20_000);
await has(r, 'z-left', '6 left');
check(true, 'a bot owns up when it is caught, and everyone is told');
await c.click('#zbar');
await has(c, 'flags', new RegExp(`${first.name} \\(bot\\)[\\s\\S]*Caught at`));
await shot(c, 'z-players');
await c.click('#flags-close');
await c.click('#chat');
check(await c.isVisible('#chat-page'), 'chasers can message each other');
await c.click('#chat-page [data-close]');

// ---------- Challenges between runners ----------
const ask = async (kind: string) => {
  await r.locator('#ask-kind').evaluate((e: HTMLSelectElement, v) => { e.value = v; }, `together:${kind}`);
  await r.click('#ask'); await r.click('#ask');
};
await ask('potato');
await has(r, 'board', 'Hot potato', 15_000);
await shot(r, 'z-event');
await r.click('#board button');
const inPotato = async () => (await log(r)).filter((m) => m.body.do === 'event').at(-1)!.body;
check((await inPotato()).kind === 'potato', 'a runner can draw a challenge for everyone');

// ---------- Zone and bonus ----------
await r.waitForFunction(() => document.querySelectorAll('.leaflet-overlay-pane path[stroke="#00706b"]').length === 1, null, { timeout: 60_000 });
await r.evaluate(() => (window as unknown as { gameMap: { setView(at: number[], z: number, o: object): void } }).gameMap.setView([51.512, -0.13], 12.5, { animate: false }));
await r.waitForTimeout(600);
await shot(r, 'z-next');
check(true, 'the next zone is shown before it closes in');
await has(r, 'z-zone', 'closing', 60_000);
await r.waitForTimeout(6_000);
await shot(r, 'z-closing');
await walk(r, { lat: 51.5700, lng: -0.1300 });
await has(r, 'strip', 'Outside', 20_000);
await c.waitForSelector('.pin.blip.live', { timeout: 15_000 });
await shot(r, 'z-outside');
check(true, 'outside the zone, chasers see a runner live');
await c.waitForFunction(() => { const m = (window as unknown as { gameMap: { getMinZoom(): number; options: { maxBounds: { contains(at: number[]): boolean } } } }).gameMap; return m.options.maxBounds.contains([51.57, -0.13]); }, null, { timeout: 10_000 });
await c.click('#fit');
await c.waitForTimeout(900);
const seen = await c.locator('.pin.blip.live').first().boundingBox();
const box = await c.locator('#map').boundingBox();
check(!!seen && !!box && seen.y > box.y && seen.y < box.y + box.height, 'and can zoom out far enough to follow them');
await shot(c, 'z-far');
await c.waitForFunction(() => Object.entries({ ...sessionStorage }).some(([k, v]) => k.startsWith('ctf:log') && String(v).includes('"sap"')));
check((await log(c)).some((m) => m.body.do === 'bonus'), 'someone got the coins for being closest to a chaser');
await walk(r, { lat: 51.5130, lng: -0.1240 });
await has(r, 'strip', /^(?!.*Outside)/, 15_000).catch(() => {});

// ---------- Cards ----------
const play = async (id: string, title: string) => {
  await r.locator('#give').evaluate((e: HTMLSelectElement, v) => { e.value = v; e.dispatchEvent(new Event('change')); }, id);
  await r.locator('#hand .accept').click();
  await r.waitForSelector('#hand', { state: 'hidden' });
  await r.locator('#tiles .tile-card', { hasText: title }).first().click();
  await r.locator('#hand .main').click();
  await r.locator('#hand .main').click();
};
if (await r.isVisible('#board button')) await r.click('#board button');
// Zed comes to stand beside the runner, so theirs is the nearest group.
await walk(c, { lat: 51.51305, lng: -0.1240 });
await play('sixth-sense', 'Sixth sense');
await has(r, 'working', 'On you!', 15_000);
await shot(r, 'z-sense');
check(true, 'sixth sense says when a chaser has you on their compass');
// Bots may be standing there too, so make sure it's Zed's group.
await c.waitForTimeout(1_000);
await play('static', 'Static');
await has(c, 'board', /Static[\s\S]*Compass/, 15_000);
check(true, 'a curse reaches the nearest chasers');
await c.click('#board button');
await has(c, 'needle', 'No compass');

// ---------- Closest ----------
await c.waitForTimeout(500);
await r.waitForSelector('.pin.me.closest');
await shot(r, 'z-closest');
check((await r.locator('.pin.me.closest').count()) === 1, 'your dot glows when you are the closest to a chaser');

// ---------- Being caught ----------
await r.click('#caught'); await r.click('#caught');
await has(r, 'board', "You're a chaser now", 15_000);
await shot(r, 'z-caught');
await r.click('#board button');
check(await r.isVisible('#needle') && !(await r.isVisible('#purse')) && await r.isVisible('#chat') && !(await r.isVisible('#meter')), 'a caught runner becomes a chaser with a compass and messages');
await shot(r, 'z-turned');
await r.locator('#bots-still').evaluate((e: HTMLElement) => e.click());
for (const p of [r, c]) await has(p, 'result', /win|They got away/, 760_000);
await shot(r, 'z-over');
const boards = (await log(c)).filter((m) => m.body.type === 'caught').length;
console.log('caught', boards);
check((await log(c)).filter((m) => m.body.do === 'zone').length === 5, 'all five zones were chosen along the way');
check((await r.locator('#recap li').count()) === 7, 'the end lists every runner and how long they lasted');
check((await text(r, 'recap')) === (await text(c, 'recap')).replace('Rae', 'Rae'), 'and both phones agree');
const kinds = new Set((await log(c)).filter((m) => m.body.type === 'zombie').map((m) => m.body.do));
console.log('heard', [...kinds].join(', '), '| events', (await log(c)).filter((m) => m.body.do === 'event').map((m) => m.body.kind).join(', '));
check(!errors.length, `no errors ${errors.join(' ')}`);
await browser.close();
await site.close();
await relay.stop();
process.exit();
