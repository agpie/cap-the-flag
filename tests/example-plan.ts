/** An invented game, for testing replays. Nobody in it is real. example-walks.json has walking routes between these places, from OpenStreetMap. */
export const PLACES = {
  charing: [51.5081, -0.1248], covent: [51.5117, -0.1240], holborn: [51.5174, -0.1201], russell: [51.5218, -0.1259], bloomsbury: [51.5190, -0.1285], goodge: [51.5205, -0.1343],
  soho: [51.5136, -0.1340], oxford: [51.5152, -0.1418], piccadilly: [51.5100, -0.1347], green: [51.5067, -0.1428], victoria: [51.4965, -0.1447], westminster: [51.5010, -0.1262], waterloo: [51.5033, -0.1147],
  southbank: [51.5066, -0.1160], blackfriars: [51.5117, -0.1036], stpauls: [51.5138, -0.0984], barbican: [51.5202, -0.0980], farringdon: [51.5203, -0.1053], chancery: [51.5182, -0.1115], lincolns: [51.5161, -0.1165],
  temple: [51.5110, -0.1141], bank: [51.5133, -0.0886], angel: [51.5322, -0.1058], exmouth: [51.5258, -0.1092], kings: [51.5308, -0.1238], seven: [51.5138, -0.1269], leicester: [51.5113, -0.1281], drury: [51.5140, -0.1228], sadlers: [51.5294, -0.1062], lamb: [51.5225, -0.1185],
} satisfies Record<string, [number, number]>;
export type PlaceName = keyof typeof PLACES;
/** When each person gets to each place, in minutes since the chase began. They wait there until it's time for the next. */
export type Plan = { name: string; chaser?: true; stops: [minute: number, place: PlaceName, how?: 'tube'][] };
export const START: PlaceName = 'charing';
export const PLAN: Plan[] = [
  { name: 'Alex', stops: [[-1, 'waterloo'], [14, 'blackfriars'], [30, 'farringdon'], [47, 'exmouth'], [63, 'lamb'], [80, 'russell'], [96, 'bloomsbury'], [106, 'holborn'], [112, 'drury'], [117, 'seven']] },
  { name: 'Sam', stops: [[-1, 'westminster'], [12, 'victoria'], [24, 'green'], [38, 'oxford', 'tube'], [52, 'goodge'], [66, 'russell'], [82, 'lamb'], [93, 'holborn'], [101, 'lincolns']] },
  { name: 'Jo', stops: [[-1, 'green'], [10, 'oxford'], [22, 'goodge'], [31, 'bloomsbury']] },
  { name: 'Priya', stops: [[-2, 'stpauls', 'tube'], [13, 'barbican'], [29, 'sadlers'], [45, 'angel'], [60, 'kings', 'tube'], [74, 'russell'], [86, 'holborn'], [90, 'chancery']] },
  { name: 'Ben', stops: [[-2, 'soho'], [8, 'piccadilly'], [14, 'leicester']] },
  { name: 'Mia', stops: [[-2, 'bank', 'tube'], [15, 'stpauls'], [30, 'blackfriars'], [47, 'temple']] },
  { name: 'Theo', chaser: true, stops: [[0, 'charing'], [6, 'covent'], [14, 'leicester'], [24, 'soho'], [31, 'bloomsbury'], [41, 'goodge'], [58, 'kings'], [66, 'lamb'], [84, 'holborn'], [90, 'chancery'], [101, 'lincolns'], [112, 'covent'], [117, 'seven']] },
  { name: 'Zara', chaser: true, stops: [[0, 'charing'], [9, 'southbank'], [16, 'blackfriars'], [24, 'stpauls'], [34, 'farringdon'], [47, 'temple'], [60, 'lincolns'], [75, 'russell'], [89, 'chancery'], [100, 'lincolns'], [110, 'drury'], [117, 'seven']] },
];
/** Who is caught where, and by whom, in order. */
export const CAUGHT: [name: string, minute: number][] = [['Ben', 14.2], ['Jo', 31.3], ['Mia', 47.4], ['Priya', 90.3], ['Sam', 101.3], ['Alex', 117.3]];
