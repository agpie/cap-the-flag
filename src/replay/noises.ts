/** Small sounds for when the camera is close: footsteps, a camera's shutter, trains, and whatever a trap does. All made on the spot, so there's nothing to download. */
import type { Sounds } from '../device';

type Ramp = [at: number, value: number][];
export class Noises {
  private hiss: AudioBuffer | null = null;
  private bed: { stop: () => void; kind: string } | null = null;
  constructor(private sounds: Sounds) {}

  private get ctx() { return this.sounds.running; }
  private static shape(p: AudioParam, from: number, ramp: Ramp) { ramp.forEach(([at, v], i) => (i ? p.exponentialRampToValueAtTime(Math.max(1e-4, v), from + at) : p.setValueAtTime(Math.max(1e-4, v), from + at))); }
  private out(ctx: AudioContext, loud: Ramp, from: number, pan = 0) {
    const g = ctx.createGain(), p = ctx.createStereoPanner?.();
    Noises.shape(g.gain, from, loud);
    if (p) { p.pan.value = Math.max(-0.8, Math.min(0.8, pan)); g.connect(p).connect(ctx.destination); } else g.connect(ctx.destination);
    return g;
  }
  /** A burst of hiss through a filter, which is most of what footsteps, wind and bangs are. */
  private rush(kind: BiquadFilterType, hz: Ramp, loud: Ramp, { wait = 0, q = 1, pan = 0 } = {}) {
    const { ctx } = this;
    if (!ctx) return;
    if (!this.hiss || this.hiss.sampleRate !== ctx.sampleRate) { this.hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = this.hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), from = ctx.currentTime + wait;
    s.buffer = this.hiss; s.loop = true; f.type = kind; f.Q.value = q;
    Noises.shape(f.frequency, from, hz);
    s.connect(f).connect(this.out(ctx, loud, from, pan)); s.start(from, Math.random()); s.stop(from + loud.at(-1)![0] + 0.05);
  }
  private note(type: OscillatorType, hz: Ramp, loud: Ramp, { wait = 0, pan = 0 } = {}) {
    const { ctx } = this;
    if (!ctx) return;
    const o = ctx.createOscillator(), from = ctx.currentTime + wait;
    o.type = type; Noises.shape(o.frequency, from, hz);
    o.connect(this.out(ctx, loud, from, pan)); o.start(from); o.stop(from + loud.at(-1)![0] + 0.05);
  }

  /** One foot on the pavement. `pan` is which side of the screen it's on, and `near` is how close, from 0 to 1. */
  step(pan: number, near: number) {
    const hz = 260 + Math.random() * 160, k = near * (0.8 + Math.random() * 0.4);
    this.rush('bandpass', [[0, hz * 2.2], [0.07, hz]], [[0, 0.5 * k], [0.02, 0.22 * k], [0.09, 0.001]], { q: 0.9, pan });
    this.rush('highpass', [[0, 2_600], [0.05, 2_200]], [[0, 0.035 * k], [0.045, 0.001]], { wait: 0.012, pan });
  }
  thud(near = 1) { this.note('sine', [[0, 120], [0.14, 48]], [[0, 0.5 * near], [0.18, 0.001]]); this.step(0, near); }
  /** Two low beats, for when someone is being followed. */
  heart(near = 1) { for (const [wait, k] of [[0, 1], [0.17, 0.7]]) this.note('sine', [[0, 74], [0.13, 42]], [[0, 0.55 * near * k], [0.16, 0.001]], { wait }); }
  shutter() { for (const [wait, hz] of [[0, 3_200], [0.085, 2_300]]) this.rush('bandpass', [[0, hz], [0.03, hz * 0.8]], [[0, 0.55], [0.035, 0.001]], { wait, q: 1.6 }); }
  /** The camera flying from one clip to the next. */
  fly(secs: number) { this.rush('bandpass', [[0, 240], [secs * 0.5, 900], [secs, 260]], [[0, 0.001], [secs * 0.5, 0.075], [secs, 0.001]], { q: 0.7 }); }
  scuff() { this.rush('bandpass', [[0, 900], [0.22, 2_000]], [[0, 0.02], [0.06, 0.22], [0.24, 0.001]], { q: 0.8 }); }
  cloth() { this.rush('bandpass', [[0, 500], [0.5, 1_100]], [[0, 0.01], [0.12, 0.16], [0.5, 0.001]], { q: 0.6 }); }
  /** A bus letting its air out as the doors open. */
  air() { this.rush('highpass', [[0, 3_400], [0.7, 1_900]], [[0, 0.001], [0.05, 0.16], [0.7, 0.001]], { q: 0.7 }); }
  bell() { for (const [hz, wait] of [[1_568, 0], [1_245, 0.16]]) this.note('sine', [[0, hz], [0.5, hz]], [[0, 0.16], [0.55, 0.001]], { wait }); }
  doors() { [659, 523, 659].forEach((hz, i) => this.note('triangle', [[0, hz], [0.2, hz]], [[0, 0.14], [0.2, 0.001]], { wait: i * 0.14 })); }

  /** What each kind of trap sounds like. */
  scene(what: string) {
    const sparkle = (n: number, low: number, over: number, loud: number) => { for (let i = 0; i < n; i++) { const hz = low * (1 + Math.random()); this.note('sine', [[0, hz], [0.2, hz]], [[0, loud], [0.22, 0.001]], { wait: Math.random() * over, pan: Math.random() - 0.5 }); } };
    switch (what) {
      case 'coins': sparkle(22, 2_300, 1.9, 0.07); break;
      case 'drain': this.note('sawtooth', [[0, 480], [2.6, 70]], [[0, 0.07], [2.6, 0.001]]); this.rush('bandpass', [[0, 1_800], [2.6, 220]], [[0, 0.12], [2.6, 0.001]], { q: 2 }); break;
      case 'blast': this.rush('lowpass', [[0, 2_400], [1.5, 90]], [[0, 1.1], [0.15, 0.6], [1.7, 0.001]]); this.note('sine', [[0, 110], [0.9, 28]], [[0, 0.9], [1, 0.001]]); setTimeout(() => this.thud(), 1_900); break;
      case 'launch': this.note('triangle', [[0, 130], [0.12, 620], [0.5, 360]], [[0, 0.35], [0.55, 0.001]]); this.rush('bandpass', [[0, 400], [1.1, 1_500], [2.2, 300]], [[0, 0.12], [1.1, 0.03], [2.2, 0.14]], { q: 0.8 }); setTimeout(() => this.thud(), 2_300); break;
      case 'ice': sparkle(14, 3_200, 0.8, 0.045); this.rush('highpass', [[0, 4_500], [0.5, 2_600]], [[0, 0.16], [0.55, 0.001]]); setTimeout(() => this.thud(0.9), 850); break;
      case 'bolt': for (const wait of [0, 1.7]) { this.rush('highpass', [[0, 1_500], [0.12, 500]], [[0, 0.5], [0.13, 0.001]], { wait }); this.rush('lowpass', [[0, 700], [1.3, 70]], [[0, 0.75], [1.4, 0.001]], { wait: wait + 0.06 }); } break;
      case 'static': for (let i = 0; i < 12; i++) this.rush('bandpass', [[0, 2_500 + Math.random() * 2_500], [0.08, 1_800]], [[0, 0.12], [0.09, 0.001]], { wait: i * 0.24 + Math.random() * 0.15, q: 3 }); break;
      case 'barrier': case 'signal': for (let i = 0; i < 4; i++) this.note('square', [[0, 190 - i * 14], [0.07, 80]], [[0, 0.16], [0.1, 0.001]], { wait: i * 0.07 }); this.thud(0.8); if (what === 'signal') for (let i = 0; i < 4; i++) this.note('square', [[0, i % 2 ? 620 : 780], [0.3, i % 2 ? 620 : 780]], [[0, 0.045], [0.32, 0.001]], { wait: 0.7 + i * 0.35 }); break;
      case 'dark': case 'fog': this.rush('bandpass', [[0, 180], [1.6, 480], [3.8, 160]], [[0, 0.001], [1.3, 0.3], [3.8, 0.001]], { q: 2.5 }); break;
      case 'eye': this.note('sine', [[0, 440], [0.4, 440]], [[0, 0.16], [0.45, 0.001]]); this.note('sine', [[0, 622], [0.7, 622]], [[0, 0.16], [0.75, 0.001]], { wait: 0.3 }); break;
      default: this.note('triangle', [[0, 300], [0.5, 1_100], [2.4, 260]], [[0, 0.03], [0.5, 0.13], [2.5, 0.001]]); this.rush('bandpass', [[0, 500], [0.6, 1_700], [2.4, 400]], [[0, 0.02], [0.6, 0.12], [2.4, 0.001]], { q: 1.4 });
    }
  }

  /** Something that goes on for as long as it's on screen: a train, a bus, or nothing. */
  under(kind: 'train' | 'bus' | '') {
    const { ctx } = this;
    if (this.bed?.kind === kind || (!this.bed && !kind) || !ctx) return;
    this.bed?.stop(); this.bed = null;
    if (!kind) return;
    this.rush('lowpass', [[0, 200], [0.1, 200]], [[0, 0.001], [0.1, 0.001]]);
    const g = ctx.createGain(), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), now = ctx.currentTime;
    s.buffer = this.hiss; s.loop = true; f.type = 'lowpass'; f.frequency.value = kind === 'train' ? 260 : 150; f.Q.value = kind === 'train' ? 2 : 1;
    g.gain.setValueAtTime(1e-4, now); g.gain.exponentialRampToValueAtTime(kind === 'train' ? 0.34 : 0.26, now + 0.5);
    const hum = ctx.createOscillator(), h = ctx.createGain(); hum.type = 'sawtooth'; hum.frequency.value = kind === 'train' ? 62 : 84; h.gain.value = kind === 'train' ? 0.05 : 0.11; hum.connect(h).connect(f);
    s.connect(f).connect(g).connect(ctx.destination); s.start(); hum.start();
    // Wheels over the joins in the track.
    const clack = kind === 'train' ? setInterval(() => { for (const wait of [0, 0.11]) this.rush('bandpass', [[0, 900], [0.05, 420]], [[0, 0.2], [0.06, 0.001]], { wait, q: 1.5 }); }, 620) : 0;
    this.bed = { kind, stop: () => { clearInterval(clack); const t = ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(1e-4, t, 0.15); s.stop(t + 0.8); hum.stop(t + 0.8); } };
  }
}
