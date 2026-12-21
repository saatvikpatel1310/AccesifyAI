import { isOurs, overlay, overlayStyle } from '../dom';
import { live } from '../engine';

/**
 * Click hints: every clickable thing on screen gets a number. Type the
 * number (or say "click 12") to activate it. For anyone who can't use a
 * mouse precisely: tremor, switch access, one-handed use, voice.
 */

const CSS = `
  .hints { position: fixed; inset: 0; pointer-events: none; }
  .hint {
    position: fixed; top: 0; left: 0;
    min-width: 18px; padding: 2px 4px 3px; border-radius: 5px;
    background: #ffd23f; color: #16140f;
    border: 1.5px solid #16140f;
    box-shadow: 0 2px 0 #16140f;
    font: 700 12px/1 ui-monospace, "Cascadia Mono", "SF Mono", monospace;
    text-align: center;
  }
  .hint.dim { opacity: .25; }
  .hint.match { background: #16140f; color: #ffd23f; border-color: #ffd23f; }
  .typed {
    position: fixed; left: 50%; top: 18px; transform: translateX(-50%);
    padding: 10px 16px; border-radius: 999px;
    background: #16140f; color: #fbf7ee;
    font: 600 14px/1 system-ui, -apple-system, "Segoe UI", sans-serif;
    box-shadow: 0 10px 30px -8px rgba(0,0,0,.5);
  }
  .typed b { color: #ffd23f; font-family: ui-monospace, monospace; }
`;

const CLICKABLE = [
  'a[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'summary',
  'label[for]',
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
  '[onclick]',
].join(',');

let layer: HTMLElement | null = null;
let targets: Element[] = [];
let typed = '';
let relayoutTimer = 0;

/** Is the element actually the thing you'd hit by clicking its centre? */
function reachable(el: Element, r: DOMRect): boolean {
  const x = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1);
  const y = Math.min(Math.max(r.top + Math.min(r.height / 2, 12), 0), innerHeight - 1);
  const hit = document.elementFromPoint(x, y);
  return !!hit && (hit === el || el.contains(hit) || hit.contains(el));
}

function gather(): Element[] {
  const seen: Element[] = [];
  for (const el of document.querySelectorAll(CLICKABLE)) {
    if (isOurs(el) || (el as HTMLButtonElement).disabled || el.closest('[inert], [aria-hidden="true"]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) continue;
    if (!reachable(el, r)) continue;
    // Skip an element nested in one we already labelled (e.g. <a><button>).
    if (seen.some((s) => s.contains(el))) continue;
    seen.push(el);
  }
  return seen;
}

function draw(): void {
  if (!layer) return;
  targets = gather();
  layer.innerHTML = '';
  const frag = document.createDocumentFragment();
  targets.forEach((el, i) => {
    const r = el.getBoundingClientRect();
    const tag = document.createElement('span');
    tag.className = 'hint';
    tag.textContent = String(i + 1);
    // Sit on the element's top-left corner, mostly above it, so the label
    // covers as little as possible of the words you read to choose it.
    const x = Math.round(Math.max(2, r.left - 6));
    const y = Math.round(Math.max(2, Math.min(innerHeight - 18, r.top - 13)));
    tag.style.transform = `translate(${x}px, ${y}px)`;
    frag.append(tag);
  });
  const banner = document.createElement('div');
  banner.className = 'typed';
  banner.setAttribute('role', 'status');
  frag.append(banner);
  layer.append(frag);
  updateTyped();
}

function updateTyped(): void {
  if (!layer) return;
  const banner = layer.querySelector('.typed')!;
  banner.innerHTML = typed
    ? `Go to <b>${typed}</b> · Enter to click`
    : `Type a number · <b>Esc</b> to close`;
  layer.querySelectorAll<HTMLElement>('.hint').forEach((h) => {
    const label = h.textContent ?? '';
    h.classList.toggle('dim', !!typed && !label.startsWith(typed));
    h.classList.toggle('match', !!typed && label === typed);
  });
}

/** Activate hint `n` (1-based). Returns false if there is no such hint. */
export function activate(n: number): boolean {
  const el = targets[n - 1];
  if (!el) return false;
  hide();
  const html = el as HTMLElement;
  html.focus({ preventScroll: true });
  const isField =
    (el instanceof HTMLInputElement && !['button', 'submit', 'reset', 'checkbox', 'radio', 'image', 'file'].includes(el.type)) ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    html.isContentEditable;
  if (isField) {
    if (el instanceof HTMLSelectElement) {
      try {
        el.showPicker();
      } catch {
        /* needs user activation in some versions */
      }
    }
    return true;
  }
  html.click();
  return true;
}

const onKey = (e: KeyboardEvent) => {
  if (!layer) return;
  if (e.key === 'Escape') {
    hide();
  } else if (/^[0-9]$/.test(e.key)) {
    typed = (typed + e.key).replace(/^0+/, '');
    const n = Number(typed);
    // Fire as soon as the number can't be extended to another hint.
    if (n > 0 && n * 10 > targets.length) {
      activate(n);
    } else {
      updateTyped();
    }
  } else if (e.key === 'Backspace') {
    typed = typed.slice(0, -1);
    updateTyped();
  } else if (e.key === 'Enter') {
    if (typed) activate(Number(typed));
  } else {
    return; // let other keys through (e.g. browser shortcuts)
  }
  e.preventDefault();
  e.stopImmediatePropagation();
};

const onViewportChange = () => {
  clearTimeout(relayoutTimer);
  relayoutTimer = window.setTimeout(draw, 120);
};

export function show(): void {
  if (layer) return draw();
  overlayStyle('hints', CSS);
  layer = document.createElement('div');
  layer.className = 'hints';
  overlay().appendChild(layer);
  typed = '';
  addEventListener('keydown', onKey, true);
  addEventListener('scroll', onViewportChange, { passive: true, capture: true });
  addEventListener('resize', onViewportChange, { passive: true });
  draw();
  live.set({ hints: true });
}

export function hide(): void {
  if (!layer) return;
  layer.remove();
  layer = null;
  targets = [];
  typed = '';
  clearTimeout(relayoutTimer);
  removeEventListener('keydown', onKey, true);
  removeEventListener('scroll', onViewportChange, true);
  removeEventListener('resize', onViewportChange);
  live.set({ hints: false });
}

export function toggle(on?: boolean): boolean {
  if (on ?? !layer) show();
  else hide();
  return !!layer;
}

export function isShowing(): boolean {
  return !!layer;
}
