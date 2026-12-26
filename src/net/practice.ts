import type { Event } from 'nostr-tools/pure';
import type { MakeTransport } from './room';

/** Practice mode: links tabs in one browser, with no internet connection. */
export const practiceTransport: MakeTransport = (_filters, on) => {
  const channel = new BroadcastChannel('cap-the-flag-practice');
  channel.onmessage = (m) => on.onEvent(m.data as Event);
  setTimeout(() => { on.onStateChange(); on.onConnected(); }, 0);
  return {
    publish(event) {
      channel.postMessage(event);
      queueMicrotask(() => on.onAccepted(event.id));
    },
    wake: () => on.onConnected(),
    close: () => channel.close(),
    states: () => [{ url: 'practice (this browser only)', state: 'open' }],
  };
};
