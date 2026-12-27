/** Facts for Higher or lower. Only pairs with a clear gap are ever asked. */
export interface Fact { name: string; value: number }
export interface Topic { ask: (a: Fact, b: Fact) => string; up: string; down: string; unit: (v: number) => string; gap: number; facts: Fact[] }

const f = (name: string, value: number): Fact => ({ name, value });

export const TOPICS: Topic[] = [
  {
    ask: (_, b) => `Is ${b.name} taller or shorter?`, up: 'Taller', down: 'Shorter', unit: (v) => `${v} m tall`, gap: 12,
    facts: [
      f('The Shard', 310), f('22 Bishopsgate', 278), f('One Canada Square', 235), f('The Leadenhall Building', 225), f('The Gherkin', 180),
      f('Tower 42', 183), f('the Walkie-Talkie', 160), f('BT Tower', 177), f('the London Eye', 135), f('Centre Point', 117),
      f("St Paul's Cathedral", 111), f('Battersea Power Station', 101), f("Big Ben's tower", 96), f('Tower Bridge', 65), f('The Monument', 62),
      f("Nelson's Column", 52), f('Wembley Stadium arch', 133), f("Cleopatra's Needle", 21),
    ],
  },
  {
    ask: (_, b) => `Did ${b.name} open before or after?`, up: 'After', down: 'Before', unit: (v) => `opened in ${v}`, gap: 9,
    facts: [
      f('the British Museum', 1759), f('the National Gallery', 1824), f('Trafalgar Square', 1844), f('the V&A', 1852), f('the Royal Albert Hall', 1871),
      f('the Natural History Museum', 1881), f('Tower Bridge', 1894), f('Battersea Power Station', 1933), f('the Royal Festival Hall', 1951),
      f('the Barbican Centre', 1982), f("Shakespeare's Globe (the replica)", 1997), f('the London Eye', 2000), f('The Gherkin', 2004), f('The Shard', 2013),
      f('the Metropolitan line', 1863), f('the Central line', 1900), f('the Victoria line', 1968), f('the Jubilee line', 1979), f('the DLR', 1987),
      f('the Elizabeth line', 2022), f('Waterloo station', 1848), f('Paddington station (the current one)', 1854), f('St Pancras station', 1868),
    ],
  },
];
