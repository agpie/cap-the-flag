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
  exitGapMs: 15 * MIN,
  exitRadiusM: 100,
  captureDistanceM: 40,
  captureFallbackM: 60,
  captureFillMs: 1 * MIN,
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

/** Lengths offered in the lobby. */
export const LENGTHS = {
  full: { label: 'Full game: 2 hours', headStartMs: RULES.headStartMs, timeLimitMs: RULES.timeLimitMs, captureFillMs: RULES.captureFillMs },
  quick: { label: 'Quick test: 10 minutes', headStartMs: 1 * MIN, timeLimitMs: 10 * MIN, captureFillMs: RULES.captureFillMs },
} as const;

/** When a location is good enough for the capture meter. */
export const TRACKING = {
  /** Readings older than this are ignored, and newer ones averaged. */
  averageOverMs: 20_000,
  /** Readings less accurate than this pause the meter. */
  maxAccuracyM: 50,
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
  locationEveryMs: 4_000,
  /** Send one at least this often, even when standing still. */
  heartbeatMs: 15_000,
  /** Moving less than this counts as standing still. */
  minMoveM: 4,
  /** Update the chasers' meter this often while it is changing. */
  meterEveryMs: 2_000,
  /** After this long without an update, a player is shown as out of date. */
  staleAfterMs: 30_000,
  /** Ask relays to delete stored messages after this long. */
  keepForMs: 24 * 60 * MIN,
} as const;

export const APP = {
  pocketHoldMs: 1_500,
  mapCentre: [51.5117, -0.1233] as [number, number],
  mapZoom: 14,
  /** Metres per second in practice mode. Faster than walking, to save time. */
  practiceSpeed: 6,
} as const;
