import { describe, expect, it } from 'vitest';
import { Bots, type BotView } from '../src/bots';
import type { Game } from '../src/game';
import { distanceM, travel, type LatLng } from '../src/geo';
import { parseChat, type Chat } from '../src/kit/chat';
import type { Body, Room, RoomStorage } from '../src/net/room';

const here = { lat: 51.51, lng: -0.12 };
function party() {
  const sent: { from: string; body: Body }[] = [];
  let n = 0;
  const room = { me: 'me', newPlayer: () => ({ id: `bot${n}`, secret: [n++] }), send: async (body: Body, as?: number[]) => void sent.push({ from: as ? `bot${as[0]}` : 'me', body }) } as unknown as Room;
  const m = new Map<string, string>();
  const store: RoomStorage = { get: (k) => (m.has(k) ? JSON.parse(m.get(k)!) : null), set: (k, v) => void m.set(k, JSON.stringify(v)) };
  return { sent, room, store, bots: new Bots(room, store, 'Bot (practice)') };
}
const where = (sent: { from: string; body: Body }[], id: string) => sent.flatMap((s) => (s.from === id && s.body.type === 'location' ? [s.body.fix as LatLng] : [])).at(-1)!;

describe('bots', () => {
  it('join, stay by their partner, chase the runner, and say where the runner is', () => {
    const { sent, bots, store, room } = party();
    for (let i = 0; i < 3; i++) bots.add('chaser');
    expect(sent.map((s) => s.body.type)).toEqual(['join', 'join', 'join']);
    expect(new Bots(room, store, '').count, 'they are still there after a reload').toBe(3);
    const runner = travel(here, 45, 3_000);
    let me: LatLng = here;
    const chats: Chat[] = [];
    let phase: BotView['phase'] = 'lobby', game: Game | null = null;
    const view = (): BotView => ({ game, phase, here: me, placeOf: (id) => (id === 'r' ? runner : null), compass: () => true, near: () => 'Holborn' });
    let now = 1_000_000;
    const run = (secs: number) => { for (let i = 0; i < secs; i++) bots.tick((now += 1000), view(), (_, c) => chats.push(c)); };
    run(6);
    for (const id of ['bot0', 'bot1', 'bot2']) expect(distanceM(where(sent, id), here)).toBeLessThan(60);
    game = { runners: ['r'], teams: [['me', 'bot0'], ['bot1', 'bot2']] } as unknown as Game;
    phase = 'run';
    me = travel(here, 180, 900);
    run(60);
    expect(distanceM(where(sent, 'bot0'), me)).toBeLessThan(20);
    expect(distanceM(where(sent, 'bot1'), runner)).toBeLessThan(2_700);
    expect(distanceM(where(sent, 'bot1'), where(sent, 'bot2'))).toBeLessThan(80);
    expect(chats).toHaveLength(1);
    expect(parseChat(chats[0])).toEqual({ text: "We're near Holborn. The runner is north-east of us." });
    bots.still = true;
    const { lat, lng } = where(sent, 'bot1');
    run(20);
    expect(where(sent, 'bot1')).toMatchObject({ lat, lng });
  });
});

describe('chat', () => {
  it('only accepts what the app itself would send', () => {
    expect(parseChat({ text: 'Hi' })).toEqual({ text: 'Hi' });
    expect(parseChat({ text: '', place: { name: 'Bank', lat: 51.5, lng: 0 }, extra: 1 })).toEqual({ text: '', place: { name: 'Bank', lat: 51.5, lng: 0 } });
    expect(parseChat({ text: '', jpeg: 'AAAA' })).toEqual({ text: '', jpeg: 'AAAA' });
    expect(parseChat({ text: '', keep: { id: 'x', on: false } })).toEqual({ text: '', keep: { id: 'x', on: false } });
    for (const bad of [{ text: '', line: { from: { lat: 51, lng: 0 }, bearing: 9 } }, { text: '', keep: { id: 5, on: true } }, null, { text: 5 }, { text: '' }, { text: 'x'.repeat(200) }, { text: 'a', jpeg: '<script>' }, { text: 'a', place: { name: 'X', lat: 900, lng: 0 } }]) expect(parseChat(bad)).toBeNull();
  });
});
