import { Sheet, observeAdditions, whenReady } from '../dom';
import type { Feature } from '../engine';

/**
 * Stop motion (WCAG 2.2.2, 2.3.3): finish every CSS animation and transition
 * instantly, freeze animated GIFs on their first frame, pause SVG animation,
 * and stop video that starts playing without the user asking.
 */

const sheet = new Sheet('motion');
const FROZEN = 'data-afrozen';

// Collapsing durations (rather than pausing) lands every animation on its end
// state, so content that fades in is visible instead of stuck at opacity 0.
const CSS = `
  *, *::before, *::after {
    animation-duration: 0.001ms !important;
    animation-delay: 0s !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
    transition-delay: 0s !important;
    scroll-behavior: auto !important;
    view-transition-name: none !important;
  }
  img[${FROZEN}] { display: none !important; }
`;

let active = false;
let lastGesture = 0;
let stopObserving: (() => void) | null = null;
const canvases = new Map<HTMLImageElement, HTMLCanvasElement>();

function looksAnimated(img: HTMLImageElement): boolean {
  const src = (img.currentSrc || img.src).toLowerCase();
  return /\.gif($|[?#])/.test(src) || src.startsWith('data:image/gif');
}

/** Paint the current frame onto a canvas laid exactly over the image. */
function freeze(img: HTMLImageElement): void {
  if (canvases.has(img) || !looksAnimated(img)) return;
  if (!img.complete || !img.naturalWidth) {
    img.addEventListener('load', () => active && freeze(img), { once: true });
    return;
  }
  const rect = img.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('data-accesify', 'frozen-gif');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  // A cross-origin draw taints the canvas, which only matters for reading
  // pixels back. Displaying a tainted canvas is fine.
  canvas.getContext('2d')?.drawImage(img, 0, 0);
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', img.alt || 'Paused animation');
  canvas.title = 'Animation paused by Accesify';
  // Take the image's place in the flow: same classes, same inline style,
  // same rendered box. The image itself is display:none until unfrozen.
  canvas.className = img.className;
  canvas.style.cssText = img.style.cssText;
  canvas.style.width = `${rect.width}px`;
  canvas.style.height = `${rect.height}px`;
  canvas.style.maxWidth = '100%';
  img.setAttribute(FROZEN, '');
  img.insertAdjacentElement('afterend', canvas);
  canvases.set(img, canvas);
}

function freezeUnder(root: ParentNode): void {
  if (root instanceof HTMLImageElement) freeze(root);
  root.querySelectorAll?.('img').forEach(freeze);
  root.querySelectorAll?.('svg').forEach((svg) => {
    try {
      (svg as SVGSVGElement).pauseAnimations();
    } catch {
      /* not an outer <svg> */
    }
  });
  root.querySelectorAll?.('video').forEach((v) => {
    v.autoplay = false;
    if (!v.paused && Date.now() - lastGesture > 1000) v.pause();
  });
}

function unfreeze(): void {
  canvases.forEach((canvas, img) => {
    canvas.remove();
    img.removeAttribute(FROZEN);
  });
  canvases.clear();
  document.querySelectorAll('svg').forEach((svg) => {
    try {
      (svg as SVGSVGElement).unpauseAnimations();
    } catch {
      /* ignore */
    }
  });
}

const onGesture = () => {
  lastGesture = Date.now();
};

/** Media that starts on its own is paused; media the user starts plays. */
const onPlay = (e: Event) => {
  const media = e.target;
  if (media instanceof HTMLMediaElement && Date.now() - lastGesture > 1000) media.pause();
};

function on(): void {
  if (active) return;
  active = true;
  sheet.set(CSS);
  addEventListener('pointerdown', onGesture, true);
  addEventListener('keydown', onGesture, true);
  document.addEventListener('play', onPlay, true);
  void whenReady().then(() => {
    if (!active) return;
    freezeUnder(document);
    stopObserving ??= observeAdditions((nodes) => nodes.forEach((n) => n instanceof Element && freezeUnder(n)));
  });
}

function off(): void {
  if (!active) return;
  active = false;
  sheet.remove();
  removeEventListener('pointerdown', onGesture, true);
  removeEventListener('keydown', onGesture, true);
  document.removeEventListener('play', onPlay, true);
  stopObserving?.();
  stopObserving = null;
  unfreeze();
}

export const motion: Feature = {
  name: 'motion',
  keys: ['stopMotion'],
  apply: (s) => (s.stopMotion ? on() : off()),
  destroy: off,
};
