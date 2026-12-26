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
