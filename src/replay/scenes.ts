/** What the little people do, and what flies about around them, at each moment of a scene. */
import type { Scene } from '../kit/card';

/**
 * Off the ground in metres, turned round, leaning over sideways and forwards (in radians), and squashed
 * (1 is normal). Arms go from 0, by their sides, to 1, straight up. Gait is how big their steps are, from 0 to 1,
 * and stride is where they are in a step. Droop is how far the head and shoulders hang, kick swings one leg out in front,
 * and hold brings both hands up in front of the face, such as to take a photo.
 * Cheer puts one fist up and the other hand on their hip.
 */
export interface Pose { lift: number; spin: number; roll: number; tip: number; squash: number; arms: number; gait: number; stride: number; droop?: number; kick?: number; hold?: number; cheer?: number }
type V = [number, number, number];
/** The figure's ten parts, for someone 1 tall: two points and a thickness each. x is to their right, y is ahead, and z is up. */
export function limbs({ arms, gait, stride, droop = 0, kick = 0, hold = 0, cheer = 0 }: Pick<Pose, 'arms' | 'gait' | 'stride' | 'droop' | 'kick' | 'hold' | 'cheer'>): { from: number[]; to: number[] } {
  const from: number[] = [], to: number[] = [], part = (a: V, b: V, r: number) => { from.push(...a, r); to.push(...b); };
  const plus = (a: V, b: V, k: number): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const mixed = (a: V, b: V, k: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const head: V = [0, 0.125 * droop, 0.895 - 0.065 * droop];
  part(head, plus(head, [0, 0, 1], 0.0001), 0.103);
  part([0, 0, 0.53], [0, 0.05 * droop, 0.7 - 0.02 * droop], 0.088);
  for (const side of [-1, 1]) {
    const beat = stride + (side > 0 ? Math.PI : 0), swing = Math.sin(beat) * gait;
    // The knee bends as the leg comes forward, and the arms go the other way from the legs.
    const a = swing * 0.72 + gait * 0.12 + (side > 0 ? kick : 0), knee = gait * (0.18 + 1.05 * Math.max(0, Math.cos(beat))), hip: V = [side * 0.05, 0, 0.49], apart = side * 0.2 * cheer;
    const bend = plus(hip, [apart, Math.sin(a), -Math.cos(a)], 0.225);
    part(hip, bend, 0.05); part(bend, plus(bend, [apart, Math.sin(a - knee), -Math.cos(a - knee)], 0.215), 0.048);
    const out = 0.16 + arms * 2.55, fore = -swing * 0.85 * (1 - arms), elbow = gait * 1.45 * (1 - arms), shoulder: V = [side * (0.118 - 0.012 * droop), 0.055 * droop, 0.725 - 0.045 * droop];
    const reach = (s: number): V => [side * Math.sin(out), Math.sin(s) * Math.abs(Math.cos(out)), -Math.cos(out) * Math.cos(s)];
    // Hanging arms fall straight down from the shoulders, a little in front.
    const joint = mixed(mixed(mixed(plus(shoulder, reach(fore), 0.16), plus(shoulder, [side * 0.05, 0.12, -1], 0.16), droop), [side * 0.155, 0.1, 0.68], hold), side > 0 ? [0.185, 0.03, 0.86] : [-0.255, -0.03, 0.6], cheer);
    part(shoulder, joint, 0.038); part(joint, mixed(mixed(mixed(plus(joint, reach(fore + elbow), 0.155), plus(joint, [0, 0.16, -1], 0.155), droop), [side * 0.06, 0.2, 0.86], hold), side > 0 ? [0.165, 0.05, 1.02] : [-0.1, 0.05, 0.5], cheer), 0.036);
  }
  return { from, to };
}
/** One kind of flying thing. The numbers match the modes in the shader. */
export interface Bits { mode: number; ink: [number, number, number]; /** When it began, if it wasn't at once. */ since?: number }
export interface Act { pose: Partial<Pose>; bits: Bits[]; /** They're holding a phone. */ phone?: boolean; /** Striped posts coming up around them, in this colour, this high from 0 to 1. */ posts?: { ink: [number, number, number]; up: number; n: number }; /** A beam from above, or a red light, this strong. */ beam?: { ink: [number, number, number]; power: number } }

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (p: number) => p * p * (3 - 2 * p);
/** Up to 1 a moment after `from`, and back to 0 by `to`. */
const during = (t: number, from: number, to: number, soft = 0.35) => ease(clamp((t - from) / soft)) * ease(clamp((to - t) / soft));
/** Springs past where it's going, then settles. */
const spring = (p: number) => (p <= 0 ? 0 : p >= 1 ? 1 : 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2);
/** The height of a jump that takes `long` seconds. */
const hop = (t: number, high: number, long: number) => (t <= 0 || t >= long ? 0 : 4 * high * (t / long) * (1 - t / long));
const GOLD: [number, number, number] = [1, 0.72, 0.08], RED: [number, number, number] = [1, 0.1, 0.06], BLUE: [number, number, number] = [0.45, 0.85, 1];

/** How long any of these last, in seconds. */
export const ACT_S = 5;
/** Only for the very end of a game, in the colour of whoever won it. */
export const confetti = (side: 'runner' | 'chaser'): Bits => ({ mode: 6, ink: side === 'runner' ? [1, 0.36, 0.04] : [0.1, 0.34, 0.95] });
/** `t` is seconds since it happened. */

export function act(scene: Scene | 'caught' | 'won' | 'surprise' | 'photo' | 'glad' | 'gutted' | 'duck', t: number): Act {
  const shake = (fast: number, far: number) => Math.sin(t * fast) * far, startled = Math.max(0, 1 - t / 4.5);
  switch (scene) {
    // Upended and shaken by the ankles until the money falls out.
    case 'coins': { const k = during(t, 0, 2.6); return { pose: { lift: 1.5 * k, tip: Math.PI * k, roll: shake(26, 0.16) * k, arms: k * (0.9 + shake(21, 0.1)) }, bits: [{ mode: 0, ink: GOLD }] }; }
    case 'drain': { const k = during(t, 0, 4.2); return { pose: { lift: 0.5 * k + 0.1 * Math.sin(t * 5) * k, tip: -0.35 * k, squash: 1 + 0.08 * k, arms: 0.55 * k }, bits: [{ mode: 2, ink: RED }, { mode: 2, ink: [0.8, 0.02, 0.15] }] }; }
    case 'blast': return { pose: { lift: hop(t, 4.5, 1.9), tip: t < 1.9 ? t * 8.3 : 0, spin: t < 1.9 ? t * 5 : 0, squash: t > 1.9 ? 1 - 0.4 * during(t, 1.85, 2.4, 0.15) : 1, arms: t < 2 ? 0.6 + shake(23, 0.35) : 0, gait: t < 1.9 ? 1 : 0, stride: t * 15 }, bits: [{ mode: 1, ink: [1, 0.5, 0.1] }, { mode: 7, ink: [0.5, 0.45, 0.4] }] };
    case 'launch': return { pose: { lift: hop(t, 6, 2.3), spin: t < 2.3 ? t * 11 : 0, squash: t < 2.3 ? 1 : 1 - 0.35 * during(t, 2.25, 2.9, 0.15), arms: t < 2.3 ? 0.7 + shake(19, 0.3) : 0, gait: t < 2.3 ? 1 : 0, stride: t * 14 }, bits: [{ mode: 7, ink: [0.55, 0.5, 0.45] }] };
    case 'flip': { const k = during(t, 0, 4.6, 0.7); return { pose: { lift: 1.4 * k + 0.12 * Math.sin(t * 2.4) * k, tip: Math.PI * k, spin: t * 0.9 * k, arms: k * (0.85 + shake(3, 0.12)), gait: 0.25 * k, stride: t * 2.5 }, bits: [{ mode: 2, ink: [0.62, 0.3, 1] }] }; }
    case 'ice': { const k = during(t, 0.5, 3.1, 0.22); return { pose: { spin: t < 0.6 ? t * 9 : 5.4, tip: -1.5 * k, lift: hop(t - 0.35, 1, 0.5) - 1.15 * k, roll: (1 - k) * shake(14, 0.18) * during(t, 0, 0.6, 0.1), arms: t < 3.4 ? 0.62 + shake(24, 0.25) * during(t, 0, 0.9, 0.1) : 0, gait: during(t, 0, 0.7, 0.1), stride: t * 20 }, bits: [{ mode: 5, ink: [0.72, 0.9, 1] }] }; }
    case 'bolt': { const hit = Math.exp(-(t % 1.7) * 3) * Number(t < 3.4); return { pose: { lift: 0.5 * hit, roll: shake(60, 0.14) * hit, arms: 0.5 + 0.35 * hit, gait: 0.5 * hit, stride: 1.5 }, bits: [{ mode: 4, ink: BLUE }, ...(t < 3.6 ? [{ mode: 8, ink: BLUE } as Bits] : [])] }; }
    case 'static': return { pose: { roll: shake(38, 0.07), spin: Math.sin(t * 2.2) * 1.1, arms: 0.75 * during(t, 0, 4.6) }, bits: [{ mode: 8, ink: BLUE }, { mode: 8, ink: [0.9, 0.95, 1] }] };
    case 'barrier': { const up = spring(clamp(t / 0.6)) * ease(clamp((ACT_S + 0.6 - t) / 0.5)); return { pose: { lift: hop(t, 0.9, 0.45), spin: Math.sin(t * 2.6) * 1.3 * clamp(t - 0.4), arms: 0.7 * startled }, bits: [{ mode: 7, ink: [0.55, 0.5, 0.45] }], posts: { ink: [1, 0.25, 0.03], up, n: 9 } }; }
    case 'signal': { const up = spring(clamp(t / 0.5)) * ease(clamp((ACT_S + 0.6 - t) / 0.5)); return { pose: { lift: hop(t, 0.7, 0.4), spin: Math.sin(t * 2.2) * clamp(t - 0.4), arms: 0.7 * startled }, bits: [{ mode: 7, ink: [0.55, 0.5, 0.45] }], posts: { ink: [0.9, 0.03, 0.02], up, n: 5 }, beam: { ink: RED, power: 1.1 * during(t, 0, 5) * (0.35 + 0.65 * Number(Math.sin(t * 9) > 0)) } }; }
    case 'eye': { const k = during(t, 0, 5); return { pose: { lift: hop(t, 0.7, 0.4), spin: Math.sin(t * 3.4) * 1.5 * k, arms: 0.86 * k }, bits: [], beam: { ink: [1, 0.9, 0.55], power: 0.75 * k } }; }
    case 'dark': return { pose: { spin: Math.sin(t * 1.8) * 1.6, arms: 0.42 * during(t, 0.2, 4.8), gait: 0.25, stride: t * 4 }, bits: [{ mode: 3, ink: [0.015, 0.012, 0.03] }, { mode: 3, ink: [0.05, 0.03, 0.09] }] };
    case 'fog': return { pose: { spin: Math.sin(t * 1.6) * 1.8, arms: 0.42 * during(t, 0.2, 4.8), gait: 0.25, stride: t * 4 }, bits: [{ mode: 3, ink: [0.8, 0.83, 0.88] }] };
    // A start, then the head and shoulders drop. They shake their head, and kick at the ground.
    case 'caught': { const k = ease(clamp((t - 0.35) / 0.9)), foot = during(t, 2.9, 3.5, 0.28); return { pose: { lift: hop(t, 0.35, 0.3), tip: -0.1 * k, squash: 1 - 0.045 * k, droop: 1.15 * k + 0.1 * Math.sin(t * 1.7) * k, spin: 0.16 * Math.sin((t - 1.3) * 6.5) * during(t, 1.3, 2.7, 0.3), arms: 0.3 * during(t, 0, 0.5, 0.12), kick: foot * 0.95 - 0.5 * during(t, 2.5, 3.05, 0.22) }, bits: t > 3.05 ? [{ mode: 7, ink: [0.6, 0.55, 0.5], since: 3.05 }] : [] }; }
    // Finding something in time is only worth a quick fist, and a nod.
    case 'glad': { const k = during(t, 0.15, 1.7, 0.4); return { pose: { cheer: 0.85 * k, tip: -0.07 * during(t, 1.7, 2.2, 0.22) - 0.07 * during(t, 2.3, 2.8, 0.22) }, bits: [] }; }
    // Losing is a sigh and a slow shake of the head, with everyone able to see them.
    case 'gutted': { const k = ease(clamp((t - 0.3) / 1.1)); return { pose: { droop: 0.85 * k, squash: 1 - 0.03 * k, spin: 0.14 * Math.sin((t - 1.5) * 4.2) * during(t, 1.5, 3.2, 0.4) }, bits: [], beam: { ink: [1, 0.9, 0.55], power: 0.5 * during(t, 0, 5) } }; }
    // Down small, and very still.
    case 'duck': { const k = during(t, 0, 6.6, 0.6); return { pose: { squash: 1 - 0.3 * k, droop: 0.55 * k, gait: 0 }, bits: [] }; }
    // Phone up, and held still.
    case 'photo': return { pose: { hold: ease(clamp((t + 2.2) / 0.7)) * ease(clamp((1.5 - t) / 0.6)), tip: 0.03 }, bits: [], phone: true };
    case 'won': return { pose: { lift: Math.abs(Math.sin(t * 4.2)) * 1.1, spin: 6.283 * ease(clamp((t % 1.5) / 0.75)), arms: 0.92 }, bits: [] };
    case 'surprise': return { pose: { lift: hop(t, 0.8, 0.42), arms: 0.8 * during(t, 0, 0.9, 0.15) }, bits: [] };
    default: { const k = during(t, 0, 4.4, 0.5); return { pose: { spin: t < 4.4 ? 26 * (1 - Math.exp(-t * 0.9)) : 0, roll: 0.18 * k * Math.sin(t * 6), arms: 0.5 * k }, bits: [{ mode: 9, ink: [1, 0.78, 0.12] }] }; }
  }
}
