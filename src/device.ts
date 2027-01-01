import { distanceM, travel, type LatLng } from './geo';
import { APP } from './settings';
import type { Fix } from './net/room';

/** What's wrong when this phone or browser won't share where it is. */
export const BLOCKED = 'Location is blocked. Allow it for this site in your browser settings, then reload.';

export function phoneName(ua = navigator.userAgent, touchPoints = navigator.maxTouchPoints): string {
  if (/iPhone|iPod/.test(ua)) return 'iPhone';
  // iPads describe themselves as Macs.
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  return 'Computer';
}

/** Follows GPS. Returns a function that stops it. */
export function watchLocation(onFix: (f: Fix) => void, onProblem: (why: string) => void): () => void {
  if (!('geolocation' in navigator)) {
    onProblem('This browser has no location support.');
    return () => {};
  }
  const id = navigator.geolocation.watchPosition(
    (p) => onFix({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: p.timestamp }),
    (e) =>
      onProblem(
        e.code === e.PERMISSION_DENIED
          ? BLOCKED
          : 'Looking for a GPS signal…',
      ),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}

/** Practice mode: stand near the middle of the map, and walk wherever you tap. */
export function pretendLocation(onFix: (f: Fix) => void) {
  let at = travel({ lat: APP.mapCentre[0], lng: APP.mapCentre[1] }, Math.random() * 360, Math.random() * 60);
  let target: LatLng | null = null;
  let speed: number = APP.practiceSpeeds[0].speed;
  const step = () => {
    if (target) {
      const left = distanceM(at, target);
      at = left <= speed ? target : {
        lat: at.lat + ((target.lat - at.lat) * speed) / left,
        lng: at.lng + ((target.lng - at.lng) * speed) / left,
      };
    }
    onFix({ ...at, acc: 8, at: Date.now() });
  };
  step();
  const id = setInterval(step, 1_000);
  return { stop: () => clearInterval(id), walkTo: (to: LatLng) => { target = to; }, setSpeed: (s: number) => { speed = s; } };
}

type OrientationWithPermission = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };

/** Must be called directly from a tap, because iPhones refuse otherwise. */
export function startCompass(onHeading: (degrees: number) => void): void {
  if (typeof DeviceOrientationEvent === 'undefined') return;
  const listen = () => {
    const handle = (e: Event) => {
      const o = e as DeviceOrientationEvent & { webkitCompassHeading?: number };
      if (typeof o.webkitCompassHeading === 'number') onHeading(o.webkitCompassHeading);
      else if (o.absolute && o.alpha !== null) onHeading((360 - o.alpha) % 360);
    };
    window.addEventListener('deviceorientationabsolute', handle);
    window.addEventListener('deviceorientation', handle);
  };
  const ask = (DeviceOrientationEvent as OrientationWithPermission).requestPermission;
  if (!ask) return listen();
  ask.call(DeviceOrientationEvent).then((r) => { if (r === 'granted') listen(); }, () => {});
}

/** Keeps the screen on while the page is showing. */
export class KeepAwake {
  private lock: WakeLockSentinel | null = null;
  private wanted = false;
  static readonly supported = 'wakeLock' in navigator;

  constructor(private onChange: () => void) {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.ask();
    });
    // Low Power Mode can refuse at first, so try again on the next tap.
    document.addEventListener('pointerdown', () => void this.ask());
  }

  get on() { return this.lock !== null && !this.lock.released; }

  start() { this.wanted = true; void this.ask(); }

  stop() { this.wanted = false; void this.lock?.release(); }

  private async ask() {
    if (!KeepAwake.supported || !this.wanted || this.on || document.visibilityState !== 'visible') return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (this.on || !this.wanted) return void lock.release();
      this.lock = lock;
      lock.addEventListener('release', () => this.onChange());
    } catch { /* refused; shown in the status panel */ }
    this.onChange();
  }
}

/**
 * Short tunes for moments that matter. Phones only allow sound after a tap, so
 * unlock() runs on every one.
 */
/** Station chimes, one for each moment. */
export const CHIMES = {
  start: [523, 659, 784], on: [784, 1047], curse: [659, 523, 392], trap: [440, 440, 349], coins: [784, 988, 1319], flag: [523, 784, 1047],
  near: [988, 784, 988, 784], caught: [784, 659, 523, 392], away: [392, 523, 659, 784], exits: [523, 784, 1047, 784, 1047],
  over: [659, 988], failed: [330, 262], hiding: [523, 659, 523, 659], alert: [659, 880], careful: [440, 440], last: [784, 784], sonar: [1568, 1175], stray: [440, 330],
} as const;

export class Sounds {
  private ctx: AudioContext | null = null;

  constructor() {
    document.addEventListener('pointerdown', () => this.unlock());
  }

  /** What makes the sound, if the phone is letting it. */
  get running(): AudioContext | null { return this.ctx?.state === 'running' ? this.ctx : null; }

  private unlock() {
    if (typeof AudioContext === 'undefined') return;
    try {
      // Lets iPhones play sound even when the silent switch is on.
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'playback';
      this.ctx ??= new AudioContext();
      if (this.ctx.state !== 'running') void this.ctx.resume();
    } catch { /* no sound on this phone */ }
  }

  play(notes: readonly number[], vibrate: number[] = [200]) {
    navigator.vibrate?.(vibrate);
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    // Loud enough for a street, without crackling when notes overlap.
    const out = ctx.createDynamicsCompressor();
    const volume = ctx.createGain();
    volume.gain.value = 2.4;
    volume.connect(out).connect(ctx.destination);
    notes.forEach((hz, i) => {
      const from = ctx.currentTime + 0.03 + i * 0.24;
      // A bell is one clear note with quieter ones above it, dying away slowly.
      for (const [times, loud] of [[1, 0.2], [2, 0.07], [3, 0.03]]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = hz * times;
        gain.gain.setValueAtTime(0.0001, from);
        gain.gain.exponentialRampToValueAtTime(loud, from + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, from + 1.1);
        osc.connect(gain).connect(volume);
        osc.start(from);
        osc.stop(from + 1.15);
      }
    });
  }
}
