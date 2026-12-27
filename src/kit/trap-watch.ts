/** Notices when this chaser has set off a trap. */
import { distanceM, type LatLng } from '../geo';
import type { Place } from '../places';
import { TRAPS } from '../settings';
import type { Mode } from './travel-mode';

export interface SetTrap { key: string; place: Place; at: 'station' | 'anywhere'; radiusM: number; setAt: number; manual?: boolean; firedAt?: number | null }

export class TrapWatch {
  private last: (LatLng & { at: number }) | null = null;
  /** When this phone came inside each trap's circle, or right beside its station. */
  private inside = new Map<string, number>();
  private trips: { from: string | null; to: string | null; left: number; at: number }[] = [];

  /**
   * Whether this chaser can set off each trap yet. Anyone already inside when it
   * is placed is ignored until they have been outside for a while. `from` is
   * when that was, and `outSince` is when they left. Plain data, so it can be saved.
   */
  readonly fair: Record<string, { from: number | null; outSince: number | null }>;

  /** Practice phones never lose GPS, so there, waiting anywhere in a station's circle counts as going in. */
  constructor(private practice = false, saved: TrapWatch['fair'] = {}) { this.fair = saved; }

  /** A location good enough to trust, straight from GPS. */
  feed(fix: LatLng & { at: number }) { this.last = fix; }
  /** A whole train journey, from the station they walked into to the one they walked out of. */
  trip(from: string | null, to: string | null, left: number, at: number) { this.trips.push({ from, to, left, at }); }

  /**
   * Where the trap was set off, or null if it wasn't. `lost` means GPS isn't
   * working, as happens underground. `nearest` is the station closest to a place.
   * Nothing goes off while they are on a train, and a bus can't set off a station trap.
   */
  touched(trap: SetTrap, now: number, lost: boolean, nearest: (p: LatLng) => string | null, mode: Mode = 'foot'): LatLng | null {
    const { place, radiusM } = trap;
    const station = trap.at === 'station';
    const fairFrom = this.fairFrom(trap, now);
    if (fairFrom === null) { this.inside.delete(trap.key); return null; }
    const setAt = Math.max(trap.setAt, fairFrom);
    if (mode === 'train' || (mode === 'bus' && station)) { this.inside.delete(trap.key); return null; }
    // Took a train from the station or to it, and is now off it.
    if (station && this.trips.some((t) => (t.from === place.name && t.left >= setAt) || (t.to === place.name && t.at >= setAt))) return place;
    if (!this.last) return null;
    const { lat, lng, at } = this.last;
    const here = { lat, lng };
    const away = distanceM(here, place);

    if (trap.manual) {
      // The runner decides when. It only works if someone is inside at that moment.
      const armed = trap.setAt + (this.practice ? TRAPS.practiceArmMs : TRAPS.armMs);
      return trap.firedAt && trap.firedAt >= armed && !lost && away <= radiusM && now - trap.firedAt < TRAPS.answerMs ? here : null;
    }

    if (away > (station && !this.practice ? Math.min(TRAPS.besideM, radiusM) : radiusM)) this.inside.delete(trap.key);
    else if (!this.inside.has(trap.key)) this.inside.set(trap.key, at);
    const since = this.inside.get(trap.key);
    const waited = since === undefined ? 0 : now - Math.max(since, setAt, trap.setAt + (station ? 0 : this.practice ? TRAPS.practiceArmMs : TRAPS.armMs));
    if (since !== undefined && waited >= (!station ? TRAPS.confirmMs : this.practice ? TRAPS.practiceBesideMs : TRAPS.besideForMs)) return here;

    // Went into the station: GPS was fine near the entrance, and then stopped.
    const wentIn = station && lost && away <= radiusM && at >= setAt && now - at >= TRAPS.lostForMs && nearest(here) === place.name;
    return wentIn ? here : null;
  }

  /** When this trap started to count for this chaser, or null if it doesn't yet. */
  private fairFrom({ key, place, radiusM, setAt }: SetTrap, now: number): number | null {
    if (!this.last) return this.fair[key]?.from ?? null;
    const inside = distanceM(this.last, place) <= radiusM;
    const f = (this.fair[key] ??= { from: inside ? null : setAt, outSince: null });
    if (f.from !== null) return f.from;
    if (inside) f.outSince = null;
    else {
      f.outSince ??= now;
      if (now - f.outSince >= (this.practice ? TRAPS.practiceAwayMs : TRAPS.awayMs)) f.from = now;
    }
    return f.from;
  }
}
