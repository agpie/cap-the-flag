/**
 * The film's music: five ambient pieces, played by instruments made on the spot, so there's nothing to download.
 *
 * Opening, journeys and chases use only the notes of G major and E minor, which are the same seven, so they can follow
 * each other in any order. The endgame is in E minor. Just before the last screen it climbs through C and D, and the
 * last screen arrives in E major.
 *
 * The whole soundtrack is planned before the film starts. While one piece fades into the next, both follow the same
 * beat, which slides from one speed to the other, and the next piece always comes in at the start of a bar.
 */
import type { Shot } from './cut';
import type { Piece as Clip } from './timeline';

// ---------- Writing things down ----------

const SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** "F#4" is 66. */
const midi = (n: string) => { const [, l, s, o] = /^([A-G])([#b]?)(-?\d)$/.exec(n)!; return SEMI[l] + (s === '#' ? 1 : s === 'b' ? -1 : 0) + 12 * (Number(o) + 1); };
type Ins = 'pad' | 'bell' | 'pluck' | 'strings' | 'piano' | 'bass' | 'kick' | 'hat' | 'drum' | 'tap';
/** When it starts and how long it lasts, in the piece's own beats. */
export interface Note { ins: Ins; at: number; m: number; long: number; v: number; pan: number; bright: number }
export type Mood = 'opening' | 'journey' | 'chase' | 'endgame' | 'turn' | 'ending';
export interface Tune { bpm: number; beats: number; level: number; notes: Note[] }

class Score {
  notes: Note[] = [];
  add(ins: Ins, at: number, m: number | string, long: number, v: number, pan = 0, bright = 900) { this.notes.push({ ins, at, m: typeof m === 'string' ? midi(m) : m, long, v, pan, bright }); return this; }
  /** "B4 G#4:2 -:1" is a note, one twice as long, and a rest. */
  tune(ins: Ins, at: number, words: string, v: number, pan = 0) { for (const w of words.split(' ')) { const [n, k = '1'] = w.split(':'), long = Number(k); if (n !== '-') this.add(ins, at, n, long, v, pan); at += long; } return this; }
  drift(chords: string[], each: number, v: number, bright: number) { chords.forEach((c, i) => c.split(' ').forEach((n, k, all) => this.add('pad', i * each, n, each + 0.3, v, (k / (all.length - 1) - 0.5) * 1.2, bright))); return this; }
  done(bpm: number, beats: number, level: number): Tune { return { bpm, beats, level, notes: this.notes.sort((a, b) => a.at - b.at) }; }
}

function write(): Record<Mood, Tune> {
  const opening = new Score().drift(['G2 D3 B3 F#4', 'E2 B2 G3 D4 A4', 'C2 G3 E4 B4', 'D2 A3 F#4 E5'], 8, 1, 1100).tune('bell', 3, 'B4:2 D5:3 F#5:4 E5:2 D5:2 B4:4 A4:2 G5:5 D5:4', 0.34, 0.3);

  const journey = new Score().drift(['G1 D2 B2 F#3 A3', 'E2 B2 D3 G3', 'C2 G2 E3 B3', 'D2 A2 E3 F#3', 'G1 D2 B2 F#3 A3', 'C2 G2 E3 D4'], 8, 0.95, 1000);
  ['G3 D4 F#4 A4', 'E3 B3 D4 G4', 'C3 G3 B3 E4', 'D3 A3 E4 F#4', 'G3 D4 F#4 B4', 'C3 G3 D4 E4'].forEach((r, i) => { const n = r.split(' '); for (let k = 0; k < 16; k++) journey.add('pluck', i * 8 + k / 2, n[[0, 2, 1, 3, 2, 1, 3, 2][k % 8]], 0.4, 0.22 + 0.08 * Number(k % 4 === 0), Math.sin(k) * 0.5); });
  journey.tune('bell', 4, 'A4:4 B4:6 G4:6 F#4:8 A4:4 D5:6 B4:6', 0.26, 0.3);

  const chase = new Score().drift(['E1 B2 G3', 'C2 G2 E3', 'A1 E3 C4', 'B1 F#3 D4'], 16, 1, 1500), low = ['E2', 'C2', 'A1', 'B1'], runs = [['E3', 'B3', 'E4', 'G4'], ['C3', 'G3', 'E4', 'G4'], ['A2', 'E3', 'C4', 'E4'], ['B2', 'F#3', 'D4', 'F#4']];
  for (let k = 0; k < 128; k++) {
    const c = Math.floor(k / 32), at = k / 2;
    chase.add('pluck', at, runs[c][[0, 1, 2, 1, 3, 1, 2, 1][k % 8]], 0.3, 0.3 + 0.12 * Number(k % 8 === 0), k % 2 ? 0.45 : -0.45);
    if (k % 2) chase.add('hat', at, 42, 0.06, 0.4); else chase.add('kick', at, 36, 1, k % 8 ? 0.36 : 0.62);
    if (k % 4 === 0) chase.add('bass', at, low[c], 1.4, 0.5);
  }
  chase.tune('strings', 16, 'G4:6 E4:2 G4:8 A4:6 C5:2 E5:8 D5:6 F#5:2 B5:7', 0.5, 0.2);

  const endgame = new Score().drift(['E1 B1 E2 G3', 'E1 C2 E2 G3', 'E1 A1 C3 F#3', 'E1 B1 D#3 F#3'], 8, 1.25, 620).tune('bell', 1, 'B4:4 G5:4 F#5:8 C5:4 A5:4 D#5:7', 0.3, -0.2);
  for (let b = 0; b < 16; b++) endgame.add('drum', b * 2, 'E2', 1, 0.75).add('drum', b * 2 + 0.36, 'E2', 1, 0.45);
  for (let k = 0; k < 64; k++) endgame.add('tap', k / 2, 'E4', 0.1, 0.1 + 0.0035 * k);

  // The heart stops, C and D lift it up, and the drums roll into the last screen.
  const turn = new Score().add('pad', 0, 'E1', 2, 1.2, 0, 500).add('pad', 0, 'B1', 2, 1, 0, 500).add('drum', 0, 'E2', 1, 0.9);
  for (const [at, long, c] of [[2, 2, 'C2 G2 E3 C4 G4'], [4, 4, 'D2 A2 F#3 D4 A4']] as const) c.split(' ').forEach((n, k) => turn.add('pad', at, n, long, 1.15, (k - 2) * 0.3, 2200).add('strings', at, midi(n) + (k ? 0 : 12), long, 0.42, (k - 2) * 0.25));
  turn.tune('strings', 2, 'E5 G5 A5:2 F#5 A5', 0.55, 0.1).tune('bell', 2, 'G5:0.5 C6:0.5 E6 D6 F#6 A6 B6', 0.3, 0.3);
  for (let k = 0; k < 24; k++) turn.add('drum', 4 + k / 6, 'B1', 1, 0.12 + 0.02 * k);

  const ending = new Score().drift(['E1 B2 G#3 D#4', 'C#2 G#2 E3 B3', 'A1 E2 C#3 G#3', 'B1 F#2 D#3 C#4'], 8, 1, 950).add('drum', 0, 'E1', 1, 0.9).add('bell', 0, 'G#5', 4, 0.34, 0.2)
    .tune('piano', 0.5, 'G#4:2 B4 D#5:3 C#5:1.5 B4:2.5 G#4:3 E4:3 F#4:2 G#4:2 C#5:3 B4:3 G#4:3 F#4:2', 0.42).tune('piano', 2, 'E3:8 C#3:8 A2:8 B2:6', 0.3);
  return { opening: opening.done(60, 32, 1.05), journey: journey.done(84, 48, 1.15), chase: chase.done(118, 64, 0.85), endgame: endgame.done(60, 32, 0.95), turn: turn.done(60, 8, 1.1), ending: ending.done(60, 32, 1) };
}
export const TUNES = write();

// ---------- Planning the whole film ----------

/** One piece's turn. `first` and `last` are in master beats, and include fading in and out. `each` is how many of its own beats go by in one of those. */
export interface Deck { mood: Mood; first: number; last: number; rise: number; fall: number; each: number }
export interface Plan { decks: Deck[]; /** When each master beat comes, in seconds of film. */ times: number[]; bpms: number[]; /** The speed once the film is over. */ after: number }

const CALM: ReadonlySet<Shot['kind']> = new Set(['trek', 'ride', 'far', 'flag', 'journey', 'exits', 'zone', 'together', 'meet', 'holding', 'showdown', 'found']);
/** The shortest a section can be, how long the endgame's music can go on for, and about how long a blend takes, in seconds. */
const LEAST = 15, END_MOST = 80, BLEND = 6;

/** Which mood each part of the film is in, in seconds. */
export function moods(clips: readonly Clip[], length: number): { mood: Mood; from: number }[] {
  const shots = clips.filter((c) => c.shot), last = shots.at(-1), shown = shots.find((c) => c.shot!.kind === 'endgame' || c.shot!.kind === 'exits' || c.shot!.title === 'Flag 3 of 3');
  if (!last) return [{ mood: 'opening', from: 0 }];
  const end = Math.min(last.start / 1000, Math.max((shown?.start ?? Infinity) / 1000, length - END_MOST), length - LEAST), out: { mood: Mood; from: number }[] = [{ mood: 'opening', from: 0 }];
  for (const c of shots.slice(1)) {
    // A change comes in over the trip between two clips.
    const from = c.start / 1000 - 0.8, mood: Mood = CALM.has(c.shot!.kind) ? 'journey' : 'chase';
    if (from > end - LEAST) break;
    if (mood !== out.at(-1)!.mood && from - out.at(-1)!.from >= (out.length > 1 ? LEAST : 8)) out.push({ mood, from });
  }
  out.push({ mood: 'endgame', from: Math.max(end, out.at(-1)!.from + 8) });
  return out;
}

/** Puts the moods onto one beat that never skips, and lands exactly on the last screen. */
export function plan(sections: readonly { mood: Mood; from: number }[], length: number): Plan {
  // Counting one piece twice as fast, or half as fast, as its own beat can bring it closer to the one before.
  const fold: number[] = [];
  sections.forEach(({ mood }, i) => {
    const before = i ? TUNES[sections[i - 1].mood].bpm * fold[i - 1] : 0;
    fold.push(i ? [0.5, 1, 2].map((k) => ({ k, off: Math.abs(Math.log((TUNES[mood].bpm * k) / before)) })).sort((a, b) => a.off - b.off)[0].k : 1);
  });
  const speed = sections.map(({ mood }, i) => TUNES[mood].bpm * fold[i]);
  /** How many master beats make four of a piece's own, and how many a blend takes. Both pieces have to be at the start of a bar. */
  const bar = fold.map((k) => 4 * k), blend = sections.map((_, i) => { if (!i) return 0; const whole = Math.max(bar[i], bar[i - 1]); return Math.max(1, Math.round(((BLEND / 60) * Math.sqrt(speed[i] * speed[i - 1])) / whole)) * whole; });
  const starts = [0], bpms: number[] = [], times = [0];
  /** One more beat, at this speed. */
  const go = (bpm: number) => { bpms.push(bpm); times.push(times.at(-1)! + 60 / bpm); };
  for (let i = 1; i < sections.length; i++) {
    const whole = Math.max(bar[i], bar[i - 1]), half = ((blend[i] / 2) * 60) / Math.sqrt(speed[i] * speed[i - 1]), left = Math.max(0, sections[i].from - half - times.at(-1)!);
    const n = Math.max(1, Math.round((left * speed[i - 1]) / 60 / whole)) * whole;
    for (let k = 0; k < n; k++) go(speed[i - 1]);
    starts.push(times.length - 1);
    for (let k = 0; k < blend[i]; k++) { const p = (k + 0.5) / blend[i]; go(speed[i - 1] * (speed[i] / speed[i - 1]) ** (p * p * (3 - 2 * p))); }
  }
  // The endgame stretches a little, so that the last screen opens right on the beat.
  const z = sections.length - 1, left = Math.max(2, length - times.at(-1)!), n = Math.max(TUNES.turn.beats * fold[z], Math.round((left * speed[z]) / 60 / bar[z]) * bar[z]), last = (n * 60) / left, gap = times.length - 1;
  for (let k = 0; k < n; k++) go(last);
  const decks: Deck[] = sections.map(({ mood }, i) => ({ mood, first: starts[i], last: i === z ? gap + n - TUNES.turn.beats * fold[z] : starts[i + 1] + blend[i + 1], rise: blend[i], fall: i === z ? fold[z] : blend[i + 1], each: 1 / fold[i] }));
  decks.push({ mood: 'turn', first: gap + n - TUNES.turn.beats * fold[z], last: gap + n, rise: 0, fall: 0, each: 1 / fold[z] }, { mood: 'ending', first: gap + n, last: Infinity, rise: 0, fall: 0, each: 1 / fold[z] });
  // And then it goes on for as long as anyone looks.
  const out: Plan = { decks, times, bpms, after: TUNES.ending.bpm * fold[z] };
  return out;
}
/** When a beat comes, in seconds of film. Beats can be in between. */
export function timeOf(p: Plan, beat: number): number {
  const n = p.times.length - 1, i = Math.floor(beat), { after } = p;
  return i >= n ? p.times[n] + ((beat - n) * 60) / after : p.times[i] + (beat - i) * (p.times[i + 1] - p.times[i]);
}
/** How loud a deck is at a beat, from 0 to 1. Two that are blending always add up to the same loudness. */
export function loudness(d: Deck, beat: number): number {
  if (beat < d.first || beat > d.last) return 0;
  const up = d.rise ? Math.min(1, (beat - d.first) / d.rise) : 1, down = d.fall ? Math.min(1, (d.last - beat) / d.fall) : 1;
  return Math.sin((Math.min(up, down) * Math.PI) / 2);
}

// ---------- Instruments ----------

const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
/** The echo everything shares, and some hiss to make drums from. */
class Room {
  readonly in: ConvolverNode; readonly noise: AudioBuffer;
  constructor(ctx: BaseAudioContext, out: AudioNode) {
    const n = Math.floor(ctx.sampleRate * 2.6), ir = ctx.createBuffer(2, n, ctx.sampleRate);
    for (const c of [0, 1]) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3.2 * Math.min(1, i / 400); }
    this.in = ctx.createConvolver(); this.in.buffer = ir; this.in.connect(out);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
}
/** Plays one piece, with a fader of its own. */
class Band {
  readonly dry: GainNode; readonly wet: GainNode;
  private noise: AudioBuffer;
  private live = new Set<AudioScheduledSourceNode>();
  constructor(private ctx: BaseAudioContext, out: AudioNode, room: Room) { this.dry = ctx.createGain(); this.wet = ctx.createGain(); this.dry.connect(out); this.wet.connect(room.in); this.noise = room.noise; }
  /** A volume that rises, holds and falls away. `send` is how much goes to the room. */
  private amp(t: number, attack: number, peak: number, hold: number, fall: number, send: number, pan = 0, sustain = 1): GainNode {
    const { ctx } = this, g = ctx.createGain(), s = ctx.createGain(), p = ctx.createStereoPanner?.();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + attack); if (sustain < 1) g.gain.setTargetAtTime(peak * sustain, t + attack, Math.max(0.05, hold / 3)); g.gain.setTargetAtTime(0, t + Math.max(attack, hold), fall / 4);
    s.gain.value = send;
    const end: AudioNode = p ?? g;
    if (p) { p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); }
    end.connect(this.dry); end.connect(s).connect(this.wet);
    return g;
  }
  private keep<T extends AudioScheduledSourceNode>(o: T, to: AudioNode, t: number, end: number): T { o.connect(to); o.start(t); o.stop(end); this.live.add(o); o.onended = () => this.live.delete(o); return o; }
  private osc(type: OscillatorType, f: number, t: number, end: number, to: AudioNode, detune = 0) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune; return this.keep(o, to, t, end); }
  private hiss(t: number, end: number, to: AudioNode) { const o = this.ctx.createBufferSource(); o.buffer = this.noise; o.loop = true; return this.keep(o, to, t, end); }
  private filter(type: BiquadFilterType, f: number, q: number, to: AudioNode) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; }
  silence() { for (const o of this.live) try { o.stop(); } catch { /* already over */ } this.live.clear(); }

  play({ ins, m, pan, bright }: Note, t: number, dur: number, v: number) {
    const f = hz(m), { ctx } = this;
    switch (ins) {
      case 'pad': {
        const end = t + dur + 3, g = this.amp(t, Math.min(2.2, dur * 0.35), v * 0.085, dur, 2.4, 0.7, pan), lp = this.filter('lowpass', bright * 0.5, 0.6, g);
        lp.frequency.setValueAtTime(bright * 0.5, t); lp.frequency.linearRampToValueAtTime(bright, t + dur * 0.5); lp.frequency.linearRampToValueAtTime(bright * 0.5, t + dur);
        for (const d of [-9, 0, 8]) this.osc('sawtooth', f, t, end, lp, d);
        return void this.osc('sine', f / 2, t, end, lp);
      }
      case 'bell': { const end = t + 5, g = this.amp(t, 0.004, v * 0.15, 0.02, 4, 0.9, pan), c = this.osc('sine', f, t, end, g), d = ctx.createGain(); d.gain.setValueAtTime(f * 1.6 * v, t); d.gain.setTargetAtTime(0, t, 0.5); d.connect(c.frequency); return void this.osc('sine', f * 3.5, t, end, d); }
      case 'pluck': { const g = this.amp(t, 0.003, v * 0.42, 0.02, 0.5, 0.35, pan), lp = this.filter('lowpass', f * 6, 0.8, g); lp.frequency.setValueAtTime(f * 6, t); lp.frequency.setTargetAtTime(f * 1.3, t, 0.06); this.osc('triangle', f, t, t + 1, lp); return void this.osc('sawtooth', f, t, t + 1, lp, 5); }
      case 'strings': {
        const end = t + dur + 1, g = this.amp(t, Math.min(0.2, dur * 0.3), v * 0.11, dur, 0.6, 0.5, pan), lp = this.filter('lowpass', Math.min(5_200, f * 5 + 700), 0.4, g), vib = ctx.createGain();
        vib.gain.setValueAtTime(0, t); vib.gain.linearRampToValueAtTime(f * 0.005, t + 0.5); this.osc('sine', 5.2, t, end, vib);
        for (const d of [-7, 2, 9]) vib.connect(this.osc('sawtooth', f, t, end, lp, d).frequency);
        return;
      }
      case 'piano': {
        const ring = Math.min(7, 9 * 2 ** (-(m - 40) / 22)), end = t + dur + 1.2, g = this.amp(t, 0.004, v * 0.34, dur, 0.5, 0.35, (m - 62) / 60), lp = this.filter('lowpass', Math.min(9_000, f * (4 + v * 5)), 0.3, g);
        for (const [k, loud, decay] of [[1, 1, 1], [2, 0.42, 0.65], [3, 0.2, 0.5], [4, 0.1, 0.35], [5, 0.05, 0.28]]) { const a = ctx.createGain(); a.gain.setValueAtTime(loud, t); a.gain.setTargetAtTime(0, t, (ring * decay) / 3.2); a.connect(lp); for (const d of k < 3 ? [-2, 2.5] : [0]) this.osc('sine', f * k * (1 + 0.0004 * k * k), t, end, a, d); }
        return;
      }
      case 'bass': { const end = t + dur + 0.3, g = this.amp(t, 0.012, v * 0.42, dur, 0.16, 0.05, 0, 0.7), lp = this.filter('lowpass', f * 5, 0.5, g); this.osc('triangle', f, t, end, lp); return void this.osc('sine', f, t, end, lp); }
      case 'kick': { const o = this.osc('sine', 118, t, t + 0.5, this.amp(t, 0.002, v * 0.85, 0.03, 0.32, 0.06)); o.frequency.setValueAtTime(118, t); return void o.frequency.exponentialRampToValueAtTime(44, t + 0.13); }
      case 'hat': return void this.hiss(t, t + 0.3, this.filter('highpass', 7_600, 0.6, this.amp(t, 0.001, v * 0.11, 0.008, 0.06, 0.08, 0.25)));
      case 'drum': { const o = this.osc('sine', f * 1.35, t, t + 1.3, this.amp(t, 0.003, v * 0.6, 0.03, 0.9, 0.4)); o.frequency.setValueAtTime(f * 1.35, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.07); return void this.hiss(t, t + 0.15, this.filter('bandpass', 500, 1, this.amp(t, 0.001, v * 0.09, 0.01, 0.08, 0.3))); }
      case 'tap': { this.osc('sawtooth', f, t, t + 0.25, this.filter('lowpass', 1_500, 1, this.amp(t, 0.001, v * 0.26, 0.005, 0.12, 0.3, -0.2))); }
    }
  }
}

// ---------- Playing ----------

/** How far ahead notes are made, in seconds, and how quietly it sits under everything else. */
const AHEAD = 1.2, QUIET = 0.62;
export class Soundtrack {
  readonly plan: Plan;
  private going: { ctx: BaseAudioContext; out: GainNode; bands: Band[]; /** What the phone's own clock says at the very start of the film. */ zero: number; next: { i: number; round: number }[] } | null = null;

  /** `lead` is how long the title is up before the film begins, and everything is in milliseconds. */
  constructor(clips: readonly Clip[], length: number, private lead = 0) { const late = clips.map((c) => ({ ...c, start: c.start + lead })), all = (length + lead) / 1000; this.plan = plan(moods(late, all), all); }

  /** Keeps it going from here. Called many times a second with how far through the film it is, in seconds: below zero during the title, and still counting after the last screen opens. */
  follow(ctx: BaseAudioContext, film: number) {
    const at = film + this.lead / 1000;
    if (!this.going) this.begin(ctx, at);
    const go = this.going!, now = ctx.currentTime, drift = now - at - go.zero;
    // A phone that stuttered leaves the music a little early. It's pulled back too slowly to hear, unless it's far out.
    if (Math.abs(drift) > 0.6) { this.stop(0.25); return; }
    if (Math.abs(drift) > 0.03) go.zero += Math.sign(drift) * 0.0004;
    this.fill(at + AHEAD);
  }
  private begin(ctx: BaseAudioContext, at: number) {
    const out = ctx.createGain(), limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -14; limit.ratio.value = 4;
    out.gain.setValueAtTime(0.0001, ctx.currentTime); out.gain.exponentialRampToValueAtTime(QUIET, ctx.currentTime + 0.5);
    out.connect(limit).connect(ctx.destination);
    const zero = ctx.currentTime - at, room = new Room(ctx, out), { plan: p } = this;
    const bands = p.decks.map((d) => {
      const band = new Band(ctx, out, room), { level } = TUNES[d.mood];
      for (const [fader, k] of [[band.dry.gain, level], [band.wet.gain, level * 0.9]] as const) {
        fader.setValueAtTime(0, ctx.currentTime);
        // Follows the curve closely enough that nobody could hear the corners.
        const points = [...(d.rise ? Array.from({ length: 13 }, (_, i) => d.first + (d.rise * i) / 12) : [d.first]), ...(d.fall ? Array.from({ length: 13 }, (_, i) => d.last - d.fall + (d.fall * i) / 12) : [])].map((beat) => ({ when: timeOf(p, beat), loud: loudness(d, beat) * k }));
        const gone = points.filter((q) => q.when <= at).at(-1);
        if (gone) { const next = points.find((q) => q.when > at), part = next ? (at - gone.when) / (next.when - gone.when) : 0; fader.setValueAtTime(next && d.fall && next.loud < gone.loud ? gone.loud + (next.loud - gone.loud) * part : gone.loud, ctx.currentTime); }
        for (const q of points) if (q.when > at) { if (d.rise || q !== points[0]) fader.linearRampToValueAtTime(q.loud, zero + q.when); else fader.setValueAtTime(q.loud, zero + q.when - 0.01); if (q.when >= timeOf(p, d.first + d.rise) && d.fall && q.when < timeOf(p, d.last - d.fall)) fader.setValueAtTime(k, zero + timeOf(p, d.last - d.fall)); }
      }
      return band;
    });
    this.going = { ctx, out, bands, zero, next: this.plan.decks.map(() => ({ i: 0, round: 0 })) };
    // Anything long that had already started comes in part way through.
    this.fill(at + AHEAD, at);
  }
  /** Makes every note up to a moment in the film. */
  private fill(until: number, from = -1) {
    const { plan: p, going } = this, { ctx, bands, zero, next } = going!;
    p.decks.forEach((d, k) => {
      const tune = TUNES[d.mood], n = next[k];
      if (timeOf(p, d.first) > until) return;
      for (let guard = 0; guard < 4_000; guard++) {
        const note = tune.notes[n.i], own = n.round * tune.beats + note.at, beat = d.first + own / d.each, when = timeOf(p, beat);
        if (when > until || beat >= d.last - 1e-6) return;
        if (++n.i === tune.notes.length) { n.i = 0; n.round++; }
        const long = timeOf(p, Math.min(d.last, d.first + (own + note.long) / d.each)) - when, missed = Math.max(0, zero + when < ctx.currentTime ? ctx.currentTime - zero - when : 0);
        if (missed > (from >= 0 ? Math.max(0.05, long - 1) : 0.1)) continue;
        bands[k].play(note, zero + when + missed, Math.max(0.05, long - missed), note.v);
      }
    });
  }
  stop(secs = 0.5) {
    if (!this.going) return;
    const { ctx, out, bands } = this.going, t = ctx.currentTime;
    this.going = null;
    out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, secs / 4);
    setTimeout(() => { for (const b of bands) b.silence(); out.disconnect(); }, secs * 1000 + 150);
  }
}
