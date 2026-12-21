import type { Settings } from '../../shared/settings';
import { Sheet, inChunks, observeAdditions, textNodes, whenReady } from '../dom';
import type { Feature } from '../engine';

/**
 * Fixation anchors: the first part of each word is emboldened so the eye has
 * a landing point and can skim the rest. Some readers with ADHD or dyslexia
 * find long passages much easier to track this way.
 *
 * Text nodes are swapped for <span data-afx> wrappers that keep the exact
 * original string, so turning it off restores the text byte-for-byte.
 */

const MARK = 'data-afx';
const sheet = new Sheet('fixation');
let stopObserving: (() => void) | null = null;
let generation = 0;

/** How many leading letters of a word get emboldened. */
export function anchorLength(word: string): number {
  const n = [...word].length;
  if (n <= 1) return n;
  if (n <= 3) return 1;
  if (n <= 6) return 2;
  return Math.ceil(n * 0.4);
}

const WORD = /[\p{L}\p{M}][\p{L}\p{M}'’-]*/gu;

/** Build the replacement for one text node. Exported for tests. */
export function anchorFragment(text: string, doc: Document = document): DocumentFragment {
  const frag = doc.createDocumentFragment();
  let last = 0;
  for (const m of text.matchAll(WORD)) {
    const start = m.index!;
    if (start > last) frag.append(text.slice(last, start));
    const chars = [...m[0]];
    const k = anchorLength(m[0]);
    const b = doc.createElement('b');
    b.textContent = chars.slice(0, k).join('');
    frag.append(b, chars.slice(k).join(''));
    last = start + m[0].length;
  }
  if (last < text.length) frag.append(text.slice(last));
  return frag;
}

function anchor(node: Text): void {
  const parent = node.parentElement;
  if (!node.isConnected || !parent || parent.closest(`[${MARK}], h1, h2, h3, h4, h5, h6, button, label, nav`)) return;
  const text = node.nodeValue ?? '';
  if (!/\p{L}{2}/u.test(text)) return;
  const span = document.createElement('span');
  span.setAttribute(MARK, '');
  span.append(anchorFragment(text));
  node.replaceWith(span);
}

function anchorUnder(root: Node, gen: number): Promise<void> {
  return inChunks(textNodes(root, 2), (t) => {
    if (gen === generation) anchor(t);
  });
}

function restore(): void {
  document.querySelectorAll(`[${MARK}]`).forEach((span) => {
    span.replaceWith(document.createTextNode(span.textContent ?? ''));
  });
  // Re-join text that we split, so the DOM looks exactly like before.
  document.body?.normalize();
}

function render(s: Settings): void {
  const gen = ++generation;
  if (!s.fixation) {
    stopObserving?.();
    stopObserving = null;
    sheet.remove();
    restore();
    return;
  }
  sheet.set(`[${MARK}] > b { font-weight: 700 !important; font-style: inherit !important; }`);
  void whenReady().then(() => {
    if (gen !== generation) return;
    void anchorUnder(document.body, gen);
    stopObserving ??= observeAdditions((nodes) => nodes.forEach((n) => void anchorUnder(n, generation)));
  });
}

export const fixation: Feature = {
  name: 'fixation',
  keys: ['fixation'],
  apply: render,
  destroy() {
    generation++;
    stopObserving?.();
    stopObserving = null;
    sheet.remove();
    restore();
  },
};
