import { card } from '../../kit/card';

const LETTERS = 8;
/** Brackets, spaces and punctuation don't count. */
export const letters = (name: string) => name.replace(/\(.*?\)/g, '').replace(/[^A-Za-z]/g, '').length;

export default card({
  title: 'Short names',
  icon: '<text x="20" y="26" font-size="18">ABC</text>',
  effect: `The next station you get off at must have ${LETTERS} letters or fewer in its name, such as Bank, Temple or Victoria.`,
  needsStations: true,
  runner: {
    coins: 600,
    told: `The next station you get off at must have ${LETTERS} letters or fewer.`,
    until: ({ rides }) => rides.some((r) => r.station !== null && letters(r.station) <= LETTERS),
  },
});
