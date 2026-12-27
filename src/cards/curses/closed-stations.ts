import { card, distanceM, MINUTE, type Place } from '../../kit/card';

export default card<{ stations: Place[] }>({
  title: 'Closed stations',
  effect: 'Pick two stations. The chasers can’t use them for 15 minutes.',
  lastsMs: 15 * MINUTE,
  needsStations: true,

  choices({ world, runner }) {
    const options = [...world.stations].sort((a, b) => (runner ? distanceM(a, runner) - distanceM(b, runner) : a.name < b.name ? -1 : 1))
      .map((s) => ({ label: s.name, value: s.name }));
    // The nearest are first. The second list starts one further on, so they differ.
    return [{ label: 'First station', options }, { label: 'Second station', options: [...options.slice(1), ...options.slice(0, 1)] }];
  },
  setUp({ world, chosen }) {
    const stations = chosen.map((name) => world.stations.find((s) => s.name === name));
    if (!stations[0] || !stations[1] || stations[0] === stations[1]) return { say: 'Pick two different stations.' };
    return { stations: stations.map((s) => ({ name: s!.name, lat: s!.lat, lng: s!.lng })) };
  },

  chasers: {
    told: ({ data }) => `Don't enter, leave or change trains at ${data.stations.map((s) => s.name).join(' or ')}.`,
    marks: ({ data }) => data.stations.map((s) => ({ ...s, name: `Closed: ${s.name}` })),
  },
});
