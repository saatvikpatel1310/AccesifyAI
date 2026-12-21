import { GRAYSCALE, SIMULATE, daltonize, luminance, parseColor, toFeColorMatrix, type Mat3 } from '../../shared/color';
import type { Settings } from '../../shared/settings';
import { ATTR, Sheet, whenReady } from '../dom';
import type { Feature } from '../engine';

/**
 * Contrast modes, colour-vision correction, saturation and warm light.
 *
 * Filters compose into a single `filter` on <html> (a filter on the root
 * element does not create a containing block, so position:fixed headers keep
 * working). Media is counter-inverted in dark mode so photos look like photos.
 */

const sheet = new Sheet('vision');
const FILTER_ID = 'accesify-cvd';
const INVERT = 'invert(1) hue-rotate(180deg)';

function cvdMatrix(mode: Settings['colorVision']): Mat3 | null {
  switch (mode) {
    case 'protan':
    case 'deutan':
    case 'tritan':
      return daltonize(mode);
    case 'sim-protan':
      return SIMULATE.protan;
    case 'sim-deutan':
      return SIMULATE.deutan;
    case 'sim-tritan':
      return SIMULATE.tritan;
    case 'grayscale':
      return GRAYSCALE;
    default:
      return null;
  }
}

function setSvgFilter(matrix: Mat3 | null): void {
  let svg: Element | null = document.getElementById('accesify-filters');
  if (!matrix) {
    svg?.remove();
    return;
  }
  if (!svg) {
    const ns = 'http://www.w3.org/2000/svg';
    svg = document.createElementNS(ns, 'svg');
    svg.id = 'accesify-filters';
    svg.setAttribute(ATTR, 'filters');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('style', 'position:absolute!important;width:0!important;height:0!important;overflow:hidden!important');
    const filter = document.createElementNS(ns, 'filter');
    filter.id = FILTER_ID;
    // Machado's model is defined in linear RGB, which is the SVG default.
    filter.setAttribute('color-interpolation-filters', 'linearRGB');
    const fe = document.createElementNS(ns, 'feColorMatrix');
    fe.setAttribute('type', 'matrix');
    filter.appendChild(fe);
    svg.appendChild(filter);
    document.documentElement.appendChild(svg);
  }
  svg.querySelector('feColorMatrix')!.setAttribute('values', toFeColorMatrix(matrix));
}

/** Is the site already dark? Then "dark mode" must not invert it back to light. */
function pageIsDark(): boolean {
  for (const el of [document.body, document.documentElement]) {
    if (!el) continue;
    const c = parseColor(getComputedStyle(el).backgroundColor);
    if (c && c.a > 0.5) return luminance(c) < 0.2;
  }
  return false;
}

const HIGH_CONTRAST = {
  dark: { bg: '#000', fg: '#fff', link: '#ffe14d', visited: '#d6b4ff', line: '#fff' },
  light: { bg: '#fff', fg: '#000', link: '#0039c6', visited: '#5c2d91', line: '#000' },
};

function highContrastCss(p: (typeof HIGH_CONTRAST)['dark']): string {
  const media = ':not(img):not(video):not(picture):not(canvas):not(svg):not(svg *):not(iframe)';
  return `
    html, body { background: ${p.bg} !important; color: ${p.fg} !important; }
    body *${media} {
      background-color: ${p.bg} !important;
      background-image: none !important;
      color: ${p.fg} !important;
      border-color: ${p.line} !important;
      text-shadow: none !important;
      box-shadow: none !important;
    }
    body a, body a * { color: ${p.link} !important; text-decoration: underline !important; }
    body a:visited, body a:visited * { color: ${p.visited} !important; }
    body button, body input, body select, body textarea, body [role="button"] {
      border: 2px solid ${p.line} !important;
    }
    body ::placeholder { color: ${p.fg} !important; opacity: .7 !important; }
    body svg { color: ${p.fg} !important; }
  `;
}

let warmEl: HTMLElement | null = null;

function setWarmth(amount: number): void {
  if (amount <= 0) {
    warmEl?.remove();
    warmEl = null;
    return;
  }
  if (!warmEl || !warmEl.isConnected) {
    warmEl = document.createElement('div');
    warmEl.setAttribute(ATTR, 'warmth');
    warmEl.setAttribute('aria-hidden', 'true');
    document.documentElement.appendChild(warmEl);
  }
  // Multiply blending removes blue light without washing out blacks.
  warmEl.setAttribute(
    'style',
    `position:fixed!important;inset:0!important;pointer-events:none!important;z-index:2147483646!important;` +
      `background:rgb(255,138,36)!important;mix-blend-mode:multiply!important;opacity:${amount.toFixed(2)}!important;`,
  );
}

let current: Settings | null = null;
let rechecking = false;

function render(s: Settings): void {
  current = s;
  const parts: string[] = [];
  const css: string[] = [];

  const invertAll = s.contrast === 'invert';
  const smartDark = s.contrast === 'dark' && !pageIsDark();
  if (invertAll || smartDark) parts.push(INVERT);

  const matrix = cvdMatrix(s.colorVision);
  setSvgFilter(matrix);
  if (matrix) parts.push(`url(#${FILTER_ID})`);
  if (s.saturation !== 1) parts.push(`saturate(${s.saturation})`);

  if (parts.length) css.push(`html { filter: ${parts.join(' ')} !important; }`);

  if (smartDark) {
    // Paint an explicit canvas so transparent pages invert to near-black, and
    // flip photos and video back so they are not shown as negatives.
    css.push(`
      html { background-color: #fff !important; }
      img:not(picture img), picture, video, canvas, iframe, embed, object,
      [style*="background-image"]:not(:has(*)) { filter: ${INVERT} !important; }
      #accesify-ui { filter: ${INVERT} !important; }
    `);
  }
  if (invertAll) css.push(`#accesify-ui { filter: ${INVERT} !important; }`);
  if (s.contrast === 'high-dark') css.push(highContrastCss(HIGH_CONTRAST.dark));
  if (s.contrast === 'high-light') css.push(highContrastCss(HIGH_CONTRAST.light));

  sheet.set(css.join('\n'));
  setWarmth(s.warmth);

  // The site's own stylesheets may not have loaded yet at document_start, so
  // re-decide "is it already dark?" once the page settles.
  if (s.contrast === 'dark' && document.readyState === 'loading' && !rechecking) {
    rechecking = true;
    void whenReady().then(() => {
      rechecking = false;
      if (current) render(current);
    });
  }
}

export const vision: Feature = {
  name: 'vision',
  keys: ['contrast', 'colorVision', 'saturation', 'warmth'],
  apply: render,
  destroy() {
    sheet.remove();
    setSvgFilter(null);
    setWarmth(0);
  },
};
