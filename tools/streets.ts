/** Downloads walking routes along real streets between well-known places, for made-up games. Run it from the Actions tab: Transport data, streets. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { distanceM } from '../src/geo';
import { SPOTS } from '../src/replay/spots';

const FILE = 'public/streets.json', names = Object.keys(SPOTS);
const at = (n: string) => ({ lat: SPOTS[n][0], lng: SPOTS[n][1] });
const out: Record<string, number[][]> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
const wanted = new Set<string>();
for (const a of names) for (const b of names.filter((n) => n !== a).sort((x, y) => distanceM(at(a), at(x)) - distanceM(at(a), at(y))).slice(0, 5)) wanted.add([a, b].sort().join('|'));
for (const k of Object.keys(out)) if (!wanted.has(k)) delete out[k];
for (const k of wanted) {
  const [a, b] = k.split('|').map((n) => SPOTS[n]);
  for (let i = 0; i < 6 && !out[k]; i++) {
    try {
      const res = await fetch(`https://routing.openstreetmap.de/routed-foot/route/v1/foot/${a[1]},${a[0]};${b[1]},${b[0]}?overview=full&geometries=geojson`, { headers: { 'User-Agent': 'cap-the-flag (github.com/agpie/cap-the-flag)' } });
      if (!res.ok) throw new Error(String(res.status));
      const d = (await res.json()) as { routes: { geometry: { coordinates: [number, number][] } }[] };
      out[k] = d.routes[0].geometry.coordinates.map(([lng, lat]) => [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5]);
    } catch (e) { console.log('retrying', k, String(e)); await new Promise((r) => setTimeout(r, 4_000 * (i + 1))); }
  }
  console.log(k, out[k]?.length ?? 'missing');
  await new Promise((r) => setTimeout(r, 1_100));
}
writeFileSync(FILE, `${JSON.stringify(out)}\n`);
