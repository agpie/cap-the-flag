/** The colour of each line on the map, and what to call it in a sentence. */
export const LINE_COLOURS: Record<string, string> = {
  bakerloo: '#b36305', central: '#e32017', circle: '#ffd300', district: '#00782a', 'hammersmith-city': '#f3a9bb', jubilee: '#a0a5a9', metropolitan: '#9b0056',
  northern: '#000', piccadilly: '#003688', victoria: '#0098d4', 'waterloo-city': '#95cdba', elizabeth: '#6950a1', dlr: '#00a4a7',
  liberty: '#5d6061', lioness: '#ffa600', mildmay: '#0077ad', suffragette: '#5bbd72', weaver: '#823a62', windrush: '#ed1b00',
};
export const lineColour = (line: string) => LINE_COLOURS[line] ?? '#ef7b10';
export const BUS_RED = '#dc241f';
export const lineName = (name: string) => (/line$|^DLR$/.test(name) ? name : `${name} line`);
/** White words on the dark lines, and black on the pale ones. */
export const wordsOn = (colour: string) => (['#ffd300', '#f3a9bb', '#95cdba', '#a0a5a9', '#ffa600', '#5bbd72'].includes(colour) ? '#10162b' : '#fff');
