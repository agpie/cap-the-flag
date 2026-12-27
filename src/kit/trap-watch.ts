/** Notices when this chaser has used a station with a trap at it. */
import { distanceM, type LatLng } from '../geo';
import type { Place } from '../places';
import { TRAPS } from '../settings';

export class TrapWatch {
  private last: (LatLng & { at: number }) | null = null;
  private near = new Map<string, number>();
  private trips: { from: string; to: string; left: number; at: number }[] = [];

  constructor(private besideForMs: number = TRAPS.besideForMs) {}

  /** A location good enough to trust, straight from GPS. */
  feed(fix: LatLng & { at: number }) { this.last = fix; }
  trip(from: string, to: string, left: number, at: number) { this.trips.push({ from, to, left, at }); }

  /** `lost` means GPS isn't working, as happens underground. `nearest` is the station closest to a place. */
  touched(trap: Place, setAt: number, now: number, lost: boolean, nearest: (p: LatLng) => string | null): boolean {
    // Took a train from it or to it.
    if (this.trips.some((t) => (t.from === trap.name && t.left >= setAt) || (t.to === trap.name && t.at >= setAt))) return true;
    if (!this.last) return false;
    const away = distanceM(this.last, trap);
    // Waited right beside it, or inside it.
    if (away > TRAPS.besideM) this.near.delete(trap.name);
    else if (!this.near.has(trap.name)) this.near.set(trap.name, this.last.at);
    const since = this.near.get(trap.name);
    if (since !== undefined && now - Math.max(since, setAt) >= this.besideForMs) return true;
    // Went in: GPS was fine at the door and then stopped.
    return lost && away <= TRAPS.doorM && this.last.at >= setAt && now - this.last.at >= TRAPS.lostForMs && nearest(this.last) === trap.name;
  }
}
