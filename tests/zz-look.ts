import { readFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core'; import { createServer } from 'vite';
const out = process.env.OUT ?? '/tmp/look'; mkdirSync(out, { recursive: true });
const site = await createServer({ server: { port: 5199 }, logLevel: 'error' }); await site.listen();
const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
const r = JSON.parse(readFileSync('/tmp/example.json', 'utf8'));
for (const [tag, shift] of [['day', 0], ['night', 6 * 3_600_000]] as const) {
  const p = await (await b.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true })).newPage();
  p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GL Driver/.test(m.text()))) console.log(tag, m.text().slice(0, 300)); });
  p.on('pageerror', (e) => console.log('PAGE', e.message));
  await p.goto('http://localhost:5199/'); await p.waitForTimeout(1500);
  await p.evaluate(`(async () => { const { Film } = await import('/src/replay/film.ts'); const r = ${JSON.stringify({ ...r, when: r.when + shift })}; window.film = new Film(r, { sounds: { play() {} }, closed() {} }); window.t0 = performance.now(); await window.film.open(); window.ready = performance.now() - window.t0; })()`);
  console.log(tag, 'ready after', await p.evaluate('Math.round(window.ready)'), 'ms', 'length', await p.evaluate('window.film.length'));
  const pieces = await p.evaluate('window.film.pieces.map((x) => [x.start, x.ms, x.shot && x.shot.kind, x.shot && x.shot.title])') as [number, number, string | null, string][];
  if (tag === 'day') console.log(pieces.map((x) => x.join(' ')).join('\n'));
  const at = tag === 'day' ? pieces.map(([s, ms, k]) => s + ms * (k ? 0.72 : 0.5)) : pieces.filter((x) => x[2]).slice(1, 5).map(([s, ms]) => s + ms * 0.72);
  for (const [i, t] of at.entries()) { await p.evaluate(`window.film.show(${t})`); await p.waitForTimeout(2500); await p.evaluate(`window.film.show(${t})`); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/${tag}-${String(i).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 80 }); }
}
await b.close(); await site.close(); process.exit();
