/**
 * The ten challenges, without any screens: how each is set up, and how it is
 * won or lost. State is plain data, so a reloaded page carries straight on.
 */
import { bearingDeg, distanceM, travel, type LatLng } from '../geo';
import type { Place } from '../places';
import { CHALLENGES as C, RULES } from '../settings';
import { TOPICS } from './facts';
import { makePuzzle, sameAnswer, type Puzzle } from './puzzles';

export type Kind = 'blankMap' | 'bearing' | 'callShot' | 'warmer' | 'loop' | 'mines' | 'circle' | 'midpoint' | 'zone' | 'higher';

export interface World {
  now: number;
  /** A steady, trustworthy position, or null. */
  at: LatLng | null;
  /** Well-known places, for naming. */
  landmarks: readonly Place[];
  stations: readonly Place[];
  /** Points known to be on a public street, such as bus stops. */
  streets: readonly Place[];
  hasCompass: boolean;
  random: () => number;
}

interface Common { hard: boolean; startedAt: number; reward: number }
export type Challenge = Common & (
  | { kind: 'blankMap'; places: Place[]; guesses: LatLng[] }
  | { kind: 'bearing'; from: LatLng; places: Place[]; errors: number[] }
  | { kind: 'callShot'; target: Place; guessMs: number | null; leftAt: number; tookMs: number | null }
  | { kind: 'warmer'; target: LatLng; found: number; shown: number | null; shownAt: number }
  | { kind: 'loop'; start: LatLng; last: LatLng; metres: number; furthest: number }
  | { kind: 'mines'; target: Place; found: number; mines: LatLng[]; near: number }
  | { kind: 'circle'; path: LatLng[]; outSince: number | null }
  | { kind: 'midpoint'; places: Place[]; middle: LatLng; missedBy: number | null }
  | { kind: 'zone'; centre: LatLng; solved: number; puzzle: Puzzle; lockedUntil: number }
  | { kind: 'higher'; topic: number; a: number; b: number; right: number; askedAt: number; used: number[] }
);
export type Of<K extends Kind> = Extract<Challenge, { kind: K }>;
export type Outcome = 'won' | 'lost' | null;

const shuffled = <T>(items: readonly T[], r: () => number): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};
const between = (w: World, from: number, to: number): Place[] =>
  w.streets.filter((p) => { const d = distanceM(p, w.at!); return d >= from && d <= to; });

/** A street point about this far away. Where none are known, a random spot. */
function somewhere(w: World, from: number, to: number): Place {
  let options = between(w, from, to);
  // Beside a big park, the nearest street spot can be a little out of range.
  if (!options.length) options = between(w, from * 0.7, to * 1.35);
  if (options.length) return options[Math.floor(w.random() * options.length)];
  return { name: 'the marked spot', ...travel(w.at!, w.random() * 360, from + w.random() * (to - from)) };
}

/** The point the same distance from all three, or null if they're in a line. */
export function equidistant(a: LatLng, b: LatLng, c: LatLng): LatLng | null {
  const k = Math.cos((a.lat * Math.PI) / 180);
  const [bx, by, cx, cy] = [(b.lng - a.lng) * k, b.lat - a.lat, (c.lng - a.lng) * k, c.lat - a.lat];
  const d = 2 * (bx * cy - by * cx);
  if (Math.abs(d) < 1e-9) return null;
  const [b2, c2] = [bx * bx + by * by, cx * cx + cy * cy];
  return { lat: a.lat + (bx * c2 - cx * b2) / d, lng: a.lng + (cy * b2 - by * c2) / d / k };
}

function findMidpoint(w: World): { places: Place[]; middle: LatLng } | null {
  const near = [...w.landmarks, ...w.stations].filter((p) => distanceM(p, w.at!) < 1_800);
  if (near.length < 3) return null;
  for (let i = 0; i < 6_000; i++) {
    const places = shuffled(near, w.random).slice(0, 3);
    if (places.some((p, n) => places.slice(n + 1).some((q) => distanceM(p, q) < 350))) continue;
    const middle = equidistant(places[0], places[1], places[2]);
    if (!middle) continue;
    const d = distanceM(middle, w.at!);
    if (d < C.midpoint.nearM || d > C.midpoint.farM || distanceM(middle, places[0]) > 1_500) continue;
    // It has to be somewhere you can stand, not in the river or a building.
    if (w.streets.some((s) => distanceM(s, middle) < 25)) return { places, middle };
  }
  return null;
}

/** The next comparison for Higher or lower, getting closer as it goes. */
function nextFact(topic: number, a: number, used: number[], right: number, r: () => number): number | null {
  const { facts, gap } = TOPICS[topic];
  const options = facts
    .map((f, i) => ({ i, d: Math.abs(f.value - facts[a].value) }))
    .filter((o) => o.i !== a && !used.includes(o.i) && o.d >= gap)
    .sort((x, y) => x.d - y.d);
  if (!options.length) return null;
  const share = Math.max(0.25, 1 - right * 0.1);
  return options[Math.floor(r() * Math.ceil(options.length * share))].i;
}

/** Sets one up, or returns null if it can't be done here. */
export function create(kind: Kind, w: World, hard = false, reward?: number): Challenge | null {
  const base = (r: number): Common => ({ hard, startedAt: w.now, reward: reward ?? r });
  if (!w.at) return null;
  switch (kind) {
    case 'blankMap':
      if (w.landmarks.length < 30) return null;
      return { ...base(C.blankMap.reward), kind, places: shuffled(w.landmarks, w.random).slice(0, C.blankMap.landmarks), guesses: [] };
    case 'bearing': {
      const far = w.landmarks.filter((p) => { const d = distanceM(p, w.at!); return d > 700 && d < 5_000; });
      if (!w.hasCompass || far.length < C.bearing.landmarks) return null;
      return { ...base(C.bearing.reward), kind, from: w.at, places: shuffled(far, w.random).slice(0, C.bearing.landmarks), errors: [] };
    }
    case 'callShot':
      return { ...base(C.callShot.reward), kind, target: somewhere(w, C.callShot.nearM, C.callShot.farM), guessMs: null, leftAt: 0, tookMs: null };
    case 'warmer':
      return { ...base(C.warmer.reward), kind, target: somewhere(w, C.warmer.nearM, C.warmer.farM), found: w.streets.length ? C.warmer.foundM : C.looseM, shown: null, shownAt: 0 };
    case 'loop':
      return { ...base(C.loop.reward), kind, start: w.at, last: w.at, metres: 0, furthest: 0 };
    case 'mines': {
      const target = somewhere(w, C.mines.nearM, C.mines.farM);
      const far = distanceM(w.at, target);
      const heading = bearingDeg(w.at, target);
      const mines: LatLng[] = [];
      const wanted = hard ? C.mines.hardMines : C.mines.mines;
      for (let i = 0; i < 4_000 && mines.length < wanted; i++) {
        const m = travel(travel(w.at, heading, w.random() * far), heading + 90, (w.random() - 0.5) * far * 0.9);
        const clear = distanceM(m, w.at) > 70 && distanceM(m, target) > 55 && mines.every((o) => distanceM(o, m) > 55);
        if (clear) mines.push(m);
      }
      return { ...base(C.mines.reward), kind, target, found: w.streets.length ? C.mines.arriveM : C.looseM, mines, near: 0 };
    }
    case 'circle': {
      // The circle drifts from here towards one street point after another.
      const path: LatLng[] = [w.at];
      const length = (C.circle.speedMps * C.circle.limitMs) / 1000;
      let left = length, at: LatLng = w.at, heading = w.random() * 360;
      while (left > 0) {
        const next = between({ ...w, at }, 60, 220).filter((p) => Math.abs(((bearingDeg(at, p) - heading + 540) % 360) - 180) < 80);
        const to = next.length ? next[Math.floor(w.random() * next.length)] : travel(at, heading + (w.random() - 0.5) * 90, 120);
        heading = bearingDeg(at, to);
        const d = Math.min(left, distanceM(at, to));
        at = d < distanceM(at, to) ? travel(at, heading, d) : { lat: to.lat, lng: to.lng };
        path.push(at);
        left -= Math.max(d, 1);
      }
      return { ...base(C.circle.reward), kind, path, outSince: null };
    }
    case 'midpoint': {
      const found = findMidpoint(w);
      return found && { ...base(C.midpoint.reward), kind, ...found, missedBy: null };
    }
    case 'zone':
      return { ...base(0), kind, centre: w.at, solved: 0, puzzle: makePuzzle(w.random, 1), lockedUntil: 0 };
    case 'higher': {
      const topic = Math.floor(w.random() * TOPICS.length);
      const a = Math.floor(w.random() * TOPICS[topic].facts.length);
      const b = nextFact(topic, a, [a], 0, w.random);
      return b === null ? null : { ...base(0), kind, topic, a, b, right: 0, askedAt: w.now, used: [a, b] };
    }
  }
}

export const KINDS: Kind[] = ['blankMap', 'bearing', 'callShot', 'warmer', 'loop', 'mines', 'circle', 'midpoint', 'zone', 'higher'];

/** Works through every kind in a random order before repeating one. */
export function draw(deck: Kind[], w: World): { challenge: Challenge; deck: Kind[] } | null {
  for (const pack of [deck, shuffled(KINDS, w.random)]) {
    for (const kind of pack) {
      const challenge = create(kind, w);
      if (challenge) return { challenge, deck: pack.filter((k) => k !== kind) };
    }
  }
  return null;
}

/** Where the shrinking circle is, and how big. */
export function circleAt(c: Of<'circle'>, now: number): { centre: LatLng; radius: number } {
  const share = Math.max(0, Math.min(1, (now - c.startedAt) / C.circle.limitMs));
  let left = (C.circle.speedMps * C.circle.limitMs * share) / 1000;
  let centre = c.path[0];
  for (let i = 1; i < c.path.length; i++) {
    const d = distanceM(c.path[i - 1], c.path[i]);
    if (d >= left) { centre = d ? travel(c.path[i - 1], bearingDeg(c.path[i - 1], c.path[i]), left) : centre; break; }
    left -= d;
    centre = c.path[i];
  }
  const [from, to] = c.hard ? [C.circle.hardStartM, C.circle.hardEndM] : [C.circle.startM, C.circle.endM];
  return { centre, radius: from + (to - from) * share };
}

export const limitOf = (c: Challenge): number | null => (c.kind === 'higher' ? null : C[c.kind].limitMs);
const average = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length;
export const blankMapErrors = (c: Of<'blankMap'>) => c.guesses.map((g, i) => distanceM(g, c.places[i]));

/** Runs about once a second. Updates the challenge and says if it's over. */
export function tick(c: Challenge, w: World): Outcome {
  const late = limitOf(c) !== null && w.now - c.startedAt > limitOf(c)!;
  const { at } = w;
  switch (c.kind) {
    case 'zone':
      if (c.solved >= C.zone.most) return bank(c);
      return late || (at && distanceM(at, c.centre) > C.zone.zoneM + 15) ? bank(c) : null;
    case 'higher':
      return w.now - c.askedAt > C.higher.answerMs ? 'lost' : null;
    case 'circle': {
      if (late) return 'won';
      if (!at) return null; // lost GPS isn't the player's fault
      const { centre, radius } = circleAt(c, w.now);
      if (distanceM(at, centre) <= radius) { c.outSince = null; return null; }
      c.outSince ??= w.now;
      return w.now - c.outSince > C.circle.graceMs ? 'lost' : null;
    }
    case 'warmer':
      if (at) {
        const d = distanceM(at, c.target);
        if (d <= c.found) return 'won';
        if (!c.hard || w.now - c.shownAt >= C.warmer.hardEveryMs) { c.shown = Math.round(d / 5) * 5; c.shownAt = w.now; }
      }
      break;
    case 'loop':
      if (at) {
        const step = distanceM(at, c.last);
        if (step >= C.loop.stepM) { c.metres += step; c.last = at; }
        c.furthest = Math.max(c.furthest, distanceM(at, c.start));
      }
      break;
    case 'mines':
      if (at) {
        const d = c.mines.map((m) => distanceM(m, at));
        if (d.some((x) => x <= C.mines.blastM)) return 'lost';
        c.near = d.filter((x) => x <= C.mines.senseM).length;
        if (distanceM(at, c.target) <= c.found) return 'won';
      }
      break;
  }
  return late ? 'lost' : null;
}

// ---------- What the player can do ----------

export function placeLandmark(c: Of<'blankMap'>, guess: LatLng): Outcome {
  c.guesses.push({ lat: guess.lat, lng: guess.lng });
  if (c.guesses.length < c.places.length) return null;
  return average(blankMapErrors(c)) <= (c.hard ? C.blankMap.hardAverageM : C.blankMap.averageM) ? 'won' : 'lost';
}

export function pointAt(c: Of<'bearing'>, heading: number): Outcome {
  const right = bearingDeg(c.from, c.places[c.errors.length]);
  c.errors.push(Math.abs(((heading - right + 540) % 360) - 180));
  if (c.errors.length < c.places.length) return null;
  return average(c.errors) <= (c.hard ? C.bearing.hardAverageDeg : C.bearing.averageDeg) ? 'won' : 'lost';
}

export function callIt(c: Of<'callShot'>, guessMs: number, now: number) {
  c.guessMs = guessMs;
  c.leftAt = now;
}
/** Null means they aren't there yet, so nothing happens. */
export function arrived(c: Of<'callShot'>, w: World): Outcome {
  if (c.guessMs === null || !w.at || distanceM(w.at, c.target) > C.callShot.arriveM) return null;
  c.tookMs = w.now - c.leftAt;
  return Math.abs(c.tookMs - c.guessMs) <= (c.hard ? C.callShot.hardWithinMs : C.callShot.withinMs) ? 'won' : 'lost';
}

export function finishLoop(c: Of<'loop'>, w: World): Outcome {
  if (!w.at || distanceM(w.at, c.start) > C.loop.homeM || c.furthest < 80) return null;
  const metres = c.metres + distanceM(w.at, c.last);
  c.metres = metres;
  const [min, max] = c.hard ? [C.loop.hardMinM, C.loop.hardMaxM] : [C.loop.minM, C.loop.maxM];
  return metres >= min && metres <= max ? 'won' : 'lost';
}

export function claimMidpoint(c: Of<'midpoint'>, w: World): Outcome {
  if (!w.at) return null;
  c.missedBy = distanceM(w.at, c.middle);
  return c.missedBy <= (c.hard ? C.midpoint.hardFoundM : C.midpoint.foundM) ? 'won' : 'lost';
}

/** Takes what has been earned so far, if it's enough to count. */
export function bank(c: Of<'zone'> | Of<'higher'>): Outcome {
  const [n, each, least] = c.kind === 'zone' ? [c.solved, C.zone.perPuzzle, C.zone.least] : [c.right, C.higher.perAnswer, C.higher.least];
  if (n < least) return 'lost';
  c.reward = Math.min(RULES.challenge.maxReward, n * each);
  return 'won';
}

export function answerPuzzle(c: Of<'zone'>, given: string, w: World): boolean {
  if (w.now < c.lockedUntil) return false;
  const right = sameAnswer(given, c.puzzle.answer);
  if (right) c.solved++;
  else c.lockedUntil = w.now + C.zone.wrongMs;
  c.puzzle = makePuzzle(w.random, c.solved + 1, c.puzzle.question);
  return right;
}

export function answerHigher(c: Of<'higher'>, up: boolean, w: World): Outcome {
  const { facts } = TOPICS[c.topic];
  if (facts[c.b].value > facts[c.a].value !== up) return 'lost';
  c.right++;
  if (c.right >= C.higher.most) return bank(c);
  let b = nextFact(c.topic, c.b, c.used, c.right, w.random);
  if (b === null) { c.used = [c.b]; b = nextFact(c.topic, c.b, c.used, c.right, w.random)!; }
  c.a = c.b;
  c.b = b;
  c.used.push(b);
  c.askedAt = w.now;
  return null;
}

/** Only challenges with a fixed reward can be doubled, and never past the maximum. */
export const canDouble = (c: Challenge) => !c.hard && c.kind !== 'zone' && c.kind !== 'higher' && c.reward * 2 <= RULES.challenge.maxReward;
