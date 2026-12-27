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
  rules: (hard) => `Reach the marked spot in ${hard ? 4 : 5} minutes. Walk, don't run.`,
  reward: 200,
  limitMs: 5 * MINUTE,

  setUp: (world) => ({ target: somewhere(world, 200, FAR_M) }),

  tick({ state, at, hard, elapsed }) {
    if (hard && elapsed > 4 * MINUTE) return 'lost';
    return at && distanceM(at, state.target) < 30 ? 'won' : null;
  },
  screen(screen, run) {
    screen.big(() => (run.at ? `${Math.round(distanceM(run.at, run.state.target))} m to go` : 'Waiting for GPS…'));
  },
  map: (marks, { state }) => marks.place(state.target, 30),
});
```

## The parts

| Part | Needed? | What it does |
| --- | --- | --- |
| `title` | Yes | The name players see |
| `rules` | Yes | How to win. `hard` is true for the double or nothing version |
| `reward` | One of these | A fixed number of coins. The challenge can then be doubled |
| `upTo` | One of these | The most it can pay, for coins that build up. Win by returning `{ won: 400 }` |
| `setUp` | Yes | Chooses this game's targets. Return `null` if it can't be played here |
| `screen` | Yes | What the player sees and can press |
| `limitMs` | No | The time limit. The countdown is shown for you |
| `tick` | No | Runs every second. Return `'won'`, `'lost'` or `null` to carry on |
| `timeUp` | No | What happens at the time limit. Without it, the player loses |
| `map` | No | Marks to put on the main map |
| `hides` | No | Any of `'map'`, `'me'` (the player's own marker) and `'clock'` |
| `story` | No | A line about how it went, such as the right answer |

The game does the rest: vetoes, penalties, coins, double or nothing, and carrying on after a reload. No challenge can pay more than 1,000 coins.

## Good to know

- **State must be plain data:** numbers, text, lists and simple objects. It is saved every second. Change it in place, such as `run.state.solved++`.
- **Buttons** can return `'won'`, `'lost'`, `{ say: 'Not there yet.' }` to show a message, or nothing. The screen is built again after each press.
- **Words that change** need a function: `screen.big(() => ...)` updates every second.
- **Everything available** to a challenge, including the pieces a screen can use, is in [`src/kit/challenge.ts`](../kit/challenge.ts).
- **Checks:** `npm test` tries every file in this folder, including new ones, from every start and flag. It fails if a part is missing or the challenge can't be saved. The site is only published if it passes.
- **Practice mode** lets you pick a challenge by name, which is the quickest way to try a new one.
