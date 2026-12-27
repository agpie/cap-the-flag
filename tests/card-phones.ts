/** Plays every card between simulated phones: `npm run test:cards` (needs Chrome). */
import { readFileSync } from 'node:fs';
import { base, browser, check, errors, has, join, phone, pins, relay, shots, site } from './phones';

const network = JSON.parse(readFileSync('public/transport.json', 'utf8')) as { stations: [string, number, number][] };
const [run, c1, c2] = [await phone(53.48, -2.24), await phone(53.48, -2.24), await phone(53.48, -2.24)];
await join(run.page, `${base}&practice`, 'Rae', 'Runner');
await join(c1.page, run.page.url(), 'Cat', 'Chaser');
await join(c2.page, run.page.url(), 'Dev', 'Chaser');
const [r, c, d] = [run.page, c1.page, c2.page];
for (const p of [r, c, d]) {
  await p.waitForFunction(() => document.querySelectorAll('#players li').length === 3 && !(document.getElementById('start') as HTMLButtonElement).disabled, null, { timeout: 12_000 });
  await p.selectOption('#speed', { label: 'Jump' });
}
const goTo = async (p: typeof r, lat: number, lng: number) => {
  await p.evaluate(([a, b]) => (window as unknown as { gameMap: { setView(c: [number, number], z: number): void } }).gameMap.setView([a, b], 17), [lat, lng] as const);
  await p.waitForTimeout(400);
  const box = (await p.locator('#map').boundingBox())!;
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await p.waitForTimeout(700);
};
const shot = async (p: typeof r, name: string) => { if (shots) await p.screenshot({ path: `${shots}/${name}.png` }); };
await r.selectOption('#length', 'practice');
await r.click('#start');
await has(r, 'cards-title', '1 of 3');
await has(c, 'clock-label', 'Head start');
check((await r.innerText('#coins')) === '1,000', 'the runner is dealt one free card');
check(!(await c.innerText('.panel')).match(/card/i) && !(await c.isVisible('#cards')), 'chasers hear nothing about it');
await has(c, 'clock-label', 'Time left', 20_000);

const cardBox = (title: string) => r.locator('#hand .card', { has: r.locator('strong', { hasText: new RegExp(`^${title}$`) }) }).first();
const options = await r.locator('#give option').evaluateAll((o) => o.map((x) => ({ id: (x as HTMLOptionElement).value, name: x.textContent!.split(': ')[1] })));
const has21 = options.length - 1;
/** Takes a card for free, and plays it. */
const play = async (title: string, at?: string) => {
  const id = options.find((o) => o.name === title)?.id;
  if (!id) { console.log(`skip  ${title} has gone`); return false; }
  await r.selectOption('#give', id);
  await cardBox(title).waitFor();
  const count = () => r.evaluate((t) => [...document.querySelectorAll('#hand .card strong')].filter((e) => e.textContent === t).length, title);
  // The runner may have been dealt the same card already.
  await r.waitForTimeout(400);
  const before = await count();
  const button = cardBox(title).locator('button');
  if (at) await r.waitForFunction((s) => document.getElementById('hand')!.innerText.includes(`Set at ${s}`), at);
  await button.click();
  await button.click();
  for (let i = 0; (await count()) >= before; i++) {
    if (i > 40) throw new Error(`${title} would not play: ${await cardBox(title).innerText()}`);
    await r.waitForTimeout(200);
  }
  return true;
};
/** Uses up the free card, so tests know what is in the hand. */
const first = await r.innerText('#hand .card strong');
console.log('dealt:', first);

// ---------- Buying ----------
await r.locator('.buy button', { hasText: 'Power-up' }).click();
await r.waitForTimeout(300);
check((await r.innerText('#cards-title')).includes('1 of 3'), 'one stray tap does not buy a card');
await r.locator('.buy button', { hasText: 'Tap again' }).click();
await has(r, 'cards-title', '2 of 3');
await has(r, 'coins', '800');
await has(c, 'banner', 'The runner bought a card');
check(!(await c.innerText('#banner')).match(/power/i), 'chasers are told a card was bought, but not which kind');
await shot(r, 'hand');

// ---------- Curses ----------
if (await play('Blackout')) {
  await has(c, 'working', 'Blackout');
  await has(c, 'map-cover', 'gone dark');
  await has(c, 'runner-state', 'out of sight');
  await has(d, 'map-cover', 'gone dark');
  check(await c.isHidden('#meter'), 'blackout hides the map and meter from every chaser');
  await shot(c, 'blackout');
  await c.reload();
  await has(c, 'map-cover', 'gone dark', 15_000);
  check(true, 'reloading does not lift a curse');
}
if (await play('Decoy')) {
  await has(d, 'working', 'Decoy');
  await has(d, 'runner-state', 'out of sight');
}
if (await play('Closed stations')) {
  await has(d, 'working', "Don't enter, leave or change trains at");
  await shot(r, 'after-curses');
}
if (await play('Surface only')) await has(d, 'working', 'No trains');
check(!(await pins(r)).includes('Cat'), 'the runner still cannot see the chasers');

// ---------- Power-ups ----------
if (await play('Spyglass')) {
  await r.waitForFunction(() => [...document.querySelectorAll('.pin')].some((p) => p.textContent === 'Cat'), null, { timeout: 8000 });
  check((await pins(r)).includes('Dev'), 'spyglass shows both chasers');
  check(!(await d.innerText('#working')).includes('Spyglass'), 'chasers are not told about power-ups');
}
if (await play('Gut check')) { await has(r, 'runner-state', 'Capture meter'); check(await r.isVisible('#meter'), 'gut check shows the meter'); }
if (await play('Footprints')) { await has(r, 'working', 'dotted lines'); check(true, 'footprints works'); }
if (await play('Flag swap')) {
  check(!JSON.stringify(await d.evaluate(() => ({ ...sessionStorage }))).includes('"flag":'), 'the new flag is locked away from chasers');
  check((await r.locator('#spots li').count()) === 3, 'flag swap keeps three flags');
}
if (await play('Free ride')) await has(r, 'working', 'next train trip');
if (await play('Clean slate')) check(true, 'clean slate can be played');
await shot(r, 'working');

// ---------- Traps ----------
const station = (name: string) => network.stations.find((s) => s[0].startsWith(name))!;
const trapAt = async (title: string, where: string, who: typeof r) => {
  const [name, lat, lng] = station(where);
  await goTo(r, lat, lng);
  if (!(await play(title, name))) return false;
  check((await r.innerText('#hand')).includes(`Trap set at ${name}: ${title}`), `${title} can be set at a station`);
  check(!(await d.innerText('.panel')).includes(title), 'chasers cannot see a trap');
  await r.waitForTimeout(500);
  await goTo(r, 51.5145, -0.124);
  await goTo(who, lat, lng);
  await has(r, 'banner', `Your trap at ${name.replace(/[()']/g, '.')} went off`, 25_000);
  return true;
};
if (await trapAt('Pickpocket', 'Holborn', d)) {
  await has(d, 'banner', 'You set off a trap');
  check(true, 'waiting at a station sets off its trap, and both sides are told');
  await r.waitForFunction(() => document.getElementById('entries')!.textContent!.includes('Pickpocket'));
  check(true, 'pickpocket pays the runner');
}
if (await trapAt('Upside down', 'Angel', d)) {
  await d.waitForSelector('#map.turned');
  await c.waitForSelector('#map.turned');
  check(true, 'a trap set off by one chaser affects them all');
  await shot(d, 'upside');
}
if (await trapAt('Rail replacement', 'Old Street', d)) {
  await has(d, 'working', 'No trains until');
  const b = d.locator('#working button');
  await b.click(); await b.click();
  await d.waitForFunction(() => !document.getElementById('working')!.innerText.includes('Rail replacement'));
  check((await c.innerText('#working')).includes('Rail replacement'), 'each chaser clears it for themselves');
}
await r.reload();
await has(r, 'working', 'Upside down', 15_000);
check((await r.innerText('#cards-title')).includes('2 of 3'), 'cards survive a reload');
check(has21 === 21, `all ${has21} cards can be taken in practice`);

// ---------- A clean game for cards that change the dot ----------
for (const p of [r, c, d]) { await p.click('#cancel'); await p.click('#cancel'); }
for (const p of [r, c, d]) { await p.waitForSelector('#again', { timeout: 9000 }); await p.click('#again'); }
await r.selectOption('#speed', { label: 'Jump' });
await r.selectOption('#length', 'practice');
await r.waitForFunction(() => !(document.getElementById('start') as HTMLButtonElement).disabled);
await r.click('#start');
await has(c, 'clock-label', 'Head start');
check(true, 'a new game can start straight after cancelling');
await has(c, 'clock-label', 'Time left', 25_000);
await goTo(r, 51.5145, -0.124);
await has(c, 'runner-state', /m away/);
if (await play('Decoy')) {
  await has(c, 'runner-state', '2 dots');
  check((await pins(c)).split(',').filter((p) => p === 'Rae').length === 2, 'decoy shows two dots with the same name');
  await shot(c, 'decoy');
}
if (await play('Blur')) {
  await c.waitForFunction(() => document.querySelectorAll('.pin.area').length === 2);
  check(true, 'blur and decoy work together');
}
if (await play('Echo')) {
  await has(c, 'runner-state', 'out of sight|Waiting');
  check(!(await pins(c)).includes('Rae'), 'echo shows nothing until there is something three minutes old');
}
if (await play('Detour')) {
  await has(c, 'map-cover', /Walk to .* m (north|south|east|west)/);
  await shot(c, 'detour');
  await c.selectOption('#speed', { label: 'Jump' });
  await c.waitForTimeout(1500);
  const to = await c.evaluate(() => (Object.values(JSON.parse(sessionStorage.getItem('ctf:card-notes')!)) as { target?: { lat: number; lng: number } }[]).find((n) => n.target)!.target!);
  await goTo(c, to.lat, to.lng);
  await c.waitForFunction(() => document.getElementById('map-cover')!.hidden, null, { timeout: 25_000 });
  check(await d.isVisible('#map-cover'), 'reaching the detour gives that chaser their map back');
}
if (await play('Early warning')) {
  await goTo(c, 51.515, -0.124);
  await has(r, 'banner', 'chasers are within 200 m', 12_000);
  check(true, 'early warning goes off');
}
check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
await browser.close();
await site.close();
await relay.stop();
process.exit();
