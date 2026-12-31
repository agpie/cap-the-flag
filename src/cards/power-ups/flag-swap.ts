import { bearingDeg, card, distanceM, pickOne, travel, type Place } from '../../kit/card';

export default card<{ flag: number; place: Place }>({
  title: 'Flag swap',
  icon: '<path d="M8 35V6h15l-4 5 4 5H8"/><path d="M18 29h16M28 23l6 6-6 6"/>',
  zombies: false,
  effect: 'Swap one flag you haven’t collected for a closer one.',
  secret: true,
  needsFlags: true,

  choices: ({ flags, runner }) => [{
    label: 'Flag to swap',
    options: [...flags].sort((a, b) => (runner ? distanceM(b.place, runner) - distanceM(a.place, runner) : 0))
      .map((f) => ({ label: f.place.name, value: String(f.index) })),
  }],
  setUp({ world, runner, flags, chosen }) {
    const old = flags.find((f) => String(f.index) === chosen[0]);
    if (!runner || !old) return { say: 'Waiting for a good GPS signal.' };
    const far = distanceM(runner, old.place);
    if (!world.landmarks.length) {
      return { flag: old.index, place: { ...travel(runner, bearingDeg(runner, old.place), far / 2), name: 'Test flag (moved)' } };
    }
    const closer = world.landmarks.filter((p) => {
      const d = distanceM(p, runner);
      return d > 250 && d < far * 0.6 && !p.name.endsWith(' station') && flags.every((f) => distanceM(f.place, p) > 400);
    });
    if (!closer.length) return { say: 'That flag is already about as close as they get.' };
    const { name, lat, lng } = pickOne(closer, world.random);
    return { flag: old.index, place: { name, lat, lng } };
  },
  runner: { movesFlag: true },
});
