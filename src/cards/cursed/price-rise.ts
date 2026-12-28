import { card } from '../../kit/card';

export default card({
  title: 'Price rise',
  icon: '<circle cx="20" cy="28" r="8.500" fill="currentColor"/><path d="M11 14l9-9 9 9"/>',
  effect: 'For the rest of the game, every train costs 80 coins a minute and every bus costs 80 coins a stop.',
  forever: true,
  needsStations: true,
  runner: { coins: 1000, told: 'Trains cost 80 coins a minute and buses 80 a stop.', topFares: true },
});
