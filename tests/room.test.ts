import { afterEach, describe, expect, it, vi } from 'vitest';
import { RelayPool } from '../src/net/relays';
import { Room, type MakeTransport, type Message, type RoomStorage } from '../src/net/room';
import { fakeRelay } from './fake-relay';

const CODE = 'ABCDEFGHJK';
const memory = (): RoomStorage => {
  const m = new Map<string, string>();
  return { get: (k) => (m.has(k) ? JSON.parse(m.get(k)!) : null), set: (k, v) => void m.set(k, JSON.stringify(v)) };
};
const cleanup: (() => unknown)[] = [];
afterEach(async () => { for (const c of cleanup.splice(0).reverse()) await c(); });

async function relay(port = 0) {
  const r = fakeRelay(port);
  await r.ready;
  cleanup.push(r.stop);
  return r;
}
async function phone(urls: string[], storage = memory(), code = CODE) {
  const got: Message[] = [];
  const via: MakeTransport = (f, on) => new RelayPool(urls, f, on);
  const room = await Room.join(code, storage, { onMessage: (m) => got.push(m), onNetwork() {}, onConnected() {} }, via);
  cleanup.push(() => room.leave());
  const alerts = () => got.flatMap((m) => (m.body.type === 'alert' ? [m.body.text] : []));
  return { room, got, storage, alerts };
}
const connected = (...ps: { room: Room }[]) =>
  vi.waitFor(() => ps.forEach((p) => expect(p.room.relays().some((r) => r.state === 'open')).toBe(true)), 5_000);

describe('a party over relays', () => {
  it('delivers each message once when several relays carry it', async () => {
    const [r1, r2] = [await relay(), await relay()];
    const a = await phone([r1.url, r2.url]);
    const b = await phone([r1.url, r2.url]);
    await vi.waitFor(() => [a, b].forEach((p) => expect(p.room.relays().every((r) => r.state === 'open')).toBe(true)));
    await a.room.send({ type: 'location', fix: { lat: 51.5, lng: -0.1, acc: 5, at: 1 } });
    await a.room.send({ type: 'alert', text: 'hi' });
    await vi.waitFor(() => expect(b.alerts()).toEqual(['hi']));
    await new Promise((r) => setTimeout(r, 150));
    expect(b.got.filter((m) => m.body.type === 'location')).toHaveLength(1);
    expect(b.alerts()).toEqual(['hi']);
  });

  it('keeps chat between chasers, with bots able to join in', async () => {
    const r = await relay();
    const [a, b, runner] = [await phone([r.url]), await phone([r.url]), await phone([r.url])];
    await connected(a, b, runner);
    const bot = a.room.newPlayer();
    const game = 'g'.repeat(64).replace(/g/g, 'a');
    const words = { text: 'Meet at the pub', jpeg: 'A'.repeat(18_000) };
    await a.room.send({ type: 'chat', game, ...a.room.sealFor([a.room.me, b.room.me, bot.id], words) });
    await a.room.send({ type: 'chat', game, ...a.room.sealFor([b.room.me], { text: 'From the bot' }, bot.secret) }, bot.secret);
    const chats = (p: { got: Message[] }) => p.got.flatMap((m) => (m.body.type === 'chat' ? [{ from: m.from, body: m.body }] : []));
    await vi.waitFor(() => { for (const p of [a, b, runner]) expect(chats(p)).toHaveLength(2); });
    const read = (p: typeof a) => chats(p).map((m) => p.room.openSealed(m.from, m.body)).filter((w) => w);
    expect(read(a), 'you can read back your own').toEqual([words]);
    expect(read(b)).toHaveLength(2);
    expect(read(b)).toContainEqual({ text: 'From the bot' });
    expect(read(runner), 'the runner reads nothing').toEqual([]);
    expect(chats(b).map((m) => m.from)).toContain(bot.id);
  });

  it('shows relays nothing readable and never asks them to store locations', async () => {
    const r = await relay();
    const a = await phone([r.url]);
    await connected(a);
    await a.room.send({ type: 'location', fix: { lat: 51.5, lng: -0.1, acc: 5, at: 1 } });
    await a.room.send({ type: 'join', name: 'Secretname', role: 'runner', phone: 'iPhone' });
    await vi.waitFor(() => expect(r.stored).toHaveLength(1));
    expect(JSON.stringify(r.stored)).not.toMatch(/Secretname|51\.5|ABCDEFGHJK/);
  });

  it('catches a phone up on what it missed while closed', async () => {
    const r = await relay();
    const a = await phone([r.url]);
    const b = await phone([r.url]);
    await connected(a, b);
    await a.room.send({ type: 'alert', text: 'before' });
    await vi.waitFor(() => expect(b.alerts()).toEqual(['before']));
    b.room.leave();
    await a.room.send({ type: 'alert', text: 'missed' });
    const back = await phone([r.url], b.storage);
    expect(back.room.me).toBe(b.room.me);
    expect(back.alerts()).toEqual(['before']); // restored from the phone at once
    await vi.waitFor(() => expect(back.alerts()).toEqual(['before', 'missed']));
  });

  it('keeps alerts written with no signal, even if the page is closed', async () => {
    const r = await relay();
    const port = Number(new URL(r.url).port);
    await r.stop();
    const a = await phone([`ws://127.0.0.1:${port}`]);
    await a.room.send({ type: 'alert', text: 'from the tunnel' });
    expect(a.room.unsent).toBe(1);
    a.room.leave();
    const up = await relay(port);
    const back = await phone([up.url], a.storage);
    await vi.waitFor(() => expect(back.room.unsent).toBe(0), 5_000);
    expect(up.stored).toHaveLength(1);
  });

  it('carries on when one relay is down, and reconnects after a wake', async () => {
    const r = await relay();
    const a = await phone([r.url, 'ws://127.0.0.1:9']);
    const b = await phone(['ws://127.0.0.1:9', r.url]);
    await connected(a, b);
    b.room.wake();
    await connected(b);
    await a.room.send({ type: 'alert', text: 'still here' });
    await vi.waitFor(() => expect(b.alerts()).toEqual(['still here']));
  });

  it('locks flag places so only the other runner can read them', async () => {
    const r = await relay();
    const [one, two, chaser] = [await phone([r.url]), await phone([r.url]), await phone([r.url])];
    const locked = one.room.lockFor(two.room.me, [{ name: 'Secret spot' }]);
    expect(two.room.unlock(one.room.me, locked)).toEqual([{ name: 'Secret spot' }]);
    expect(chaser.room.unlock(one.room.me, locked)).toBeNull();
  });

  it('keeps other parties out', async () => {
    const r = await relay();
    const a = await phone([r.url]);
    const other = await phone([r.url], memory(), 'ZZZZZZZZZZ');
    await connected(a, other);
    await a.room.send({ type: 'alert', text: 'private' });
    await new Promise((res) => setTimeout(res, 200));
    expect(other.alerts()).toEqual([]);
  });
});
