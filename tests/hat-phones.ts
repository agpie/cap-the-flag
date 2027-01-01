/** Hats, on four phones: choosing one, and who can see whose during each kind of game. */
import { base, browser, check, errors, has, join, phone, relay, shots, site } from './phones';

const HATS = ['Rubber duck', 'Crown', 'Traffic cone', 'Bobble hat'];
const all = [await phone(51.5117, -0.1233), await phone(51.5121, -0.1239), await phone(51.5125, -0.1230), await phone(51.5129, -0.1236)];
const [r, q, c, d] = all, url = `${base}&practice&brisk&pace=0.05`;
await join(r.page, url, 'Rae', 'Runner');
for (const [p, name, role] of [[q, 'Quin', 'Runner'], [c, 'Kit', 'Chaser'], [d, 'Lou', 'Chaser']] as const) await join(p.page, r.page.url(), name, role);
for (const [i, { page }] of all.entries()) { await page.click('#hat'); await page.click(`#hat-list button[aria-label="${HATS[i]}"]`); if (!i) await page.click('#hat-inks button >> nth=5'); await page.click('#hat-done'); }
await r.page.waitForFunction(() => document.querySelectorAll('#players .hat').length === 4, null, { timeout: 15_000 });
check(true, 'everyone in the lobby sees all four hats');
check(await c.page.evaluate(() => [...document.querySelectorAll('#players li')].find((li) => li.textContent!.includes('Rae'))!.innerHTML.includes('#2b7de9')), 'in the colour that was chosen');
await c.page.reload();
await c.page.waitForFunction(() => document.querySelectorAll('#players .hat').length === 4, null, { timeout: 15_000 });
check((await c.page.textContent('#hat span')) === 'Change your hat', 'hats survive a reload');
// ---------- The same hat ----------
const worn = (p: typeof r, name: string) => p.page.evaluate((n) => [...document.querySelectorAll('#players li')].find((li) => li.textContent!.includes(n))!.querySelector('.hat')!.innerHTML, name);
const ring = () => c.page.locator('#hat-inks button').evaluateAll((all) => all.map((b) => (b as HTMLButtonElement).disabled));
await c.page.click('#hat');
await c.page.click(`#hat-list button[aria-label="${HATS[0]}"]`);
check((await c.page.locator('#hat-inks button').count()) === 10 && !(await c.page.locator('#hat-inks input').count()), 'there are ten colours, and no others');
check((await ring()).filter(Boolean).length === 1 && (await ring())[5], 'someone else can choose the same hat, but not in the same colour');
// It changes while the page is open, as soon as the other person does.
await r.page.click('#hat'); await r.page.click('#hat-inks button >> nth=8');
await c.page.waitForFunction(() => { const all = [...document.querySelectorAll<HTMLButtonElement>('#hat-inks button')]; return all[8].disabled && !all[5].disabled; }, null, { timeout: 10_000 });
if (shots) await c.page.screenshot({ path: `${shots}/hat-taken.png` });
check(true, 'a colour is free again as soon as someone changes to another');
await r.page.click('#hat-inks button >> nth=5'); await r.page.click('#hat-done');
await c.page.click('#hat-done');
await c.page.waitForTimeout(600);
check((await worn(r, 'Kit')) !== (await worn(r, 'Rae')), 'so the two are different');
await r.page.click('#hat'); await c.page.click('#hat');
// Both press the same colour before either has heard from the other.
await Promise.all([r, c].map((p) => p.page.click('#hat-inks button >> nth=7')));
await Promise.all([r, c].map((p) => p.page.click('#hat-done')));
await r.page.waitForFunction(() => { const [a, b] = ['Rae', 'Kit'].map((n) => [...document.querySelectorAll('#players li')].find((li) => li.textContent!.includes(n))?.querySelector('.hat')?.innerHTML); return a !== b; }, null, { timeout: 10_000 }).catch(() => {});
await r.page.waitForTimeout(1_000);
check((await worn(r, 'Kit')) !== (await worn(r, 'Rae')) && (await worn(c, 'Kit')) !== (await worn(c, 'Rae')), 'and if two people choose at the same moment, one of them changes colour');
if (shots) await r.page.screenshot({ path: `${shots}/hats-same.png` });
const onMap = (p: typeof r) => p.page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#map .pin')].map((e) => ({ hat: !!e.querySelector('.hat'), me: e.classList.contains('me'), blip: e.classList.contains('blip'), name: e.querySelector('span')?.textContent ?? '' })));

await r.page.selectOption('#length', 'practiceZombies');
await r.page.click('#start');
await has(r.page, 'clock-label', 'Time played', 60_000);
await c.page.waitForFunction(() => document.querySelectorAll('.pin.blip').length === 2, null, { timeout: 30_000 });
await r.page.waitForTimeout(1_000);
const [rs, cs] = [await onMap(r), await onMap(c)];
if (shots) for (const [i, p] of all.entries()) await p.page.screenshot({ path: `${shots}/hats-${i}.png` });
check(rs.some((e) => e.me && e.hat), 'in Zombies, a runner sees their own hat');
check(!rs.some((e) => !e.me && e.hat), 'and nobody else’s');
check(cs.some((e) => e.me && e.hat) && cs.some((e) => !e.me && e.hat && /Lou/.test(e.name)), 'a chaser sees their own, and the other chaser’s');
check(!cs.some((e) => e.hat && (e.blip || /Rae|Quin/.test(e.name))), 'but no runner’s');
check(!errors.length, `no errors ${errors.join(' ')}`);
await browser.close(); await site.close(); await relay.stop();
process.exit();
