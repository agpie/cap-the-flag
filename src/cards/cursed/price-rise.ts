import { card } from '../../kit/card';

export default card({
  title: 'Price rise',
  effect: 'For the rest of the game, every train costs 80 coins a minute and every bus costs 80 coins a stop.',
  forever: true,
  needsStations: true,
  runner: { coins: 1000, told: 'Trains cost 80 coins a minute and buses 80 a stop.', topFares: true },
});
