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
const play = async (title: string, label?: string) => {
  const id = options.find((o) => o.name === title)?.id;
  if (!id) { console.log(`skip  ${title} has gone`); return false; }
  await r.selectOption('#give', id);
  await cardBox(title).waitFor();
  const count = () => r.evaluate((t) => [...document.querySelectorAll('#hand .card strong')].filter((e) => e.textContent === t).length, title);
  // The runner may have been dealt the same card already.
  await r.waitForTimeout(400);
  const before = await count();
  const button = cardBox(title).locator('button');
  if (label) await button.filter({ hasText: label }).waitFor();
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
const trapPins = (p: typeof r) => p.locator('.pin.trap').allInnerTexts();
const look = (lat: number, lng: number) => r.evaluate(([a, b]) => (window as unknown as { gameMap: { setView(c: [number, number], z: number): void } }).gameMap.setView([a, b], 17), [lat, lng] as const);
const tapMiddle = async () => { const box = (await r.locator('#map').boundingBox())!; await r.mouse.click(box.x + box.width / 2, box.y + box.height / 2); };
const isPin = (title: string) => r.waitForFunction((t) => [...document.querySelectorAll('.pin.trap')].some((e) => e.textContent === t), title);
/** Puts a trap somewhere the runner isn't. */
const trapAt = async (title: string, lat: number, lng: number, question: string) => {
  const id = options.find((o) => o.name === title)?.id;
  if (!id) { console.log(`skip  ${title} has gone`); return false; }
  await r.selectOption('#give', id);
  await cardBox(title).locator('button', { hasText: 'Place on the map' }).click();
  await r.waitForSelector('#placing:not([hidden])');
  await r.waitForTimeout(500);
  await shot(r, `placing-${id}`);
  const pinsBefore = await trapPins(r);
  await look(lat, lng);
  await r.waitForTimeout(500);
  await tapMiddle();
  await r.waitForSelector('.ask-place button');
  check((await r.innerText('.ask-place')).includes(question), `${title} asks "${question}"`);
  await shot(r, `confirm-${id}`);
  check((await trapPins(r)).length === pinsBefore.length, 'and is not placed until that is confirmed');
  await r.click('.ask-place button');
  await isPin(title);
  await r.waitForTimeout(500);
  check(await r.isHidden('#placing') && !(await r.innerText('#working')).includes(title), `${title} becomes a pin, not a callout`);
  check(!(await trapPins(d)).includes(title) && !(await d.innerText('.panel')).includes(title), 'chasers cannot see it');
  return true;
};
if (options.some((o) => o.name === 'Slippery')) {
  await r.selectOption('#give', options.find((o) => o.name === 'Slippery')!.id);
  await cardBox('Slippery').locator('button', { hasText: 'Place on the map' }).click();
  await look(51.60, -0.1240);
  await r.waitForTimeout(400);
  await tapMiddle();
  await r.waitForSelector('.ask-place');
  check((await r.innerText('.ask-place')).includes('inside the dashed line') && !(await r.locator('.ask-place button').count()), 'traps cannot go outside Zone 1');
  await r.click('#stop-placing');
  await r.waitForTimeout(500); // the pop-up fades out
  check(await r.isHidden('#placing') && await cardBox('Slippery').isVisible() && !(await r.locator('.ask-place').count()), 'placing can be cancelled, and the card is kept');
  // Use it up, to make room in the hand.
  await cardBox('Slippery').locator('button', { hasText: 'Place on the map' }).click();
  await look(51.4950, -0.1500);
  await r.waitForTimeout(400);
  await tapMiddle();
  await r.click('.ask-place button');
  await isPin('Slippery');
}
const [holborn, holLat, holLng] = station('Holborn');
await goTo(r, 51.5120, -0.1240);
if (await trapAt('Pickpocket', 51.5145, -0.1220, 'Place trap here?')) {
  await r.locator('.pin.trap', { hasText: 'Pickpocket' }).click();
  await r.waitForSelector('.leaflet-popup-content');
  const words = await r.innerText('.leaflet-popup-content');
  check(words.includes('You gain 400 coins') && words.includes('within 50 m'), 'tapping the pin says what the trap does and how close is too close');
  await r.waitForTimeout(900);
  await shot(r, 'trap-pin');
  await goTo(d, 51.5145, -0.1224);
  await has(d, 'banner', 'You set off a trap', 20_000);
  await has(r, 'banner', 'Your trap near .* went off');
  check(true, 'a trap set anywhere goes off, and both sides are told');
  await has(d, 'working', 'Pickpocket');
  await c.waitForSelector('.pin.trap.sprung');
  check((await trapPins(d)).includes('Pickpocket'), 'chasers get a pin and a callout');
  await r.waitForFunction(() => document.getElementById('entries')!.textContent!.includes('Pickpocket'));
  check(true, 'pickpocket pays the runner');
}
await goTo(d, 51.5150, -0.1300);
if (await trapAt('False trail', 51.5150, -0.1300, 'Place trap here?')) {
  await r.waitForTimeout(12_000);
  check(!(await trapPins(d)).includes('False trail'), 'a trap placed on top of a chaser ignores them');
  await goTo(d, 51.5190, -0.1300);
  await r.waitForTimeout(12_500);
  await goTo(d, 51.5150, -0.1300);
  await d.waitForFunction(() => [...document.querySelectorAll('.pin.trap')].some((e) => e.textContent === 'False trail'), null, { timeout: 15_000 });
  check(true, 'until they leave for a while and come back');
}
if (await trapAt('Rail replacement', holLat, holLng, `Place trap at ${holborn}?`)) {
  await goTo(d, holLat, holLng);
  await has(d, 'working', 'No trains until', 25_000);
  check(true, 'a station trap goes off at its station');
  await shot(d, 'trap-chaser');
  const b = d.locator('#working button');
  await b.click(); await b.click();
  await d.waitForFunction(() => !document.getElementById('working')!.innerText.includes('Rail replacement') && ![...document.querySelectorAll('.pin.trap')].some((e) => e.textContent === 'Rail replacement'));
  check((await c.innerText('#working')).includes('Rail replacement'), 'each chaser clears it for themselves');
}
if (await trapAt('Upside down', 51.5180, -0.1240, 'Place trap here?')) {
  await goTo(d, 51.5180, -0.1240);
  await d.waitForSelector('#map.turned', { timeout: 20_000 });
  await c.waitForSelector('#map.turned');
  check(true, 'a trap set off by one chaser affects them all');
}
await r.reload();
await r.waitForFunction(() => [...document.querySelectorAll('.pin.trap.sprung')].some((e) => e.textContent === 'Upside down'), null, { timeout: 15_000 });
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
