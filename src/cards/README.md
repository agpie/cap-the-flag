# Cards

Each `.ts` file in these folders is one card. The folder says what kind it is: [`curses`](curses), [`traps`](traps) or [`power-ups`](power-ups). The [`cursed`](cursed) folder is for handicaps, which are offered as challenges and pay the runner's `coins` when accepted. Nothing else lists them, so:

- **To remove a card**, delete its file.
- **To add one**, create a new file in the right folder. The name must be unique across all of them.
- **To change what kind it is**, move its file.

The game picks up the change the next time the site is published. Curses, traps and power-ups are drawn from one deck and cost the same, so the price is in `src/settings.ts`. If you've changed the cards, update the tables in [RULES.md](../../RULES.md) too.

## A complete example

This is a whole curse. It hides the capture meter and slows it down.

```ts
import { card, MINUTE } from '../../kit/card';

export default card({
  title: 'Fog',
  effect: 'The capture meter is hidden and fills at half speed for 5 minutes.',
  lastsMs: 5 * MINUTE,
  chasers: { told: 'Your capture meter is lost in the fog.', hides: ['meter'] },
  meterSpeed: 0.5,
});
```

## The parts

| Part | What it does |
| --- | --- |
| `title` | The name players see. Always needed |
| `icon` | Its picture: SVG shapes in a 40 by 40 box. Copy one from another card to see how. Without one it gets a plain symbol |
| `tower` | Traps only: the top of its tower on the map. Copy one from another trap to see how |
| `effect` | What the runner reads before playing it. Always needed |
| `forever` | Keeps working for the rest of the game |
| `lastsMs` | How long it works for. Leave it out if it happens at once, or lasts until something is done |
| `needsStations` | Leaves the card out of games away from Zone 1. Not needed for traps |
| `zombies` | `'only'` for a card that's just for Zombies, or `false` for one that makes no sense there |
| `needsSweeps` | For Zombies power-ups about sweeps, which stop in the endgame. They leave the deck then |
| `needsPairs` | Set this if it only makes sense with two pairs of chasers. It stays out of other games |
| `effectCompass` | What it does in games with two pairs, who have a compass instead of a dot. Leave it out if `effect` still makes sense |
| `scene` | Curses and traps: what the replay shows happening to the chaser, such as `'coins'`, `'blast'` or `'ice'`. The whole list is `Scene` in `src/kit/card.ts` |
| `needsFlags` | For power-ups that do nothing once the runner has every flag. It leaves the deck then |
| `trap` | Traps only, and always needed. For example, `{ at: 'anywhere', radiusM: 50 }`. Use `at: 'station'` for one that can only be placed at stations. The radius can be 30 to 300 m. Add `manual: true` if the runner sets it off by hand |
| `onePerGame` | Any word, such as `'buses'`. Of all the cards with the same word, only one comes up in a game, and it can't be copied |
| `choices` | Things the runner picks first, such as a station. Not for traps |
| `setUp` | Works out anything the card must remember. Return `{ say: '...' }` to refuse, and the runner keeps the card |
| `secret` | Keeps what `setUp` returned from the chasers' phones |
| `meterSpeed` | How fast the capture meter fills. `0.5` is half speed |

What it does to the chasers goes in `chasers`:

| Part | What it does |
| --- | --- |
| `told` | What they read while it works. Always needed for a curse |
| `toldCompass` | The same, for two pairs with a compass. Leave it out if `told` still makes sense |
| `only` | A function that says whether it's for this chaser, such as `({ data, team }) => data.pair === team`. The rest are shown `others` once |
| `alone` | Zombies: their compass only reaches as far as it would alone |
| `silent` | Stops the two pairs sending each other messages |
| `hides` | A list of `'map'`, `'meter'` and `'compass'`, or a function that returns one. Hiding the map hides the compass too |
| `turnsMapOver` | Turns their map upside down |
| `sees` | Changes the runner's dot. It gets the real one and returns a list of dots to show |
| `replacesDot` | Set this if `sees` ignores the real dot |
| `freshEveryMs` | Their map only shows where the runner was at the last of these, counted from when it was played |
| `marks` | Places to mark on their map |
| `travel` | Limits on `trains`, `buses` or `both`, shown at the bottom of their screen. For example, `{ trains: { big: 'No', small: 'trains', no: true } }`. It can be a function too. Add `stations` or `routes` to say which can still be used, and the rest get a cross on the map |
| `guide` | Somewhere to send them while their map is hidden, shown with an arrow |
| `until` | Something each chaser must do to be free of it, with an optional button to say it's done |

What it does for the runner goes in `runner`:

| Part | What it does |
| --- | --- |
| `told` | What they read while it works |
| `seesChasers` | Shows the chasers live |
| `seesTrailMs` | Shows where the chasers went, going back this long |
| `seesMeter` | Shows the capture meter |
| `warnsWithinM` | Sounds one alert if a chaser comes this close |
| `extraCards` | Room for this many more cards |
| `coins` | Coins gained at once |
| `busCredit` | Pays for bus rides until this many coins have been used |
| `emptiesMeter` | Empties the capture meter |
| `movesFlag` | Moves a flag to the place `setUp` chose |
| `paysInside` | Pays while a chaser is inside a trap that has gone off |
| `dealsCards` | Throws away and adds the cards `setUp` chose |
| `doublesNext` | Doubles the next challenge and its penalty |
| `sensesCompass`, `skipsSweep`, `fakesSweep`, `crossesBorder` | Zombies: says when they're on a compass, hides them from the next sweep, adds a fake dot to it, or lets them outside the zone |
| `penaltyTimes`, `hidesMap`, `topFares`, `noTransport`, `noTrains` | Handicaps |
| `caption` | A word or two under its circle on the map, instead of the time left |
| `stations` | Which stations count. The rest get a cross on the runner's map |
| `beyond` | A line to get past: `{ from, bearing, metres }`. It fades in over the last 250 m |
| `until` | What the runner must do to be free of it |

A card can use any mix of these. One that needs something new, such as changing bus fares, needs a new part added to [`src/kit/card.ts`](../kit/card.ts) and to the game itself.

## Good to know

- **Cards can overlap.** Two curses that change the dot are combined, in the order they were played.
- **Data must be plain:** numbers, text, lists and simple objects, because it is sent to every phone.
- **Checks:** `npm test` tries every file here, including new ones, and the site is only published if it passes.
- **Practice mode** lets the runner take any card for free, which is the quickest way to try a new one.
