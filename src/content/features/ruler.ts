import type { Settings } from '../../shared/settings';
import { overlay, overlayStyle } from '../dom';
import type { Feature } from '../engine';

/**
 * Reading ruler (a tinted band that follows the pointer) and reading mask
 * (everything above and below the band is dimmed). Follows keyboard focus
 * too, so it works without a mouse.
 */

const CSS = `
  .ruler { position: fixed; left: 0; right: 0; top: 0; pointer-events: none; will-change: transform; }
  .band {
    background: rgba(255, 205, 60, 0.16);
    border-block: 2px solid rgba(214, 150, 0, 0.55);
  }
  .shade { position: fixed; left: 0; right: 0; pointer-events: none; background: rgba(12, 10, 8, 0.62); will-change: transform; }
  .shade.top { top: 0; height: 100vh; }
  .shade.bottom { top: 0; height: 100vh; }
`;

let root: HTMLElement | null = null;
let mode: Settings['ruler'] = 'off';
let height = 64;
let y = innerHeight / 3;
let frame = 0;

function draw(): void {
  frame = 0;
  if (!root) return;
  const top = Math.round(y - height / 2);
  if (mode === 'line') {
    const band = root.querySelector<HTMLElement>('.band')!;
    band.style.height = `${height}px`;
    band.style.transform = `translateY(${top}px)`;
  } else {
    const upper = root.querySelector<HTMLElement>('.top')!;
    const lower = root.querySelector<HTMLElement>('.bottom')!;
    upper.style.transform = `translateY(${top - innerHeight}px)`;
    lower.style.transform = `translateY(${top + height}px)`;
  }
}

function moveTo(nextY: number): void {
  y = nextY;
  if (!frame) frame = requestAnimationFrame(draw);
}

const onPointer = (e: PointerEvent) => moveTo(e.clientY);
const onFocus = (e: FocusEvent) => {
  const el = e.target instanceof Element ? e.target : null;
  if (!el) return;
  const r = el.getBoundingClientRect();
  moveTo(r.top + Math.min(r.height, height) / 2);
};

function mount(): void {
  unmount();
  overlayStyle('ruler', CSS);
  root = document.createElement('div');
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML =
    mode === 'line' ? '<div class="ruler band"></div>' : '<div class="shade top"></div><div class="shade bottom"></div>';
  overlay().appendChild(root);
  addEventListener('pointermove', onPointer, { passive: true, capture: true });
  addEventListener('focusin', onFocus, true);
  draw();
}

function unmount(): void {
  root?.remove();
  root = null;
  removeEventListener('pointermove', onPointer, true);
  removeEventListener('focusin', onFocus, true);
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
}

export const ruler: Feature = {
  name: 'ruler',
  keys: ['ruler', 'rulerHeight'],
  apply(s, prev) {
    height = s.rulerHeight;
    if (s.ruler === 'off') {
      mode = 'off';
      return unmount();
    }
    if (s.ruler !== mode || !root || prev?.ruler !== s.ruler) {
      mode = s.ruler;
      mount();
    } else {
      draw();
    }
  },
  destroy: unmount,
};
