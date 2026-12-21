import { describe, expect, it } from 'vitest';
import {
  GRAYSCALE,
  IDENTITY,
  SIMULATE,
  apply,
  composite,
  contrastRatio,
  daltonize,
  fromLinear,
  multiply,
  parseColor,
  toFeColorMatrix,
  toHex,
  toLinear,
  type RGB,
} from '../../src/shared/color';

const black = { r: 0, g: 0, b: 0, a: 1 };
const white = { r: 255, g: 255, b: 255, a: 1 };

const rowSums = (m: number[]) => [0, 1, 2].map((r) => m[r * 3]! + m[r * 3 + 1]! + m[r * 3 + 2]!);
const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const linear = (hex: string): RGB => {
  const c = parseColor(hex)!;
  return [toLinear(c.r), toLinear(c.g), toLinear(c.b)];
};

describe('WCAG contrast', () => {
  it('is 21:1 for black on white and 1:1 for identical colours', () => {
    expect(contrastRatio(black, white)).toBeCloseTo(21, 5);
    expect(contrastRatio(white, white)).toBe(1);
  });

  it('matches known reference values', () => {
    // #767676 on white is the classic "just passes AA" grey.
    expect(contrastRatio(parseColor('#767676')!, white)).toBeCloseTo(4.54, 2);
    expect(contrastRatio(parseColor('#777777')!, white)).toBeLessThan(4.5);
  });

  it('is symmetric', () => {
    const a = parseColor('#c2410c')!;
    expect(contrastRatio(a, white)).toBe(contrastRatio(white, a));
  });
});

describe('composite', () => {
  it('blends half-transparent black over white to mid grey', () => {
    const c = composite({ ...black, a: 0.5 }, white);
    expect(c.a).toBe(1);
    expect(c.r).toBeCloseTo(127.5);
  });

  it('returns the bottom colour for a fully transparent top', () => {
    expect(composite({ ...black, a: 0 }, white)).toEqual(white);
  });
});

describe('parseColor', () => {
  it.each([
    ['rgb(10, 20, 30)', { r: 10, g: 20, b: 30, a: 1 }],
    ['rgba(10, 20, 30, 0.5)', { r: 10, g: 20, b: 30, a: 0.5 }],
    ['rgb(10 20 30 / 50%)', { r: 10, g: 20, b: 30, a: 0.5 }],
    ['#fff', { r: 255, g: 255, b: 255, a: 1 }],
    ['#00000080', { r: 0, g: 0, b: 0, a: 128 / 255 }],
    ['transparent', { r: 0, g: 0, b: 0, a: 0 }],
    ['color(srgb 1 0 0)', { r: 255, g: 0, b: 0, a: 1 }],
  ])('parses %s', (input, expected) => {
    expect(parseColor(input)).toEqual(expected);
  });

  it.each(['red', 'hsl(0 0% 0%)', '#12345', 'rgb(a, b, c)', ''])('rejects %s', (input) => {
    expect(parseColor(input)).toBeNull();
  });

  it('round-trips through hex', () => {
    expect(toHex(parseColor('#1a1814')!)).toBe('#1a1814');
  });
});

describe('linear light', () => {
  it('round-trips every 8-bit value', () => {
    for (let v = 0; v <= 255; v++) expect(fromLinear(toLinear(v))).toBe(v);
  });
});

describe('colour vision deficiency', () => {
  it('simulation matrices preserve white (rows sum to 1)', () => {
    for (const m of Object.values(SIMULATE)) rowSums(m).forEach((s) => expect(s).toBeCloseTo(1, 4));
  });

  it('daltonisation keeps neutral greys neutral', () => {
    for (const type of ['protan', 'deutan', 'tritan'] as const) {
      const grey: RGB = [0.4, 0.4, 0.4];
      apply(daltonize(type), grey).forEach((c) => expect(c).toBeCloseTo(0.4, 4));
    }
  });

  it.each([
    ['deutan', '#d62728', '#2ca02c'], // the red/green pair every chart library ships
    ['protan', '#e41a1c', '#4daf4a'],
    ['tritan', '#1f77b4', '#2ca02c'], // blue/green, confusable under tritanopia
  ] as const)('%s correction makes %s and %s easier to tell apart', (type, a, b) => {
    const sim = SIMULATE[type];
    const before = dist(apply(sim, linear(a)), apply(sim, linear(b)));
    const corrected = daltonize(type);
    const after = dist(apply(sim, apply(corrected, linear(a))), apply(sim, apply(corrected, linear(b))));
    expect(after).toBeGreaterThan(before * 1.15);
  });

  it('grayscale collapses every colour to equal channels', () => {
    const [r, g, b] = apply(GRAYSCALE, [0.9, 0.2, 0.1]);
    expect(r).toBeCloseTo(g);
    expect(g).toBeCloseTo(b);
  });

  it('multiplying by identity is a no-op', () => {
    expect(multiply(IDENTITY, SIMULATE.deutan)).toEqual(SIMULATE.deutan);
  });

  it('formats a 4×5 feColorMatrix', () => {
    const values = toFeColorMatrix(IDENTITY).split(/\s+/).map(Number);
    expect(values).toEqual([1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]);
  });
});
