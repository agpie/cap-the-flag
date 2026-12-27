/**
 * Works out when the runner has used a train or bus, from GPS alone.
 *
 * Trains: the phone loses GPS near one station and finds it near another,
 * too far away to have walked. Buses: it moves faster than walking along the
 * stops of a route. Long trips may be spotted in parts, which cost the same.
 */
import { distanceM, type LatLng } from './geo';
import type { Fix } from './net/room';
import { RULES, TRACKING, TRANSPORT as T } from './settings';
import type { Network } from './transport';

export interface Trip { id: string; mode: 'train' | 'bus'; label: string; cost: number; at: number }

interface Ride { id: string; path: Fix[]; fastAt: number; fastCount: number; stops: number }

export interface SpotterState { recent: Fix[]; ride: Ride | null }

export class TripSpotter {
  state: SpotterState;

  constructor(private net: Network, private onTrip: (t: Trip) => void, saved?: SpotterState | null) {
    this.state = saved ?? { recent: [], ride: null };
  }

  /** On a bus right now, as far as we can tell. */
  get onBus(): boolean { return !!this.state.ride?.stops; }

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
    s.recent.push(fix);
    while (s.recent.length > 2 && fix.at - s.recent[1].at >= T.speedOverS * 1000) s.recent.shift();

    const first = s.recent[0];
    const span = (fix.at - first.at) / 1000;
    const fast = span >= T.speedOverS * 0.6 && distanceM(first, fix) / span > T.vehicleMps;
    if (fast && !s.ride) {
      s.ride = { id: String(first.at), path: [...s.recent], fastAt: fix.at, fastCount: s.recent.length, stops: 0 };
    } else if (s.ride) {
      s.ride.path.push(fix);
      if (fast) { s.ride.fastAt = fix.at; s.ride.fastCount = s.ride.path.length; }
    }
    if (!s.ride) return;
    if (fast) this.countStops(s.ride);
    else if (fix.at - s.ride.fastAt > T.rideEndsAfterS * 1000) this.endRide();
  }

  private countStops(ride: Ride) {
    const bus = this.net.matchBus(ride.path.slice(0, ride.fastCount));
    if (!bus || bus.stops <= ride.stops) return;
    ride.stops = bus.stops;
    this.onTrip({
      id: `bus${ride.id}`, mode: 'bus', at: Number(ride.id), cost: bus.stops * RULES.fares.busPerStop,
      label: `Bus ${bus.route}, ${bus.stops} ${bus.stops === 1 ? 'stop' : 'stops'}`,
    });
  }

  private endRide() {
    const ride = this.state.ride;
    this.state.ride = null;
    // Some trains stay above ground and never lose GPS.
    if (ride && !ride.stops) this.train(ride.path[0], ride.path[ride.fastCount - 1]);
  }

  private train(from: Fix, to: Fix) {
    if (distanceM(from, to) < T.minTripM) return;
    const [a, b] = [from, to].map((p: LatLng) => this.net.nearestStation(p, T.stationRadiusM));
    if (a === null || b === null || a === b) return;
    const fare = this.net.faresFrom(a)[b];
    if (!fare) return;
    this.onTrip({
      id: `train${from.at}`, mode: 'train', at: to.at, cost: fare.cost,
      label: `${this.net.stations[a].name} to ${this.net.stations[b].name}`,
    });
  }
}
