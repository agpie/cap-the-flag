import { travel } from './geo';
import { APP } from './settings';
import type { Fix } from './net/room';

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
          ? 'Location is blocked. Allow it for this site in your browser settings, then reload.'
          : 'Looking for a GPS signal…',
      ),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}

/** Practice mode: strolls around central London at walking pace. */
export function pretendLocation(onFix: (f: Fix) => void): () => void {
  let at = travel({ lat: APP.mapCentre[0], lng: APP.mapCentre[1] }, Math.random() * 360, 150 + Math.random() * 250);
  let bearing = Math.random() * 360;
  const step = () => {
    bearing += (Math.random() - 0.5) * 50;
    at = travel(at, bearing, 1.4);
    onFix({ ...at, acc: 8, at: Date.now() });
  };
  step();
  const id = setInterval(step, 1_000);
  return () => clearInterval(id);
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
