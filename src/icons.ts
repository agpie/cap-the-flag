/** Small drawings, all in a 40 by 40 box and coloured by the text around them. Cards keep their own in their files. */
export const ICONS = {
  flag: '<path d="M10 36V5h20l-5 7 5 7H10"/>',
  train: '<rect x="10" y="5" width="20" height="23" rx="5"/><path d="M10 17h20M15 28l-4 6M25 28l4 6"/>',
  bus: '<rect x="5" y="8" width="30" height="22" rx="4"/><path d="M11 30v4M29 30v4"/><path d="M5 20h30"/>',
  lock: '<rect x="8" y="17" width="24" height="18" rx="3"/><path d="M13 17v-5a7 7 0 0114 0v5"/>',
  all: '<path d="M5 14V5h9M26 5h9v9M35 26v9h-9M14 35H5v-9"/>',
  capture: '<path d="M4 13V4h9M27 4h9v9M36 27v9h-9M13 36H4v-9"/><rect x="13" y="13" width="14" height="14" rx="2" fill="currentColor"/>',
  white: '<path d="M9 37V4"/><path d="M9 6c8-5 13 5 24 0v17c-11 5-16-5-24 0z" fill="currentColor"/>',
  deck: '<path d="M12 8l14-4 7 24-6 2" /><rect x="7" y="9" width="18" height="26" rx="3" fill="#fff"/><path d="M13 18.500a3.300 3.300 0 116 1.800c-1.500 1-2.500 1.500-2.500 3.200" stroke-width="3"/><circle cx="16.500" cy="28.500" r="1" fill="currentColor"/>',
  chat: '<path d="M5 7h30v21H18l-9 7v-7H5z"/><path d="M12 15h16M12 21h10"/>',
  sweep: '<circle cx="20" cy="20" r="15"/><path d="M20 20L30 9"/><circle cx="14" cy="15" r="2.500" fill="currentColor"/>',
  zone: '<circle cx="20" cy="20" r="15" stroke-dasharray="5 5.500"/><circle cx="20" cy="20" r="6"/>',
  menu: '<path d="M6 11h28M6 20h28M6 29h28" stroke-width="4"/>',
  plus: '<path d="M20 7v26M7 20h26" stroke-width="5"/>',
  card: '<rect x="8" y="4" width="24" height="32" rx="3"/><path d="M9.500 6h21v7h-21z" fill="currentColor"/>',
  clock: '<circle cx="20" cy="20" r="15"/><path d="M20 11v9l7 4"/>',
  warn: '<path d="M20 5l17 30H3zM20 16v9"/><circle cx="20" cy="30" r="1" fill="currentColor"/>',
  share: '<path d="M20 25V4M12 11l8-8 8 8M7 20v15h26V20"/>',
  exit: '<path d="M16 35H6V5h10M15 20h19M26 11l9 9-9 9"/>',
  leave: '<path d="M24 35h10V5H24M25 20H5M13 11l-9 9 9 9"/>',
  tick: '<path d="M7 21l9 9L33 11" stroke-width="5"/>',
  gps: '<circle cx="20" cy="20" r="11"/><circle cx="20" cy="20" r="3" fill="currentColor"/><path d="M20 3v6M20 31v6M3 20h6M31 20h6"/>',
  deadzone: '<path d="M6 14a20 20 0 0128 0M12 21a12 12 0 0116 0"/><circle cx="20" cy="29" r="2.5" fill="currentColor"/><path d="M8 35L32 5"/>',
  surfaceonly: '<rect x="10" y="5" width="20" height="23" rx="5"/><path d="M10 17h20M15 28l-4 6M25 28l4 6"/><path d="M5 35L35 4"/>',
  nobus: '<rect x="5" y="8" width="30" height="22" rx="4"/><path d="M11 30v4M29 30v4"/><path d="M5 36L35 4"/>',
  earlywarning: '<path d="M8 28h24c-3-3-3-6-3-11a9 9 0 00-18 0c0 5 0 8-3 11zM17 33a3.5 3.5 0 006 0"/>',
  camera: '<path d="M4 12h8l3-5h10l3 5h8v22H4z"/><circle cx="20" cy="22" r="7"/>',
  sun: '<circle cx="20" cy="20" r="7"/><path d="M20 4v5M20 31v5M4 20h5M31 20h5M8.700 8.700l3.500 3.500M27.800 27.800l3.500 3.500M31.300 8.700l-3.500 3.500M12.200 27.800l-3.500 3.500"/>',
  compass: '<circle cx="20" cy="20" r="15"/><path d="M26 14l-4 8-8 4 4-8z" fill="currentColor"/>',
  help: '<circle cx="20" cy="20" r="16"/><path d="M15 16a5 5 0 119 3c-2 1.500-4 2-4 5"/><circle cx="20" cy="29" r="1" fill="currentColor"/>',
  swap: '<path d="M6 14h26M25 6l8 8-8 8M34 28H8M15 21l-8 7 8 8"/>',
  undo: '<path d="M8 15h17a9 9 0 010 18H13M15 7l-8 8 8 8"/>',
  pin: '<path d="M20 36C12 27 7 22 7 15a13 13 0 0126 0c0 7-5 12-13 21z"/><circle cx="20" cy="15" r="4"/>',
  runner: '<rect x="4" y="4" width="32" height="32" rx="5" fill="currentColor" stroke="none"/><path d="M14 14h12v12H14z" fill="var(--hole, #c2410c)" stroke="none"/>',
  chaser: '<circle cx="20" cy="20" r="17" fill="currentColor" stroke="none"/><circle cx="20" cy="20" r="6" fill="var(--hole, #1b3fa0)" stroke="none"/>',
  veto: '<rect x="8" y="4" width="24" height="32" rx="3"/><path d="M14 14l12 12M26 14L14 26"/>',
  back: '<path d="M34 20H7M17 9L6 20l11 11"/>',
  map: '<path d="M4 9l10-4 12 4 10-4v26l-10 4-12-4-10 4zM14 5v26M26 9v26"/>',
  cross: '<path d="M9 9l22 22M31 9L9 31" stroke-width="5"/>',
  dove: '<path d="M2 15L8 12.500C10 8 15 8 17.500 12L19 14.500C20 9 26 3.500 36 3C36 11.500 32.500 17.500 27 20.500L38.500 25L28.500 28.500C24.500 34.500 17.500 36 12 33.500C6.500 31 4.500 25 6 18.500Z" fill="currentColor" stroke="none"/>',
} as const;
export type Icon = keyof typeof ICONS;

const NS = 'http://www.w3.org/2000/svg';

/** Draws an icon. `inner` only ever comes from this app's own files. */
export function drawing(inner: string, size: number, box = '0 0 40 40'): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', box);
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  svg.innerHTML = inner;
  return svg;
}
/** A trap on the map: its own top on the base they all share, in a 100 by 108 box. */
export const towerOf = (top: string | undefined, size: number) => {
  const svg = drawing(`<g fill="currentColor" stroke="none"><path d="M41 98L45 58h10l4 40z"/><rect x="26" y="96" width="48" height="9" rx="2"/>${top ?? '<circle cx="50" cy="36" r="24"/>'}</g>`, size, '0 0 100 108');
  svg.classList.replace('icon', 'tower');
  return svg;
};
export const icon = (name: Icon, size = 26) => drawing(ICONS[name], size);

/** A ring that empties clockwise as time runs out. `share` is what's left, from 0 to 1. */
export function ring(inner: string, size: number): { el: SVGSVGElement; set(share: number): void } {
  const r = 25, round = 2 * Math.PI * r;
  const el = drawing(
    `<circle cx="30" cy="30" r="29" fill="#fff" stroke="none"/><circle class="ring-back" cx="30" cy="30" r="${r}"/>` +
    `<circle class="ring-left" cx="30" cy="30" r="${r}" transform="translate(60 0) scale(-1 1) rotate(-90 30 30)"/>` +
    `<g transform="translate(15 15) scale(.75)">${inner}</g>`, size, '0 0 60 60');
  const left = el.querySelector('.ring-left')!;
  return { el, set: (share) => left.setAttribute('stroke-dasharray', `${(round * Math.min(1, Math.max(0, share))).toFixed(1)} ${round.toFixed(1)}`) };
}
