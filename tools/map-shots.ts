/** Photographs the map with real map data, for checking its style. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

mkdirSync('shots', { recursive: true });
const site = await createServer({ server: { port: 5198 }, logLevel: 'error' });
await site.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const log: string[] = [];
const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
page.on('console', (m) => log.push(m.text()));
await page.goto('http://localhost:5198/?practice');
await page.fill('#name', 'Sam');
await page.click('button[type=submit]');
await page.addStyleTag({ content: '.panel{display:none}' });
const settle = async () => { await page.waitForTimeout(1500); await page.waitForFunction(() => (window as any).ourMap?.areTilesLoaded(), null, { timeout: 60000 }).catch(() => log.push('tiles slow')); await page.waitForTimeout(2500); };
await settle();
for (const z of [16, 17, 15, 14, 13, 12]) {
  const now = await page.evaluate(() => Math.round((window as any).ourMap.getZoom() + 1));
  for (let i = 0; i < Math.abs(z - now); i++) { await page.click(z > now ? '.leaflet-control-zoom-in' : '.leaflet-control-zoom-out'); await page.waitForTimeout(500); }
  await settle();
  await page.screenshot({ path: `shots/z${z}.png` });
}
const facts = await page.evaluate(() => {
  const m = (window as any).ourMap;
  const count = (layer: string, ...keys: string[]) => {
    const out: Record<string, number> = {};
    for (const f of m.querySourceFeatures('map', { sourceLayer: layer })) { const k = keys.map((x) => f.properties[x]).join('/'); out[k] = (out[k] ?? 0) + 1; }
    return out;
  };
  return { poi: count('poi', 'class', 'subclass'), place: count('place', 'class'), road: count('transportation', 'class', 'subclass') };
}).catch((e) => String(e));
writeFileSync('shots/facts.json', JSON.stringify({ facts, log: log.slice(0, 40) }, null, 1));
await browser.close();
await site.close();
process.exit();
