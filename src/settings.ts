/**
 * Every tunable number lives here, so the game can be rebalanced without
 * touching game code. RULES.md explains what each one means to players.
 */
const MIN = 60_000;

/** Rulebook values. Coins, challenges and cards are used from stage 4 onwards. */
export const RULES = {
  /** To read the start screens, before the head start. */
  introMs: 15_000,
  headStartMs: 10 * MIN,
  /** With two pairs of chasers, or on the bigger map. */
  longHeadStartMs: 15 * MIN,
  timeLimitMs: 120 * MIN,
  flags: 3,
  extraExits: 1,
  captureDistanceM: 25,
  captureFallbackM: 50,
  captureFillMs: 15_000,
  /** The meter empties at this fraction of the speed it fills. */
  captureDrainRate: 0.25,
  startingCoins: 1000,
  /** On the bigger map. */
  moreStartingCoins: 1500,
  fares: { deepPerMin: 120, subsurfacePerMin: 80, otherRailPerMin: 80, busPerStop: 50, /** What a bus stop costs when a card makes everything cost the most. */ topPerStop: 120 },
  debtPenaltyMsPerCoin: 10_000,
  challenge: { penaltyMs: 5 * MIN },
  /** Every card costs the same, and they are all in one deck. */
  cardPrice: 400,
  /** What a curse or trap the runner can no longer use is worth, once they have every flag: a random amount between these. */
  tradeIn: { least: 200, most: 400, step: 10 },
  maxCardsHeld: 3,
  maxTrapsSet: 2,
} as const;

/** Zombies, for seven or more players. Practice games run through all of this faster. */
export const ZOMBIES = {
  /** It only stops here if someone is still running. It normally ends when the last runner is caught. */
  timeLimitMs: 240 * MIN,
  headStartMs: 10 * MIN,
  practicePace: 0.2,
  /** How often every runner shows up on the chasers' maps. */
  sweepMs: 5 * MIN,
  /** Coins for the runner closest to a chaser at each sweep, and how much that grows each time the zone has closed in. */
  bonus: { first: 100, more: 30 },
  /**
   * The circles are worked out for each game: `count` of them, from the size of the map down to the last one.
   * That's `lastM` from middle to edge, plus `eachM` for every player over `players`. A higher `ease` keeps the early ones bigger.
   */
  circles: { count: 5, lastM: 250, players: 7, eachM: 15, ease: 1.3 },
  /** If nobody were ever caught, the last would start closing in this long after the chase begins. */
  lastShrinkMs: 167 * MIN,
  /** Once this few runners are left, the rest come one after another. It's more with a lot of runners. */
  rushAt: { usual: 3, many: 4, manyFrom: 7 },
  /** How fast the edge moves in, in metres a second. A little faster than walking. It speeds up if a big circle would take longer than the most. */
  shrinkMps: 2,
  mostShrinkMs: 15 * MIN,
  /** How far a circle's middle can be from the middle of the runners, as a share of its size. */
  drift: 0.35,
  /** The least the streets can score for the last circle, from 0 to 9, if anywhere it can go is that good. */
  goodGround: 7,
  /** How early a circle is shown, and the least warning there can be when a catch speeds things up. */
  warnMs: 10 * MIN,
  leastWarnMs: 3 * MIN,
  /** Outside it, chasers see a runner live and this many coins go this often, after a moment to get back in. */
  border: { coins: 50, everyMs: MIN, graceMs: MIN },
  /** How far a chaser's compass reaches alone, how much each other chaser within reach adds, and the most it can be. */
  compass: { aloneM: 250, eachM: 50, mostM: 500, togetherM: 80, /** How much further away a runner must get before it lets go. */ holdM: 150 },
  /** Challenges between runners: how likely one is when a runner asks for a challenge, and the least time between them. */
  events: { chance: 1 / 6, gapMs: 15 * MIN },
  /** Two runners take part in a rendezvous or a race, and everyone in a hot potato. */
  pairs: { forMs: 12 * MIN, reachM: 40 },
  rendezvous: { coins: 500 },
  race: { coins: 600 },
  potato: { coins: 400, forMs: 12 * MIN, passM: 100, /** You have to hold on to it this long first. */ holdMs: 30_000, /** How long before it can go back to whoever gave it to you. */ backMs: 2 * MIN },
  /** Once the last circle starts closing in, there's a hunt for something nearby. Whoever finds it last is shown to the chasers. */
  showdown: { afterMs: 5 * MIN, everyMs: 10 * MIN, forMs: 5 * MIN, revealMs: 2 * MIN, /** Everyone, if nobody finds one. */ nobodyMs: 30_000, /** After saying you've found one when you haven't. */ wrongMs: 15_000 },
  /** In the endgame, how often runners see where the chasers are. The same in practice games. */
  endgamePingMs: 15_000,
  /** Then chasers see how far the nearest runner is, until they're this close. */
  endgameNearM: 100,
  /** Practice games can jump ahead to this long before the next circle closes in. */
  skipToMs: 10_000,
  handSize: 2,
  mostPlayers: 14,
} as const;

/** A full game uses real places in Zone 1, and a wide one Zones 1 and 2. A test uses spots near the players. */
export type Mode = 'full' | 'wide' | 'quick';

/** What changes with two pairs of chasers, or on the bigger map. */
export function balance(pairs: number, mode: Mode) {
  const two = pairs > 1, more = two || mode === 'wide';
  return {
    headStartMs: more ? RULES.longHeadStartMs : RULES.headStartMs,
    startingCoins: mode === 'wide' ? RULES.moreStartingCoins : RULES.startingCoins,
    /** Random cards the runner begins with. */
    freeCards: two ? 1 : 0,
    /** Two pairs each get a compass that points at the runner instead of a dot, and have to touch them. There is no capture meter. */
    touchOnly: two,
  };
}

/** How flags and exits are spread out, in metres. */
export const SPREAD: Record<Mode, {
  /** How close to a flag its photo must be taken. */
  flagRadiusM: number;
  flagFromStartM: number;
  flagGapM: number;
  /** The safe zone around an exit. */
  exitRadiusM: number;
  /** Zone 1 usually has room for this, and pickExits settles for less when it has to. */
  exitGapM: number;
  /** No exit is this close to the chasers or the runner. */
  exitClearM: number;
  /** How much further away than the chasers an exit must be, and can be. */
  exitBeyondM: number;
  exitReachM: number;
}> = {
  full: {
    flagRadiusM: 25, flagFromStartM: 1_500, flagGapM: 1_500,
    exitRadiusM: 100, exitGapM: 2_500, exitClearM: 1_000, exitBeyondM: 500, exitReachM: 4_000,
  },
  wide: {
    flagRadiusM: 25, flagFromStartM: 2_500, flagGapM: 2_500,
    exitRadiusM: 100, exitGapM: 4_000, exitClearM: 1_000, exitBeyondM: 700, exitReachM: 6_000,
  },
  quick: {
    flagRadiusM: 40, flagFromStartM: 120, flagGapM: 120,
    exitRadiusM: 40, exitGapM: 180, exitClearM: 90, exitBeyondM: 60, exitReachM: 350,
  },
};

/** A full game has to start within this distance of a Zone 1 place. */
export const ZONE_EDGE_M = 900;

export const PHOTO = {
  /** Longest side in pixels, trying the biggest first. */
  sizes: [640, 560, 480, 360, 240],
  /** Relays often refuse messages over 64 KB, and encryption adds a third. */
  maxChars: 30_000,
  /** Letters in a caption, and how long after a shared challenge someone is asked for a photo. */
  maxCaption: 60,
  askMs: 3 * MIN,
} as const;

/** Lengths offered in the lobby. */
export const LENGTHS = {
  full: { label: 'Full game: 2 hours', headStartMs: RULES.headStartMs, timeLimitMs: RULES.timeLimitMs, captureFillMs: RULES.captureFillMs },
  quick: { label: 'Quick test: 10 minutes', headStartMs: 1 * MIN, timeLimitMs: 10 * MIN, captureFillMs: RULES.captureFillMs },
  zombies: { label: 'Zombies: 7 or more players', headStartMs: ZOMBIES.headStartMs, timeLimitMs: ZOMBIES.timeLimitMs, captureFillMs: RULES.captureFillMs },
  /** Only offered in practice mode. */
  practice: { label: 'Practice: full map, short head start', headStartMs: 15_000, timeLimitMs: 30 * MIN, captureFillMs: RULES.captureFillMs },
  practiceZombies: { label: 'Practice zombies: 5 times faster', headStartMs: 15_000, timeLimitMs: ZOMBIES.timeLimitMs * ZOMBIES.practicePace, captureFillMs: RULES.captureFillMs },
} as const;

/** When a location is good enough for the capture meter. */
export const TRACKING = {
  /** If the newest reading is older than this, the meter pauses. */
  freshForMs: 20_000,
  /** Readings this close to the newest are averaged, to smooth out jumps. */
  averageOverMs: 8_000,
  /** Readings less accurate than this pause the meter. */
  captureAccuracyM: 40,
  /** The same for collecting flags and reaching exits. */
  maxAccuracyM: 50,
} as const;

/** How a chaser's phone notices that it has set off a trap. Each trap's own circle is in its file. */
export const TRAPS = {
  /** Not this close to the start during the head start, because the chasers are standing there. */
  clearOfStartM: 500,
  /** Traps set anywhere wait this long before they work, so one can't be dropped on a chaser. */
  armMs: 30_000,
  /** A chaser who was inside the circle when it was placed must be outside this long before it counts for them. */
  awayMs: 30_000,
  /** Being inside the circle this long rules out a single bad GPS reading. */
  confirmMs: 3_000,
  /** Waiting right beside a station counts as using it. Longer than it takes to walk straight past. */
  besideM: 40,
  besideForMs: 75_000,
  /** Losing GPS near a station for this long counts as going in. */
  lostForMs: 25_000,
  /** A chaser is off the train after walking this far from it, and staying at walking pace for this long. */
  offTrainM: 50,
  offTrainForMs: 20_000,
  /** Or after having GPS all this time, longer than trains wait at the end of a line. */
  offTrainAfterMs: 8 * MIN,
  /** After the runner sets one off by hand, chasers' phones have this long to say someone was inside. */
  answerMs: 15_000,
  practiceArmMs: 5_000,
  practiceAwayMs: 10_000,
  practiceBesideMs: 10_000,
  /** A trap that works at once still shows on the map for this long. */
  showForMs: 60_000,
} as const;

/** How trips are spotted, and how the fare map works. */
export const TRANSPORT = {
  /** The map's edge is this far outside the outermost stations. */
  zoneMarginM: 600,
  /** Outside the map for this long costs the runner their coins. */
  strayAfterMs: 30_000,
  /** How close to a station a train trip must start and end. */
  stationRadiusM: 320,
  /** Fares are shown from the nearest station within this distance. */
  fareMapStationM: 1_500,
  /** Buses are shown from stops within this distance. */
  fareMapStopM: 250,
  stopRadiusM: 45,
  minTripM: 350,
  /** No location for this long counts as losing GPS. */
  gapS: 25,
  /** Faster than anyone walks, in metres per second. */
  walkMps: 2.5,
  vehicleMps: 3.5,
  /** Faster than this for half a minute is a train, not a bus. Most central roads have a 20 mph limit, which is 9 m/s. */
  busTopMps: 9.5,
  busSureMs: 45_000,
  /** Faster than any bus: the phone must have been out of touch. */
  impossibleMps: 30,
  /** Readings worse than this aren't used to spot buses. */
  busAccuracyM: 35,
  speedOverS: 30,
  /** Slow for this long means they have got off. */
  rideEndsAfterS: 120,
  /** One reading can't make up more of a stretch than this, or it's a GPS jump. */
  jumpShare: 0.4,
  /** Back up to speed on the same bus within this long, and slower than anyone walks in between, means it was stuck in traffic. */
  jamUpToS: 900,
  jamMps: 1,
} as const;

/** How the app talks to other phones. */
export const NETWORK = {
  /** Public Nostr relays. Every message goes to all of them, so a few can fail. */
  relays: [
    'wss://relay.damus.io',
    'wss://nos.lol',
    'wss://relay.primal.net',
    'wss://nostr.mom',
    'wss://relay.snort.social',
  ],
  /** Send a location at most this often while moving. */
  locationEveryMs: 3_000,
  /** Send one at least this often, even when standing still. */
  heartbeatMs: 15_000,
  /** Moving less than this counts as standing still. */
  minMoveM: 4,
  /** Update the chasers' meter this often while it is changing. */
  meterEveryMs: 1_000,
  /** After this long without an update, a player is shown as out of date. */
  staleAfterMs: 30_000,
  /** Ask relays to delete stored messages after this long. */
  keepForMs: 24 * 60 * MIN,
  /** Routes are only needed while people are still on the last screen. */
  keepRoutesMs: 60 * MIN,
} as const;

export const APP = {
  pocketHoldMs: 1_500,
  mapCentre: [51.5117, -0.1233] as [number, number],
  mapZoom: 14,
  /** Metres per second in practice mode. */
  practiceSpeeds: [
    { label: 'Fast', speed: 15 },
    { label: 'Walking pace', speed: 1.4 },
    { label: 'Jump', speed: Infinity },
  ],
} as const;
