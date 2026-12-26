/** Counts what happened on this phone, for comparing after a street test. */
export interface Stats {
  startedAt: number;
  fixes: number;
  accuracySum: number;
  worstAccuracy: number;
  received: number;
  longestSilenceMs: number;
  pauses: { from: number; to: number }[];
}

export const newStats = (now: number): Stats => ({
  startedAt: now, fixes: 0, accuracySum: 0, worstAccuracy: 0, received: 0, longestSilenceMs: 0, pauses: [],
});

export function countFix(s: Stats, acc: number) {
  s.fixes++;
  s.accuracySum += acc;
  s.worstAccuracy = Math.max(s.worstAccuracy, acc);
}

export function duration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min ${s % 60} s` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function reportText(
  s: Stats,
  info: { phone: string; awake: boolean; heading: number | null; relays: { url: string; state: string; lastError?: string }[]; unsent: number },
  now: number,
): string {
  const paused = s.pauses.reduce((t, p) => t + p.to - p.from, 0);
  const longest = s.pauses.reduce((t, p) => Math.max(t, p.to - p.from), 0);
  return [
    `Street test report: ${info.phone}`,
    `Running for: ${duration(now - s.startedAt)}`,
    `GPS readings: ${s.fixes}`,
    `GPS accuracy: ${s.fixes ? `${Math.round(s.accuracySum / s.fixes)} m average, ${Math.round(s.worstAccuracy)} m worst` : 'no readings'}`,
    `Locations received: ${s.received}`,
    `Longest gap between them: ${duration(s.longestSilenceMs)}`,
    `Times locked or hidden: ${s.pauses.length}${s.pauses.length ? ` (${duration(paused)} total, ${duration(longest)} longest)` : ''}`,
    `Screen kept awake: ${info.awake ? 'yes' : 'no'}`,
    `Compass: ${info.heading === null ? 'no reading' : 'working'}`,
    `Unsent messages: ${info.unsent}`,
    ...info.relays.map((r) => `Relay ${r.url.replace('wss://', '')}: ${r.state}${r.lastError ? ` (${r.lastError})` : ''}`),
  ].join('\n');
}
