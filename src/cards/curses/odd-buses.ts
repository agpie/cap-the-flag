import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Odd buses',
  effect: 'No trains for the chasers for 45 minutes, and they can only ride buses with odd numbers.',
  lastsMs: 45 * MINUTE,
  // Only one of the two comes up in a game. Both at once would leave them nothing to ride.
  onePerGame: 'buses',
  chasers: { told: "No trains, and only ride buses whose number is odd, such as 9, 23 or N15. If you're on a train, get off at the next stop." },
});
