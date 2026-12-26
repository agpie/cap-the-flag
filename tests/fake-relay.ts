import { WebSocketServer, type WebSocket } from 'ws';
import type { Event } from 'nostr-tools/pure';
import { matchFilters, type Filter } from 'nostr-tools/filter';

/** A small Nostr relay: stores ordinary messages, passes on live ones. */
export function fakeRelay(port = 0) {
  const server = new WebSocketServer({ port });
  const stored: Event[] = [];
  const subs = new Map<WebSocket, { id: string; filters: Filter[] }>();
  server.on('connection', (ws) => {
    ws.on('close', () => subs.delete(ws));
    ws.on('message', (raw) => {
      const [type, ...rest] = JSON.parse(String(raw));
      if (type === 'REQ') {
        const [id, ...filters] = rest;
        subs.set(ws, { id, filters });
        for (const e of stored) if (matchFilters(filters, e)) ws.send(JSON.stringify(['EVENT', id, e]));
        ws.send(JSON.stringify(['EOSE', id]));
      } else if (type === 'EVENT') {
        const e = rest[0] as Event;
        if (e.kind < 20_000 && !stored.some((s) => s.id === e.id)) stored.push(e);
        ws.send(JSON.stringify(['OK', e.id, true, '']));
        for (const [other, s] of subs) if (matchFilters(s.filters, e)) other.send(JSON.stringify(['EVENT', s.id, e]));
      }
    });
  });
  return {
    stored,
    get url() { return `ws://127.0.0.1:${(server.address() as { port: number }).port}`; },
    ready: new Promise<void>((r) => server.once('listening', () => r())),
    stop: () => { for (const c of server.clients) c.terminate(); return new Promise((r) => server.close(r)); },
  };
}
