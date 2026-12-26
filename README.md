# Cap the Flag

A real-life chase game for 3 to 5 people, played across central London on foot and by public transport. One side runs, the other side hunts them on a live map. The full rules are in [RULES.md](RULES.md).

It is a web app with no server of its own. Phones talk to each other through public [Nostr](https://nostr.com) relays, and everything they send is encrypted with the party code.

## Progress

- [ ] **1. Street test:** join a party, see each other live, pocket mode, recovery after a lock
- [ ] **2. The chase:** head start, clock, capture meter, "I've been caught"
- [ ] **3. Flags:** secret flags, photos, exits, scoring
- [ ] **4. Money:** coins, fares, fare map, debt
- [ ] **5. Challenges**
- [ ] **6. Cards:** curses, traps, power-ups

## Running the street test

You need at least one iPhone and one Android phone, on mobile data.

1. Open the site, enter a name and join. Allow location, and compass if asked.
2. Press **Invite** and send the link to the others.
3. Check that everyone appears on the map, then turn on pocket mode and walk around for 15 minutes. Split up, and try both a wide road and a street with tall buildings.
4. Lock one phone for a minute, unlock it, and see how quickly it comes back.
5. Send a test alert while someone is on the Tube, and see when it arrives.
6. Everyone opens the status line at the bottom, presses **Copy report** and shares it.

The party code protects your location, so only share it with people who are playing.

## Working on it

```
npm install
npm run dev          # open the address it prints
npm test             # logic and relay tests
npm run test:phones  # drives the app as two phones (needs Chrome)
```

Add `?practice` to the address for fake GPS and no internet. Open the invite link in a second tab to add another player.

Every number that affects the game is in `src/settings.ts`.

Merging to `main` publishes the site. In the repository's Settings → Pages, the source must be set to **GitHub Actions**.

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
