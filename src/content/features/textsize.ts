import type { Settings } from '../../shared/settings';
import { isOurs, observeAdditions, textNodes, whenReady } from '../dom';
import type { Feature } from '../engine';

/**
 * Text-only scaling (WCAG 1.4.4) with an optional minimum size.
 *
 * Browser zoom scales the whole layout, which pushes content sideways on
 * fixed-width sites. Instead we pin every text-bearing element to an
 * explicit pixel size derived from its *original* computed size, so nested
 * em/rem sizes never compound, and keep each element's line-height ratio so
 * larger text never overlaps.
 */

interface Original {
  px: number;
  lineRatio: number | null;
  inline: { fs: string; fsPri: string; lh: string; lhPri: string };
}

let originals = new WeakMap<HTMLElement, Original>();
const touched = new Set<HTMLElement>();
let factor = 1;
let floor = 0;
/** When the user picks their own line height, typography owns line-height. */
let lineOverride = false;
let stopObserving: (() => void) | null = null;

const FORM_TEXT = 'input, textarea, select, button';

function targetsUnder(root: Node): HTMLElement[] {
  const set = new Set<HTMLElement>();
  for (const t of textNodes(root)) if (t.parentElement) set.add(t.parentElement);
  if (root instanceof Element) {
    if (root.matches(FORM_TEXT)) set.add(root as HTMLElement);
    root.querySelectorAll<HTMLElement>(FORM_TEXT).forEach((el) => set.add(el));
  }
  return [...set].filter((el) => !isOurs(el));
}

function measure(el: HTMLElement): Original {
  const style = getComputedStyle(el);
  let px = parseFloat(style.fontSize) || 16;

  // An element added after scaling inherits an already-scaled size from its
  // parent. Recover the size it would have had on the untouched page.
  const parent = el.parentElement;
  const parentOrig = parent ? originals.get(parent) : undefined;
  if (parent && parentOrig && touched.has(parent)) {
    const parentNow = parseFloat(getComputedStyle(parent).fontSize);
    if (Math.abs(parentNow - px) < 0.01) px = parentOrig.px;
  }

  const lh = style.lineHeight;
  const lineRatio = lh.endsWith('px') ? parseFloat(lh) / (parseFloat(style.fontSize) || 16) : null;

  return {
    px,
    lineRatio,
    inline: {
      fs: el.style.getPropertyValue('font-size'),
      fsPri: el.style.getPropertyPriority('font-size'),
      lh: el.style.getPropertyValue('line-height'),
      lhPri: el.style.getPropertyPriority('line-height'),
    },
  };
}

function scale(els: HTMLElement[]): void {
  // Read everything first, then write, so we never measure our own output.
  const plan = els.map((el) => {
    let o = originals.get(el);
    if (!o) {
      o = measure(el);
      originals.set(el, o);
    }
    return [el, o] as const;
  });

  for (const [el, o] of plan) {
    const target = Math.max(o.px * factor, floor);
    if (Math.abs(target - o.px) < 0.25 && !touched.has(el)) continue;
    el.style.setProperty('font-size', `${target.toFixed(2)}px`, 'important');
    if (o.lineRatio && !lineOverride) el.style.setProperty('line-height', o.lineRatio.toFixed(3), 'important');
    touched.add(el);
  }
}

function restore(): void {
  for (const el of touched) {
    const o = originals.get(el);
    if (!o) continue;
    el.style.removeProperty('font-size');
    el.style.removeProperty('line-height');
    if (o.inline.fs) el.style.setProperty('font-size', o.inline.fs, o.inline.fsPri);
    if (o.inline.lh) el.style.setProperty('line-height', o.inline.lh, o.inline.lhPri);
  }
  touched.clear();
}

function render(s: Settings): void {
  factor = s.textScale;
  floor = s.minFontSize;
  const active = factor !== 1 || floor > 0;
  if (lineOverride !== s.lineHeight > 0) {
    lineOverride = s.lineHeight > 0;
    restore();
  }

  if (!active) {
    stopObserving?.();
    stopObserving = null;
    restore();
    return;
  }

  // Measure only once the site's CSS is in place, or "original" sizes would
  // be the browser defaults rather than the site's.
  void whenReady().then(() => {
    if (factor === 1 && floor === 0) return;
    scale(targetsUnder(document.body));
    stopObserving ??= observeAdditions((nodes) => {
      for (const n of nodes) scale(targetsUnder(n));
    });
    if (document.readyState !== 'complete' && !remeasureQueued) {
      remeasureQueued = true;
      addEventListener('load', remeasure, { once: true });
    }
  });
}

let remeasureQueued = false;

/** Late stylesheets and web fonts can change base sizes: measure again. */
function remeasure(): void {
  remeasureQueued = false;
  if (factor === 1 && floor === 0) return;
  restore();
  originals = new WeakMap();
  scale(targetsUnder(document.body));
}

export const textSize: Feature = {
  name: 'text-size',
  keys: ['textScale', 'minFontSize', 'lineHeight'],
  apply: render,
  destroy() {
    stopObserving?.();
    stopObserving = null;
    restore();
  },
};
