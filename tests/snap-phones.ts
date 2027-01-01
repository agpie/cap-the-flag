/** Optional photos after shared challenges in Zombies: offered to the right people, kept secret until the end, and in everyone's replay. */
import type { Page } from 'playwright-core';
import { base, browser, check, errors, has, join, phone, relay, shots, site } from './phones';

const shot = (page: Page, name: string) => (shots ? page.screenshot({ path: `${shots}/${name}.png` }) : null);
const [r, q, c] = [(await phone(51.5117, -0.1233)).page, (await phone(51.5117, -0.1233)).page, (await phone(51.5117, -0.1233)).page];
const walk = (p: Page, at: { lat: number; lng: number }) => p.evaluate(([a, b]) => (window as unknown as { walkTo: (a: number, b: number) => void }).walkTo(a, b), [at.lat, at.lng]);
const log = (p: Page) => p.evaluate(() => JSON.parse(Object.entries({ ...sessionStorage }).find(([k]) => k.startsWith('ctf:log'))![1] as string) as { from: string; body: Record<string, any> }[]);
const sent = async (p: Page) => (await log(p)).filter((m) => m.body.type === 'snap');
await join(r, `${base}&practice&brisk&pace=0.05`, 'Rae', 'Runner');
await join(q, r.url(), 'Quin', 'Runner');
await join(c, r.url(), 'Zed', 'Chaser');
await r.waitForFunction(() => document.querySelectorAll('#players li').length === 3);
await r.selectOption('#length', 'practiceZombies');
for (const p of [r, q, c]) { await p.evaluate(() => { (document.getElementById('practice-bar') as HTMLDetailsElement).open = true; }); await p.selectOption('#speed', { label: 'Jump' }); await p.evaluate(() => { (document.getElementById('practice-bar') as HTMLDetailsElement).open = false; }); }
await r.click('#start');
await has(c, 'clock-label', 'Time played', 60_000);
await walk(c, { lat: 51.53, lng: -0.16 });
for (const p of [r, q]) if (await p.isVisible('#hand .accept')) await p.click('#hand .accept');
const draw = async (kind: string) => {
  await r.locator('#ask-kind').evaluate((e: HTMLSelectElement, v) => { e.value = v; }, `together:${kind}`);
  await r.click('#ask'); await r.click('#ask');
  for (const p of [r, q]) { await p.waitForSelector('#board button', { timeout: 15_000 }); await p.click('#board button >> nth=0'); }
  return (await log(r)).filter((m) => m.body.do === 'event').at(-1)!.body;
};
const race = await draw('race');
const places = Object.values(race).filter((v) => v && typeof v === 'object' && 'lat' in v) as { lat: number; lng: number }[], place = places[0];
await walk(r, place);
await has(r, 'board', /You won the race[\s\S]*Quin/, 20_000);
await shot(r, 'snap-ask');
check((await q.locator('#board').innerText().catch(() => '')).indexOf('Take a photo') < 0, 'only the winner of a race is asked for a photo');
await r.click('#board button >> nth=0');
await r.waitForSelector('#snap-page:not([hidden])');
await r.fill('#snap-words', 'Too slow!');
await shot(r, 'snap-page');
await r.click('#snap-keep');
check(!(await r.isVisible('#snap-page')), 'a photo can be kept, with a caption');
await r.waitForTimeout(3_500);
check(!(await sent(r)).length && !(await sent(q)).length, 'nobody is sent it while the game is on');
await r.reload();
await has(r, 'clock-label', 'Time played', 30_000);
for (const p of [r, q]) for (let i = 0; i < 3 && (await p.isVisible('#board button')); i++) await p.locator('#board button').last().click();
for (const p of [r, q]) { await p.evaluate(() => document.getElementById('caught')!.click()); await p.evaluate(() => document.getElementById('caught')!.click()); await p.waitForTimeout(1_500); for (let i = 0; i < 3 && (await p.isVisible('#board button')); i++) await p.locator('#board button').last().click(); }
for (const p of [q, c]) await p.waitForFunction(() => { const b = document.querySelector<HTMLButtonElement>('#keep .watch'); return b && !b.disabled; }, null, { timeout: 40_000 });
const got = await sent(c);
check(got.length === 1 && got[0].body.caption === 'Too slow!' && got[0].body.jpeg.length <= 30_000, 'once it is over, everyone gets it');
await c.click('#keep .watch');
await c.waitForSelector('.film-wait', { state: 'hidden', timeout: 30_000 });
const at = await c.evaluate(() => { const f = (window as any).film, p = f.line.pieces.find((x: any) => x.shot?.photos?.length); if (!p) return 0; f.show(p.start + p.ms * 0.8); return p.start; });
await c.waitForTimeout(700);
check(at > 0 && /Too slow!/.test(await c.innerText('.film-photos')), 'and it is in the replay');
await shot(c, 'snap-film');
await c.keyboard.press('Escape');
await r.click('#again');
await r.waitForTimeout(500);
check(!(await r.evaluate(() => JSON.stringify({ ...sessionStorage })).then((s) => s.includes('Too slow!'))), 'going back to the lobby deletes it from the phone');
check(!errors.length, `no errors ${errors.join(' ')}`);
await browser.close(); await site.close(); await relay.stop();
process.exit();
