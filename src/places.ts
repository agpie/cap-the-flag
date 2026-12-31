import type { LatLng } from './geo';
import type { Mode } from './settings';

export interface Place extends LatLng { name: string }

/** Starting points from the rulebook. */
export const STARTS: readonly Place[] = [
  { name: "King's Cross", lat: 51.5308, lng: -0.1238 },
  { name: 'Oxford Circus', lat: 51.5152, lng: -0.1418 },
  { name: 'Bank', lat: 51.513, lng: -0.088 },
  { name: 'Waterloo', lat: 51.5031, lng: -0.1132 },
  { name: 'Charing Cross', lat: 51.508, lng: -0.125 },
];

/**
 * SPOILERS below: where flags and exits can appear in a full game.
 *
 * Every place should be outdoors in Zone 1 and free to reach at any hour.
 * Coordinates mostly come from Wikipedia, with a few moved from the middle of
 * a building to its entrance.
 */
const row = (name: string, lat: number, lng: number): Place => ({ name, lat, lng });
export const PLACES: readonly Place[] = [
  row('Trafalgar Square', 51.50806, -0.12806),
  row('Piccadilly Circus', 51.51, -0.13444),
  row('Leicester Square', 51.5104, -0.1301),
  row("Cleopatra's Needle", 51.50852, -0.12034),
  row('Seven Dials', 51.51375, -0.12703),
  row('The Monument', 51.51014, -0.08594),
  row('Millennium Bridge', 51.51017, -0.09844),
  row('Tower Bridge', 51.5056, -0.0753),
  row('Marble Arch', 51.51317, -0.15888),
  row('Wellington Arch', 51.5025, -0.15083),
  row('Royal Albert Hall', 51.5011, -0.1774),
  row('Victoria Memorial, Buckingham Palace', 51.50185, -0.14065),
  row('Parliament Square', 51.50056, -0.12667),
  row('Lambeth Bridge', 51.49444, -0.12306),
  row('Vauxhall Bridge', 51.4875, -0.12694),
  row('Royal Exchange', 51.51361, -0.08722),
  row('Leadenhall Market', 51.5128, -0.0835),
  row('The Gherkin', 51.51444, -0.08028),
  row("St Paul's Cathedral steps", 51.5137, -0.0995),
  row('Smithfield Market', 51.519, -0.102),
  row('Old Street Roundabout', 51.5257, -0.0875),
  row('Finsbury Square', 51.52089, -0.08649),
  row('Charterhouse Square', 51.52093, -0.09871),
  row('Exmouth Market', 51.52593, -0.10892),
  row('Brunswick Centre', 51.524, -0.124),
  row('BT Tower', 51.5215, -0.1389),
  row('Fitzroy Square', 51.52295, -0.1401),
  row('All Souls Church, Langham Place', 51.518, -0.1432),
  row('Carnaby Street', 51.51333, -0.13889),
  row('Sloane Square', 51.49252, -0.15719),
  row('Covent Garden Piazza', 51.512, -0.1225),
  row('Royal Festival Hall', 51.50584, -0.11679),
  row('London Eye', 51.5033, -0.1194),
  row("Shakespeare's Globe", 51.50806, -0.09722),
  row('Borough Market', 51.50556, -0.09083),
  row('The Shard', 51.5045, -0.0865),
  row('Oxo Tower', 51.50827, -0.10855),
  row("St George's Circus", 51.49861, -0.105),
  row('Westminster Cathedral', 51.4961, -0.1397),
  row('Little Ben, Victoria', 51.49646, -0.14265),
  row('Paddington Basin', 51.518, -0.174),
  row('221B Baker Street', 51.52333, -0.15833),
  row('Madame Tussauds', 51.52278, -0.15528),
  row('St Pancras New Church', 51.52716, -0.13008),
  row('British Library, Euston Road', 51.5288, -0.127),
  row('Granary Square', 51.53556, -0.125),
  row('Camden Passage, Angel', 51.53528, -0.10333),
  row("Sadler's Wells Theatre", 51.52944, -0.10611),
  row('Christ Church, Spitalfields', 51.51909, -0.07418),
  row('Aldgate Pump', 51.51318, -0.07791),
  row('St Katharine Docks', 51.50701, -0.07148),
  row('Arnold Circus, Shoreditch', 51.526, -0.074),
  row('Natural History Museum entrance', 51.4955, -0.1763),
  row('Harrods', 51.49972, -0.16361),
  row('Tate Britain steps', 51.4909, -0.1266),
  row('Royal Courts of Justice', 51.5133, -0.1131),
  row('St Mary le Strand', 51.51217, -0.1169),
  row('The Cenotaph', 51.50267, -0.12614),
  row('Duke of York Column', 51.50633, -0.13181),
  row('Centre Point', 51.51586, -0.12969),
  row('Staple Inn, Holborn', 51.51797, -0.11119),
  row('Holborn Viaduct', 51.5172, -0.10507),
  row('Blackfriars Bridge', 51.5097, -0.1044),
  row('Southwark Bridge', 51.50889, -0.09444),
  row('Westminster Bridge', 51.50083, -0.12194),
  row('The Old Vic', 51.5022, -0.1096),
];

/**
 * How far the outside can be from the pin, in metres, where the pin is inside a
 * building or was only noted roughly. These are estimates: change them after a visit.
 */
const EDGE_M: Record<string, number> = {
  'Royal Albert Hall': 45, Harrods: 75, 'Royal Courts of Justice': 60, 'Smithfield Market': 60, 'Brunswick Centre': 60,
  'The Shard': 40, 'The Gherkin': 40, 'BT Tower': 40, 'Royal Exchange': 40, 'Royal Festival Hall': 45, 'London Eye': 35,
  'Westminster Cathedral': 45, 'Madame Tussauds': 35, "Sadler's Wells Theatre": 40, 'The Old Vic': 30, 'Centre Point': 30,
  'Oxo Tower': 35, "Shakespeare's Globe": 35, 'Borough Market': 35, 'Leadenhall Market': 30, 'British Library, Euston Road': 45,
  "St Paul's Cathedral steps": 25, 'All Souls Church, Langham Place': 45, 'Christ Church, Spitalfields': 35, 'St Pancras New Church': 35,
  'Natural History Museum entrance': 30, 'Tate Britain steps': 30, 'St Mary le Strand': 25, 'Staple Inn, Holborn': 25, 'Little Ben, Victoria': 15,
  'Covent Garden Piazza': 45, 'Paddington Basin': 60, 'Arnold Circus, Shoreditch': 50, 'St Katharine Docks': 40, 'Granary Square': 40,
  'Lambeth Bridge': 30, 'Vauxhall Bridge': 30, 'Blackfriars Bridge': 30, 'Westminster Bridge': 30, 'Southwark Bridge': 30,
  ...Object.fromEntries(STARTS.map((s) => [`${s.name} station`, 60])),
};
/** How close counts as reaching a place: this far from its outside, not from the middle of the building. */
export const upTo = (place: Place, metres: number) => metres + (EDGE_M[place.name] ?? 0);

/** SPOILERS: more places, in Zone 2, for games on the bigger map. */
export const FAR_PLACES: readonly Place[] = [
];
export const placesFor = (mode: Mode): readonly Place[] => (mode === 'wide' ? [...PLACES, ...FAR_PLACES] : PLACES);
