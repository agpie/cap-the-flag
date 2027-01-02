/** Zone 1's stations and bus routes, and what it costs to use them. */
import { distanceM, travel, type LatLng } from './geo';
import { RULES, TRANSPORT } from './settings';

type Kind = 'deep' | 'sub' | 'other';
export interface TransportData {
  made: string;
  lines: Record<string, { name: string; kind: Kind }>;
  /** Name, latitude, longitude. */
  stations: [string, number, number][];
  /** Two stations, minutes between them, and the line. */
  edges: [number, number, number, string][];
  /** The same, then the letter on top of the stop, or ''. */
  stops: [string, number, number, string?][];
  /** Each direction of each route, as stops in order. */
  buses: { route: string; stops: number[]; /** Where it says it's going, which can be off the map. */ to?: string }[];
}

/** One line's part of a train trip. */
export interface Leg { line: string; name: string; from: string; to: string; cost: number }
export interface RailLeg { line: string; name: string; stations: (LatLng & { name: string })[] }
export interface Fare { cost: number; minutes: number }
export interface BusStopFare { stop: number; stops: number; cost: number; routes: string[] }
export interface BusRide {
  route: string;
  stops: number;
  /** Which direction of which route, and where on it the ride began and ended. */
  bus: number;
  from: number;
  to: number;
}

const RATE: Record<Kind, number> = {
  deep: RULES.fares.deepPerMin, sub: RULES.fares.subsurfacePerMin, other: RULES.fares.otherRailPerMin,
};

export class Network {
  readonly stations: (LatLng & { name: string })[];
  readonly stops: (LatLng & { name: string; letter: string })[];
  /** The edge of the map: a loop drawn around every Zone 1 station. */
  readonly edge: LatLng[];
  private links: { to: number; cost: number; minutes: number; line: string }[][];
  private routesAt = new Map<number, { bus: number; at: number }[]>();
  private fares = new Map<string, { fares: (Fare | null)[]; before: number[] }>();
  private linesOf: Set<string>[];

  constructor(private data: TransportData) {
    const place = ([name, lat, lng]: [string, number, number]) => ({ name, lat, lng });
    this.stations = data.stations.map(place);
    this.stops = data.stops.map(([name, lat, lng, letter = '']) => ({ name, lat, lng, letter }));
    this.links = this.stations.map(() => []);
    this.linesOf = this.stations.map(() => new Set());
    for (const [a, b, minutes, line] of data.edges) {
      const cost = minutes * RATE[data.lines[line].kind];
      for (const s of [a, b]) this.linesOf[s].add(data.lines[line].name);
      this.links[a].push({ to: b, cost, minutes, line });
      this.links[b].push({ to: a, cost, minutes, line });
    }
    data.buses.forEach((b, bus) => b.stops.forEach((s, at) => {
      if (!this.routesAt.has(s)) this.routesAt.set(s, []);
      this.routesAt.get(s)!.push({ bus, at });
    }));
    this.edge = loopAround(this.stations.filter((_, i) => this.links[i].length), TRANSPORT.zoneMarginM);
  }

  nearestStation(p: LatLng, within: number): number | null {
    let best: number | null = null;
    let bestD = within;
    this.stations.forEach((s, i) => {
      const d = this.links[i].length ? distanceM(s, p) : Infinity;
      if (d <= bestD) { best = i; bestD = d; }
    });
    return best;
  }

  /** The names of the lines through a station. */
  linesAt(station: string): string[] {
    const i = this.stations.findIndex((s) => s.name === station);
    return i < 0 ? [] : [...this.linesOf[i]].sort();
  }
  /** The bus routes that call at a stop. */
  routesOf(stop: number): string[] { return [...new Set((this.routesAt.get(stop) ?? []).map((r) => this.data.buses[r.bus].route))]; }
  /** Whether trains go anywhere from a station. */
  hasTrains(station: number): boolean { return this.links[station].length > 0; }
  busStop(bus: number, at: number): LatLng & { name: string } { return this.stops[this.data.buses[bus].stops[at]]; }

  /** The cheapest fare from one station to every other. `top` charges the highest rate on every line. */
  faresFrom(start: number, top = false): (Fare | null)[] { return this.routesFrom(start, top).fares; }

  private routesFrom(start: number, top: boolean) {
    const saved = this.fares.get(`${start}${top}`);
    if (saved) return saved;
    const best: (Fare | null)[] = this.stations.map(() => null);
    /** The station before each one, on the cheapest way there. */
    const before: number[] = this.stations.map(() => -1);
    const done = new Set<number>();
    best[start] = { cost: 0, minutes: 0 };
    for (;;) {
      let at = -1;
      best.forEach((f, i) => { if (f && !done.has(i) && (at < 0 || f.cost < best[at]!.cost)) at = i; });
      if (at < 0) break;
      done.add(at);
      for (const l of this.links[at]) {
        const cost = best[at]!.cost + (top ? l.minutes * RULES.fares.deepPerMin : l.cost);
        const minutes = best[at]!.minutes + l.minutes;
        const old = best[l.to];
        if (!old || cost < old.cost || (cost === old.cost && minutes < old.minutes)) { best[l.to] = { cost, minutes }; before[l.to] = at; }
      }
    }
    const fares = best.map((f) => f && { cost: Math.round(f.cost), minutes: f.minutes });
    const out = { fares, before };
    this.fares.set(`${start}${top}`, out);
    return out;
  }

  /** The cheapest way between two stations, line by line, changing as little as it can. */
  legs(from: number, to: number, top = false): Leg[] { return this.way(from, to, top).map(({ stations: _, ...leg }) => leg); }
  private way(from: number, to: number, top: boolean): (Leg & { stations: number[] })[] {
    const { before } = this.routesFrom(from, top);
    const way = [to];
    while (way[0] !== from) { if (before[way[0]] < 0) return []; way.unshift(before[way[0]]); }
    const price = (l: { cost: number; minutes: number }) => (top ? l.minutes * RULES.fares.deepPerMin : l.cost);
    /** Each hop: its price, and every line that would do. Lines sharing a track can differ by half a minute, which isn't worth a change. */
    const hops = way.slice(1).map((next, i) => {
      const links = this.links[way[i]].filter((l) => l.to === next);
      const best = links.reduce((a, b) => (price(b) < price(a) ? b : a));
      const kind = (line: string) => this.data.lines[line].kind;
      return { cost: price(best), lines: links.filter((l) => kind(l.line) === kind(best.line)).map((l) => l.line) };
    });
    const out: (Leg & { stations: number[] })[] = [];
    for (let i = 0; i < hops.length;) {
      const far = (line: string) => { let n = i; while (n < hops.length && hops[n].lines.includes(line)) n++; return n; };
      const line = hops[i].lines.reduce((a, b) => (far(b) > far(a) ? b : a));
      const end = far(line);
      out.push({ line, name: this.data.lines[line].name, from: this.stations[way[i]].name, to: this.stations[way[end]].name, cost: Math.round(hops.slice(i, end).reduce((n, h) => n + h.cost, 0)), stations: way.slice(i, end + 1) });
      i = end;
    }
    return out;
  }
  /** The lines behind a train trip in the runner's list. Empty if its price can't be explained. */
  legsOf(label: string, cost: number): Leg[] {
    const [from, to] = label.split(' to ').map((name) => this.stations.findIndex((s) => s.name === name));
    if (!(from >= 0) || !(to >= 0)) return [];
    for (const top of [false, true]) {
      const legs = this.legs(from, to, top);
      if (legs.reduce((n, l) => n + l.cost, 0) === cost) return legs;
    }
    return [];
  }

  /** Every station a train trip went through, line by line. If its price doesn't say which way they went, it's the cheapest way. */
  rail(label: string, cost: number): RailLeg[] {
    const [from, to] = label.split(' to ').map((name) => this.stations.findIndex((s) => s.name === name));
    if (!(from >= 0) || !(to >= 0) || from === to) return [];
    const ways = [false, true].map((top) => this.way(from, to, top));
    return (ways.find((w) => w.reduce((n, l) => n + l.cost, 0) === cost) ?? ways[0]).map(({ line, name, stations }) => ({ line, name, stations: stations.map((s) => this.stations[s]) }));
  }

  /** The likeliest train between two places, for someone who went out of sight near one station and turned up near another. */
  guess(a: LatLng, b: LatLng, within = 450): RailLeg[] {
    const [from, to] = [this.nearestStation(a, within), this.nearestStation(b, within)];
    return from === null || to === null || from === to ? [] : this.way(from, to, false).map(({ line, name, stations }) => ({ line, name, stations: stations.map((s) => this.stations[s]) }));
  }

  /** Every stop reachable on one bus from the stops near here. */
  busesFrom(here: LatLng, within: number, hour: number, perStop: number = RULES.fares.busPerStop): { fares: BusStopFare[]; lines: LatLng[][][] } {
    const night = hour < 5;
    const best = new Map<number, BusStopFare>();
    const lines: LatLng[][][] = [];
    const used = new Map<number, number>();
    this.stops.forEach((s, i) => {
      if (distanceM(s, here) > within) return;
      for (const { bus, at } of this.routesAt.get(i) ?? []) {
        if (/^N\d/.test(this.data.buses[bus].route) && !night) continue;
        // Boarding at the last of several nearby stops is cheapest.
        used.set(bus, Math.max(used.get(bus) ?? 0, at));
      }
    });
    for (const [bus, from] of used) {
      const { route, stops } = this.data.buses[bus];
      const ahead = stops.slice(from + 1);
      if (!ahead.length) continue;
      lines.push([stops.slice(from).map((s) => this.stops[s])]);
      ahead.forEach((stop, n) => {
        const fare = { stop, stops: n + 1, cost: (n + 1) * perStop, routes: [route] };
        const old = best.get(stop);
        if (!old || fare.cost < old.cost) best.set(stop, fare);
        else if (fare.cost === old.cost && !old.routes.includes(route)) old.routes.push(route);
      });
    }
    return { fares: [...best.values()], lines };
  }

  /** Which bus a path at vehicle speed followed, and how many stops it went. */
  matchBus(path: readonly LatLng[]): BusRide | null {
    if (path.length < 2) return null;
    // When the path first came close to each stop, as a position along it.
    const passed = new Map<number, number>();
    const last = path[path.length - 1];
    const box = bounds(path, 100);
    this.stops.forEach((s, i) => {
      if (s.lat < box.s || s.lat > box.n || s.lng < box.w || s.lng > box.e) return;
      let near = Infinity, when = -1;
      for (let k = 1; k < path.length; k++) {
        const { d, t } = toSegment(s, path[k - 1], path[k]);
        if (d < near) { near = d; when = k - 1 + t; }
      }
      if (near <= TRANSPORT.stopRadiusM) passed.set(i, when);
      // The bus slows for its last stop, so count one it is just arriving at.
      else if (distanceM(s, last) <= TRANSPORT.stopRadiusM * 1.7) passed.set(i, path.length);
    });
    let best: (BusRide & { began: number }) | null = null;
    const tried = new Set<number>();
    for (const i of passed.keys()) for (const { bus } of this.routesAt.get(i) ?? []) tried.add(bus);
    for (const bus of tried) {
      const { route, stops } = this.data.buses[bus];
      for (let from = 0; from < stops.length - 1; from++) {
        const began = passed.get(stops[from]);
        if (began === undefined) continue;
        let to = from, time = began, missed = 0;
        for (let j = from + 1; j < stops.length && missed < 2; j++) {
          const when = passed.get(stops[j]);
          if (when === undefined || when < time) { missed++; continue; }
          to = j; time = when; missed = 0;
        }
        if (to === from) continue;
        const count = to - from;
        if (!best || count > best.stops || (count === best.stops && began < best.began)) {
          best = { route, stops: count, bus, from, to, began };
        }
        // Later starting points on this stretch can only be shorter.
        from = to - 1;
      }
    }
    return best && { route: best.route, stops: best.stops, bus: best.bus, from: best.from, to: best.to };
  }

  /** Every stop, with what's written on it. It says where most of its buses go. */
  signs(): (LatLng & { name: string; letter: string; towards: string; routes: string[] })[] {
    return this.stops.map((s, i) => {
      const to = new Map<string, number>();
      for (const { bus } of this.routesAt.get(i) ?? []) { const b = this.data.buses[bus]; if (b.to) to.set(b.to, (to.get(b.to) ?? 0) + (/^N\d/.test(b.route) ? 0.1 : 1)); }
      const name = shortStop(s.name), towards = [...to].sort((a, b) => b[1] - a[1]).find(([t]) => t !== name)?.[0] ?? '';
      return { ...s, name, towards, routes: this.routesOf(i).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) };
    });
  }
  /** Every ride of up to this many stops from one stop, as the stops along it. */
  ridesFrom(stop: number, most: number): ((LatLng & { name: string })[] & { route: string })[] {
    return (this.routesAt.get(stop) ?? []).flatMap(({ bus, at }) => { const { route, stops } = this.data.buses[bus]; return Array.from({ length: Math.min(most, stops.length - 1 - at) }, (_, n) => Object.assign(stops.slice(at, at + n + 2).map((s) => this.stops[s]), { route })); });
  }
  /** The stops where someone got on and off a bus, from its number, how many stops they went, and roughly where they were. Null if it doesn't go that way. */
  busEnds(route: string, a: LatLng, b: LatLng, stops: number, within = 110): { ends: [LatLng & { name: string; letter: string }, LatLng & { name: string; letter: string }]; sign: string } | null {
    let best: { m: number; from: number; to: number; sign: string } | null = null;
    for (const bus of this.data.buses) {
      if (bus.route !== route) continue;
      const near = (p: LatLng) => bus.stops.flatMap((s, at) => { const m = distanceM(this.stops[s], p); return m < within ? [{ s, at, m }] : []; }), ons = near(a), offs = near(b);
      for (const on of ons) for (const off of offs) {
        const m = on.m + off.m + Math.abs(off.at - on.at - stops) * 60;
        if (off.at > on.at && (!best || m < best.m)) best = { m, from: on.s, to: off.s, sign: bus.to ?? '' };
      }
    }
    return best && { ends: [this.stops[best.from], this.stops[best.to]], sign: best.sign };
  }

  insideZone(p: LatLng): boolean { return inLoop(this.edge, p); }
}

/** TfL's names for stops can have a landmark after them, and stray spaces. */
export const shortStop = (name: string) => name.split(/ +\/ /)[0].replace(/ +/g, ' ');

export function inLoop(edge: readonly LatLng[], p: LatLng): boolean {
  let inside = false;
  for (let i = 0, j = edge.length - 1; i < edge.length; j = i++) {
    const [a, b] = [edge[i], edge[j]];
    if (a.lat > p.lat !== b.lat > p.lat && p.lng < ((b.lng - a.lng) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lng) inside = !inside;
  }
  return inside;
}

function bounds(path: readonly LatLng[], margin: number) {
  const dLat = margin / 111_000, dLng = margin / 69_000;
  return {
    s: Math.min(...path.map((p) => p.lat)) - dLat, n: Math.max(...path.map((p) => p.lat)) + dLat,
    w: Math.min(...path.map((p) => p.lng)) - dLng, e: Math.max(...path.map((p) => p.lng)) + dLng,
  };
}

/** Distance from a point to a short line, and how far along it that is. */
function toSegment(p: LatLng, a: LatLng, b: LatLng) {
  const k = Math.cos((a.lat * Math.PI) / 180);
  const [bx, by] = [(b.lng - a.lng) * k, b.lat - a.lat];
  const [px, py] = [(p.lng - a.lng) * k, p.lat - a.lat];
  const len = bx * bx + by * by;
  const t = len ? Math.max(0, Math.min(1, (px * bx + py * by) / len)) : 0;
  return { d: distanceM(p, { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t }), t };
}

/** The tightest loop that stays `margin` metres outside every point. */
export function loopAround(points: readonly LatLng[], margin: number): LatLng[] {
  const ring = points.flatMap((p) => Array.from({ length: 12 }, (_, i) => travel(p, i * 30, margin)));
  ring.sort((a, b) => a.lng - b.lng || a.lat - b.lat);
  const cross = (o: LatLng, a: LatLng, b: LatLng) => (a.lng - o.lng) * (b.lat - o.lat) - (a.lat - o.lat) * (b.lng - o.lng);
  const half = (ps: LatLng[]) => {
    const out: LatLng[] = [];
    for (const p of ps) {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(ring), ...half([...ring].reverse())];
}

/** Loads Zone 1, or with `wide`, Zones 1 and 2. */
export async function loadNetwork(wide = false): Promise<Network> {
  const r = await fetch(new URL(wide ? 'transport-2.json' : 'transport.json', document.baseURI));
  if (!r.ok) throw new Error(`transport data: ${r.status}`);
  return new Network((await r.json()) as TransportData);
}
