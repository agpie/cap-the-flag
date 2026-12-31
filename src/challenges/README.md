# Challenges

Each `.ts` file in this folder is one challenge. Nothing else lists them, so:

- **To remove a challenge**, delete its file.
- **To add one**, create a new file here, such as `my-challenge.ts`. The name must be unique.
- **To change one**, edit its file. Its rules, numbers, questions and screen are all in there.

The game picks up the change the next time the site is published. If you've added or removed one, update the table in [RULES.md](../../RULES.md) too.

## A complete example

```ts
import { challenge, distanceM, MINUTE, somewhere, type Place } from '../kit/challenge';

const FAR_M = 300;

interface State { target: Place }

export default challenge<State>({
  title: 'Quick march',
  icon: '<path d="M6 20h28M24 10l10 10-10 10"/>',
  rules: "Reach the marked spot in 5 minutes. Walk, don't run.",
  reward: 200,
  limitMs: 5 * MINUTE,

  setUp: (world) => ({ target: somewhere(world, 200, FAR_M) }),

  tick: ({ state, at }) => (at && distanceM(at, state.target) < 30 ? 'won' : null),
  screen(screen, run) {
    screen.sign({ over: 'Get to', words: run.state.target.name });
    screen.status(() => (run.at ? `${Math.round(distanceM(run.at, run.state.target))} m to go` : 'Finding you…'));
  },
  map: (marks, { state }) => marks.place(state.target, 30),
});
```

## The parts

| Part | Needed? | What it does |
| --- | --- | --- |
| `title` | Yes | The name players see |
| `icon` | No | Its picture, drawn in a 40 by 40 box. Without one, it gets a plain card |
| `rules` | Yes | How to win |
| `reward` | One of these | A fixed number of coins |
| `upTo` | One of these | The most it can pay, for coins that build up. Win by returning `{ won: 400 }` |
| `setUp` | Yes | Chooses this game's targets. Return `null` if it can't be played here |
| `screen` | Yes | What the player sees and can press |
| `limitMs` | No | The time limit. The countdown is shown for you |
| `tick` | No | Runs every second. Return `'won'`, `'lost'` or `null` to carry on |
| `timeUp` | No | What happens at the time limit. Without it, the player loses |
| `map` | No | Marks to put on the main map |
| `zombies` | Set to `false` if it makes no sense in Zombies |
| `needsMap` | No | Set this if it uses the map some other way, so it isn't drawn while the player's map is hidden |
| `chasers` | No | What the chasers see while it's being played, written like the `chasers` part of [a card](../cards/README.md) |
| `hiddenAfterMs` | No | Keeps the runner off the chasers' map for this long after winning at the time limit |
| `hides` | No | Any of `'map'`, `'me'` (the player's own marker) and `'clock'` |
| `story` | No | A line about how it went, such as the right answer |

### The screen

The game draws the bar under the map, with the name, coins and time left. Your file fills in the rest, using as many of these as it needs:

| Piece | What it does |
| --- | --- |
| `screen.status` | A few words in the bar, up to about 14 letters |
| `screen.button` | A button in the bar, instead of a status |
| `screen.sign` | Big words at the top of the map, or where a hidden map would be |
| `screen.time` | A different countdown from the time limit |
| `screen.metres`, `screen.duration` | Number keys for a distance or a time |
| `screen.compass` | A compass, where a hidden map would be |
| `screen.pickOnMap` | A separate map to tap on, with or without names |

The game does the rest: vetoes, penalties, coins, doubling, and carrying on after a reload.

Handicaps that pay coins are drawn from the same deck, but they work like cards, so their files are in [`src/cards/cursed`](../cards/cursed).

## Good to know

- **State must be plain data:** numbers, text, lists and simple objects. It is saved every second. Change it in place, such as `run.state.solved++`.
- **Buttons** can return `'won'`, `'lost'`, `{ say: 'Not there yet.' }` to show a message, or nothing. The screen is built again after each press.
- **Words that change** need a function: `screen.status(() => ...)` updates every second.
- **Everything available** to a challenge, including the pieces a screen can use, is in [`src/kit/challenge.ts`](../kit/challenge.ts).
- **Checks:** `npm test` tries every file in this folder, including new ones, from every start and flag. It fails if a part is missing or the challenge can't be saved. The site is only published if it passes.
- **Practice mode** lets you pick a challenge by name, which is the quickest way to try a new one.
