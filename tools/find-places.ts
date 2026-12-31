/**
 * Looks up where places are, from Wikipedia and OpenStreetMap, and saves what
 * it finds to tools/found-places.json to be checked by hand.
 * SPOILERS: these are possible flags and exits.
 */
import { writeFileSync } from 'node:fs';
import { distanceM } from '../src/geo';

/** Each name to look for, and the Wikipedia article when it's called something else. */
const NAMES = `Abbey Road Studios|Lord's|Camden Lock|Roundhouse (venue)|Kentish Town Forum|Isokon building|Keats House|Freud Museum|Ye Olde Swiss Cottage|Gaumont State Cinema
Union Chapel, Islington|Islington Green|Emirates Stadium|Highbury Fields|Archway, London|Whittington Hospital|Newington Green Unitarian Church|Stoke Newington Town Hall|Abney Park|Hackney Town Hall
Hackney Empire|St Augustine's Tower, Hackney|Rio Cinema (Dalston)|Broadway Market|Museum of the Home|Columbia Road Flower Market|Haggerston Park|London Fields|Young V&A|Stairway to Heaven Memorial
Bethnal Green Town Hall|York Hall|People's Palace, Mile End|Green Bridge, Mile End|Bow Church|Bow Road Police Station|London Stadium|ArcelorMittal Orbit|London Aquatics Centre|Three Mills
Stratford Circus|Balfron Tower|Chrisp Street Market|St Anne's Limehouse|Limehouse Basin|Traffic Light Tree|One Canada Square|Cabot Square|London Museum Docklands|Billingsgate Fish Market
Cutty Sark|Greenwich Foot Tunnel|St Alfege Church, Greenwich|Greenwich Power Station|Trafalgar Tavern|The O2 Arena|Shadwell Basin|St George in the East|East London Mosque|Royal London Hospital
Brunel Museum|Canada Water Library|Surrey Quays Shopping Centre|Greenland Dock|Stave Hill|Deptford Town Hall|St Paul's, Deptford|Albury Street|The Den|New Cross Assembly Rooms
Peckham Library|Peckhamplex|Bussey Building|South London Gallery|Camberwell Green|St Giles' Church, Camberwell|King's College Hospital|Denmark Hill railway station|The Oval|St Mark's Church, Kennington
Brixton Academy|Electric Avenue|Ritzy Cinema|Lambeth Town Hall|Brixton Windmill|Black Cultural Archives|Stockwell Garage|Stockwell War Memorial|Brockwell Lido|Loughborough Junction railway station
Clapham Common|Holy Trinity Clapham|Clapham North deep-level shelter|Clapham Picturehouse|Battersea Arts Centre|Clapham Junction railway station|St Mary's Church, Battersea|Albert Bridge, London|Battersea Bridge|Wandsworth Bridge
Putney Bridge|St Mary's Church, Putney|Wandsworth Town Hall|Fulham Town Hall|Craven Cottage|Stamford Bridge (stadium)|Lots Road Power Station|Chelsea Old Church|World's End, Kensington and Chelsea|Brompton Cemetery
Hammersmith Bridge|Hammersmith Apollo|Lyric Theatre (Hammersmith)|Hammersmith Town Hall|Olympia London|Shepherd's Bush Empire|Shepherd's Bush Green|Westfield London|Television Centre, London|Loftus Road
Design Museum|Leighton House Museum|18 Stafford Terrace|Trellick Tower|Kensal Green Cemetery|Electric Cinema, Notting Hill|The Tabernacle, Notting Hill|Museum of Brands|Notting Hill Gate tube station|Portobello Road
Little Venice, London|Maida Vale Studios|Paddington Recreation Ground|Queen's Park, London|Harrow Road Police Station|Kilburn tube station|West Hampstead tube station|Finchley Road tube station|Royal Free Hospital|Swiss Cottage Library
Caledonian Road tube station|Pentonville (HM Prison)|Holloway Road tube station|Finsbury Park station|Islington Assembly Hall|Almeida Theatre|Canonbury Tower|Hackney Wick railway station|Victoria Park, London|Roman Road Market
Burgess Park|Elephant and Castle tube station|Tower Bridge Road|Southwark Park|Bermondsey tube station|Tate Library, Brixton|Van Gogh House London|Clapham Old Town|Putney railway station|East Putney tube station`.split(/[|\n]/).map((s) => s.trim());

const UA = { headers: { 'User-Agent': 'cap-the-flag data job (https://github.com/agpie/cap-the-flag)' } };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const wiki = new Map<string, { lat: number; lng: number }>();
for (let i = 0; i < NAMES.length; i += 40) {
  const titles = NAMES.slice(i, i + 40).join('|');
  const r: any = await (await fetch(`https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=coordinates&colimit=max&titles=${encodeURIComponent(titles)}`, UA)).json();
  // Follow the article's own redirects back to the name asked for.
  const from = new Map<string, string>();
  for (const x of [...(r.query.normalized ?? []), ...(r.query.redirects ?? [])]) from.set(x.to, from.get(x.from) ?? x.from);
  for (const p of Object.values<any>(r.query.pages)) {
    const c = p.coordinates?.[0];
    if (c) { wiki.set(p.title, { lat: c.lat, lng: c.lon }); if (from.has(p.title)) wiki.set(from.get(p.title)!, { lat: c.lat, lng: c.lon }); }
  }
  await wait(1_000);
}
const out = [];
for (const name of NAMES) {
  const plain = name.replace(/ \(.*\)$/, '').replace(/, (London|Notting Hill|Kensington and Chelsea)$/, '');
  await wait(1_300);
  let osm = null;
  try {
    const q = new URLSearchParams({ q: plain, format: 'jsonv2', limit: '5', countrycodes: 'gb', viewbox: '-0.28,51.60,0.05,51.42', bounded: '1' });
    const found: any[] = await (await fetch(`https://nominatim.openstreetmap.org/search?${q}`, UA)).json();
    const w = wiki.get(name);
    const all = found.map((f) => ({ lat: +f.lat, lng: +f.lon, kind: `${f.category}/${f.type}`, called: f.display_name.split(',').slice(0, 3).join(','), box: f.boundingbox.map(Number) }));
    osm = (w ? all.sort((a, b) => distanceM(a, w) - distanceM(b, w)) : all)[0] ?? null;
  } catch (e) { osm = { error: String(e) }; }
  const w = wiki.get(name) ?? null;
  out.push({ name, wiki: w, osm, apartM: w && osm && 'lat' in osm ? Math.round(distanceM(w, osm as any)) : null });
}
writeFileSync('tools/found-places.json', '[\n' + out.map((o) => JSON.stringify(o)).join(',\n') + '\n]\n');
