import { describe, expect, it } from 'vitest';
import type { Game } from '../src/game';
import { recap } from '../src/recap';

const min = (n: number) => 600_000 + n * 60_000; // after a 10-minute head start
const game = (over: Partial<Game>): Game => ({
  id: 'g', mode: 'full', start: { name: 'S', lat: 51.5, lng: -0.12 }, startedAt: 0, headStartMs: 600_000, timeLimitMs: 7_200_000, captureM: 25, captureFillMs: 15_000,
  runners: ['r'], teams: [['c', 'd']], end: null, cancelVotes: [], flags: [], flagTimes: [], exits: null, money: [], challenger: null, penaltyUntil: 0, cards: [], ...over,
});

describe('what happened', () => {
  it('lists it in order, timed from the start of the chase, ending with the end', () => {
    const list = recap(game({
      flags: [2, 0, 1], flagTimes: [min(5), min(20), min(40)], end: { how: 'escaped', at: min(60) },
      money: [{ kind: 'trip', id: 't', mode: 'train', label: 'A to B', cost: 1_030, undone: false, sent: min(10), at: min(10) }],
    }), min(70));
    expect(list.map((s) => s.words)).toEqual(['Flag 1', 'In debt by 30 coins', 'Flag 2', 'Flag 3, exits open', 'Escaped']);
    expect(list.map((s) => s.at / 60_000)).toEqual([5, 10, 20, 40, 60]);
  });
  it('leaves out cancelled trips and anything unknown', () => {
    const list = recap(game({ money: [
      { kind: 'trip', id: 't', mode: 'bus', label: 'Bus', cost: 5_000, undone: true, sent: min(1), at: min(1) },
      { kind: 'earn', at: min(2), label: 'A challenge that has gone', amount: 100 },
    ] }), min(121));
    expect(list.map((s) => s.words)).toEqual(['Time ran out']);
  });
});
