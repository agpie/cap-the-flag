/** Notices when this chaser has set off a trap. */
import { distanceM, type LatLng } from '../geo';
import type { Place } from '../places';
import { TRAPS } from '../settings';

export interface SetTrap { key: string; place: Place; at: 'station' | 'anywhere'; radiusM: number; setAt: number }

export class TrapWatch {
  private last: (LatLng & { at: number }) | null = null;
  /** When this phone came inside each trap's circle, or right beside its station. */
  private inside = new Map<string, number>();
  private trips: { from: string; to: string; left: number; at: number }[] = [];

  /** Practice phones never lose GPS, so there, waiting anywhere in a station's circle counts as going in. */
  constructor(private practice = false) {}

  /** A location good enough to trust, straight from GPS. */
  feed(fix: LatLng & { at: number }) { this.last = fix; }
  trip(from: string, to: string, left: number, at: number) { this.trips.push({ from, to, left, at }); }

  /**
   * Where the trap was set off, or null if it wasn't. `lost` means GPS isn't
   * working, as happens underground. `nearest` is the station closest to a place.
   */
  touched(trap: SetTrap, now: number, lost: boolean, nearest: (p: LatLng) => string | null): LatLng | null {
    const { place, radiusM, setAt } = trap;
    const station = trap.at === 'station';
    // Took a train from the station or to it.
    if (station && this.trips.some((t) => (t.from === place.name && t.left >= setAt) || (t.to === place.name && t.at >= setAt))) return place;
    if (!this.last) return null;
    const { lat, lng, at } = this.last;
    const here = { lat, lng };
    const away = distanceM(here, place);

    if (away > (station && !this.practice ? Math.min(TRAPS.besideM, radiusM) : radiusM)) this.inside.delete(trap.key);
    else if (!this.inside.has(trap.key)) this.inside.set(trap.key, at);
    const since = this.inside.get(trap.key);
    const waited = since === undefined ? 0 : now - Math.max(since, setAt + (station ? 0 : this.practice ? TRAPS.practiceArmMs : TRAPS.armMs));
    if (since !== undefined && waited >= (!station ? TRAPS.confirmMs : this.practice ? TRAPS.practiceBesideMs : TRAPS.besideForMs)) return here;

    // Went into the station: GPS was fine near the entrance, and then stopped.
    const wentIn = station && lost && away <= radiusM && at >= setAt && now - at >= TRAPS.lostForMs && nearest(here) === place.name;
    return wentIn ? here : null;
  }
}
