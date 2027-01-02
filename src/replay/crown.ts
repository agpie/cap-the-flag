/** A gold crown that turns slowly over whoever lasted longest, on the last screen. Drawn by hand, a strip at a time, so that it's solid from every side. */
const WIDE = 92, HIGH = 66, R = 31, BAND = 10, TOOTH = 21, POINTS = 6, TILT = 0.27;
const GAP = 7;

export class Crown {
  readonly el = document.createElement('canvas');
  /** How far down the screen its bottom edge is, how fast it's going up, and how far round it has turned. */
  private y = -20; private rising = 0; private turn = 0; private last = 0;
  constructor() { this.el.className = 'film-crown'; this.el.setAttribute('aria-hidden', 'true'); this.el.style.width = `${WIDE}px`; this.el.style.height = `${HIGH}px`; }
  /** How much room it needs over the board. */
  static readonly room = HIGH - 14;
  /** Off the top of the screen, ready to come down. */
  reset() { this.y = -20; this.rising = 0; this.last = 0; }

  /** Moves it on a little. It floats down to just over `top`, or shoots back up if it isn't wanted. */
  step(wanted: boolean, top: number, now: number, calm: boolean) {
    const secs = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0, to = top - GAP;
    this.last = now;
    if (calm) { this.y = wanted ? to : -20; this.turn = 0.25; }
    else if (wanted) { this.rising = 0; this.y += (to - this.y) * (1 - Math.exp(-secs * 3)); this.turn += secs * (1.1 + Math.min(5, Math.abs(to - this.y) / 40)); }
    else if (this.y > -20) { this.rising += 2_400 * secs; this.y = Math.max(-20, this.y - this.rising * secs); this.turn += secs * 9; }
    const away = this.y <= -20;
    this.el.hidden = away;
    if (away) return;
    this.el.style.transform = `translate(-50%, ${(this.y - HIGH + (calm ? 0 : 4.5 * Math.sin(now / 620))).toFixed(1)}px)`;
    this.draw();
  }
  private draw() {
    const k = Math.min(3, devicePixelRatio || 1), c = this.el.getContext('2d')!;
    if (this.el.width !== Math.round(WIDE * k)) { this.el.width = Math.round(WIDE * k); this.el.height = Math.round(HIGH * k); }
    c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, WIDE, HIGH);
    const each = (Math.PI * 2) / (POINTS * 8), base = HIGH - 5 - R * TILT;
    /** Somewhere on it: how far round, and how far up. It's a little wider at the top. */
    const at = (a: number, up: number): [number, number] => { const r = R * (0.94 + 0.006 * up); return [WIDE / 2 + r * Math.cos(a), base + r * TILT * Math.sin(a) - up]; };
    const tall = (i: number) => { const p = ((i % 8) + 8) % 8; return BAND + 3 + TOOTH * (1 - Math.abs(p - 4) / 4); };
    // The light comes from the upper left.
    const gold = (a: number, inside: boolean) => { const l = Math.max(0, Math.cos(a - 2.2)), v = inside ? 0.5 + 0.12 * l : 0.74 + 0.26 * l; return `rgb(${Math.round(255 * v)},${Math.round((inside ? 168 : 194) * v)},${Math.round((l > 0.8 && !inside ? 60 : 22) * v)})`; };
    const strip = (i: number, lowA: number, lowB: number, highA: number, highB: number, ink: string) => { const a = this.turn + i * each, b = a + each * 1.06, p = [at(a, lowA), at(b, lowB), at(b, highB), at(a, highA)]; c.fillStyle = ink; c.beginPath(); p.forEach(([x, y], n) => (n ? c.lineTo(x, y) : c.moveTo(x, y))); c.fill(); };
    const all = Array.from({ length: POINTS * 8 }, (_, i) => ({ i, a: this.turn + (i + 0.5) * each }));
    // The far side first, and then the near side over it.
    for (const near of [false, true]) {
      for (const { i, a } of all) if (Math.sin(a) >= 0 === near) { strip(i, 0, 0, tall(i), tall(i + 1), gold(a, !near)); if (near) { strip(i, 0, 0, 2.2, 2.2, '#b37a06'); strip(i, BAND - 1.6, BAND - 1.6, BAND, BAND, '#b37a06'); } }
      for (let n = 0; n < POINTS; n++) {
        const tip = this.turn + (n * 8 + 4) * each, gem = this.turn + n * 8 * each;
        if (Math.sin(tip) >= 0 === near) { const [x, y] = at(tip, BAND + 3 + TOOTH); c.fillStyle = near ? '#fff' : '#d9d2c0'; c.beginPath(); c.arc(x, y - 1, 3.5, 0, 7); c.fill(); }
        if (near && Math.sin(gem) > 0.12) { const [x, y] = at(gem, BAND / 2); c.fillStyle = n % 2 ? '#1b3fa0' : '#c4161c'; c.beginPath(); c.ellipse(x, y, 3.1 * Math.sin(gem), 2.5, 0, 0, 7); c.fill(); }
      }
    }
  }
}
