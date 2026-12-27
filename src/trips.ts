/**
 * Works out when the runner has used a train or bus, from GPS alone.
 *
 * Trains: the phone loses GPS near one station and finds it near another,
 * too far away to have walked. Buses: it moves faster than walking along the
 * stops of a route, including when it is stuck in traffic. Long trips may be spotted in parts, which cost the same.
 */
import { distanceM, type LatLng } from './geo';
import type { Pace } from './kit/travel-mode';
import type { Fix } from './net/room';
import { RULES, TRACKING, TRANSPORT as T } from './settings';
import type { BusRide, Network } from './transport';

export interface Trip {
  id: string;
  mode: 'train' | 'bus';
  label: string;
  cost: number;
  at: number;
  /** For buses. */
  stops?: number;
  /** Where it began and ended, and the name of the last station for trains. */
  from: LatLng;
  to: LatLng;
  station: string | null;
}

interface Ride { id: string; path: Fix[]; fastAt: number; fastCount: number; stops: number; bus: BusRide | null; /** Its best speed, averaged over half a minute. */ top?: number }
/** A bus ride that ended, in case the bus was only stuck in traffic. */
interface LastBus { id: string; bus: number; route: string; to: number; stops: number; fix: Fix }

export interface SpotterState { recent: Fix[]; ride: Ride | null; lastBus: LastBus | null }

export class TripSpotter {
  state: SpotterState;
  /** Charges the highest rate for everything. */
  topFares = false;

  constructor(private net: Network, private onTrip: (t: Trip) => void, saved?: SpotterState | null) {
    this.state = saved ?? { recent: [], ride: null, lastBus: null };
  }

  /** On a bus right now, as far as we can tell. */
  get onBus(): boolean { return !!this.state.ride?.stops; }

  /** Whether this looks like a bus, for traps. Trains beside a road can match a stop, but they go faster. */
  get pace(): Pace | null {
    const { ride, recent } = this.state;
    if (!ride) return null;
    // A train is slow at first too, so give it time to show its speed.
    const long = ride.path[ride.path.length - 1].at - ride.path[0].at >= T.busSureMs;
    const bus = long && ride.stops >= 2 && (ride.top ?? 0) <= T.busTopMps;
    return { kind: bus ? 'bus' : 'other', began: ride.path[0], fastNow: ride.fastAt === recent.at(-1)?.at };
  }

  feed(fix: Fix) {
    if (fix.acc > TRACKING.maxAccuracyM) return;
    const s = this.state;
    const prev = s.recent.at(-1);
    if (prev && fix.at <= prev.at) return;
    if (prev) {
      const metres = distanceM(prev, fix);
      const seconds = (fix.at - prev.at) / 1000;
      const speed = metres / seconds;
      const gap = seconds >= T.gapS || speed > T.impossibleMps;
      if (gap && metres >= T.minTripM && speed > T.walkMps) {
        this.endRide();
        this.train(prev, fix);
        s.recent = [fix];
        return;
      }
    }
    if (fix.acc > T.busAccuracyM) return;
    s.recent.push(fix);
    while (s.recent.length > 2 && fix.at - s.recent[1].at >= T.speedOverS * 1000) s.recent.shift();

    const first = s.recent[0];
    const span = (fix.at - first.at) / 1000;
    const far = distanceM(first, fix);
    // A phone between tall buildings can jump 100 metres while standing still.
    const jump = Math.max(...s.recent.slice(1).map((f, i) => distanceM(s.recent[i], f)));
    const fast = span >= T.speedOverS * 0.6 && far / span > T.vehicleMps && jump < far * T.jumpShare;
    if (fast && !s.ride) {
      s.ride = { id: String(first.at), path: [...s.recent], fastAt: fix.at, fastCount: s.recent.length, stops: 0, bus: null };
    } else if (s.ride) {
      s.ride.path.push(fix);
      if (fast) { s.ride.fastAt = fix.at; s.ride.fastCount = s.ride.path.length; }
    }
    if (!s.ride) return;
    if (fast) s.ride.top = Math.max(s.ride.top ?? 0, far / span);
    if (fast) this.countStops(s.ride);
    else if (fix.at - s.ride.fastAt > T.rideEndsAfterS * 1000) this.endRide();
  }

  private countStops(ride: Ride) {
    const bus = this.net.matchBus(ride.path.slice(0, ride.fastCount));
    if (!bus || bus.stops <= ride.stops) return;
    ride.stops = bus.stops;
    ride.bus = bus;
    // The same bus, moving again after a jam: add to the first trip instead.
    const before = this.state.lastBus;
    const joined = before && this.wasStuck(before, bus, ride) ? before : null;
    const stops = joined ? joined.stops + bus.to - joined.to : bus.stops;
    const id = joined?.id ?? ride.id;
    this.onTrip({
      id: `bus${id}`, mode: 'bus', at: Number(id), stops, station: null,
      from: this.net.busStop(bus.bus, joined ? Math.max(0, bus.to - stops) : bus.from), to: this.net.busStop(bus.bus, bus.to), cost: stops * (this.topFares ? RULES.fares.topPerStop : RULES.fares.busPerStop),
      label: `Bus ${joined?.route ?? bus.route}, ${stops} ${stops === 1 ? 'stop' : 'stops'}`,
    });
  }

  private wasStuck(before: LastBus, now: BusRide, ride: Ride): boolean {
    const seconds = (ride.path[0].at - before.fix.at) / 1000;
    const metres = distanceM(before.fix, ride.path[0]);
    return before.bus === now.bus && now.from >= before.to - 1 && now.to > before.to &&
      seconds <= T.jamUpToS && metres / seconds < T.jamMps;
  }

  private endRide() {
    const ride = this.state.ride;
    this.state.ride = null;
    if (ride?.bus) {
      const before = this.state.lastBus;
      const joined = before && this.wasStuck(before, ride.bus, ride) ? before : null;
      this.state.lastBus = {
        id: joined?.id ?? ride.id, bus: ride.bus.bus, route: joined?.route ?? ride.bus.route, to: ride.bus.to,
        stops: joined ? joined.stops + ride.bus.to - joined.to : ride.bus.stops, fix: ride.path[ride.fastCount - 1],
      };
    }
    // Some trains stay above ground and never lose GPS.
    if (ride && !ride.stops) this.train(ride.path[0], ride.path[ride.fastCount - 1]);
  }

  private train(from: Fix, to: Fix) {
    if (distanceM(from, to) < T.minTripM) return;
    const [a, b] = [from, to].map((p: LatLng) => this.net.nearestStation(p, T.stationRadiusM));
    if (a === null || b === null || a === b) return;
    const fare = this.net.faresFrom(a, this.topFares)[b];
    if (!fare) return;
    this.onTrip({
      id: `train${from.at}`, mode: 'train', at: to.at, cost: fare.cost,
      from: this.net.stations[a], to: this.net.stations[b], station: this.net.stations[b].name,
      label: `${this.net.stations[a].name} to ${this.net.stations[b].name}`,
    });
  }
}
