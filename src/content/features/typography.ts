import type { FontChoice, Settings } from '../../shared/settings';
import { Sheet } from '../dom';
import type { Feature } from '../engine';

/**
 * Typeface and text spacing (WCAG 1.4.12). Fonts ship inside the extension
 * and load from chrome-extension:// URLs, so they work on sites whose
 * Content-Security-Policy blocks Google Fonts, which is most big sites.
 */

const sheet = new Sheet('typography');

const FACES: Record<Exclude<FontChoice, 'site'>, { family: string; faces: [file: string, weight: string][] }> = {
  atkinson: {
    family: 'Accesify Atkinson',
    faces: [['atkinson-next.woff2', '200 800']],
  },
  lexend: {
    family: 'Accesify Lexend',
    faces: [['lexend.woff2', '100 900']],
  },
  opendyslexic: {
    family: 'Accesify OpenDyslexic',
    faces: [
      ['opendyslexic-400.woff2', '400'],
      ['opendyslexic-700.woff2', '700'],
    ],
  },
};

/**
 * Elements whose font must never change: icon fonts would turn into letters
 * and code would lose its alignment.
 */
const KEEP =
  ':not(i):not([class*="icon" i]):not([class*="fa-"]):not([class*="material" i]):not([class*="glyph" i])' +
  ':not([class*="symbol" i]):not(code):not(pre):not(kbd):not(samp):not(pre *):not(code *):not(svg *)';

/** The CSS family name Accesify registers for a bundled font. */
export function familyOf(font: Exclude<FontChoice, 'site'>): string {
  return FACES[font].family;
}

/** @font-face rules for a bundled font (document-level, usable in shadow roots too). */
export function fontFaces(font: Exclude<FontChoice, 'site'>): string {
  const { family, faces } = FACES[font];
  return faces
    .map(
      ([file, weight]) => `@font-face {
        font-family: '${family}';
        src: url('${chrome.runtime.getURL(`fonts/${file}`)}') format('woff2');
        font-weight: ${weight};
        font-style: normal;
        font-display: swap;
      }`,
    )
    .join('\n');
}

function fontCss(font: FontChoice): string {
  if (font === 'site') return '';
  return `${fontFaces(font)}
    body, body *${KEEP} { font-family: '${familyOf(font)}', system-ui, sans-serif !important; }`;
}

function spacingCss(s: Settings): string {
  const rules: string[] = [];
  if (s.letterSpacing > 0) rules.push(`letter-spacing: ${s.letterSpacing}em !important;`);
  if (s.wordSpacing > 0) rules.push(`word-spacing: ${s.wordSpacing}em !important;`);
  if (s.lineHeight > 0) rules.push(`line-height: ${s.lineHeight} !important;`);
  let css = rules.length ? `body *${KEEP} { ${rules.join(' ')} }` : '';
  if (s.lineHeight > 0) {
    // WCAG 1.4.12 also asks for paragraph spacing of twice the font size; we
    // scale it with the chosen line height instead so it stays proportionate.
    css += `\nbody p { margin-block-end: ${(s.lineHeight * 0.9).toFixed(2)}em !important; }`;
  }
  return css;
}

function render(s: Settings): void {
  const css = [fontCss(s.font), spacingCss(s)];
  if (s.alignLeft) {
    css.push(`body p, body li, body dd, body blockquote, body td, body article, body figcaption {
      text-align: start !important; text-align-last: auto !important; hyphens: manual !important;
    }`);
  }
  sheet.set(css.join('\n'));
}

export const typography: Feature = {
  name: 'typography',
  keys: ['font', 'letterSpacing', 'wordSpacing', 'lineHeight', 'alignLeft'],
  apply: render,
  destroy: () => sheet.remove(),
};
