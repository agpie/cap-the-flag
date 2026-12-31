/** The endgame of Zombies: three phones and two bots, on the bigger map, skipping ahead. */
import type { Page } from 'playwright-core';
import { base, browser, check, errors, has, join, phone, relay, shots, site } from './phones';

const shot = (page: Page, name: string) => (shots ? page.screenshot({ path: `${shots}/${name}.png` }) : null);
const [r, s, c] = [(await phone(53.48, -2.24)).page, (await phone(53.48, -2.24)).page, (await phone(53.48, -2.24)).page];
type Map_ = { setView(at: number[], z: number, o: object): void; getBounds(): { getWest(): number; getEast(): number }; getMinZoom(): number };
const walk = (p: Page, at: { lat: number; lng: number }) => p.evaluate(([a, b]) => (window as unknown as { walkTo: (a: number, b: number) => void }).walkTo(a, b), [at.lat, at.lng]);
const log = (p: Page) => p.evaluate(() => JSON.parse(Object.entries({ ...sessionStorage }).find(([k]) => k.startsWith('ctf:log'))![1] as string) as { from: string; body: Record<string, any> }[]);
const got = async (p: Page) => { for (const id of ['#hand .accept', '#board button']) if (await p.isVisible(id)) await p.click(id); };
await join(r, `${base}&practice&brisk&pace=0.05`, 'Rae', 'Runner');
await join(s, r.url(), 'Sue', 'Runner');
await join(c, r.url(), 'Zed', 'Chaser');
await r.waitForFunction(() => document.querySelectorAll('#players li').length === 3);
await r.selectOption('#length', 'practiceZombies');
await r.selectOption('#zones', '2');
await r.click('#bot-runner');
await r.click('#bot-runner');
await r.waitForFunction(() => document.querySelectorAll('#players li').length === 5 && !(document.getElementById('start') as HTMLButtonElement).disabled);
for (const p of [r, s, c]) await p.locator('#speed').evaluate((e: HTMLSelectElement) => { e.value = [...e.options].find((o) => /Jump/.test(o.text))!.value; e.dispatchEvent(new Event('change')); });
await r.locator('#bots-still').evaluate((e: HTMLElement) => e.click());
await r.click('#start');
await has(c, 'clock-label', 'Time played', 40_000);
await walk(r, { lat: 51.5140, lng: -0.1300 });
await walk(s, { lat: 51.5120, lng: -0.1280 });
await walk(c, { lat: 51.5000, lng: -0.1500 });
// With one caught, the zones follow one after another.
await r.waitForTimeout(5_500);
const prey = await r.evaluate(() => JSON.parse(sessionStorage.getItem('ctf:bots')!).bots[0].at as { lat: number; lng: number });
await walk(c, prey);
await has(c, 'z-left', '3 left', 20_000);
await walk(c, { lat: 51.5000, lng: -0.1500 });
const widest = await r.evaluate(() => (window as unknown as { gameMap: Map_ }).gameMap.getMinZoom());
for (const p of [r, s, c]) await got(p);
for (let k = 1; k <= 5; k++) {
  await has(r, 'z-zone', /^(?!closing)/, 30_000);
  await r.waitForFunction((n) => { const b = document.getElementById('skip') as HTMLButtonElement; return !b.disabled && b.textContent!.includes(String(n)); }, k, { timeout: 30_000 }).catch(() => {});
  await r.locator('#skip').evaluate((b: HTMLElement) => b.click());
  await has(r, 'z-zone', 'closing', 30_000);
  if (k === 2) await shot(r, 'e-skip');
}
check(true, 'practice games can jump to each zone in turn');
await has(r, 'board', 'Endgame', 60_000);
await shot(r, 'e-board');
check(/Chasers[\s\S]*On your map/.test(await r.innerText('#board')), 'runners are told what changes');
await has(c, 'board', 'Always on');
for (const p of [r, s, c]) await got(p);
const zones = (await log(r)).filter((m) => m.body.do === 'zone').map((m) => m.body as { lat: number; lng: number });
check(zones.length === 5 && Math.abs(zones[0].lat - 51.513) < 0.02, `five zones were chosen, near the runners (${zones.length})`);
const mid = zones[4];
await walk(r, { lat: mid.lat + 0.0008, lng: mid.lng });
await walk(s, { lat: mid.lat - 0.0008, lng: mid.lng });
await walk(c, { lat: mid.lat + 0.0002, lng: mid.lng + 0.0035 });
check((await r.evaluate(() => (window as unknown as { gameMap: Map_ }).gameMap.getMinZoom())) > widest + 1, 'the map has closed in with the zone');
await r.waitForSelector('.pin.blip.hunter', { timeout: 20_000 });
await r.click('#fit');
await r.waitForTimeout(700);
await shot(r, 'e-runner');
check((await s.locator('.pin.blip.hunter').count()) === 2, 'runners see where both chasers were');
check((await r.locator('.pin.me.closest').count()) === 0 && !(await c.evaluate(() => (document.getElementById('z-sweep')!.parentElement as HTMLElement).offsetParent)), 'sweeps and their prize are over');
await has(c, 'needle', /\d+ m[\s\S]*(north-west|west|south-west), to the nearest runner/, 15_000);
await shot(c, 'e-far');
await has(r, 'strip', 'No trains', 30_000);
check((await c.locator('#travel .ban').count()) === 0, 'only the runners lose the trains');
const before = await c.innerText('#needle');
await walk(c, { lat: mid.lat - 0.0008, lng: mid.lng + 0.0012 });
await has(c, 'needle', /west/i, 15_000);
await walk(c, { lat: mid.lat + 0.0008, lng: mid.lng - 0.0012 });
await has(c, 'needle', /east/i, 15_000);
await c.click('#fit');
await c.waitForTimeout(700);
await shot(c, 'e-chaser');
check(before.length > 0, 'the compass always points at whoever is nearest');

// ---------- A showdown ----------
// One may already have come and gone, so wait for a fresh one.
const events = async () => (await log(r)).filter((m) => m.body.do === 'event').length;
const had = await events();
for (let i = 0; i < 400 && (await events()) === had; i++) { await got(r); await got(s); await r.waitForTimeout(200); }
await has(r, 'board', 'Showdown', 10_000);
await shot(r, 'e-showdown');
await got(r); await got(s);
await shot(s, 'e-found');
const thing = (await log(r)).filter((m) => m.body.do === 'event').at(-1)!.body.thing as string;
const spots = await r.evaluate(async (k) => { const d = await (await fetch('/hunts-2.json')).json(); const f = d.things[k] as number[]; return Array.from({ length: f.length / 2 }, (_, i) => ({ lat: d.from[0] + f[i * 2] / d.each, lng: d.from[1] + f[i * 2 + 1] / d.each })); }, thing);
const metres = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => Math.hypot((a.lat - b.lat) * 111_195, (a.lng - b.lng) * 69_200);
const one = spots.filter((x) => metres(x, mid) < 249).sort((a, b) => metres(a, mid) - metres(b, mid))[0];
check(!!one, `there is one inside the zone (${thing})`);
if (one) {
  await walk(r, one);
  await r.waitForTimeout(1_200);
  await r.click('#found').catch(() => {});
  await r.waitForFunction(() => (document.getElementById('found') as HTMLElement).hidden, null, { timeout: 8_000 });
  check(true, 'standing by one counts');
}
for (let i = 0; i < 40 && !(await c.locator('.pin.blip.live').count()); i++) await c.waitForTimeout(500);
const last = (await log(c)).filter((m) => m.body.do === 'over' || m.body.do === 'reach').map((m) => m.body.do);
check((await c.locator('.pin.blip.live').count()) >= 1, `whoever was last is shown to the chasers (${last.join()})`);
await shot(c, 'e-live');
check(!errors.length, `no errors ${errors.join(' ')}`);
await browser.close();
await site.close();
await relay.stop();
process.exit();
