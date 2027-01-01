import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cut } from '../src/replay/cut';
import { madeUpGame, type Kit } from '../src/replay/example';
import { loudness, moods, plan, Soundtrack, timeOf, TUNES, type Mood, type Plan } from '../src/replay/music';
import { Timeline } from '../src/replay/timeline';
import { Network } from '../src/transport';

const G_MAJOR = [7, 9, 11, 0, 2, 4, 6], E_MAJOR = [4, 6, 8, 9, 11, 1, 3], tuned = (m: Mood) => TUNES[m].notes.filter((n) => !['kick', 'hat'].includes(n.ins));
/** Whenever two pieces overlap, both start a bar at the same moments. */
function together(p: Plan, name: string) {
  p.decks.slice(0, -2).forEach((d, i) => {
    const next = p.decks[i + 1];
    if (!i) expect(d.first).toBe(0);
    expect(((next.first - d.first) * d.each) % 4, `${name}: ${next.mood} comes in on a bar of ${d.mood}`).toBe(0);
    if (!next.rise) return;
    expect(next.first + next.rise, 'one fades out exactly as the other fades in').toBe(d.last);
    for (let b = next.first; b <= d.last; b += 0.5) expect(loudness(d, b) ** 2 + loudness(next, b) ** 2).toBeCloseTo(1, 5);
  });
  p.bpms.forEach((v, i) => { if (i) expect(Math.abs(Math.log(v / p.bpms[i - 1])), `${name}: no sudden change of speed`).toBeLessThan(0.16); });
}
describe('the film’s music', () => {
  it('keeps to the same seven notes until the endgame, then ends in E major', () => {
    for (const mood of ['opening', 'journey', 'chase'] as const) for (const n of tuned(mood)) expect(G_MAJOR, `${mood} ${n.m}`).toContain(n.m % 12);
    for (const n of tuned('endgame')) expect([...G_MAJOR, 3]).toContain(n.m % 12);
    for (const n of tuned('turn')) expect(G_MAJOR).toContain(n.m % 12);
    for (const n of tuned('ending')) expect(E_MAJOR).toContain(n.m % 12);
  });
  it('blends any piece into any other on the beat', () => {
    const order: Mood[] = ['opening', 'chase', 'journey', 'chase', 'journey', 'endgame'];
    for (let gap = 15; gap < 41; gap += 1.7) for (const moods_ of [order, ['opening', 'journey', 'chase', 'endgame'], ['opening', 'endgame']] as Mood[][]) {
      const length = moods_.length * gap + 3, p = plan(moods_.map((mood, i) => ({ mood, from: i * gap })), length);
      together(p, `${gap.toFixed(1)} s`);
      const end = p.decks.at(-1)!;
      expect(end.mood).toBe('ending');
      expect(timeOf(p, end.first)).toBeCloseTo(length, 3);
      p.decks.slice(1, -2).forEach((d, i) => expect(Math.abs(timeOf(p, d.first + d.rise / 2) - (i + 1) * gap), 'near enough to when it was wanted').toBeLessThan(5.5));
    }
  });
  it('fits real films, and lands on the last screen', { timeout: 60_000 }, () => {
    const json = (name: string) => JSON.parse(readFileSync(`public/${name}.json`, 'utf8')), kit: Kit = { net: new Network(json('transport')), ground: null, walks: json('streets'), things: ['bench'] };
    for (const kind of ['zombies', 'classic'] as const) for (const seed of [3, 11]) {
      let s = seed * 7_919;
      const { replay: r } = madeUpGame(kind, kit, () => { s = (s * 1_664_525 + 1_013_904_223) % 4_294_967_296; return s / 4_294_967_296; });
      const line = new Timeline(r, cut(r), { w: 390, h: 780 }), { plan: p } = new Soundtrack(line.pieces, line.ms, 3_600), all = moods(line.pieces, line.ms / 1000).map((m) => m.mood);
      if (process.env.SAY) console.log(kind, seed, Math.round(line.ms / 1000), p.decks.map((d) => `${d.mood} ${timeOf(p, d.first).toFixed(0)}`).join(', '));
      together(p, `${kind} ${seed}`);
      expect(all[0]).toBe('opening'); expect(all.at(-1)).toBe('endgame'); expect(all.length).toBeGreaterThan(2);
      expect(timeOf(p, p.decks.at(-1)!.first)).toBeCloseTo((line.ms + 3_600) / 1000, 3);
    }
  });
});
