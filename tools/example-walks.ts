/** Downloads walking routes along real streets for the example replay. Run it from the Actions tab: Transport data, example. */
import { writeFileSync } from 'node:fs';
import { PLACES, PLAN, START, type PlaceName } from './example-plan';

const wanted = new Set<string>();
for (const p of PLAN) { let from: PlaceName = START; for (const [, to, how] of p.stops) { if (from !== to && how !== 'tube') wanted.add(`${from}-${to}`); from = to; } }
const out: Record<string, number[][]> = {};
for (const k of wanted) {
  const [a, b] = k.split('-').map((n) => PLACES[n as PlaceName]);
  for (let i = 0; i < 6 && !out[k]; i++) {
    try {
      const res = await fetch(`https://routing.openstreetmap.de/routed-foot/route/v1/foot/${a[1]},${a[0]};${b[1]},${b[0]}?overview=full&geometries=geojson`, { headers: { 'User-Agent': 'cap-the-flag (github.com/agpie/cap-the-flag)' } });
      if (!res.ok) throw new Error(String(res.status));
      const d = (await res.json()) as { routes: { geometry: { coordinates: [number, number][] } }[] };
      out[k] = d.routes[0].geometry.coordinates.map(([lng, lat]) => [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5]);
    } catch (e) { console.log('retrying', k, String(e)); await new Promise((r) => setTimeout(r, 5_000 * (i + 1))); }
  }
  console.log(k, out[k]?.length ?? 'missing');
  await new Promise((r) => setTimeout(r, 1_200));
}
writeFileSync('tools/example-walks.json', `${JSON.stringify(out)}\n`);
