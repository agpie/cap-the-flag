/**
 * Finds the small stories in a finished game: hiding, doubling back, getting there two
 * minutes too late. All of it is worked out from where everyone was, so nobody has to
 * press anything, and a game where none of it happened simply has none of these.
 */
import { bearingDeg, distanceM, type LatLng } from '../geo';
import type { Shot } from './cut';
import type { Moment, Replay } from './types';
import { whereAt } from './route';

export type TaleKind = 'hide' | 'late' | 'uturn' | 'vanish' | 'cross' | 'trains' | 'turned' | 'pack' | 'sweep' | 'outrun' | 'dare' | 'cursed' | 'choose' | 'guard' | 'swap';
/** A moment, and whatever its clip needs to know that an ordinary one doesn't. */
export interface Tale extends Omit<Moment, 'kind'> { kind: TaleKind; /** Added to what this kind of clip is usually worth. */ extra: number; more?: Partial<Shot>; /** How much of the game to show either side of it, if that depends. */ before?: number; after?: number }

const SEC = 1000, MIN = 60 * SEC, STEP = 10 * SEC;
/** How close a chaser has to come to someone who's keeping still, and for how long they kept still. */
export const HIDE_M = 120, HIDE_MS = 75 * SEC;
/** How long after the runner left a chaser can turn up, for it to be too late. */
export const LATE_FROM = 75 * SEC, LATE_TO = 4 * MIN;
const say = (m: number) => (m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);
const mins = (ms: number) => { const n = Math.max(1, Math.round(ms / MIN)); return n === 1 ? 'a minute' : n < 10 ? `${['', '', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][n]} minutes` : `${n} minutes`; };
const off = (a: number, b: number) => Math.abs(((a - b + 540) % 360 + 360) % 360 - 180);
const and = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

export function tales(r: Replay, sideAt: (r: Replay, i: number, at: number) => 'runner' | 'chaser'): Tale[] {
  const out: Tale[] = [], name = (i: number) => r.players[i].name, everyone = r.players.map((_, i) => i), z = r.game === 'zombies';
  /** Where someone was, if they were out in the open. */
  const at = (i: number, t: number): LatLng | null => { const p = r.routes[i].length > 1 ? whereAt(r.routes[i], t) : null; return p && !p.gap ? p : null; };
  const open = (i: number, t: number, each: number, most: number) => { for (let w = t - each; w <= t + most; w += STEP) if (!at(i, w)) return false; return true; };
  const gone = (i: number) => r.players[i].caught ?? r.ms;
  const chasers = (t: number) => everyone.filter((i) => sideAt(r, i, t) === 'chaser'), runners = (t: number) => everyone.filter((i) => sideAt(r, i, t) === 'runner' && r.routes[i].length > 1);
  const nearest = (p: LatLng, t: number, from = chasers(t)) => from.flatMap((c) => { const q = at(c, t); return q ? [{ c, m: distanceM(p, q) }] : []; }).sort((a, b) => a.m - b.m)[0];
  /** The best of each bunch, so the same thing isn't told twice in a few minutes. */
  const keep = (list: Tale[], apart: number, most: number) => { const kept: Tale[] = []; for (const x of [...list].sort((a, b) => b.extra - a.extra || a.at - b.at)) if (kept.length < most && kept.every((k) => Math.abs(k.at - x.at) > apart)) kept.push(x); out.push(...kept); };
  const QUIET = 4 * MIN;

  // ---------- Keeping still while a chaser goes by ----------
  const hides: Tale[] = [], turns: Tale[] = [], lates: Tale[] = [];
  for (const i of everyone) if (r.players[i].side === 'runner' && r.routes[i].length > 1) {
    const end = Math.min(r.ms, gone(i));
    for (let t = QUIET; t < end - 2 * MIN; t += STEP) {
      const here = at(i, t);
      if (!here) continue;
      const still = [-HIDE_MS / 2, -HIDE_MS / 4, HIDE_MS / 4, HIDE_MS / 2].every((d) => { const p = at(i, t + d); return p && distanceM(p, here) < 18; });
      if (still) {
        const n = nearest(here, t);
        if (!n || n.m > HIDE_M || n.m < 14) continue;
        // The nearest they came, on their way from somewhere else to somewhere else.
        const near = (d: number) => { const p = at(n.c, t + d); return p ? distanceM(p, here) : -1; };
        if (near(-STEP) < n.m || near(STEP) < n.m || near(-70 * SEC) < n.m + 35 || near(70 * SEC) < n.m + 35) continue;
        hides.push({ at: t, kind: 'hide', who: [i, n.c], title: `${name(i)} keeps still`, words: `${name(n.c)} goes by, ${say(n.m)} away`, extra: (HIDE_M - n.m) / 8 });
        continue;
      }
      // ---------- Doubling back ----------
      const [a, b, c, d] = [at(i, t - 60 * SEC), at(i, t - 20 * SEC), at(i, t + 25 * SEC), at(i, t + 60 * SEC)];
      if (!a || !b || !c || !d || distanceM(a, here) < 45 || distanceM(here, d) < 45) continue;
      const was = bearingDeg(a, here), now = bearingDeg(here, d);
      if (off(was, now) < 140) continue;
      const ahead = chasers(t).flatMap((k) => { const q = at(k, t); return q ? [{ k, m: distanceM(here, q), way: off(bearingDeg(here, q), was) }] : []; }).filter((x) => x.m > 35 && x.m < 260 && x.way < 55).sort((x, y) => x.m - y.m)[0];
      if (ahead) turns.push({ at: t, kind: 'uturn', who: [i, ahead.k], title: `${name(i)} turns back`, words: `${name(ahead.k)} was ${say(ahead.m)} ahead`, extra: (260 - ahead.m) / 18 });
    }
    // ---------- Turning up where somebody used to be ----------
    for (let t = QUIET; t < end - 4 * MIN; t += 20 * SEC) {
      const spot = at(i, t);
      if (!spot || distanceM(spot, r.start) < 150 || !open(i, t, 30 * SEC, 20 * SEC)) continue;
      for (const c of chasers(t)) for (let w = t + LATE_FROM; w <= Math.min(t + LATE_TO, end - MIN); w += 20 * SEC) {
        const p = at(c, w);
        if (!p || distanceM(p, spot) > 18) continue;
        const then = whereAt(r.routes[i], w)!, before = at(c, t);
        // Following right behind them isn't being late, and neither is standing there already.
        if (distanceM(then, spot) < 170 || !before || distanceM(before, spot) < 120) break;
        lates.push({
          at: w, kind: 'late', who: [c, i], place: spot, title: `${name(c)} is ${mins(w - t)} too late`, words: `${name(i)} is ${say(distanceM(then, p))} away by now`, extra: 9 - Math.abs(w - t - 2 * MIN) / (12 * SEC),
          more: { who: [c], lead: [{ style: 'approach', from: t - 14 * SEC, to: t + 2 * SEC, ms: 3_800, title: '', words: '', who: [i] }] },
        });
        break;
      }
    }
  }
  keep(hides, 6 * MIN, 4); keep(turns, 8 * MIN, 4); keep(lates, 9 * MIN, 3);

  // ---------- Gone by Tube, while the chasers close in on where they were ----------
  const away: Tale[] = [], passing: Tale[] = [];
  for (const i of everyone) r.routes[i].forEach((s, k, all) => {
    const from = all[k - 1];
    if (!s.gap || !from || from.at < 3 * MIN || s.at > Math.min(r.ms, gone(i)) - MIN || s.at - from.at < 2 * MIN || sideAt(r, i, s.at) !== 'runner') return;
    const far = distanceM(from, s), n = nearest(from, from.at), ms = s.at - from.at;
    if (far < 900) return;
    if (n && n.m < 420) {
      const now = nearest(s, s.at);
      if (now && now.m > n.m + 500) away.push({ at: s.at, kind: 'vanish', who: [i, n.c], title: `${name(i)} gets away by Tube`, words: `${name(n.c)} was ${say(n.m)} behind. Now it’s ${say(now.m)}`, extra: (420 - n.m) / 22, before: ms + 55 * SEC, after: 25 * SEC });
    }
    // Two trains, going past each other.
    for (const c of chasers(from.at)) r.routes[c].forEach((q, j, others) => {
      const p = others[j - 1];
      if (!q.gap || !p || Math.min(q.at, s.at) - Math.max(p.at, from.at) < 40 * SEC || distanceM(p, q) < 900 || off(bearingDeg(from, s), bearingDeg(p, q)) < 120) return;
      let near = { m: Infinity, t: 0 };
      for (let t = Math.max(p.at, from.at); t < Math.min(q.at, s.at); t += 5 * SEC) { const m = distanceM(whereAt(all, t)!, whereAt(others, t)!); if (m < near.m) near = { m, t }; }
      if (near.m < 260) passing.push({ at: near.t, kind: 'trains', who: [i, c], title: `${name(i)} and ${name(c)} pass each other underground`, words: 'Neither of them knew', extra: (260 - near.m) / 20, before: 60 * SEC, after: 60 * SEC });
    });
  });
  keep(away, 8 * MIN, 3); keep(passing, 10 * MIN, 2);

  // ---------- Chasers working together ----------
  const packs: Tale[] = [];
  for (let t = QUIET; t < r.ms - 2 * MIN; t += 20 * SEC) for (const i of runners(t)) {
    const here = at(i, t);
    if (!here || gone(i) - t < 20 * SEC) continue;
    const round = chasers(t).flatMap((c) => { const p = at(c, t), q = at(c, t - 50 * SEC); return p && q && distanceM(p, here) < 480 ? [{ c, m: distanceM(p, here), way: bearingDeg(here, p), nearer: distanceM(q, at(i, t - 50 * SEC) ?? here) > distanceM(p, here) + 10 }] : []; }).sort((a, b) => a.m - b.m);
    const wide = round.flatMap((a) => round.map((b) => off(a.way, b.way))).reduce((m, w) => Math.max(m, w), 0), coming = round.filter((x) => x.nearer).length;
    // Two pairs count as two sides, and not four people.
    if (wide < 100 || coming < 2 || round.length < (z ? 3 : 2) || round[0].m < 30) continue;
    packs.push({ at: t, kind: 'pack', who: [i, ...round.slice(0, 5).map((x) => x.c)], title: z ? `${COUNT[round.length] ?? round.length} chasers close in on ${name(i)}` : `They come at ${name(i)} from both sides`, words: `${name(round[0].c)} is the closest`, extra: round.length * 2.5 + wide / 30 - round[0].m / 60, before: 60 * SEC, after: 25 * SEC });
  }
  keep(packs, 10 * MIN, 3);

  if (z) {
    // ---------- Somebody's first few minutes on the other side ----------
    everyone.forEach((i) => {
      const from = r.players[i].caught;
      if (from === undefined || r.players[i].side !== 'runner') return;
      for (let t = from + 90 * SEC; t < Math.min(r.ms - MIN, from + 16 * MIN); t += STEP) {
        const here = at(i, t), was = at(i, t - 30 * SEC);
        if (!here || !was || distanceM(here, was) < 22) continue;
        const prey = runners(t).flatMap((k) => { const p = at(k, t); return p ? [{ k, m: distanceM(p, here) }] : []; }).sort((a, b) => a.m - b.m)[0];
        if (!prey || prey.m > 260) continue;
        const met = r.moments.filter((m) => m.at < from && ['meet', 'race', 'pass'].includes(m.kind) && m.who.includes(i) && m.who.includes(prey.k)).at(-1);
        out.push({ at: t, kind: 'turned', who: [i, prey.k], title: `${name(i)} is a chaser now`, words: met ? `And after ${name(prey.k)}, who ${met.kind === 'meet' ? 'they met up with' : met.kind === 'race' ? 'they raced' : 'they passed the hot potato with'} ${Math.round((t - met.at) / MIN)} minutes ago` : `${name(prey.k)} is ${say(prey.m)} away`, extra: (met ? 14 : 0) + (260 - prey.m) / 26 });
        break;
      }
    });
    // ---------- Runners who never knew how close they were ----------
    const near: Tale[] = [];
    for (let t = 7 * MIN; t < r.ms - 3 * MIN; t += STEP) { const all = runners(t); all.forEach((a, n) => all.slice(n + 1).forEach((b) => {
      const [p, q, p0, q0] = [at(a, t), at(b, t), at(a, t - 50 * SEC), at(b, t - 50 * SEC)];
      if (!p || !q || !p0 || !q0 || distanceM(p, q) > 24 || distanceM(p0, q0) < 60 || distanceM(p, p0) < 30 || distanceM(q, q0) < 30) return;
      // Not if they were meant to be together, or there's a chaser right there as well.
      if ((nearest(p, t)?.m ?? Infinity) < 120) return;
      if (r.moments.some((m) => ['together', 'racing', 'meet', 'race', 'pass', 'holding'].includes(m.kind) && m.who.includes(a) && m.who.includes(b) && Math.abs(m.at - t) < 13 * MIN)) return;
      near.push({ at: t, kind: 'cross', who: [a, b], title: `${name(a)} and ${name(b)} nearly bump into each other`, words: 'Both of them still hiding from everyone else', extra: (24 - distanceM(p, q)) / 4 });
    })); }
    keep(near, 10 * MIN, 2);
    // ---------- Every dot on the map, and the chasers all turning round ----------
    const sweeps: Tale[] = [], last = r.zones.length === 5 ? r.zones[4].begin : r.ms;
    for (let t = 5 * MIN; t < Math.min(last, r.ms - 3 * MIN); t += 5 * MIN) {
      const to = new Map<number, number[]>();
      for (const c of chasers(t)) {
        const [a, b, d] = [at(c, t - 60 * SEC), at(c, t), at(c, t + 110 * SEC)];
        if (!a || !b || !d || distanceM(b, d) < 60) continue;
        const prey = runners(t).flatMap((k) => { const p = at(k, t); return p && distanceM(p, b) > 120 ? [{ k, gain: distanceM(b, p) - distanceM(d, p), m: distanceM(b, p) }] : []; }).filter((x) => x.gain > 50 && x.m < 1_800).sort((x, y) => y.gain - x.gain)[0];
        if (prey && (distanceM(a, b) < 25 || off(bearingDeg(a, b), bearingDeg(b, d)) > 50)) to.set(prey.k, [...(to.get(prey.k) ?? []), c]);
      }
      for (const [k, them] of to) sweeps.push({ at: t, kind: 'sweep', who: [k, ...them], title: 'A sweep shows every runner', words: them.length > 1 ? `${and(them.slice(0, 3).map(name))} ${them.length > 2 ? 'all' : 'both'} turn towards ${name(k)}` : `${name(them[0])} turns towards ${name(k)}`, extra: them.length * 7, before: 20 * SEC, after: 110 * SEC });
    }
    keep(sweeps, 24 * MIN, 2);
    // ---------- Racing the edge of the zone ----------
    const runs: Tale[] = [];
    r.zones.forEach((c) => { for (const i of everyone) {
      let close = Infinity, outside = false;
      for (let t = c.begin + 20 * SEC; t < Math.min(c.end, r.ms - MIN); t += STEP) {
        const p = at(i, t), k = (t - c.begin) / Math.max(1, c.end - c.begin);
        if (!p || sideAt(r, i, t) !== 'runner') { outside = false; close = Infinity; continue; }
        const mid = { lat: c.from.lat + (c.lat - c.from.lat) * k, lng: c.from.lng + (c.lng - c.from.lng) * k }, in_ = c.from.r + (c.r - c.from.r) * k - distanceM(mid, p), was = at(i, t - 40 * SEC);
        if (in_ < 0) outside = true;
        else if (outside && was && distanceM(was, p) > 25) { runs.push({ at: t, kind: 'outrun', who: [i], title: `${name(i)} gets back inside`, words: 'Just as the zone was leaving them behind', extra: 10 }); outside = false; }
        else if (in_ < 45 && in_ < close && was && distanceM(was, p) > 40) runs.push({ at: t, kind: 'outrun', who: [i], title: `${name(i)} just keeps ahead of the zone`, words: `The edge is ${say(in_)} behind`, extra: (45 - in_) / 6 });
        close = Math.min(close, in_);
      }
    } });
    keep(runs, 8 * MIN, 3);
  } else {
    // ---------- A challenge, with the clock running ----------
    for (const d of r.dares ?? []) {
      const here = at(d.who, d.from), then = at(d.who, d.to);
      if (!here || !then || d.to - d.from < 60 * SEC || d.from < 0) continue;
      const first = nearest(here, d.from);
      let best = first ? { ...first, t: d.from } : null;
      for (let t = d.from; t <= d.to + 30 * SEC; t += STEP) { const p = at(d.who, t), n = p && nearest(p, t); if (n && (!best || n.m < best.m)) best = { ...n, t }; }
      if (!first || !best || best.m > 1_100) continue;
      const got = first.m - best.m;
      if (got < 60 && best.m > 350) continue;
      out.push({
        at: d.to, kind: 'dare', who: [d.who, best.c], title: d.won ? `${name(d.who)} wins ${d.coins ?? ''} coins`.replace('  ', ' ') : `${name(d.who)} fails the challenge`, words: d.won ? `${name(best.c)} got within ${say(best.m)}` : `No trains or buses for a while, and ${name(best.c)} is ${say(best.m)} away`,
        extra: Math.min(14, got / 45) + (d.won ? 0 : 8) + Math.max(0, (400 - best.m) / 40), more: { began: d.from, intro: { title: `${name(d.who)} starts a challenge`, words: 'The chasers have a few minutes to catch up' } },
      });
    }
    // ---------- A curse that changed things ----------
    for (const m of r.moments) if (m.kind === 'curse' && m.by !== undefined) {
      const me = at(m.by, m.at), n = me && nearest(me, m.at), later = at(m.by, m.at + 4 * MIN);
      if (!me || !n || n.m > 900 || !later) continue;
      const then = nearest(later, m.at + 4 * MIN, [n.c]), before = at(m.by, m.at - 2 * MIN), was = before && nearest(before, m.at - 2 * MIN, [n.c]);
      if (!then || then.m < n.m + 130) continue;
      out.push({ at: m.at, kind: 'cursed', who: [m.by, n.c], title: m.title, words: `${was && was.m > n.m + 20 ? 'They were catching up. ' : ''}Four minutes later, ${say(n.m)} is ${say(then.m)}`, extra: Math.min(16, (then.m - n.m) / 40), before: 45 * SEC, after: 4 * MIN });
    }
    // ---------- Once the exits are open ----------
    const open_ = r.moments.find((m) => m.kind === 'exits'), i = everyone.find((k) => r.players[k].side === 'runner' && r.routes[k].length > 1);
    if (open_ && i !== undefined && r.exits.length) {
      /** Which exit someone is on their way to, going by the last few minutes. */
      const heading = (k: number, t: number, over: number) => { const a = whereAt(r.routes[k], t - over), b = whereAt(r.routes[k], t); return a && b ? r.exits.map((e, n) => ({ n, gain: distanceM(a, e) - distanceM(b, e), m: distanceM(b, e) })).sort((x, y) => y.gain - x.gain)[0] : undefined; };
      const near = (n: number) => r.exitNames?.[n], to = (n: number) => (near(n) ? `the one near ${near(n)}` : 'one of them');
      let first: number | null = null, told = -Infinity;
      for (let t = open_.at + 90 * SEC; t < r.ms - 75 * SEC; t += 20 * SEC) {
        const h = heading(i, t, Math.min(t - open_.at, 2.5 * MIN));
        if (!h || h.gain < 110 || !at(i, t)) continue;
        if (first === null) { first = h.n; told = t; out.push({ at: t, kind: 'choose', who: [i], title: `${name(i)} picks an exit`, words: near(h.n) ? `${to(h.n)[0].toUpperCase()}${to(h.n).slice(1)}, ${say(h.m)} away` : `It’s ${say(h.m)} away`, extra: 0, before: 75 * SEC, after: 45 * SEC, more: { lines: [[i, r.exits[h.n]]], watch: r.exits } }); }
        else if (h.n !== first && h.gain > 160 && t - told > 2.5 * MIN) { first = h.n; told = t; out.push({ at: t, kind: 'swap', who: [i], title: `${name(i)} changes their mind`, words: `Now it’s ${to(h.n)}`, extra: 4, before: 80 * SEC, after: 45 * SEC, more: { lines: [[i, r.exits[h.n]]], watch: r.exits } }); }
      }
      // Wherever the chasers think it's going to be.
      let seen = 0, said = '';
      for (let t = open_.at + 2 * MIN; t < r.ms - 75 * SEC && seen < 2; t += 20 * SEC) {
        if (t - told < 75 * SEC && t > told) continue;
        const guess = chasers(t).flatMap((c) => { const h = heading(c, t, 2 * MIN); return h && (h.m < 180 || h.gain > 110) && at(c, t) ? [{ c, ...h }] : []; });
        if (!guess.length) continue;
        const wait = guess.filter((g) => g.m < 180), ways = new Set(guess.map((g) => g.n));
        if (!wait.length && ways.size < 2 && guess.length < Math.min(2, chasers(t).length)) continue;
        const who = (wait.length ? wait : guess).map((g) => g.c), kind = wait.length ? 'wait' : ways.size > 1 ? 'split' : 'guess';
        if (kind === said) continue;
        said = kind;
        out.push({ at: t, kind: 'guard', who: [...who, i], title: wait.length ? `${and(who.slice(0, 2).map(name))} ${who.length > 1 ? 'wait' : 'waits'} at an exit` : ways.size > 1 ? 'The chasers split up' : 'The chasers make a guess', words: wait.length ? 'They only have to be right once' : ways.size > 1 ? 'Each after a different exit' : `${and(who.slice(0, 2).map(name))} ${who.length > 1 ? 'head' : 'heads'} for an exit`, extra: wait.length ? 6 : 0, before: 75 * SEC, after: 45 * SEC, more: { lines: guess.map((g) => [g.c, r.exits[g.n]]), watch: r.exits } });
        seen++; t += 3.5 * MIN;
      }
    }
  }
  return out.filter((x) => x.at > 0 && x.at < r.ms).map((x) => ({ ...x, at: Math.round(x.at) }));
}
