# Cap the Flag

A real-life chase game for 3 to 5 people, played across central London on foot and by public transport. One side runs, the other side hunts them on a live map. The full rules are in [RULES.md](RULES.md).

It is a web app with no server of its own. Phones talk to each other through public [Nostr](https://nostr.com) relays, and everything they send is encrypted with the party code.

## Progress

- [x] **1. Street test:** join a party, see each other live, pocket mode, recovery after a lock
- [x] **2. The chase:** head start, clock, capture meter, "I've been caught"
- [ ] **3. Flags:** secret flags, photos, exits, scoring
- [ ] **4. Money:** coins, fares, fare map, debt
- [ ] **5. Challenges**
- [ ] **6. Cards:** curses, traps, power-ups

## Playing

Flags, coins and cards aren't in yet, so for now the runner wins by surviving and the chasers win by catching them.

1. Everyone opens the site, enters a name and joins the same party. Allow location, and compass if asked.
2. Pick sides in the lobby. A real game is 1 runner and 2 or 4 chasers, or 2 of each. With 4 chasers, tap **Pair A** or **Pair B** to set the pairs.
3. Choose the full 2-hour game or the 10-minute test, then press **Start game**.
4. The runner gets a head start, and their location stays on their own phone until it ends.
5. Chasers fill the capture meter by keeping everyone in their pair within the capture distance. If they touch the runner, the runner presses **I've been caught**.

Use pocket mode rather than locking your phone. A locked phone can't share its location, and the meter pauses until it is reopened. The party code protects your location, so only share it with people who are playing.

If something goes wrong, open the status line at the bottom and press **Copy report**.

## Working on it

```
npm install
npm run dev          # open the address it prints
npm test             # logic and relay tests
npm run test:phones  # plays whole games with simulated phones (needs Chrome)
```

Add `?practice` to the address for fake GPS and no internet. Open the invite link in more tabs to add players, and tap the map to walk. While developing, `?fast` shortens a game to under a minute.

Every number that affects the game is in `src/settings.ts`.

Merging to `main` publishes the site. In the repository's Settings → Pages, the source must be set to **GitHub Actions**.

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
