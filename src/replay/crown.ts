/** A flat gold crown that turns over whoever lasted longest, on the last screen. It's seen straight on, like the board under it. */
const WIDE = 46, HIGH = 36, R = 18, BAND = 7, TOOTH = 15, POINTS = 5, STEPS = 8;
const GAP = 7;
/** The side facing us, the band along the bottom of it, and the far side. */
const GOLD = '#ffc21a', BASE = '#e09a00', BACK = '#a86c00', EDGE = '#10162b';

export class Crown {
  readonly el = document.createElement('canvas');
  /** How far down the screen its bottom edge is, how fast it's going up, and how far round it has turned. */
  private y = -12; private rising = 0; private turn = 0; private last = 0;
  constructor() { this.el.className = 'film-crown'; this.el.setAttribute('aria-hidden', 'true'); this.el.style.width = `${WIDE}px`; this.el.style.height = `${HIGH}px`; }
  /** How much room it needs over the board. */
  static readonly room = HIGH - 4;
  /** Off the top of the screen, ready to come down. */
  reset() { this.y = -12; this.rising = 0; this.last = 0; }

  /** Moves it on a little. It floats down to just over `top`, or shoots back up if it isn't wanted. */
  step(wanted: boolean, top: number, now: number, calm: boolean) {
    const secs = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0, to = top - GAP;
    this.last = now;
    if (calm) { this.y = wanted ? to : -12; this.turn = Math.PI / 2 - Math.PI / POINTS; }
    else if (wanted) { this.rising = 0; this.y += (to - this.y) * (1 - Math.exp(-secs * 3)); this.turn += secs * (1.1 + Math.min(5, Math.abs(to - this.y) / 40)); }
    else if (this.y > -12) { this.rising += 2_400 * secs; this.y = Math.max(-12, this.y - this.rising * secs); this.turn += secs * 9; }
    const away = this.y <= -12;
    this.el.hidden = away;
    if (away) return;
    this.el.style.transform = `translate(-50%, ${(this.y - HIGH + (calm ? 0 : 3 * Math.sin(now / 620))).toFixed(1)}px)`;
    this.draw();
  }
  private draw() {
    const k = Math.min(3, devicePixelRatio || 1), c = this.el.getContext('2d')!;
    if (this.el.width !== Math.round(WIDE * k)) { this.el.width = Math.round(WIDE * k); this.el.height = Math.round(HIGH * k); }
    c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, WIDE, HIGH); c.lineJoin = 'round';
    const each = (Math.PI * 2) / (POINTS * STEPS), base = HIGH - 4;
    /** Somewhere on it. Seen straight on, going round only moves it from side to side. */
    const at = (a: number, up: number): [number, number] => [WIDE / 2 + R * (1 + 0.006 * up) * Math.cos(a), base - up];
    const tall = (i: number) => { const p = ((i % STEPS) + STEPS) % STEPS; return BAND + 4 + TOOTH * (1 - Math.abs(p - STEPS / 2) / (STEPS / 2)); };
    /** One half of it, as a single shape, from the left edge round to the right. */
    const half = (near: boolean) => {
      const rim = Array.from({ length: POINTS * STEPS * 4 + 1 }, (_, n) => { const a = near ? Math.PI - (n / (POINTS * STEPS * 4)) * Math.PI : Math.PI + (n / (POINTS * STEPS * 4)) * Math.PI, i = (a - this.turn) / each, low = Math.floor(i); return at(a, tall(low) + (tall(low + 1) - tall(low)) * (i - low)); });
      c.beginPath(); c.moveTo(...at(Math.PI, 0)); for (const p of rim) c.lineTo(...p); c.lineTo(...at(0, 0)); c.closePath();
    };
    // A dark edge round the whole thing, like the board's, and then flat colour.
    for (const near of [false, true]) { half(near); c.strokeStyle = EDGE; c.lineWidth = 4; c.stroke(); }
    half(false); c.fillStyle = BACK; c.fill();
    half(true); c.strokeStyle = EDGE; c.lineWidth = 1.2; c.stroke(); c.fillStyle = GOLD; c.fill();
    c.fillStyle = BASE; c.fillRect(WIDE / 2 - R, base - BAND + 1, R * 2, BAND - 1);
  }
}
