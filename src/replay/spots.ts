import { distanceM, type LatLng } from '../geo';

/** Well-known places, for saying where something happened. Made-up games are played between them too. */
// Public landmarks and stations only, and never used for real flags.
export const SPOTS: Record<string, [lat: number, lng: number]> = {
  'Charing Cross': [51.5081, -0.1248], 'Covent Garden': [51.5117, -0.124], Holborn: [51.5174, -0.1201], 'Russell Square': [51.5218, -0.1259], Bloomsbury: [51.519, -0.1285], 'Goodge Street': [51.5205, -0.1343],
  Soho: [51.5136, -0.134], 'Oxford Circus': [51.5152, -0.1418], 'Piccadilly Circus': [51.51, -0.1347], 'Green Park': [51.5067, -0.1428], Victoria: [51.4965, -0.1447], Westminster: [51.501, -0.1262], Waterloo: [51.5033, -0.1147],
  'South Bank': [51.5066, -0.116], Blackfriars: [51.5117, -0.1036], 'St Paul’s': [51.5138, -0.0984], Barbican: [51.5202, -0.098], Farringdon: [51.5203, -0.1053], 'Chancery Lane': [51.5182, -0.1115], 'Lincoln’s Inn': [51.5161, -0.1165],
  Temple: [51.511, -0.1141], Bank: [51.5133, -0.0886], Angel: [51.5322, -0.1058], 'Exmouth Market': [51.5258, -0.1092], 'King’s Cross': [51.5308, -0.1238], 'Seven Dials': [51.5138, -0.1269], 'Leicester Square': [51.5113, -0.1281], 'Drury Lane': [51.514, -0.1228],
  Clerkenwell: [51.5235, -0.1032], 'Lamb’s Conduit': [51.5225, -0.1185], Southwark: [51.5039, -0.1049], 'Borough Market': [51.5055, -0.091], 'Tower Hill': [51.5098, -0.0766], 'Liverpool Street': [51.5178, -0.0823], Moorgate: [51.5186, -0.0886],
  'Old Street': [51.5258, -0.0876], Shoreditch: [51.5237, -0.0768], Marylebone: [51.5205, -0.1502], 'Bond Street': [51.5142, -0.1494], 'Great Portland Street': [51.5238, -0.1439], 'St James’s Park': [51.4995, -0.1335], Lambeth: [51.499, -0.1115], Elephant: [51.4945, -0.1003], Pimlico: [51.4893, -0.1334], 'Warren Street': [51.5247, -0.1384],
};

/** The nearest well-known place, or station, if there's one close by. */
export function nearTo(p: LatLng, stations: readonly (LatLng & { name: string })[] = []): string | null {
  const all = [...Object.entries(SPOTS).map(([name, [lat, lng]]) => ({ name, m: distanceM({ lat, lng }, p) })), ...stations.map((s) => ({ name: s.name, m: distanceM(s, p) + 60 }))].sort((a, b) => a.m - b.m);
  return all[0] && all[0].m < 380 ? all[0].name : null;
}
