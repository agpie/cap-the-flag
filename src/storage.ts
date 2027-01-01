import type { RoomStorage } from './net/room';

/** Saves to this phone. If the browser blocks storage, the game still runs. */
export function phoneStorage(prefix: string, area: () => Storage = () => localStorage): RoomStorage {
  const memory = new Map<string, string>();
  return {
    get<T>(key: string): T | null {
      let text = memory.get(key) ?? null;
      try {
        text = area().getItem(prefix + key) ?? text;
      } catch { /* storage blocked */ }
      if (text === null) return null;
      try {
        return JSON.parse(text) as T;
      } catch {
        return null;
      }
    },
    set(key, value) {
      const text = JSON.stringify(value);
      memory.set(key, text);
      try {
        area().setItem(prefix + key, text);
      } catch { /* storage full or blocked */ }
    },
  };
}

/** Clears out parties nobody has used for days. Relays have forgotten them by then too. */
export function tidyUp(prefix: string, keep: string | null, now = Date.now(), area: () => Storage = () => localStorage) {
  const OLD_MS = 2 * 86_400_000;
  try {
    const all = area(), keys = Array.from({ length: all.length }, (_, i) => all.key(i)!);
    for (const key of keys.filter((k) => k.startsWith(`${prefix}log:`))) {
      const code = key.slice(prefix.length + 4);
      if (code === keep) continue;
      const log = JSON.parse(all.getItem(key) ?? '[]') as { at?: number }[];
      if (now - Math.max(0, ...log.map((m) => m.at ?? 0)) < OLD_MS) continue;
      for (const k of keys) if (k.startsWith(prefix) && k.endsWith(`:${code}`)) all.removeItem(k);
    }
  } catch { /* storage blocked */ }
}
