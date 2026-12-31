/** Plays every card between simulated phones: `npm run test:cards` (needs Chrome). */
import { readFileSync } from 'node:fs';
import { base, browser, check, errors, has, join, phone, pins, relay, shots, site } from './phones';

const network = JSON.parse(readFileSync('public/transport.json', 'utf8')) as { stations: [string, number, number][] };
const [run, c1, c2] = [await phone(53.48, -2.24), await phone(53.48, -2.24), await phone(53.48, -2.24)];
await join(run.page, `${base}&practice&brisk`, 'Rae', 'Runner');
await join(c1.page, run.page.url(), 'Cat', 'Chaser');
await join(c2.page, run.page.url(), 'Dev', 'Chaser');
const [r, c, d] = [run.page, c1.page, c2.page];
for (const p of [r, c, d]) {
  await p.waitForFunction(() => document.querySelectorAll('#players li').length === 3 && !(document.getElementById('start') as HTMLButtonElement).disabled, null, { timeout: 12_000 });
  await tools(p);
  await p.selectOption('#speed', { label: 'Jump' });
}
/** Opens the practice tools, or folds them away. */
async function tools(p: typeof r, open = true) { await p.evaluate((on) => { (document.getElementById('practice-bar') as HTMLDetailsElement).open = on; }, open); }
const goTo = async (p: typeof r, lat: number, lng: number) => {
  await p.evaluate(([a, b]) => (window as unknown as { gameMap: { setView(c: [number, number], z: number): void } }).gameMap.setView([a, b], 17), [lat, lng] as const);
  await p.waitForTimeout(400);
  // Straight there, because the map can be hidden.
  await p.evaluate(([a, b]) => (window as unknown as { walkTo(a: number, b: number): void }).walkTo(a, b), [lat, lng] as const);
  await p.waitForTimeout(700);
};
/** Clears the departure board, however many notices are waiting. */
const gotIt = async (p: typeof r) => { while (await p.isVisible('#board button')) await p.click('#board button'); };
const shot = async (p: typeof r, name: string) => { if (shots) await p.screenshot({ path: `${shots}/${name}.png` }); };
await r.selectOption('#length', 'practice');
await r.click('#start');
await has(r, 'cards-title', '0 of 3');
await has(c, 'clock-label', 'Head start');
check((await r.innerText('#coins')) === '1,000', 'the runner starts with coins and no cards');
check(!(await c.innerText('#game')).match(/card/i) && !(await c.isVisible('#cards')), 'chasers hear nothing about it');
await has(c, 'clock-label', 'Time played', 20_000);

// Out of catching distance, or the game ends early.
await goTo(r, 51.5145, -0.1240);
await goTo(c, 51.5120, -0.1290);
await goTo(d, 51.5120, -0.1290);
const cardBox = (title: string) => r.locator('#hand .card', { has: r.locator('strong', { hasText: new RegExp(`^${title}$`) }) }).first();
const options = await r.locator('#give option').evaluateAll((o) => o.map((x) => ({ id: (x as HTMLOptionElement).value, name: x.textContent!.split(': ')[1] })));
const has21 = options.length - 1;
/** Puts a card that has just arrived into the hand, then opens it. */
const keep = async (title: string) => {
  await cardBox(title).waitFor();
  await r.click('#hand .accept');
  await r.waitForSelector('#hand', { state: 'hidden' });
  await r.locator('#tiles .tile-card', { has: r.locator('span', { hasText: new RegExp(`^${title}$`) }) }).last().click();
};
/** Takes a card for free, and plays it. */
const play = async (title: string, label?: string) => {
  const id = options.find((o) => o.name === title)?.id;
  if (!id) { console.log(`skip  ${title} has gone`); return false; }
  await r.selectOption('#give', id);
  await cardBox(title).waitFor();
  const count = () => r.evaluate((t) => [...document.querySelectorAll('#tiles .tile-card > span')].filter((e) => e.textContent === t).length, title);
  // The runner may have been dealt the same card already.
  await r.waitForTimeout(400);
  const before = await count();
  await keep(title);
  const button = cardBox(title).locator('button.act');
  if (label) await button.filter({ hasText: label }).waitFor();
  await button.click();
  await button.click();
  for (let i = 0; (await count()) >= before; i++) {
    if (i > 40) throw new Error(`${title} would not play: ${await cardBox(title).innerText()}`);
    await r.waitForTimeout(200);
  }
  return true;
};

// ---------- Buying ----------
check((await r.locator('#tiles .buy').getAttribute('aria-label')) === 'Buy a random card for 400 coins', 'there is one deck, at one price');
await r.locator('#tiles .buy').click();
await r.waitForTimeout(300);
check((await r.innerText('#cards-title')).includes('0 of 3'), 'one stray tap does not buy a card');
await r.locator('#tiles .buy', { hasText: 'Tap again' }).click();
await has(r, 'cards-title', '1 of 3');
await has(r, 'coins', '600');
await has(c, 'banner', 'The runner bought a card');
check(!(await c.innerText('#banner')).match(/power|curse|trap/i), 'chasers are told a card was bought, but not which kind');
await shot(r, 'hand');

// ---------- Curses ----------
if (await play('Blackout')) {
  await has(c, 'working', 'Blackout');
  await has(c, 'map-cover', 'gone dark');
  await has(c, 'runner-state', 'out of sight');
  await has(d, 'map-cover', 'gone dark');
  check((await c.innerText('#meter-state')).includes('Hidden') && !(await c.innerText('#meter-share')), 'blackout hides the map and meter from every chaser');
  await shot(c, 'blackout');
  await c.reload();
  await has(c, 'map-cover', 'gone dark', 15_000);
  check(true, 'reloading does not lift a curse');
}
if (await play('Local lines')) {
  await has(d, 'working', 'You can only use these lines');
  await shot(r, 'after-curses');
}
if (await play('Odd buses')) {
  await has(d, 'working', 'No trains, and only ride buses whose number is odd');
  const even = options.find((o) => o.name === 'Even buses');
  if (even) {
    await r.selectOption('#give', even.id);
    await keep('Even buses');
    check((await cardBox('Even buses').innerText()).includes('once Odd buses ends') && !(await cardBox('Even buses').locator('button.act').count()), 'odd and even buses cannot be played together');
  }
}
if (await play('U-turn')) await has(d, 'working', 'further away from the runner');
check(!/\bCat\b/.test(await pins(r)), 'the runner still cannot see the chasers');

// ---------- Power-ups ----------
if (await play('Spyglass')) {
  await r.waitForFunction(() => [...document.querySelectorAll('.pin')].some((p) => p.textContent === 'Cat'), null, { timeout: 8000 });
  check((await pins(r)).includes('Dev'), 'spyglass shows both chasers');
  check(!(await d.innerText('#working')).includes('Spyglass'), 'chasers are not told about power-ups');
}
if (await play('Footprints')) { await has(r, 'working', 'dotted lines'); check(true, 'footprints works'); }
if (await play('Flag swap')) {
  check(!JSON.stringify(await d.evaluate(() => ({ ...sessionStorage }))).includes('"flag":'), 'the new flag is locked away from chasers');
  check((await r.locator('#spots li').count()) === 3, 'flag swap keeps three flags');
}
if (await play('Free ride')) {
  await has(r, 'working', 'another 800 coins');
  // Every stop within 16 stops is free with 800 coins to spend, at 50 each.
  await r.click('#show-buses');
  await r.evaluate(() => (window as unknown as { gameMap: { setZoom(z: number, o: object): void } }).gameMap.setZoom(14, { animate: false }));
  await r.waitForSelector('.stop.bus .yes');
  await r.waitForTimeout(500);
  await r.evaluate(() => (document.querySelector('.stop.bus .yes')!.closest('.leaflet-marker-icon') as HTMLElement).click());
  check(/Free/.test(await r.innerText('.price-tag')), 'free ride makes buses free');
  await shot(r, 'free-ride');
  await r.click('#show-buses');
  await r.evaluate(() => (window as unknown as { gameMap: { setZoom(z: number, o: object): void } }).gameMap.setZoom(16, { animate: false }));
}
await shot(r, 'working');

// ---------- Traps ----------
const station = (name: string) => network.stations.find((s) => s[0].startsWith(name))!;
const trapPins = (p: typeof r) => p.locator('.pin.trap:not(.ghost)').allInnerTexts();
const look = (lat: number, lng: number) => r.evaluate(([a, b]) => (window as unknown as { gameMap: { setView(c: [number, number], z: number): void } }).gameMap.setView([a, b], 17), [lat, lng] as const);
const tapMiddle = async () => { const box = (await r.locator('#map').boundingBox())!; await r.mouse.click(box.x + box.width / 2, box.y + box.height / 2); };
const isPin = (title: string) => r.waitForFunction((t) => [...document.querySelectorAll('.pin.trap:not(.ghost)')].some((e) => e.textContent === t), title);
/** Puts a trap somewhere the runner isn't. */
const trapAt = async (title: string, lat: number, lng: number, question: string) => {
  const id = options.find((o) => o.name === title)?.id;
  if (!id) { console.log(`skip  ${title} has gone`); return false; }
  await r.selectOption('#give', id);
  await keep(title);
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
  // One that went off earlier can still be showing.
  if (!(await d.locator('.pin.trap.sprung').allInnerTexts()).includes(title)) check(!(await trapPins(d)).includes(title) && !(await d.innerText('#game')).includes(title), 'chasers cannot see it');
  return true;
};
if (options.some((o) => o.name === 'Slippery')) {
  await r.selectOption('#give', options.find((o) => o.name === 'Slippery')!.id);
  await keep('Slippery');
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
if (await trapAt('Pickpocket', 51.5145, -0.1220, 'here?')) {
  await tools(r, false);
  await r.locator('.pin.trap', { hasText: 'Pickpocket' }).click();
  await r.waitForSelector('#about strong');
  const words = await r.innerText('#pop');
  check(words.includes('You gain 600 coins') && words.includes('within 100 m'), 'tapping the pin says what the trap does and how close is too close');
  await r.waitForTimeout(900);
  await shot(r, 'trap-pin');
  await tools(r);
  await gotIt(c); await gotIt(d);
  await goTo(d, 51.5145, -0.1224);
  await has(d, 'board', 'You set off a trap', 20_000);
  await has(c, 'board', 'Dev set off a trap');
  await has(r, 'pop', 'Your trap went off');
  check(true, 'a trap set anywhere goes off, and both sides are told');
  await has(d, 'working', 'Pickpocket');
  await c.waitForSelector('.pin.trap.sprung');
  check((await trapPins(d)).includes('Pickpocket'), 'chasers get a pin and a callout');
  await r.waitForFunction(() => document.getElementById('entries')!.textContent!.includes('Pickpocket'));
  check(true, 'pickpocket pays the runner');
}
await goTo(d, 51.5150, -0.1300);
if (await trapAt('Slippery', 51.5150, -0.1300, 'here?')) {
  await r.waitForTimeout(12_000);
  check(!(await trapPins(d)).includes('Slippery'), 'a trap placed on top of a chaser ignores them');
  await goTo(d, 51.5190, -0.1300);
  await r.waitForTimeout(12_500);
  await goTo(d, 51.5150, -0.1300);
  await d.waitForFunction(() => [...document.querySelectorAll('.pin.trap')].some((e) => e.textContent === 'Slippery'), null, { timeout: 15_000 });
  check(true, 'until they leave for a while and come back');
}
if (await trapAt('Rail replacement', holLat, holLng, `at ${holborn}?`)) {
  await goTo(d, holLat, holLng);
  await has(d, 'working', 'No trains until', 25_000);
  check(true, 'a station trap goes off at its station');
  await shot(d, 'trap-chaser');
  await gotIt(d);
  await d.locator('#working li', { hasText: 'Rail replacement' }).locator('button').click();
  const b = d.locator('#about button');
  await b.click(); await b.click();
  await d.waitForFunction(() => !document.getElementById('working')!.innerText.includes('Rail replacement') && ![...document.querySelectorAll('.pin.trap')].some((e) => e.textContent === 'Rail replacement'));
  check((await c.innerText('#working')).includes('Rail replacement'), 'each chaser clears it for themselves');
}
if (await trapAt('Upside down', 51.5180, -0.1240, 'here?')) {
  await goTo(d, 51.5180, -0.1240);
  await d.waitForSelector('#map.turned', { timeout: 20_000 });
  await c.waitForSelector('#map.turned');
  check(true, 'a trap set off by one chaser affects them all');
}
await r.reload();
await r.waitForFunction(() => [...document.querySelectorAll('.pin.trap.sprung')].some((e) => e.textContent === 'Upside down'), null, { timeout: 15_000 });
check(/[12] of 3/.test(await r.innerText('#cards-title')), 'cards survive a reload');
check(has21 >= 20, `all ${has21} cards can be taken in practice`);

// ---------- A game for the newer cards ----------
const hand = () => r.locator('#tiles .tile-card').evaluateAll((all) => all.map((e) => e.querySelector(':scope > span')!.textContent!));
const again = async () => {
  for (const p of [r, c, d]) { await gotIt(p); if (await p.isVisible('#pop-close')) await p.click('#pop-close'); await p.click('#menu'); await p.click('#cancel'); await p.click('#cancel'); }
  for (const p of [r, c, d]) { await p.waitForSelector('#again', { timeout: 9000 }); await p.click('#again'); }
  for (const p of [r, c, d]) { await tools(p); await p.selectOption('#speed', { label: 'Jump' }); }
  await r.selectOption('#length', 'practice');
  await r.waitForFunction(() => !(document.getElementById('start') as HTMLButtonElement).disabled);
  await r.click('#start');
  await has(c, 'clock-label', 'Head start');
  await has(c, 'clock-label', 'Time played', 25_000);
};
const coins = async () => Number((await r.innerText('#coins')).replace(/,/g, ''));
const spring = async (title: string) => p2pin(d, title);
const p2pin = (p: typeof r, title: string) => p.waitForFunction((t) => [...document.querySelectorAll('.pin.trap.sprung')].some((e) => e.textContent === t), title, { timeout: 25_000 });
await again();
await goTo(d, 51.5200, -0.1300);
await goTo(c, 51.5200, -0.1300);
await goTo(r, 51.5145, -0.1240);
await r.waitForTimeout(8000);
if (await trapAt('Vampire', 51.5120, -0.1300, 'here?')) {
  const before = await coins();
  await goTo(d, 51.5120, -0.1303);
  await spring('Vampire');
  await r.waitForFunction((n) => Number(document.getElementById('coins')!.innerText.replace(/,/g, '')) >= n, before + 200, { timeout: 40_000 });
  check(true, 'vampire pays while a chaser is inside');
  await shot(d, 'vampire');
}
await goTo(d, 51.5200, -0.1300);
if (await trapAt('Detonator', 51.5160, -0.1300, 'here?')) {
  const fire = async () => {
    await tools(r, false);
    await look(51.5160, -0.1300);
    await r.waitForTimeout(400);
    await r.locator('.pin.trap:not(.sprung)', { hasText: 'Detonator' }).click();
    const b = r.locator('#about button.danger');
    await b.click(); await b.click();
    await tools(r);
  };
  await goTo(d, 51.5160, -0.1303);
  await r.waitForTimeout(8000);
  check(!(await d.innerText('#game')).includes('Detonator'), 'walking into a detonator does nothing by itself');
  await fire();
  await has(d, 'map-cover', 'Boom');
  await r.waitForFunction(() => [...document.querySelectorAll('.pin')].some((p) => p.textContent === 'Dev'), null, { timeout: 8000 });
  check(true, 'setting it off with a chaser inside blinds them and shows them to the runner');
  await goTo(d, 51.5250, -0.1300);
  if (await trapAt('Detonator', 51.5160, -0.1300, 'here?')) {
    await r.waitForTimeout(6000);
    await fire();
    await has(r, 'banner', 'nobody was inside', 30_000);
    check(true, 'with nobody inside, it is wasted');
  }
}
if (options.some((o) => o.name === 'Duplicate')) {
  // Empty the hand of anything dealt, then hold one known card.
  await r.selectOption('#give', options.find((o) => o.name === 'Spyglass')!.id);
  await keep('Spyglass');
  await r.selectOption('#give', options.find((o) => o.name === 'Duplicate')!.id);
  await keep('Duplicate');
  await cardBox('Duplicate').locator('.picks button', { hasText: 'Spyglass' }).first().click();
  const b = cardBox('Duplicate').locator('button.act');
  await b.click(); await b.click();
  await r.waitForFunction(() => [...document.querySelectorAll('#tiles .tile-card > span')].filter((e) => e.textContent === 'Spyglass').length >= 2);
  check(!(await hand()).includes('Duplicate'), 'duplicate turns into a copy');
}
if (await play('Spyglass') && options.some((o) => o.name === 'Swap')) {
  await r.selectOption('#give', options.find((o) => o.name === 'Swap')!.id);
  await keep('Swap');
  const before = (await hand()).length;
  const b = cardBox('Swap').locator('button.act');
  await cardBox('Swap').locator('.picks button', { hasText: 'Spyglass' }).first().click();
  await b.click(); await b.click();
  await r.waitForFunction(() => ![...document.querySelectorAll('#tiles .tile-card > span')].some((e) => e.textContent === 'Swap'));
  await r.waitForTimeout(600);
  check((await hand()).length === before, 'swap trades itself and one card for two');
}
const challenge = async (id: string) => { await r.waitForFunction(() => !(document.getElementById('ask') as HTMLButtonElement).disabled, null, { timeout: 25_000 }); await r.selectOption('#ask-kind', id); await r.click('#ask'); await r.click('#ask'); await r.waitForSelector('#challenge .big'); };
const press = (name: string | RegExp) => r.locator('#challenge, #bar').getByRole('button', { name }).click();
/** Reads the new challenge's card, and puts it away. */
const gotChallenge = async () => { const b = r.locator('#challenge').getByRole('button', { name: 'Got it' }); if (await b.count()) await b.click(); };
await again();
await goTo(r, 51.5145, -0.1240);
await r.waitForTimeout(8000);
if (await play('Double up') && await r.locator('#ask-kind option[value="locate-the-chasers"]').count()) {
  await has(r, 'working', 'pays double');
  await challenge('locate-the-chasers');
  check(!!(await r.innerText('#challenge')).match(/800\s+coins\s+\(doubled\)/) && !(await r.innerText('#working')).includes('Double up'), 'double up is used on the next challenge');
  await gotChallenge();
  await shot(r, 'locate');
  const before = await coins();
  // The chasers haven't moved from the start, which is where the map opens near.
  await tools(r, false);
  for (let i = 0; i < 3 && await r.locator('#bar button', { hasText: /Tap the map|Guess here/ }).count(); i++) {
    const box = (await r.locator('.blank-map').boundingBox())!;
    await r.mouse.click(box.x + box.width / 2 + (i - 1) * 12, box.y + box.height / 2);
    await press('Guess here');
    await r.waitForTimeout(300);
  }
  const won = (await r.innerText('#challenge')).includes('Found them');
  await tools(r);
  if (won) { await press('Take the coins'); await r.waitForFunction((n) => Number(document.getElementById('coins')!.innerText.replace(/,/g, '')) === n, before + 800, { timeout: 9000 }); }
  else await press('OK');
  check(true, `locating the chasers can be ${won ? 'won, and pays double' : 'lost'}`);
}
if (await r.locator('#ask-kind option[value="hideout"]').count()) {
  await challenge('hideout');
  await has(c, 'working', 'hiding somewhere in this circle');
  await c.waitForSelector('.pin.area');
  await has(c, 'runner-state', 'somewhere in the circle');
  check(!(await r.innerText('#working')).includes('Hideout'), 'during a hideout, chasers see a circle instead of a dot');
  await shot(c, 'hideout');
  await press('Veto'); await press('Tap again');
  await c.waitForFunction(() => !document.querySelector('.pin.area'), null, { timeout: 9000 });
  await has(c, 'runner-state', /m away/);
  check(true, 'and the dot comes back when it ends');
}
if (await play('Dead zone')) {
  const [, lat, lng] = station('Holborn');
  await goTo(c, lat, lng);
  await has(c, 'map-cover', "doesn't work", 12_000);
  await goTo(c, 51.5145, -0.1260);
  await c.waitForFunction(() => document.getElementById('map-cover')!.hidden, null, { timeout: 15_000 });
  check(true, 'dead zone hides the map only near stations');
}

// ---------- A clean game for cards that change the dot ----------
await again();
check(true, 'a new game can start straight after cancelling');
await goTo(r, 51.5145, -0.124);
await has(c, 'runner-state', /m away/);
if (await play('Deep pockets')) {
  await has(r, 'cards-title', '0 of 4');
  check(true, 'deep pockets makes room for a fourth card');
}
if (await play('Blur')) {
  await c.waitForSelector('.pin.area');
  await d.waitForSelector('.pin.area');
  const where = (p: typeof r) => p.evaluate(() => { let at = ''; (window as unknown as { gameMap: { eachLayer(f: (l: { getRadius?: () => number; getLatLng?: () => { lat: number; lng: number } }) => void): void } }).gameMap.eachLayer((l) => { if (l.getRadius?.() === 400) { const { lat, lng } = l.getLatLng!(); at = `${lat.toFixed(5)},${lng.toFixed(5)}`; } }); return at; });
  const first = await where(c);
  check(!!first && first === await where(d), 'both chasers see the same blur circle');
  check((await c.innerText('.pin.area b')) === '?', 'and a question mark in the middle, not the runner\'s dot');
  await shot(c, 'blur');
  await goTo(r, 51.5155, -0.1240);
  await c.waitForTimeout(3000);
  check(first === await where(c), 'the circle does not follow the runner between moves');
}
if (await play('Echo')) {
  await has(c, 'runner-state', 'out of sight|Waiting');
  check(!(await pins(c)).includes('Rae'), 'echo shows nothing until there is something three minutes old');
}
if (await play('Detour')) {
  await has(c, 'map-cover', /walk to[^]* m\s+(north|south|east|west)/);
  await shot(c, 'detour');
  await tools(c);
  await c.selectOption('#speed', { label: 'Jump' });
  await c.waitForTimeout(1500);
  const to = await c.evaluate(() => (Object.values(JSON.parse(sessionStorage.getItem('ctf:card-notes')!)) as { target?: { lat: number; lng: number } }[]).find((n) => n.target)!.target!);
  await goTo(c, to.lat, to.lng);
  await c.waitForFunction(() => document.getElementById('map-cover')!.hidden, null, { timeout: 25_000 });
  check(await d.isVisible('#map-cover'), 'reaching the detour gives that chaser their map back');
}
if (await play('Early warning')) {
  await goTo(c, 51.515, -0.124);
  await has(r, 'banner', 'Chasers within 250 m', 12_000);
  check(true, 'early warning goes off');
}
check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
await browser.close();
await site.close();
await relay.stop();
process.exit();
