import { card, distanceM, MINUTE } from '../../kit/card';

interface Team { station: string; lines: string[] }

export default card<{ teams: (Team | null)[] }>({
  title: 'Local lines',
  icon: '<path d="M4 28h9L27 12h9"/><circle cx="20" cy="20" r="5" fill="#fff"/>',
  effect: 'For 30 minutes, the chasers can only use train lines that go through their nearest station right now.',
  lastsMs: 30 * MINUTE,
  needsStations: true,

  setUp({ world, chaserTeams }) {
    const teams = chaserTeams.map((at) => {
      if (!at) return null;
      const near = [...world.stations].filter((s) => world.linesAt(s.name).length).sort((a, b) => distanceM(a, at) - distanceM(b, at))[0];
      return near ? { station: near.name, lines: world.linesAt(near.name) } : null;
    });
    return teams.some((t) => t) ? { teams } : { say: "The chasers can't be seen right now. Try again soon." };
  },

  chasers: {
    travel: { trains: { big: 'Some', small: 'lines only' } },
    told({ data, team }) {
      const mine = data.teams[team] ?? data.teams.find((t) => t);
      return mine ? `You can only use these lines, because you were near ${mine.station}: ${mine.lines.join(', ')}. Buses are fine.` : 'Only use lines from your nearest station.';
    },
  },
});
