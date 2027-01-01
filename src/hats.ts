/** Hats to tell people apart: which there are, what colour each starts out, and a small picture of each for the dots on the map. */
export const HATS = {
  bobble: { name: 'Bobble hat', ink: '#ee5a9b' }, cap: { name: 'Baseball cap', ink: '#1f9d55' }, duck: { name: 'Rubber duck', ink: '#ffc21a' }, top: { name: 'Top hat', ink: '#2b2f3f' },
  cone: { name: 'Traffic cone', ink: '#ff6a1f' }, crown: { name: 'Crown', ink: '#ffc21a' }, wizard: { name: 'Wizard hat', ink: '#7b3fc4' }, beret: { name: 'Beret', ink: '#d6242c' },
  propeller: { name: 'Propeller cap', ink: '#2b7de9' }, party: { name: 'Party hat', ink: '#00a4a7' }, chef: { name: 'Chef’s hat', ink: '#f4f4f0' },
} as const;
export type Hat = keyof typeof HATS;
/** What someone chose to wear. `ink` is one of the ten colours. */
export interface Wearing { hat: Hat; ink: string }
export const isHat = (v: unknown): v is Hat => typeof v === 'string' && Object.hasOwn(HATS, v);
/** The ten colours to choose from, in two rows. */
export const INKS = [['#d6242c', 'Red'], ['#ff6a1f', 'Orange'], ['#ffc21a', 'Yellow'], ['#1f9d55', 'Green'], ['#00a4a7', 'Teal'], ['#2b7de9', 'Blue'], ['#7b3fc4', 'Purple'], ['#ee5a9b', 'Pink'], ['#f4f4f0', 'White'], ['#2b2f3f', 'Black']] as const;
const apart = (a: string, b: string) => [1, 3, 5].reduce((n, i) => n + (parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) ** 2, 0);
/** Checks what another phone sent, or this one saved. Any other colour becomes the nearest of the ten. */
export const readHat = (v: unknown): Wearing | null => { const w = v as Partial<Wearing> | null; return w && typeof w === 'object' && isHat(w.hat) && typeof w.ink === 'string' && /^#[0-9a-f]{6}$/i.test(w.ink) ? { hat: w.hat, ink: INKS.map(([ink]) => ink).sort((a, b) => apart(a, w.ink!) - apart(b, w.ink!))[0] } : null; };

const dark = (ink: string, k = 0.78) => `#${[1, 3, 5].map((i) => Math.round(parseInt(ink.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;
/** Drawn in a 40 by 40 box, with the brim at the bottom. */
const ART: Record<Hat, (ink: string, dark: string) => string> = {
  bobble: (a) => `<path d="M7 31a13 16 0 0 1 26 0z" fill="${a}"/><circle cx="20" cy="11" r="5.5" fill="#eef0f5"/><rect x="4.5" y="28" width="31" height="7.5" rx="3.7" fill="#eef0f5"/>`,
  cap: (a, d) => `<path d="M4 34a12.5 15 0 0 1 25 0z" fill="${a}"/><path d="M15 34v-3h16c4 0 7 2 7.5 4.5H15z" fill="${d}"/><circle cx="16.5" cy="18.5" r="2" fill="#eef0f5"/>`,
  duck: (a, d) => `<path d="M33 16.5l6.5 2.5-6.5 3z" fill="#ff7a1a"/><path d="M8 29L2 22l10 3z" fill="${a}"/><ellipse cx="19" cy="29" rx="13" ry="7" fill="${a}"/><circle cx="27" cy="17" r="7.5" fill="${a}"/><path d="M11 27c3 5 10 5 13 0z" fill="${d}"/>`,
  top: (a) => `<path d="M9.5 6h21l-1 25h-19z" fill="${a}"/><path d="M10.3 24h19.400l-.2 4.5H10.5z" fill="#ffc21a"/><rect x="3" y="30" width="34" height="5.5" rx="2.7" fill="${a}"/>`,
  cone: (a, d) => `<path d="M17 4h6l8 27H9z" fill="${a}"/><path d="M15 11h10l1.5 5h-13zM12.1 20.5h15.800l1.5 5H10.600z" fill="#fff"/><rect x="3.5" y="30" width="33" height="5.5" rx="1.5" fill="${d}"/>`,
  crown: (a, d) => `<path d="M5 35V14l7.5 8L20 9l7.5 13L35 14v21z" fill="${a}"/><path d="M5 30h30v5H5z" fill="${d}"/><circle cx="5" cy="13" r="2.6" fill="#fff"/><circle cx="20" cy="8" r="2.6" fill="#fff"/><circle cx="35" cy="13" r="2.6" fill="#fff"/>`,
  wizard: (a, d) => `<path d="M24 2c0 8 5 18 7 29H9C11 20 15 9 24 2z" fill="${a}"/><path d="M9.7 27.5l.8-4h18.700l1 4z" fill="#ffc21a"/><ellipse cx="20" cy="31.5" rx="18" ry="4.5" fill="${d}"/>`,
  beret: (a, d) => `<path d="M20 15l1.5-5.5" stroke="${d}" stroke-width="3" stroke-linecap="round"/><path d="M2.5 26c0-9 9-13.5 19-13.5S38 17 38 24s-8 8-17 8S2.5 32 2.5 26z" fill="${a}"/><rect x="9" y="30" width="20" height="5" rx="2.5" fill="${d}"/>`,
  propeller: (a, d) => `<path d="M6 35a14 16 0 0 1 28 0z" fill="#eef0f5"/><path d="M6 35c0-9 6-16 9-16-2 4-2.5 10-2.5 16zM34 35c0-9-6-16-9-16 2 4 2.5 10 2.5 16z" fill="${a}"/><path d="M20 19v-6" stroke="#10162b" stroke-width="2.5"/><ellipse cx="12" cy="12" rx="8.5" ry="3.2" fill="${a}"/><ellipse cx="28" cy="12" rx="8.5" ry="3.2" fill="${d}"/>`,
  party: (a) => `<path d="M20 6l11.5 29.5h-23z" fill="#eef0f5"/><path d="M17 14h6l2.5 6.5h-11zM12 27h16l2.3 6H9.700z" fill="${a}"/><circle cx="20" cy="6.5" r="4" fill="#ffc21a"/>`,
  chef: (a, d) => `<path d="M9.5 35.5V26C2 24 3 13 11 13.5 13 5 27 5 29 13.5 37 13 38 24 30.5 26v9.5z" fill="${a}"/><path d="M9.5 29.5h21" stroke="${d}" stroke-width="2"/>`,
};
/** A hat as a picture, with a white line round it so that it shows up on a map. */
export function hatPicture({ hat, ink }: Wearing): string {
  const art = ART[hat](ink, dark(ink));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 44 42" width="88" height="84" stroke-linejoin="round"><g stroke="#fff" stroke-width="5">${art}</g><g stroke="#10162b" stroke-opacity=".4" stroke-width="1">${art}</g></svg>`;
}
/** The same, as an element. Everything in it is made here, and `ink` is only ever a colour. */
export function hatEl(w: Wearing, cls = 'hat'): HTMLElement {
  const el = Object.assign(document.createElement('i'), { className: cls, innerHTML: hatPicture(w) });
  el.setAttribute('aria-hidden', 'true');
  return el;
}
