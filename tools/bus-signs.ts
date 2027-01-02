/**
 * Adds what it says on the front of each bus to public/transport.json and public/transport-2.json, from TfL's list of
 * where every route goes. Our own lists of stops end at the edge of the map, and buses don't.
 *
 * Run by the "Transport data" job on GitHub, by itself or after either download. It only needs one request.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

interface Section { direction: string; destinationName: string; serviceType: string }
const tidy = (s: string) => s.split(/ *\/ */)[0].replace(/ +/g, ' ').replace(/ (Bus )?(Station|Stn|Interchange|Garage)$/i, '').trim();
const r = await fetch('https://api.tfl.gov.uk/Line/Mode/bus/Route', { headers: { 'User-Agent': 'cap-the-flag data job' } });
if (!r.ok) throw new Error(`TfL said ${r.status}`);
const routes = new Map<string, Section[]>(((await r.json()) as { name: string; routeSections: Section[] }[]).map((l) => [l.name, l.routeSections]));
const report: string[] = [];
for (const file of ['public/transport.json', 'public/transport-2.json']) {
  if (!existsSync(file)) continue;
  const data = JSON.parse(readFileSync(file, 'utf8')) as { stops: [string, number, number, string][]; buses: { route: string; stops: number[]; to?: string }[] };
  let exact = 0, unknown: string[] = [];
  for (const [route, list] of Map.groupBy(data.buses, (b) => b.route)) {
    const all = routes.get(route) ?? [];
    list.forEach((b, i) => {
      const end = tidy(data.stops[b.stops.at(-1)!][0]), same = all.find((s) => tidy(s.destinationName) === end);
      // They were downloaded with every outbound one first.
      const way = i < list.length / 2 ? 'outbound' : 'inbound', found = same ?? all.find((s) => s.direction === way);
      if (same) exact++;
      if (found) b.to = tidy(found.destinationName); else { delete b.to; unknown.push(route); }
    });
  }
  writeFileSync(file, JSON.stringify(data));
  report.push(`${file}: ${data.buses.length} buses, ${exact} end at their last stop on the map, unknown: ${unknown.join(', ') || 'none'}`, ...data.buses.slice(0, 400).filter((_, i) => i % 9 === 0).map((b) => `  ${b.route} to ${b.to}, last stop here ${data.stops[b.stops.at(-1)!][0]}`));
}
writeFileSync('tools/bus-signs-report.txt', report.join('\n') + '\n');
