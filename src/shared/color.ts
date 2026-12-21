/**
 * Colour science used across Accesify:
 *
 *  • WCAG 2.x relative luminance and contrast ratio (for the audit).
 *  • Colour-vision-deficiency simulation, using the Machado, Oliveira &
 *    Fernandes (2009) model at full severity. These matrices operate on
 *    linear RGB, which is exactly the space SVG <feColorMatrix> works in by
 *    default (color-interpolation-filters: linearRGB).
 *  • Daltonisation: instead of only *showing* what a colour-blind person
 *    sees, push the information they lose into channels they can still
 *    perceive. Because simulation is linear, the whole correction collapses
 *    into one 3×3 matrix:  C = I + E·(I − S).
 */

export type Mat3 = [number, number, number, number, number, number, number, number, number];
export type RGB = [number, number, number];
export interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

// ── Matrices ──────────────────────────────────────────────────────────────

export const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** Machado et al. 2009, severity 1.0. Rows sum to 1, so white stays white. */
export const SIMULATE: Record<'protan' | 'deutan' | 'tritan', Mat3> = {
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritan: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};

/**
 * Error-redistribution matrices. For red-green deficiencies the lost red
 * signal is moved into green and blue; for tritan the lost blue signal is
 * moved into red and green.
 */
const SHIFT: Record<'protan' | 'deutan' | 'tritan', Mat3> = {
  protan: [0, 0, 0, 0.7, 1, 0, 0.7, 0, 1],
  deutan: [0, 0, 0, 0.7, 1, 0, 0.7, 0, 1],
  tritan: [1, 0, 0.7, 0, 1, 0.7, 0, 0, 0],
};

/** Rec. 709 luma weights, applied in linear light. */
export const GRAYSCALE: Mat3 = [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722];

export function multiply(a: Mat3, b: Mat3): Mat3 {
  const out = new Array<number>(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[3 + c]! + a[r * 3 + 2]! * b[6 + c]!;
    }
  }
  return out as Mat3;
}

export function subtract(a: Mat3, b: Mat3): Mat3 {
  return a.map((v, i) => v - b[i]!) as Mat3;
}

export function add(a: Mat3, b: Mat3): Mat3 {
  return a.map((v, i) => v + b[i]!) as Mat3;
}

export function apply(m: Mat3, [r, g, b]: RGB): RGB {
  return [m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b];
}

/** C = I + E·(I − S) */
export function daltonize(type: 'protan' | 'deutan' | 'tritan'): Mat3 {
  return add(IDENTITY, multiply(SHIFT[type], subtract(IDENTITY, SIMULATE[type])));
}

/** Format a 3×3 matrix as the 20 values of an <feColorMatrix type="matrix">. */
export function toFeColorMatrix(m: Mat3): string {
  const f = (n: number) => +n.toFixed(6);
  return [
    [f(m[0]), f(m[1]), f(m[2]), 0, 0],
    [f(m[3]), f(m[4]), f(m[5]), 0, 0],
    [f(m[6]), f(m[7]), f(m[8]), 0, 0],
    [0, 0, 0, 1, 0],
  ]
    .map((row) => row.join(' '))
    .join('  ');
}

// ── sRGB ↔ linear ─────────────────────────────────────────────────────────

export function toLinear(channel8: number): number {
  const c = channel8 / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function fromLinear(linear: number): number {
  const c = linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, c)) * 255);
}

// ── WCAG contrast ─────────────────────────────────────────────────────────

/** WCAG 2.x relative luminance of an opaque sRGB colour. */
export function luminance({ r, g, b }: Pick<RGBA, 'r' | 'g' | 'b'>): number {
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function contrastRatio(a: RGBA, b: RGBA): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Alpha-composite `top` over an opaque-or-not `bottom` (straight alpha). */
export function composite(top: RGBA, bottom: RGBA): RGBA {
  const a = top.a + bottom.a * (1 - top.a);
  if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
  const mix = (t: number, b: number) => (t * top.a + b * bottom.a * (1 - top.a)) / a;
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a };
}

/**
 * Parse the colour formats getComputedStyle() returns: rgb(), rgba(),
 * the space-separated CSS Color 4 forms, `transparent`, and hex (for tests
 * and hand-written values). Returns null for anything else.
 */
export function parseColor(input: string): RGBA | null {
  const s = input.trim().toLowerCase();
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };

  const hex = /^#([0-9a-f]{3,8})$/.exec(s);
  if (hex) {
    let h = hex[1]!;
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }

  const fn = /^rgba?\(([^)]+)\)$/.exec(s);
  if (fn) {
    const parts = fn[1]!.split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const channel = (p: string) => (p.endsWith('%') ? (parseFloat(p) / 100) * 255 : parseFloat(p));
    const alpha = parts[3] === undefined ? 1 : parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
    const out = { r: channel(parts[0]!), g: channel(parts[1]!), b: channel(parts[2]!), a: alpha };
    return Object.values(out).every(Number.isFinite) ? out : null;
  }

  const srgb = /^color\(srgb\s+([^)]+)\)$/.exec(s);
  if (srgb) {
    const [r, g, b, , a] = srgb[1]!.split(/\s+/);
    const out = { r: +r! * 255, g: +g! * 255, b: +b! * 255, a: a === undefined ? 1 : +a };
    return Object.values(out).every(Number.isFinite) ? out : null;
  }

  return null;
}

export function toHex({ r, g, b }: RGBA): string {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}
