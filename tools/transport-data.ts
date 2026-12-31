/**
 * Downloads stations, journey times and bus routes from TfL, so phones never
 * contact TfL during a game. Zone 1 goes in public/transport.json. With ZONES=2
 * it covers Zones 1 and 2, and goes in public/transport-2.json.
 *
 * Run by the "Transport data" job on GitHub. Takes about 15 minutes,
 * or an hour for both zones, because
 * TfL allows 50 requests a minute without a key.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { distanceM } from '../src/geo';
import { inLoop, loopAround } from '../src/transport';
import { TRANSPORT } from '../src/settings';

const wide = process.env.ZONES === '2';
const FILE = wide ? 'public/transport-2.json' : 'public/transport.json';
const REPORT = wide ? 'tools/transport-2-report.txt' : 'tools/transport-report.txt';

// Checked first, so a long download can't fail at the last step.
mkdirSync('public', { recursive: true });
writeFileSync(REPORT, 'download not finished\n');

const API = 'https://api.tfl.gov.uk';
let calls = 0;
const problems: string[] = [];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(path: string, tries = 4): Promise<any | null> {
  for (let i = 0; i < tries; i++) {
    await wait(1_250);
    calls++;
    try {
      const r = await fetch(API + path, { headers: { 'User-Agent': 'cap-the-flag data job' } });
      if (r.ok) return await r.json();
      if (r.status === 404 || r.status === 400) return null;
      await wait(r.status === 429 ? 30_000 : 4_000);
    } catch {
      await wait(4_000);
    }
  }
  problems.push(`gave up on ${path}`);
  return null;
}

const tidy = (s: string) =>
  s.replace(/ \(H&C Line\)-Underground$/, '').replace(/ (Underground|Rail|DLR|Overground|ELL Rail|\(Berks\) Rail)? ?Station$/i, '').replace(/ \(London\)/, '').replace(/^London (?!Bridge|Fields)/, '')
    .replace(/^(Hammersmith|Cutty Sark) \(.*\)$/, '$1').trim();
const inZone = (zone: unknown) => String(zone ?? '').split(/\D+/).some((z) => z === '1' || (wide && z === '2'));
const round = (n: number) => Math.round(n * 1e5) / 1e5;

type Kind = 'deep' | 'sub' | 'other';
const SUB = ['circle', 'district', 'hammersmith-city', 'metropolitan'];

// ---------- Trains ----------
interface Station { name: string; lat: number; lng: number; ids: Set<string> }
const stations = new Map<string, Station>();
const hubOf = new Map<string, string>();
const times = new Map<string, { a: string; b: string; line: string; samples: number[]; from: string }>();
const lines: Record<string, { name: string; kind: Kind }> = {};

for (const line of (await get('/Line/Mode/tube,elizabeth-line,dlr,overground')) ?? []) {
  const kind: Kind = line.modeName === 'tube' ? (SUB.includes(line.id) ? 'sub' : 'deep') : line.modeName === 'elizabeth-line' ? 'deep' : 'other';
  lines[line.id] = { name: line.name, kind };
  for (const direction of ['outbound', 'inbound']) {
    const seq = await get(`/Line/${line.id}/Route/Sequence/${direction}?serviceTypes=Regular&excludeCrowding=true`);
    for (const s of seq?.stopPointSequences ?? []) {
      // Every unbroken stretch of the route inside the zones.
      const runs: any[][] = [[]];
      for (const stop of s.stopPoint) {
        if (inZone(stop.zone)) runs.at(-1)!.push(stop);
        else if (runs.at(-1)!.length) runs.push([]);
      }
      for (const run of runs) {
        for (const stop of run) {
          const hub = stop.topMostParentId || stop.stationId || stop.id;
          hubOf.set(stop.id, hub);
          const st = stations.get(hub) ?? { name: tidy(stop.name), lat: stop.lat, lng: stop.lon, ids: new Set<string>() };
          // Prefer the Tube's name and position for places several networks share.
          if (stop.id.startsWith('940GZZLU')) { st.name = tidy(stop.name); st.lat = stop.lat; st.lng = stop.lon; }
          st.ids.add(stop.id);
          stations.set(hub, st);
        }
        if (run.length < 2) continue;
        const table = await get(`/Line/${line.id}/Timetable/${run[0].id}?direction=${direction}`);
        const arrivals: Map<string, number>[] = [];
        for (const route of table?.timetable?.routes ?? []) {
          for (const si of route.stationIntervals ?? []) {
            arrivals.push(new Map([[run[0].id, 0], ...(si.intervals ?? []).map((i: any) => [i.stopId, i.timeToArrival] as [string, number])]));
          }
        }
        for (let i = 1; i < run.length; i++) {
          const [p, q] = [run[i - 1], run[i]];
          const [a, b] = [hubOf.get(p.id)!, hubOf.get(q.id)!].sort();
          if (a === b) continue;
          const key = `${a}|${b}|${line.id}`;
          const t = times.get(key) ?? { a, b, line: line.id, samples: [] as number[], from: 'timetable' };
          for (const m of arrivals) {
            const d = (m.get(q.id) ?? NaN) - (m.get(p.id) ?? NaN);
            if (d > 0 && d < 15) t.samples.push(d);
          }
          times.set(key, t);
        }
      }
    }
  }
}

/** TfL publishes no Elizabeth line timetable here. Paddington to Liverpool Street takes about 10 minutes. */
const KNOWN: [string, string, number][] = [
  ['Paddington', 'Bond Street', 3], ['Bond Street', 'Tottenham Court Road', 2],
  ['Tottenham Court Road', 'Farringdon', 2.5], ['Farringdon', 'Liverpool Street', 2.5],
  ['Liverpool Street', 'Whitechapel', 2.5], ['Whitechapel', 'Canary Wharf', 3.5], ['Whitechapel', 'Stratford', 7],
];

// Where TfL gives no timetable, ask its journey planner, then estimate.
for (const t of times.values()) {
  if (t.samples.length) continue;
  const known = KNOWN.find(([a, b]) => [stations.get(t.a)!.name, stations.get(t.b)!.name].sort().join() === [a, b].sort().join());
  if (t.line === 'elizabeth' && known) { t.samples = [known[2]]; t.from = 'by hand'; continue; }
  const mode = lines[t.line].kind === 'other' ? 'overground,dlr' : 'tube,elizabeth-line';
  const idOn = (hub: string) => [...stations.get(hub)!.ids].find((i) => (t.line === 'elizabeth' ? i.startsWith('910G') : true)) ?? hub;
  const j = await get(`/Journey/JourneyResults/${idOn(t.a)}/to/${idOn(t.b)}?mode=${mode}`, 2);
  const rides = (j?.journeys ?? []).flatMap((x: any) => x.legs).filter((l: any) => l.routeOptions?.some((o: any) => o.lineIdentifier?.id === t.line));
  if (rides.length) { t.samples = rides.map((l: any) => l.duration); t.from = 'planner'; }
  else { t.samples = [distanceM(stations.get(t.a)!, stations.get(t.b)!) / 550 + 0.5]; t.from = 'estimate'; }
}

// Bethnal Green has two stations, half a kilometre apart.
for (const [hub, s] of stations) if (s.name === 'Bethnal Green' && [...times.values()].some((x) => x.line === 'weaver' && (x.a === hub || x.b === hub))) s.name = 'Bethnal Green (Overground)';
const hubs = [...stations.keys()].sort((a, b) => stations.get(a)!.name.localeCompare(stations.get(b)!.name));
const average = (n: number[]) => n.reduce((x, y) => x + y, 0) / n.length;
const edges = [...times.values()].map((t) => [hubs.indexOf(t.a), hubs.indexOf(t.b), Math.max(1, Math.round(average(t.samples) * 2) / 2), t.line] as const);

// ---------- Buses ----------
const near = (p: { lat: number; lng: number }, m: number) => [...stations.values()].some((s) => distanceM(s, p) <= m);
/** Zone 1 has stations everywhere. Parts of Zone 2 have none, so there it's whatever is inside the edge of the map. */
const loop = loopAround([...stations.values()], TRANSPORT.zoneMarginM);
const covered = (p: { lat: number; lng: number }, m: number) => (wide ? inLoop(loop, p) || near(p, 700) : near(p, m));
const routeIds = new Map<string, string>();
/** The letter on top of the stop. TfL sometimes gives a compass arrow instead, which isn't on the sign. */
const letterOf = (p: any) => (/^[A-Z]{1,2}\d?$/.test(p.stopLetter ?? '') ? String(p.stopLetter) : '');
const letters = new Map<string, string>();
const lats = [...stations.values()].map((s) => s.lat), lngs = [...stations.values()].map((s) => s.lng);
for (let lat = Math.min(...lats); lat <= Math.max(...lats) + 0.006; lat += 0.0115) {
  for (let lng = Math.min(...lngs); lng <= Math.max(...lngs) + 0.01; lng += 0.0185) {
    if (!covered({ lat, lng }, 1_200)) continue;
    const r = await get(`/StopPoint/?lat=${round(lat)}&lon=${round(lng)}&stopTypes=NaptanPublicBusCoachTram&radius=950&modes=bus&returnLines=true`);
    for (const s of r?.stopPoints ?? []) {
      if (letterOf(s)) letters.set(s.naptanId ?? s.id, letterOf(s));
      for (const l of s.lines ?? []) routeIds.set(l.id, l.name);
    }
  }
}
const stops = new Map<string, { i: number; name: string; lat: number; lng: number; letter: string }>();
const buses: { route: string; stops: number[] }[] = [];
for (const [id, route] of [...routeIds].sort((a, b) => a[1].localeCompare(b[1], undefined, { numeric: true }))) {
  for (const direction of ['outbound', 'inbound']) {
    const seq = await get(`/Line/${encodeURIComponent(id)}/Route/Sequence/${direction}?excludeCrowding=true`);
    if (!seq || seq.mode !== 'bus') continue;
    for (const s of seq.stopPointSequences ?? []) {
      const inside = s.stopPoint.map((p: any) => covered({ lat: p.lat, lng: p.lon }, 700));
      const list = s.stopPoint.slice(inside.indexOf(true), inside.lastIndexOf(true) + 1);
      if (!inside.includes(true) || list.length < 2) continue;
      buses.push({
        route,
        stops: list.map((p: any) => {
          const known = stops.get(p.id) ?? { i: stops.size, name: p.name, lat: round(p.lat), lng: round(p.lon), letter: '' };
          known.letter ||= letterOf(p) || letters.get(p.id) || '';
          stops.set(p.id, known);
          return known.i;
        }),
      });
    }
  }
}

const out = {
  made: new Date().toISOString().slice(0, 10),
  lines,
  stations: hubs.map((h) => { const s = stations.get(h)!; return [s.name, round(s.lat), round(s.lng)]; }),
  edges,
  stops: [...stops.values()].map((s) => [s.name, s.lat, s.lng, s.letter]),
  buses,
};
if (hubs.length < 50 || edges.length < 60 || buses.length < 100) problems.push('FAR LESS DATA THAN EXPECTED');
writeFileSync(FILE, JSON.stringify(out));
const by = (f: string) => [...times.values()].filter((t) => t.from === f).map((t) => `${stations.get(t.a)!.name}-${stations.get(t.b)!.name} (${t.line})`);
writeFileSync(REPORT, [
  `calls ${calls}`, `stations ${hubs.length}`, `edges ${edges.length}`, `bus stops ${stops.size}`, `with a letter ${[...stops.values()].filter((s) => s.letter).length}`, `bus route directions ${buses.length}`,
  `by hand: ${by('by hand').join(', ')}`, `planner: ${by('planner').join(', ')}`, `estimate: ${by('estimate').join(', ')}`, `problems: ${problems.join('; ') || 'none'}`,
].join('\n') + '\n');
