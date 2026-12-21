import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio, parseColor } from '../../src/shared/color';

/**
 * The panel's own palette must pass WCAG AA in both themes. Tokens are read
 * straight from the stylesheet, so a palette tweak that breaks contrast
 * fails the build.
 */

const css = readFileSync(new URL('../../src/panel/styles.css', import.meta.url), 'utf8');

function tokens(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{3,8})\s*;/gi)) out[m[1]!] = m[2]!;
  return out;
}

const light = tokens(css.slice(css.indexOf(':root {'), css.indexOf('@media (prefers-color-scheme: dark)')));
const darkStart = css.indexOf('@media (prefers-color-scheme: dark)');
const dark = { ...light, ...tokens(css.slice(darkStart, css.indexOf('/* ── Base', darkStart))) };

// [foreground, background, minimum ratio, where it's used]
const PAIRS: [string, string, number, string][] = [
  ['ink', 'paper', 4.5, 'body text'],
  ['ink', 'card', 4.5, 'card text'],
  ['ink-2', 'paper', 4.5, 'section titles, hints'],
  ['ink-2', 'card', 4.5, 'row hints'],
  ['ink-2', 'sunk', 4.5, 'unselected segments'],
  ['ink', 'sunk', 4.5, 'chips'],
  ['paper', 'ink', 4.5, 'primary buttons, active profiles'],
  ['accent-ink', 'accent', 4.5, 'accent buttons'],
  ['accent', 'paper', 3, 'Rx mark, focus ring, tab indicator (non-text / large)'],
  ['accent', 'card', 3, 'focus ring on cards'],
  ['bad', 'sunk', 3, 'critical chip marker'],
  ['warn', 'sunk', 3, 'moderate chip marker'],
  ['ok', 'card', 3, 'passed checkmarks'],
  ['rule-strong', 'card', 1.6, 'control borders (paired with text labels)'],
];

describe.each([
  ['light', light],
  ['dark', dark],
] as const)('%s theme', (_name, t) => {
  it.each(PAIRS)('%s on %s ≥ %s:1 (%s)', (fg, bg, min) => {
    const a = parseColor(t[fg]!);
    const b = parseColor(t[bg]!);
    expect(a && b, `missing token ${fg} or ${bg}`).toBeTruthy();
    expect(contrastRatio(a!, b!)).toBeGreaterThanOrEqual(min);
  });
});
