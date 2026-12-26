import { type Event, verifyEvent } from 'nostr-tools/pure';
import type { Filter } from 'nostr-tools/filter';

export type RelayState = 'connecting' | 'open' | 'closed';

export interface Transport {
  publish(event: Event): void;
  /** Reconnect anything that dropped, straight away. */
  wake(): void;
  close(): void;
  states(): { url: string; state: RelayState; lastError?: string }[];
}

export interface TransportHandlers {
  onEvent(event: Event): void;
  /** At least one relay has confirmed it accepted this event. */
  onAccepted(id: string): void;
  onStateChange(): void;
  /** A relay has just connected, so anything unsent should be retried. */
  onConnected(): void;
}

interface Conn {
  url: string;
  state: RelayState;
  ws?: WebSocket;
  tries: number;
  timer?: ReturnType<typeof setTimeout>;
  lastError?: string;
}

/** Keeps a socket open to every relay, and reconnects with a growing delay. */
export class RelayPool implements Transport {
  private conns: Conn[];
  private seen = new Set<string>();
  private stopped = false;

  constructor(
    urls: readonly string[],
    private filters: () => Filter[],
    private on: TransportHandlers,
  ) {
    this.conns = urls.map((url) => ({ url, state: 'closed', tries: 0 }));
    this.conns.forEach((c) => this.connect(c));
  }

  private connect(c: Conn) {
    if (this.stopped) return;
    clearTimeout(c.timer);
    c.state = 'connecting';
    let ws: WebSocket;
    try {
      ws = new WebSocket(c.url);
    } catch (e) {
      c.lastError = String(e);
      this.retry(c);
      return;
    }
    c.ws = ws;
    // Some networks leave a socket hanging instead of failing it.
    const giveUp = setTimeout(() => ws.close(), 10_000);

    ws.onopen = () => {
      clearTimeout(giveUp);
      if (c.ws !== ws) return;
      c.state = 'open';
      c.tries = 0;
      c.lastError = undefined;
      ws.send(JSON.stringify(['REQ', 'party', ...this.filters()]));
      this.on.onStateChange();
      this.on.onConnected();
    };
    ws.onmessage = (m) => {
      if (c.ws === ws) this.receive(c, String(m.data));
    };
    ws.onclose = () => {
      clearTimeout(giveUp);
      if (c.ws === ws) this.retry(c);
    };
  }

  private retry(c: Conn) {
    c.ws = undefined;
    c.state = 'closed';
    if (!this.stopped) {
      const wait = Math.min(30_000, 1_000 * 2 ** c.tries++) * (0.75 + Math.random() / 2);
      c.timer = setTimeout(() => this.connect(c), wait);
    }
    this.on.onStateChange();
  }

  private receive(c: Conn, data: string) {
    let msg: unknown;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (!Array.isArray(msg)) return;
    if (msg[0] === 'EVENT') {
      const event = msg[2] as Event;
      if (!event || this.seen.has(event.id) || !verifyEvent(event)) return;
      this.remember(event.id);
      this.on.onEvent(event);
    } else if (msg[0] === 'OK') {
      if (msg[2] === true) this.on.onAccepted(String(msg[1]));
      else this.fail(c, String(msg[3] ?? 'message refused'));
    } else if (msg[0] === 'CLOSED' || msg[0] === 'NOTICE') {
      this.fail(c, String(msg[msg.length - 1]));
    }
  }

  private fail(c: Conn, why: string) {
    c.lastError = why.slice(0, 120);
    this.on.onStateChange();
  }

  private remember(id: string) {
    this.seen.add(id);
    if (this.seen.size > 5_000) this.seen.delete(this.seen.values().next().value!);
  }

  publish(event: Event) {
    this.remember(event.id);
    const text = JSON.stringify(['EVENT', event]);
    for (const c of this.conns) if (c.ws?.readyState === WebSocket.OPEN) c.ws.send(text);
  }

  wake() {
    for (const c of this.conns) {
      // A socket can look open after a phone sleeps but be dead, so start again.
      const old = c.ws;
      c.ws = undefined;
      old?.close();
      c.tries = 0;
      this.connect(c);
    }
    this.on.onStateChange();
  }

  close() {
    this.stopped = true;
    for (const c of this.conns) {
      clearTimeout(c.timer);
      const old = c.ws;
      c.ws = undefined;
      old?.close();
    }
  }

  states() {
    return this.conns.map(({ url, state, lastError }) => ({ url, state, lastError }));
  }
}
