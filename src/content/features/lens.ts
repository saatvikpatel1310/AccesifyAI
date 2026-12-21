import { isOurs, overlay, overlayStyle } from '../dom';
import type { Feature } from '../engine';

/**
 * Text lens: hover any text (or tab to any control) and a large, high-contrast
 * bubble repeats it near the pointer. Built for low vision users who can see
 * the layout but not read the small print in it.
 */

const CSS = `
  .lens {
    position: fixed; top: 0; left: 0;
    max-width: min(620px, calc(100vw - 24px));
    padding: 14px 18px 16px;
    background: #14120f; color: #fbf7ee;
    border: 2px solid #f5b83d; border-radius: 10px;
    box-shadow: 0 18px 40px -12px rgba(0,0,0,.55);
    font: 600 28px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif;
    letter-spacing: .01em;
    pointer-events: none;
    opacity: 0; transition: opacity .12s ease-out;
    overflow-wrap: anywhere;
  }
  .lens.on { opacity: 1; }
  .lens .tag {
    display: block; margin-bottom: 4px;
    font: 600 12px/1 ui-monospace, "Cascadia Mono", monospace;
    letter-spacing: .12em; text-transform: uppercase; color: #f5b83d;
  }
  @media (prefers-reduced-motion: reduce) { .lens { transition: none; } }
`;

const BLOCK = 'p, li, h1, h2, h3, h4, h5, h6, td, th, dt, dd, blockquote, figcaption, label, button, a, summary, caption, legend, span, div';
const MAX = 240;

let bubble: HTMLElement | null = null;
let frame = 0;
let hideTimer = 0;
let lastEl: Element | null = null;
let pointer = { x: 0, y: 0 };

function textAt(x: number, y: number): { el: Element; text: string } | null {
  const pos = document.caretPositionFromPoint?.(x, y);
  const node = pos?.offsetNode ?? document.caretRangeFromPoint?.(x, y)?.startContainer;
  if (!node || node.nodeType !== Node.TEXT_NODE || isOurs(node)) return null;
  // Is the pointer actually over the glyphs, not just the nearest line?
  const range = document.createRange();
  range.selectNodeContents(node);
  const hit = [...range.getClientRects()].some((r) => x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 2 && y <= r.bottom + 2);
  if (!hit) return null;
  const el = node.parentElement?.closest(BLOCK);
  if (!el) return null;
  return { el, text: clean((el as HTMLElement).innerText) };
}

function clean(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > MAX ? t.slice(0, MAX - 1).trimEnd() + '…' : t;
}

function show(text: string, x: number, y: number, tag = ''): void {
  if (!bubble) return;
  clearTimeout(hideTimer);
  bubble.innerHTML = '';
  if (tag) {
    const t = document.createElement('span');
    t.className = 'tag';
    t.textContent = tag;
    bubble.append(t);
  }
  bubble.append(text);
  bubble.classList.add('on');
  const r = bubble.getBoundingClientRect();
  const left = Math.min(Math.max(12, x - r.width / 2), innerWidth - r.width - 12);
  const below = y + 28;
  const top = below + r.height < innerHeight - 8 ? below : Math.max(8, y - r.height - 28);
  bubble.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

function hideSoon(): void {
  clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    bubble?.classList.remove('on');
    lastEl = null;
  }, 260);
}

function tick(): void {
  frame = 0;
  const found = textAt(pointer.x, pointer.y);
  if (!found || !found.text) return hideSoon();
  if (found.el === lastEl && bubble?.classList.contains('on')) {
    show(bubble.lastChild?.textContent ?? found.text, pointer.x, pointer.y);
    return;
  }
  lastEl = found.el;
  show(found.text, pointer.x, pointer.y);
}

const onMove = (e: PointerEvent) => {
  pointer = { x: e.clientX, y: e.clientY };
  if (!frame) frame = requestAnimationFrame(tick);
};

const onFocus = (e: FocusEvent) => {
  const el = e.target;
  if (!(el instanceof HTMLElement) || isOurs(el)) return;
  const label = el.getAttribute('aria-label') || el.innerText || (el as HTMLInputElement).placeholder || el.title;
  if (!label?.trim()) return;
  const r = el.getBoundingClientRect();
  show(clean(label), r.left + r.width / 2, r.bottom, el.getAttribute('role') ?? el.tagName.toLowerCase());
};

const onLeave = () => hideSoon();

function mount(): void {
  if (bubble) return;
  overlayStyle('lens', CSS);
  bubble = document.createElement('div');
  bubble.className = 'lens';
  bubble.setAttribute('aria-hidden', 'true');
  overlay().appendChild(bubble);
  addEventListener('pointermove', onMove, { passive: true, capture: true });
  addEventListener('focusin', onFocus, true);
  document.addEventListener('pointerleave', onLeave);
}

function unmount(): void {
  bubble?.remove();
  bubble = null;
  removeEventListener('pointermove', onMove, true);
  removeEventListener('focusin', onFocus, true);
  document.removeEventListener('pointerleave', onLeave);
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  clearTimeout(hideTimer);
}

export const lens: Feature = {
  name: 'lens',
  keys: ['textLens'],
  apply: (s) => (s.textLens ? mount() : unmount()),
  destroy: unmount,
};
