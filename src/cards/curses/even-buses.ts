import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Even buses',
  icon: '<rect x="5" y="8" width="30" height="22" rx="4"/><path d="M11 30v4M29 30v4"/><text x="20" y="26" font-size="17">8</text>',
  scene: 'barrier',
  effect: 'No trains for the chasers for 45 minutes, and they can only ride buses with even numbers.',
  lastsMs: 45 * MINUTE,
  // Only one of the two comes up in a game. Both at once would leave them nothing to ride.
  onePerGame: 'buses',
  chasers: {
    told: "No trains, and only ride buses whose number is even, such as 8, 38 or N26. If you're on a train, get off at the next stop.",
    travel: { trains: { big: 'No', small: 'trains', no: true }, buses: { big: 'Even', small: 'buses only', board: 'Even only', routes: (route) => Number(route.replace(/\D/g, '')) % 2 === 0 } },
  },
});
