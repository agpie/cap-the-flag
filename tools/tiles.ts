import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('tools/tiles', { recursive: true });
const get = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return Buffer.from(await r.arrayBuffer()); };
const json = JSON.parse((await get('https://tiles.openfreemap.org/planet')).toString()); writeFileSync('tools/tiles/planet.json', JSON.stringify(json));
const x = (lng: number, z: number) => Math.floor(((lng + 180) / 360) * 2 ** z), y = (lat: number, z: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z);
let n = 0;
for (let z = 9; z <= 14; z++) { const pad = z > 12 ? 1 : 2; for (let i = x(-0.155, z) - pad; i <= x(-0.07, z) + pad; i++) for (let j = y(51.537, z) - pad; j <= y(51.485, z) + pad; j++) { try { writeFileSync(`tools/tiles/${z}-${i}-${j}.pbf`, await get(json.tiles[0].replace('{z}', z).replace('{x}', i).replace('{y}', j))); n++; } catch (e) { console.log(String(e)); } } }
for (const f of ['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic']) for (const r of ['0-255', '8192-8447']) try { writeFileSync(`tools/tiles/${f.replaceAll(' ', '_')}-${r}.pbf`, await get(`https://tiles.openfreemap.org/fonts/${encodeURIComponent(f)}/${r}.pbf`)); } catch (e) { console.log(String(e)); }
console.log(n, 'tiles');
