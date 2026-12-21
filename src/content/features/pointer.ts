import type { Settings } from '../../shared/settings';
import { Sheet } from '../dom';
import type { Feature } from '../engine';

/** Large cursor, an unmissable focus indicator, and links you can't overlook. */

const sheet = new Sheet('pointer');

const svg = (body: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48' viewBox='0 0 24 24'>${body}</svg>`,
  )}")`;

const ARROW = 'M4.5 2.5v16.2l4.3-3.9 2.9 6.6 3.1-1.3-2.9-6.5h5.8z';
const CURSOR = svg(`<path d='${ARROW}' fill='#111' stroke='#fff' stroke-width='1.6' stroke-linejoin='round'/>`);
const CURSOR_ACTION = svg(`<path d='${ARROW}' fill='#e4572e' stroke='#fff' stroke-width='1.6' stroke-linejoin='round'/>`);
const CURSOR_TEXT = svg(
  `<path d='M8 3h3l1 1 1-1h3M12 4v16M8 21h3l1-1 1 1h3' fill='none' stroke='#fff' stroke-width='4' stroke-linecap='round'/>` +
    `<path d='M8 3h3l1 1 1-1h3M12 4v16M8 21h3l1-1 1 1h3' fill='none' stroke='#111' stroke-width='1.8' stroke-linecap='round'/>`,
);

const ACTIONABLE =
  'a[href], a[href] *, button, button *, [role="button"], [role="button"] *, [role="link"], [role="tab"], label, summary, ' +
  'select, input[type="checkbox"], input[type="radio"], input[type="submit"], input[type="button"], input[type="range"]';
const TEXTUAL = 'input:not([type]), input[type="text"], input[type="search"], input[type="email"], input[type="url"], ' +
  'input[type="password"], input[type="tel"], input[type="number"], textarea, [contenteditable="true"], [contenteditable=""]';

function render(s: Settings): void {
  const css: string[] = [];

  if (s.bigCursor) {
    css.push(`
      html, html * { cursor: ${CURSOR} 9 5, auto !important; }
      ${ACTIONABLE} { cursor: ${CURSOR_ACTION} 9 5, pointer !important; }
      ${TEXTUAL} { cursor: ${CURSOR_TEXT} 24 24, text !important; }
    `);
  }

  if (s.focusRing) {
    // A two-tone ring (amber outline over a near-black halo) stays visible on
    // any background, light or dark. Pattern popularised by GOV.UK.
    css.push(`
      :focus-visible {
        outline: 3px solid #ffbf1f !important;
        outline-offset: 2px !important;
        box-shadow: 0 0 0 7px #0b0c0c !important;
        border-radius: 3px;
        transition: none !important;
      }
    `);
  }

  if (s.highlightLinks) {
    css.push(`
      body a[href] {
        text-decoration: underline !important;
        text-decoration-thickness: 2px !important;
        text-underline-offset: 3px !important;
        box-shadow: inset 0 -0.42em 0 rgba(255, 207, 51, 0.45) !important;
      }
      body a[href]:hover { box-shadow: inset 0 -1.2em 0 rgba(255, 207, 51, 0.55) !important; }
    `);
  }

  sheet.set(css.join('\n'));
}

export const pointer: Feature = {
  name: 'pointer',
  keys: ['bigCursor', 'focusRing', 'highlightLinks'],
  apply: render,
  destroy: () => sheet.remove(),
};
