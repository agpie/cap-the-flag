import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Even buses',
  effect: 'No trains for the chasers for 45 minutes, and they can only ride buses with even numbers.',
  lastsMs: 45 * MINUTE,
  // Only one of the two comes up in a game. Both at once would leave them nothing to ride.
  onePerGame: 'buses',
  chasers: { told: "No trains, and only ride buses whose number is even, such as 8, 38 or N26. If you're on a train, get off at the next stop." },
});
