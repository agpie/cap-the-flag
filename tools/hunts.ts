/** Downloads things to look for in a treasure hunt from OpenStreetMap, for Zone 1, or for Zones 1 and 2 with ZONES=2. Run it from the Actions tab: Transport data, hunts. */
import { readFileSync, writeFileSync } from 'node:fs';
import { inLoop, Network } from '../src/transport';

const more = process.env.ZONES === '2' ? '-2' : '';
const { edge } = new Network(JSON.parse(readFileSync(`public/transport${more}.json`, 'utf8')));
const lats = edge.map((p) => p.lat), lngs = edge.map((p) => p.lng);
const box = [Math.min(...lats), Math.min(...lngs), Math.max(...lats), Math.max(...lngs)].map((n) => n.toFixed(4)).join(',');

const WANTED: Record<string, string[]> = {
  pub: ['["amenity"="pub"]'],
  postbox: ['["amenity"="post_box"]'],
  phonebox: ['["amenity"="telephone"]'],
  plaque: ['["memorial"~"plaque"]'],
  statue: ['["memorial"~"statue|bust"]', '["artwork_type"~"statue|sculpture"]'],
  church: ['["amenity"="place_of_worship"]["religion"="christian"]'],
  cafe: ['["amenity"="cafe"]'],
  pret: ['["brand"="Pret A Manger"]'],
  hotel: ['["tourism"="hotel"]'],
  bench: ['["amenity"="bench"]'],
  bikes: ['["amenity"="bicycle_rental"]'],
  water: ['["amenity"="drinking_water"]', '["amenity"="fountain"]'],
  clock: ['["amenity"="clock"]'],
  books: ['["shop"="books"]'],
  theatre: ['["amenity"="theatre"]'],
  cash: ['["amenity"="atm"]', '["amenity"="bank"]'],
  pharmacy: ['["amenity"="pharmacy"]'],
  supermarket: ['["shop"~"^(supermarket|convenience)$"]'],
  hairdresser: ['["shop"="hairdresser"]'],
  zebra: ['["highway"="crossing"]["crossing"="zebra"]', '["highway"="crossing"]["crossing_ref"="zebra"]', '["highway"="crossing"]["crossing:markings"="zebra"]'],
  school: ['["amenity"~"^(school|college|university)$"]'],
  embassy: ['["office"="diplomatic"]', '["amenity"="embassy"]'],
  gym: ['["leisure"="fitness_centre"]'],
  bakery: ['["shop"="bakery"]'],
};
const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function ask(filters: string[]): Promise<{ lat: number; lng: number }[]> {
  const query = `[out:json][timeout:120];(${filters.map((f) => `nwr${f}(${box});`).join('')});out center tags;`;
  for (let i = 0; i < 9; i++) {
    try {
      const res = await fetch(SERVERS[i % SERVERS.length], { method: 'POST', body: new URLSearchParams({ data: query }), headers: { 'User-Agent': 'cap-the-flag (github.com/agpie/cap-the-flag)' } });
      if (!res.ok) throw new Error(String(res.status));
      const { elements } = (await res.json()) as { elements: { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }[] };
      return elements.filter((e) => !['private', 'no'].includes(e.tags?.access ?? '')).map((e) => ({ lat: e.lat ?? e.center!.lat, lng: e.lon ?? e.center!.lon }));
    } catch (e) {
      console.log('retrying', filters[0], String(e));
      await pause(15_000 * (i + 1));
    }
  }
  throw new Error(`gave up on ${filters[0]}`);
}

const out: Record<string, number[]> = {};
const report: string[] = [];
for (const [key, filters] of Object.entries(WANTED)) {
  const seen = new Set<string>();
  const flat: number[] = [];
  for (const p of (await ask(filters)).sort((a, b) => a.lat - b.lat)) {
    // About a metre, and nothing twice in the same few metres.
    const near = `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
    if (!inLoop(edge, p) || seen.has(near)) continue;
    seen.add(near);
    flat.push(Math.round((p.lat - 51.4) * 1e5), Math.round((p.lng + 0.3) * 1e5));
  }
  out[key] = flat;
  report.push(`${key}: ${flat.length / 2}`);
  console.log(report.at(-1));
  await pause(4_000);
}
writeFileSync(`public/hunts${more}.json`, `${JSON.stringify({ from: [51.4, -0.3], each: 1e5, things: out })}\n`);
writeFileSync(`tools/hunts${more}-report.txt`, `${report.join('\n')}\n`);
