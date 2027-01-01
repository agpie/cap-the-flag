/** Real streets to walk made-up games along. public/streets.json has walking routes between well-known places, and where two routes share a corner they join up. */
import { distanceM, type LatLng } from '../geo';

export class Streets {
  readonly nodes: LatLng[] = [];
  private next: { to: number; m: number }[][] = [];
  private ids = new Map<string, number>();
  constructor(walks: Record<string, [number, number][]>) {
    for (const line of Object.values(walks)) {
      let last = -1;
      for (const [lat, lng] of line) {
        const key = `${lat},${lng}`;
        let id = this.ids.get(key);
        if (id === undefined) { id = this.nodes.push({ lat, lng }) - 1; this.ids.set(key, id); this.next.push([]); }
        if (last >= 0 && last !== id && !this.next[last].some((e) => e.to === id)) { const m = distanceM(this.nodes[last], this.nodes[id]); this.next[last].push({ to: id, m }); this.next[id].push({ to: last, m }); }
        last = id;
      }
    }
  }
  nearest(p: LatLng): number { let best = 0, m = Infinity; this.nodes.forEach((n, i) => { const d = distanceM(n, p); if (d < m) { m = d; best = i; } }); return best; }
  private far = new Float64Array(0);
  private before = new Int32Array(0);
  /** How far everywhere within reach is. It stops early once it gets to `goal`. */
  reach(from: number, most = Infinity, goal = -1): [node: number, m: number][] {
    if (this.far.length !== this.nodes.length) { this.far = new Float64Array(this.nodes.length); this.before = new Int32Array(this.nodes.length); }
    const { far, before } = this, out: [number, number][] = [], heap: [number, number][] = [[0, from]];
    far.fill(Infinity); far[from] = 0; before[from] = -1;
    const push = (x: [number, number]) => { let i = heap.push(x) - 1; while (i) { const up = (i - 1) >> 1; if (heap[up][0] <= heap[i][0]) break; [heap[up], heap[i]] = [heap[i], heap[up]]; i = up; } };
    const pop = () => { const top = heap[0], end = heap.pop()!; if (heap.length) { heap[0] = end; for (let i = 0; ;) { const l = i * 2 + 1, r = l + 1; let s = i; if (l < heap.length && heap[l][0] < heap[s][0]) s = l; if (r < heap.length && heap[r][0] < heap[s][0]) s = r; if (s === i) break; [heap[s], heap[i]] = [heap[i], heap[s]]; i = s; } } return top; };
    while (heap.length) {
      const [m, at] = pop();
      if (m > far[at]) continue;
      out.push([at, m]);
      if (at === goal) break;
      for (const e of this.next[at]) { const d = m + e.m; if (d <= most && d < far[e.to]) { far[e.to] = d; before[e.to] = at; push([d, e.to]); } }
    }
    return out;
  }
  path(from: number, to: number): { nodes: number[]; m: number } | null {
    this.reach(from, Infinity, to);
    if (this.far[to] === Infinity) return null;
    const nodes = [to];
    while (nodes[0] !== from) nodes.unshift(this.before[nodes[0]]);
    return { nodes, m: this.far[to] };
  }
}
