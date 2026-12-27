/**
 * Whether a chaser is on foot, on a bus or on a train. Some trains have GPS
 * the whole way or only at stations, so stopping at a station isn't enough to
 * count as leaving: they have to walk away from where the train stopped.
 */
import { distanceM } from '../geo';
import type { Fix } from '../net/room';
import { TRANSPORT as T, TRAPS } from '../settings';

export type Mode = 'foot' | 'bus' | 'train';
/** What the trip spotter makes of the latest reading. */
export interface Pace { kind: 'bus' | 'other'; began: Fix; fastNow: boolean }
export interface Journey { from: Fix; to: Fix; left: number; at: number }

export interface TravelState {
  mode: Mode;
  last: Fix | null;
  /** The last place on foot before the train, and the last place the train is known to have been. */
  from: Fix | null;
  stopped: Fix | null;
  /** When GPS last came back, and where they were once clear of the train. */
  signalSince: number;
  clear: Fix | null;
}

export class TravelMode {
  constructor(readonly state: TravelState = { mode: 'foot', last: null, from: null, stopped: null, signalSince: 0, clear: null }) {}

  get mode() { return this.state.mode; }

  /** Returns a whole train journey, once they have walked away from the end of it. */
  feed(fix: Fix, pace: Pace | null): Journey | null {
    const s = this.state;
    const last = s.last;
    if (last && fix.at <= last.at) return null;
    s.last = fix;
    const seconds = last ? (fix.at - last.at) / 1000 : 0;
    const metres = last ? distanceM(last, fix) : 0;
    const gap = seconds >= T.gapS;
    if (gap || !last) s.signalSince = fix.at;
    // Vanished and turned up somewhere too far away to have walked.
    if (last && gap && metres >= T.minTripM && metres / seconds > T.walkMps) return this.onTrain(last, fix);
    if (pace?.kind === 'bus') { this.onFoot(); s.mode = 'bus'; return null; }
    if (pace?.fastNow) return this.onTrain(pace.began, fix);
    if (s.mode === 'bus') { if (!pace) s.mode = 'foot'; return null; }
    if (s.mode === 'foot') return null;

    // On a train, or just off one. Have they walked away from it?
    if (gap) { s.stopped = fix; s.clear = null; return null; }
    let out = fix.at - Math.max(s.signalSince, s.stopped!.at) >= TRAPS.offTrainAfterMs;
    if (distanceM(fix, s.stopped!) >= TRAPS.offTrainM) {
      if (!s.clear) s.clear = fix;
      else if (fix.at - s.clear.at >= TRAPS.offTrainForMs) {
        if (distanceM(fix, s.clear) / ((fix.at - s.clear.at) / 1000) <= T.walkMps) out = true;
        else s.clear = fix; // the train is moving off
      }
    }
    if (!out) return null;
    const trip = { from: s.from!, to: s.stopped!, left: s.from!.at, at: fix.at };
    this.onFoot();
    return trip;
  }

  private onTrain(from: Fix, now: Fix): null {
    const s = this.state;
    if (s.mode !== 'train') s.from = from;
    Object.assign(s, { mode: 'train', stopped: now, clear: null });
    return null;
  }
  private onFoot() { Object.assign(this.state, { mode: 'foot', from: null, stopped: null, clear: null }); }
}
