/** Turns something on the screen into dust, with a few words rising out of it. */
import { moves } from './board';

const ACROSS = 6, DOWN = 7;

export function dissolve(el: HTMLElement, words: string) {
  const { left, top, width, height } = el.getBoundingClientRect();
  const layer = Object.assign(document.createElement('div'), { className: 'dust' });
  Object.assign(layer.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  if (moves()) {
    const w = width / ACROSS, h = height / DOWN;
    for (let i = 0; i < ACROSS * DOWN; i++) {
      const x = i % ACROSS, y = Math.floor(i / ACROSS);
      // Each speck is a little window onto a copy of the whole thing.
      const speck = document.createElement('i');
      const copy = el.cloneNode(true) as HTMLElement;
      copy.removeAttribute('id');
      Object.assign(copy.style, { position: 'absolute', left: `${-x * w}px`, top: `${-y * h}px`, width: `${width}px`, height: `${height}px`, margin: '0' });
      Object.assign(speck.style, { left: `${x * w}px`, top: `${y * h}px`, width: `${w + 0.5}px`, height: `${h + 0.5}px`, animationDelay: `${(x / ACROSS) * 260 + Math.random() * 260}ms` });
      speck.style.setProperty('--x', `${20 + Math.random() * 50}px`);
      speck.style.setProperty('--y', `${-30 - Math.random() * 80}px`);
      speck.style.setProperty('--turn', `${Math.random() * 180 - 90}deg`);
      speck.append(copy);
      layer.append(speck);
    }
    layer.querySelectorAll('button').forEach((b) => { b.disabled = true; b.tabIndex = -1; });
    layer.querySelectorAll('i').forEach((i) => i.setAttribute('aria-hidden', 'true'));
  }
  const gain = Object.assign(document.createElement('strong'), { textContent: words });
  gain.setAttribute('role', 'status');
  layer.append(gain);
  document.body.append(layer);
  setTimeout(() => layer.remove(), 1_900);
}
