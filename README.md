# Cap the Flag

A real-life chase game for 3 to 14 people, played across central London on foot and by public transport. One side runs, the other side hunts them. The full rules are in [RULES.md](RULES.md).

It is a web app with no server of its own. Phones talk to each other through public [Nostr](https://nostr.com) relays, and everything they send is encrypted with the party code.

## Progress

- [x] **1. Street test:** join a party, see each other live, pocket mode, recovery after a lock
- [x] **2. The chase:** head start, clock, capture meter, "I've been caught"
- [x] **3. Flags:** secret flags, photos, exits, scoring
- [x] **4. Money:** coins, fares, fare map, debt
- [x] **5. Challenges:** fourteen kinds, plus six handicaps that pay coins
- [x] **6. Cards:** fifteen curses, ten traps and thirteen power-ups, in one deck
- [x] **7. Five players:** two pairs of chasers with compasses, private messages, touch only, and a choice of Zone 1 or Zones 1 and 2
- [x] **8. Zombies:** for seven or more, with sweeps, a shrinking zone, and challenges between runners

- [x] **9. Replays:** a short 3D film of the whole game, made on everyone's phone at the end and deleted with the lobby. The debug menu can make up a game to watch. Bridges and landmarks are modelled in `src/replay/models.ts`, bus stops and buses in `src/replay/buses.ts`, and the music is written out in `src/replay/music.ts`
- [x] **10. Hats:** chosen in the lobby. Pictures for the map are in `src/hats.ts`, and the 3D ones in `src/replay/props.ts`

## Playing

1. Everyone opens the site, enters a name and joins the same party. Allow location, and compass if asked.
2. Pick sides in the lobby. A real game is 1 runner and 2 or 4 chasers, or 2 of each. With 4 chasers, tap **Pair A** or **Pair B** to set the pairs.
3. Choose a game and a start, then press **Start game**. A full game lasts 2 hours, and is played in Zone 1 or in Zones 1 and 2. The 10-minute test works anywhere, with made-up flags and exits a short walk away.
4. The runner gets a head start, and their location stays on their own phone until it ends.
5. The runner has three secret flags. At each one, a button appears to photograph it. Chasers get the photo and the count, but not the place.
6. The runner pays for travel in coins. **Trains** and **Buses** on the map show what they can afford, in green, and what they can't, in red. Trips are charged automatically from GPS. If one is wrong, open **Coins so far** and press **Wrong?**.
7. Overspending puts the runner in debt: no flags, no exits, and 10 seconds off the score for every coin.
8. To earn coins, the runner presses **Get a challenge**, which starts one straight away. It can be vetoed at any time, but failing or vetoing means 5 minutes with no transport and no new challenge.
9. The runner can buy random cards for 400 coins each, all from one deck. Curses hit the chasers straight away, traps wait for them wherever the runner places them on the map, and power-ups help the runner. Chasers are only told that a card was bought.
10. In a full game, leaving the dashed line around Zone 1 loses all the runner's coins.
11. The third flag shows everyone the exits. The runner escapes by reaching one, and scores 2 hours plus the time left.
12. Chasers fill the capture meter by keeping everyone in their pair within the capture distance. With two pairs there is no meter and no dot: each pair has a compass that points at the runner, asks the other pair about theirs in **Messages**, and has to touch the runner. If they touch the runner, the runner taps the white flag twice.

With seven or more, choose **Zombies** as the game. Everyone caught joins the chasers, and the last one caught wins. It can be played in Zone 1 or in Zones 1 and 2. In practice mode it runs five times faster, and the **Practice** box has a button that skips to 10 seconds before the next zone closes in.

Test flags and exits are placed at random, so one can land somewhere you can't go. Never enter private land or cross a road unsafely to reach it.

Use pocket mode rather than locking your phone. A locked phone can't share its location, and the meter pauses until it is reopened. The party code protects your location, so only share it with people who are playing.

If something goes wrong, open the status line at the bottom and press **Copy report**.

## Working on it

```
npm install
npm run dev          # open the address it prints
npm test             # logic and relay tests
npm run test:phones  # plays whole games with simulated phones (needs Chrome)
npm run test:cards   # plays every card the same way
npm run test:five    # one runner and two pairs
npm run test:zombies # two phones and seven bots play Zombies, twenty times faster
npm run test:endgame # the last circle, with a showdown
npm run test:replay  # the film at the end, and deleting it
npm run test:hats    # choosing hats, and who can see them
npm run test:snaps   # optional photos in Zombies, from the camera to the replay
npm run test:bots    # two phones and three bots, with messages and the cards for two pairs
```

To try a game without going outside, turn on **Practice mode** in the debug menu on the join screen. It gives each device fake GPS in central London, and you tap the map to move. Invite links from practice mode turn it on for others too. **Add a bot** in the lobby fills the other places: bots stay beside their partner, a pair of bots goes after the runner, says which way the runner is and walks into traps. While developing, `?fast` shortens a game to under a minute, and `?sky=day` or `?sky=night` fixes the light. Otherwise the map goes dark at sunset by itself.

Each challenge is one file in `src/challenges`. Delete a file to remove a challenge, or add one to create it: [the guide](src/challenges/README.md) shows how. Cards work the same way, in `src/cards`, with [their own guide](src/cards/README.md). Every other number that affects the game is in `src/settings.ts`. **Spoilers:** `src/places.ts` lists where flags and exits can appear.

Merging to `main` publishes the site. In the repository's Settings → Pages, the source must be set to **GitHub Actions**.

The map is drawn from [OpenFreeMap](https://openfreemap.org) tiles, © [OpenMapTiles](https://www.openmaptiles.org/), with data from [OpenStreetMap](https://www.openstreetmap.org/copyright). Its colours and labels are in `src/map-style.ts`.

Fares use `public/transport.json`, a copy of TfL's stations, timetables and bus routes. Things to find in showdowns are in `public/hunts.json` and `public/hunts-2.json` for the bigger map, from OpenStreetMap (the same action, with `hunts` or `hunts-2`). How good the streets are for a last circle is in `public/ground.json` (`ground`). Every sentence the app shows is listed in `docs/`, and `python3 tools/check-booklet.py` finds any that are missing. To refresh fares, run **Transport data** from the repository's Actions tab, which takes about 20 minutes. Powered by TfL Open Data. Contains OS data © Crown copyright and database rights 2016, and Geomni UK Map data © and database rights 2019.
