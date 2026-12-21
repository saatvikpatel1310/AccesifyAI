/**
 * Small DOM helpers shared by every content feature.
 *
 * Everything Accesify adds to a page is tagged with `data-accesify` so a
 * newer copy of the script (after an extension update) can find and remove
 * what an orphaned older copy left behind.
 */

export const ATTR = 'data-accesify';

/** Run `fn` once <body> exists. Content scripts start at document_start. */
export function whenBody(fn: () => void): void {
  if (document.body) return fn();
  const obs = new MutationObserver(() => {
    if (!document.body) return;
    obs.disconnect();
    fn();
  });
  obs.observe(document.documentElement, { childList: true });
}

export function whenReady(): Promise<void> {
  if (document.readyState !== 'loading') return Promise.resolve();
  return new Promise((r) => document.addEventListener('DOMContentLoaded', () => r(), { once: true }));
}

/** A named <style> element that can be rewritten or removed. */
export class Sheet {
  private el: HTMLStyleElement | null = null;
  constructor(private readonly name: string) {}

  set(css: string): void {
    if (!css.trim()) return this.remove();
    if (!this.el || !this.el.isConnected) {
      this.el = document.createElement('style');
      this.el.setAttribute(ATTR, this.name);
      (document.head ?? document.documentElement).appendChild(this.el);
    }
    if (this.el.textContent !== css) this.el.textContent = css;
  }

  remove(): void {
    this.el?.remove();
    this.el = null;
  }
}

// ── Overlay host ──────────────────────────────────────────────────────────
//
// All of Accesify's on-page UI (reading ruler, hint labels, the speech bar,
// the reader view) renders inside one shadow root so page CSS cannot touch
// it and it cannot leak styles into the page.

let shadow: ShadowRoot | null = null;
let hostEl: HTMLElement | null = null;

// Note: no `:host { all: … !important }` here. In the cascade an !important
// :host rule from inside the shadow tree beats the host's own inline
// !important styles, which would silently drop its fixed position and
// z-index and paint our UI underneath the site's sticky headers.
const HOST_CSS = `
  *, *::before, *::after { box-sizing: border-box; }
  [hidden] { display: none !important; }
`;

export function overlay(): ShadowRoot {
  if (shadow && hostEl?.isConnected) return shadow;
  hostEl = document.createElement('div');
  hostEl.setAttribute(ATTR, 'ui');
  hostEl.id = 'accesify-ui';
  for (const [k, v] of Object.entries({
    position: 'fixed',
    inset: '0',
    'z-index': '2147483647',
    'pointer-events': 'none',
    display: 'block',
    contain: 'layout style',
  })) {
    hostEl.style.setProperty(k, v, 'important');
  }
  shadow = hostEl.attachShadow({ mode: 'open' });
  const base = document.createElement('style');
  base.textContent = HOST_CSS;
  shadow.appendChild(base);
  document.documentElement.appendChild(hostEl);
  return shadow;
}

export function overlayHost(): HTMLElement | null {
  return hostEl;
}

/** Mount a component's stylesheet into the overlay once. */
export function overlayStyle(name: string, css: string): void {
  const root = overlay();
  if (root.querySelector(`style[data-name="${name}"]`)) return;
  const el = document.createElement('style');
  el.dataset.name = name;
  el.textContent = css;
  root.appendChild(el);
}

/** True for nodes Accesify created, which features must never process. */
export function isOurs(node: Node | null): boolean {
  const el = node instanceof Element ? node : node?.parentElement;
  return !!el?.closest(`[${ATTR}]`);
}

/** Remove everything any copy of Accesify ever put into this document. */
export function purge(): void {
  document.querySelectorAll(`[${ATTR}]`).forEach((el) => el.remove());
  shadow = null;
  hostEl = null;
}

// ── Text walking ──────────────────────────────────────────────────────────

const SKIP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION',
  'CODE', 'PRE', 'KBD', 'SAMP', 'SVG', 'MATH', 'CANVAS', 'IFRAME', 'OBJECT',
]);

/** Visible, prose-like text nodes under `root`, skipping code and inputs. */
export function textNodes(root: Node, minLength = 1): Text[] {
  const out: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || SKIP_TAGS.has(parent.tagName) || parent.isContentEditable) return NodeFilter.FILTER_REJECT;
      if (parent.closest(`[${ATTR}], [contenteditable=""], [contenteditable="true"], code, pre, svg`)) {
        return NodeFilter.FILTER_REJECT;
      }
      return (node.nodeValue?.trim().length ?? 0) >= minLength ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    },
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n as Text);
  return out;
}

/** Schedule work in idle time, in chunks, so big pages stay responsive. */
export function inChunks<T>(items: T[], each: (item: T) => void, chunk = 400): Promise<void> {
  return new Promise((resolve) => {
    let i = 0;
    const step = (deadline?: IdleDeadline) => {
      // Always make some progress, then keep going while the idle budget lasts.
      for (let n = 0; i < items.length && n < chunk; n++) {
        each(items[i++]!);
        if (deadline && n > 25 && deadline.timeRemaining() < 1) break;
      }
      if (i < items.length) schedule(step);
      else resolve();
    };
    schedule(step);
  });
}

function schedule(fn: (d?: IdleDeadline) => void) {
  if ('requestIdleCallback' in window) requestIdleCallback(fn, { timeout: 200 });
  else setTimeout(fn, 16);
}

/** Debounced MutationObserver over the body for features that track new content. */
export function observeAdditions(onAdd: (nodes: Node[]) => void, wait = 250): () => void {
  let pending: Node[] = [];
  let timer = 0;
  const obs = new MutationObserver((records) => {
    for (const r of records) {
      r.addedNodes.forEach((n) => {
        if (!isOurs(n)) pending.push(n);
      });
    }
    if (!pending.length) return;
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const batch = pending.filter((n) => n.isConnected);
      pending = [];
      if (batch.length) onAdd(batch);
    }, wait);
  });
  whenBody(() => obs.observe(document.body, { childList: true, subtree: true }));
  return () => {
    obs.disconnect();
    clearTimeout(timer);
    pending = [];
  };
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export function isVisible(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return false;
  const style = getComputedStyle(el);
  return style.visibility !== 'hidden' && style.display !== 'none' && +style.opacity > 0.05;
}

export function inViewport(rect: DOMRect): boolean {
  return rect.bottom > 0 && rect.right > 0 && rect.top < innerHeight && rect.left < innerWidth;
}

/** A short, human-readable label for an element (used by hints and the audit). */
export function describe(el: Element, max = 60): string {
  const tag = el.tagName.toLowerCase();
  const text = (el.getAttribute('aria-label') || (el as HTMLElement).innerText || el.getAttribute('alt') || el.getAttribute('title') || '')
    .replace(/\s+/g, ' ')
    .trim();
  const src = el.getAttribute('src');
  const bit = text || (src ? src.split('/').pop()!.split('?')[0]! : '');
  const short = bit.length > max ? bit.slice(0, max - 1) + '…' : bit;
  return short ? `<${tag}> ${short}` : `<${tag}>`;
}
