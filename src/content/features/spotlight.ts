import { isOurs, overlay, overlayStyle } from '../dom';
import type { Feature } from '../engine';

/**
 * Spotlight: dim the page except the paragraph you're on. Follows the
 * pointer and keyboard focus. The "hole" is one element with a huge spread
 * shadow, so there is a single box to animate rather than four panels.
 */

const CSS = `
  .spot {
    position: fixed; top: 0; left: 0; width: 0; height: 0;
    border-radius: 8px;
    box-shadow: 0 0 0 200vmax rgba(14, 12, 9, 0.6);
    pointer-events: none;
    opacity: 0;
    transition: transform .14s ease-out, width .14s ease-out, height .14s ease-out, opacity .2s;
  }
  .spot.on { opacity: 1; }
  @media (prefers-reduced-motion: reduce) { .spot { transition: opacity .2s; } }
`;

const BLOCKS = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, pre, figure, td, th, dd, dt, summary, label, form, table, tr';
const PAD = 8;

let spot: HTMLElement | null = null;
let target: Element | null = null;
let frame = 0;
let pointer = { x: -1, y: -1 };

function blockAt(x: number, y: number): Element | null {
  const el = document.elementFromPoint(x, y);
  if (!el || isOurs(el) || el === document.body || el === document.documentElement) return null;
  const block = el.closest(BLOCKS);
  if (block) return block;
  // Fall back to the element itself if it's a reasonably sized text container.
  const r = el.getBoundingClientRect();
  return r.height < innerHeight * 0.5 && (el as HTMLElement).innerText?.trim() ? el : null;
}

function place(): void {
  frame = 0;
  if (!spot) return;
  if (!target?.isConnected) {
    spot.classList.remove('on');
    return;
  }
  const r = target.getBoundingClientRect();
  spot.style.transform = `translate(${Math.round(r.left - PAD)}px, ${Math.round(r.top - PAD)}px)`;
  spot.style.width = `${Math.round(r.width + PAD * 2)}px`;
  spot.style.height = `${Math.round(r.height + PAD * 2)}px`;
  spot.classList.add('on');
}

function schedule(): void {
  if (!frame) frame = requestAnimationFrame(place);
}

const onMove = (e: PointerEvent) => {
  pointer = { x: e.clientX, y: e.clientY };
  const next = blockAt(pointer.x, pointer.y);
  if (next && next !== target) {
    target = next;
    schedule();
  }
};
const onFocus = (e: FocusEvent) => {
  if (!(e.target instanceof Element) || isOurs(e.target)) return;
  target = e.target.closest(BLOCKS) ?? e.target;
  schedule();
};
const onScroll = () => schedule();

function mount(): void {
  if (spot) return;
  overlayStyle('spotlight', CSS);
  spot = document.createElement('div');
  spot.className = 'spot';
  spot.setAttribute('aria-hidden', 'true');
  overlay().appendChild(spot);
  addEventListener('pointermove', onMove, { passive: true, capture: true });
  addEventListener('focusin', onFocus, true);
  addEventListener('scroll', onScroll, { passive: true, capture: true });
  addEventListener('resize', onScroll, { passive: true });
}

function unmount(): void {
  spot?.remove();
  spot = null;
  target = null;
  removeEventListener('pointermove', onMove, true);
  removeEventListener('focusin', onFocus, true);
  removeEventListener('scroll', onScroll, true);
  removeEventListener('resize', onScroll);
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
}

export const spotlight: Feature = {
  name: 'spotlight',
  keys: ['spotlight'],
  apply: (s) => (s.spotlight ? mount() : unmount()),
  destroy: unmount,
};
