import { Sheet, inChunks, isOurs, observeAdditions, whenReady } from '../dom';
import type { Feature } from '../engine';

/**
 * Declutter: hide ads and consent walls, and pin down sticky bars that eat
 * the viewport. Sticky headers are a real problem when text is enlarged: at
 * 200% a fixed header plus a cookie bar can cover half the screen.
 */

const sheet = new Sheet('clutter');
const UNSTUCK = 'data-aunstuck';
const HIDDEN = 'data-ahidden';

const ADS = [
  'ins.adsbygoogle',
  '[id^="google_ads"]',
  '[id^="div-gpt-ad"]',
  '[data-ad-slot]',
  '[data-ad-unit]',
  '[data-google-query-id]',
  '[aria-label="advertisement" i]',
  '[aria-label="sponsored" i]',
  'iframe[src*="doubleclick.net"]',
  'iframe[src*="googlesyndication"]',
  'iframe[src*="amazon-adsystem"]',
  'iframe[id^="google_ads"]',
  '.adsbox',
  '.ad-slot',
  '.ad-container',
  '.advertisement',
  '[class^="ad-banner"]',
  '[id^="taboola"]',
  '[id^="outbrain"]',
  '.OUTBRAIN',
];

const CONSENT = [
  '#onetrust-consent-sdk',
  '#onetrust-banner-sdk',
  '#CybotCookiebotDialog',
  '#usercentrics-root',
  '.fc-consent-root',
  '.qc-cmp2-container',
  '.cc-window',
  '#truste-consent-track',
  '[id*="cookie-banner" i]',
  '[class*="cookie-banner" i]',
  '[class*="cookie-consent" i]',
  '[id*="cookie-consent" i]',
  '[class*="consent-banner" i]',
];

const CSS = `
  ${[...ADS, ...CONSENT].join(',\n  ')},
  [${HIDDEN}] { display: none !important; }
  [${UNSTUCK}] { position: relative !important; top: auto !important; bottom: auto !important; }
  /* Consent walls often lock scrolling while they are open. */
  html, body { overflow-y: auto !important; }
`;

let active = false;
let stopObserving: (() => void) | null = null;

/**
 * Decide what to do with a fixed or sticky element:
 *  • a bar along the top → stop it sticking (it stays in the page, unpinned)
 *  • a bar along the bottom (app banners, chat bubbles) → hide it
 *  • anything else (modals, menus the user opened) → leave it alone
 */
export function classify(rect: { top: number; bottom: number; width: number; height: number }, vw: number, vh: number): 'unstick' | 'hide' | null {
  const wide = rect.width > vw * 0.5;
  const shallow = rect.height < vh * 0.35;
  if (!shallow) return null;
  if (rect.top <= 4 && wide) return 'unstick';
  if (rect.bottom >= vh - 4) return wide || rect.height < 140 ? 'hide' : null;
  return null;
}

function inspect(el: Element): void {
  if (isOurs(el) || el.hasAttribute(UNSTUCK) || el.hasAttribute(HIDDEN)) return;
  const pos = getComputedStyle(el).position;
  if (pos !== 'fixed' && pos !== 'sticky') return;
  if (el.matches('[role="dialog"][aria-modal="true"], dialog[open], [role="alertdialog"]')) return;
  const verdict = classify(el.getBoundingClientRect(), innerWidth, innerHeight);
  if (verdict === 'unstick') el.setAttribute(UNSTUCK, '');
  if (verdict === 'hide') el.setAttribute(HIDDEN, '');
}

function scan(root: Element): Promise<void> {
  return inChunks([root, ...root.querySelectorAll('*')], inspect, 600);
}

function on(): void {
  if (active) return;
  active = true;
  sheet.set(CSS);
  void whenReady().then(() => {
    if (!active) return;
    void scan(document.body);
    stopObserving ??= observeAdditions((nodes) => nodes.forEach((n) => n instanceof Element && void scan(n)), 600);
  });
}

function off(): void {
  if (!active) return;
  active = false;
  sheet.remove();
  stopObserving?.();
  stopObserving = null;
  document.querySelectorAll(`[${UNSTUCK}]`).forEach((el) => el.removeAttribute(UNSTUCK));
  document.querySelectorAll(`[${HIDDEN}]`).forEach((el) => el.removeAttribute(HIDDEN));
}

export const clutter: Feature = {
  name: 'clutter',
  keys: ['hideClutter'],
  apply: (s) => (s.hideClutter ? on() : off()),
  destroy: off,
};
