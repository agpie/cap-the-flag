/**
 * Every tunable number lives here, so the game can be rebalanced without
 * touching game code. RULES.md explains what each one means to players.
 */
const MIN = 60_000;

/** Rulebook values. Coins, challenges and cards are used from stage 4 onwards. */
export const RULES = {
  headStartMs: 10 * MIN,
  timeLimitMs: 120 * MIN,
  flags: 3,
  extraExits: 1,
  captureDistanceM: 40,
  captureFallbackM: 60,
  captureFillMs: 10_000,
  /** The meter empties at this fraction of the speed it fills. */
  captureDrainRate: 0.25,
  startingCoins: 1000,
  startingCards: 1,
  fares: { deepPerMin: 80, subsurfacePerMin: 50, otherRailPerMin: 50, busPerStop: 35 },
  debtPenaltyMsPerCoin: 10_000,
  challenge: { minReward: 200, maxReward: 1000, penaltyMs: 5 * MIN },
  prices: { powerUp: 200, trap: 250, curse: 350 },
  maxCardsHeld: 3,
  maxTrapsSet: 2,
} as const;

/** A full game uses real places in Zone 1. A test uses spots near the players. */
export type Mode = 'full' | 'quick';

/** How flags and exits are spread out, in metres. */
export const SPREAD: Record<Mode, {
  /** How close to a flag its photo must be taken. */
  flagRadiusM: number;
  flagFromStartM: number;
  flagGapM: number;
  /** The safe zone around an exit. */
  exitRadiusM: number;
  /** 2 km is about 15 minutes across central London. */
  exitGapM: number;
  /** No exit is this close to the chasers or the runner. */
  exitClearM: number;
  /** How much further away than the chasers an exit must be, and can be. */
  exitBeyondM: number;
  exitReachM: number;
}> = {
  full: {
    flagRadiusM: 75, flagFromStartM: 1_300, flagGapM: 1_800,
    exitRadiusM: 100, exitGapM: 2_000, exitClearM: 700, exitBeyondM: 500, exitReachM: 4_000,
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
  sizes: [480, 360, 240],
  /** Relays often refuse messages over 64 KB, and encryption adds a third. */
  maxChars: 30_000,
} as const;

/** Lengths offered in the lobby. */
export const LENGTHS = {
  full: { label: 'Full game: 2 hours', headStartMs: RULES.headStartMs, timeLimitMs: RULES.timeLimitMs, captureFillMs: RULES.captureFillMs },
  quick: { label: 'Quick test: 10 minutes', headStartMs: 1 * MIN, timeLimitMs: 10 * MIN, captureFillMs: RULES.captureFillMs },
  /** Only offered in practice mode. */
  practice: { label: 'Practice: full map, short head start', headStartMs: 15_000, timeLimitMs: 30 * MIN, captureFillMs: RULES.captureFillMs },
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

/** Pass marks. `hard` is the double-or-nothing version. Distances in metres. */
export const CHALLENGES = {
  /** Outside London the spot may be in a garden, so getting near is enough. */
  looseM: 45,
  blankMap: { reward: 300, landmarks: 8, averageM: 300, hardAverageM: 200, limitMs: 6 * MIN },
  bearing: { reward: 300, landmarks: 5, averageDeg: 15, hardAverageDeg: 9, limitMs: 5 * MIN },
  callShot: { reward: 400, nearM: 500, farM: 800, arriveM: 40, withinMs: 10_000, hardWithinMs: 5_000, limitMs: 20 * MIN },
  warmer: { reward: 500, nearM: 330, farM: 470, foundM: 25, limitMs: 9 * MIN, hardEveryMs: 15_000 },
  /** GPS reads a 600 m walk as anything from about 550 to 750 m, so the margin is wide. */
  loop: { reward: 500, targetM: 600, minM: 480, maxM: 750, hardMinM: 540, hardMaxM: 690, homeM: 35, stepM: 20, limitMs: 15 * MIN },
  mines: { reward: 500, nearM: 330, farM: 470, mines: 9, hardMines: 14, blastM: 15, senseM: 60, arriveM: 25, limitMs: 9 * MIN },
  circle: { reward: 500, startM: 90, endM: 40, hardStartM: 70, hardEndM: 30, speedMps: 0.5, graceMs: 12_000, limitMs: 8 * MIN },
  midpoint: { reward: 500, nearM: 130, farM: 480, foundM: 40, hardFoundM: 25, limitMs: 10 * MIN },
  zone: { perPuzzle: 100, most: 10, least: 2, zoneM: 80, limitMs: 8 * MIN, wrongMs: 8_000 },
  higher: { perAnswer: 100, most: 10, least: 2, answerMs: 12_000 },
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
