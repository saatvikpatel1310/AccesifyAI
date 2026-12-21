/**
 * The settings model. One flat, serialisable object describes every
 * adjustment Accesify can make to a page. The content script renders a page
 * from it, the side panel edits it, storage persists it. Nothing else holds
 * state about how a page should look.
 */

export type ContrastMode = 'off' | 'dark' | 'high-dark' | 'high-light' | 'invert';

export type ColorVision =
  | 'off'
  | 'protan'
  | 'deutan'
  | 'tritan'
  | 'sim-protan'
  | 'sim-deutan'
  | 'sim-tritan'
  | 'grayscale';

export type FontChoice = 'site' | 'atkinson' | 'lexend' | 'opendyslexic';

export type RulerMode = 'off' | 'line' | 'mask';

export interface Settings {
  /** Master switch: when false the page is rendered untouched. */
  enabled: boolean;

  // ── See ──────────────────────────────────────────────
  /** Multiplier applied to every text size on the page (1 = 100%). */
  textScale: number;
  /** Floor for any text size in CSS px. 0 disables the floor. */
  minFontSize: number;
  contrast: ContrastMode;
  colorVision: ColorVision;
  /** 0 = greyscale, 1 = untouched, 2 = doubled. */
  saturation: number;
  /** Strength of the warm "night light" overlay, 0–1. */
  warmth: number;
  bigCursor: boolean;
  focusRing: boolean;
  highlightLinks: boolean;
  /** Magnified bubble showing the text under the pointer. */
  textLens: boolean;

  // ── Read ─────────────────────────────────────────────
  font: FontChoice;
  /** Extra tracking in em. WCAG 1.4.12 asks pages to survive 0.12. */
  letterSpacing: number;
  /** Extra word spacing in em. WCAG 1.4.12 asks pages to survive 0.16. */
  wordSpacing: number;
  /** Unitless line height. 0 keeps the site's own. */
  lineHeight: number;
  /** Replace justified text with ragged-right. */
  alignLeft: boolean;
  /** Embolden the start of each word to give the eye fixation points. */
  fixation: boolean;
  ruler: RulerMode;
  rulerHeight: number;
  speechRate: number;
  /** SpeechSynthesisVoice.voiceURI, or '' for the best local default. */
  speechVoice: string;

  // ── Focus ────────────────────────────────────────────
  /** Kill CSS animation, freeze GIFs, stop autoplaying video. */
  stopMotion: boolean;
  /** Hide ads, cookie walls and sticky bars. */
  hideClutter: boolean;
  /** Dim the page except the block under the pointer. */
  spotlight: boolean;
}

export const DEFAULTS: Readonly<Settings> = Object.freeze({
  enabled: true,

  textScale: 1,
  minFontSize: 0,
  contrast: 'off',
  colorVision: 'off',
  saturation: 1,
  warmth: 0,
  bigCursor: false,
  focusRing: false,
  highlightLinks: false,
  textLens: false,

  font: 'site',
  letterSpacing: 0,
  wordSpacing: 0,
  lineHeight: 0,
  alignLeft: false,
  fixation: false,
  ruler: 'off',
  rulerHeight: 64,
  speechRate: 1,
  speechVoice: '',

  stopMotion: false,
  hideClutter: false,
  spotlight: false,
});

/** Inclusive numeric bounds, used to clamp anything read back from storage. */
export const LIMITS = {
  textScale: [0.8, 2.5],
  minFontSize: [0, 32],
  saturation: [0, 2],
  warmth: [0, 0.8],
  letterSpacing: [0, 0.35],
  wordSpacing: [0, 0.6],
  lineHeight: [0, 2.8],
  rulerHeight: [24, 200],
  speechRate: [0.5, 2],
} as const satisfies Partial<Record<keyof Settings, readonly [number, number]>>;

const ENUMS = {
  contrast: ['off', 'dark', 'high-dark', 'high-light', 'invert'],
  colorVision: ['off', 'protan', 'deutan', 'tritan', 'sim-protan', 'sim-deutan', 'sim-tritan', 'grayscale'],
  font: ['site', 'atkinson', 'lexend', 'opendyslexic'],
  ruler: ['off', 'line', 'mask'],
} as const satisfies Partial<Record<keyof Settings, readonly string[]>>;

/**
 * Coerce anything (old storage, a hand-edited export, a partial patch) into a
 * valid Settings object. Unknown keys are dropped, wrong types fall back to
 * defaults and numbers are clamped.
 */
export function normalize(input: unknown): Settings {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out = { ...DEFAULTS } as Record<string, unknown>;

  for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    const value = src[key];
    const fallback = DEFAULTS[key];
    if (value === undefined || typeof value !== typeof fallback) continue;

    if (typeof fallback === 'number') {
      const n = value as number;
      if (!Number.isFinite(n)) continue;
      const range = (LIMITS as Record<string, readonly [number, number]>)[key];
      out[key] = range ? Math.min(range[1], Math.max(range[0], n)) : n;
    } else if (key in ENUMS) {
      const allowed = (ENUMS as Record<string, readonly string[]>)[key]!;
      if (allowed.includes(value as string)) out[key] = value;
    } else {
      out[key] = value;
    }
  }
  return out as unknown as Settings;
}

/** Keys whose value differs between two settings objects. */
export function diff(a: Settings, b: Settings): (keyof Settings)[] {
  return (Object.keys(DEFAULTS) as (keyof Settings)[]).filter((k) => a[k] !== b[k]);
}

/** True when nothing would change on the page. */
export function isPristine(s: Settings): boolean {
  return diff({ ...s, enabled: true }, DEFAULTS as Settings).filter((k) => k !== 'speechVoice' && k !== 'speechRate').length === 0;
}

/**
 * A compact, prescription-style description of what is active, e.g.
 * ["TEXT 150%", "DARK", "DEUTAN CORR", "LEXEND"]. Shown in the panel header.
 */
export function prescription(s: Settings): string[] {
  if (!s.enabled) return ['PAUSED'];
  const rx: string[] = [];
  if (s.textScale !== 1) rx.push(`TEXT ${Math.round(s.textScale * 100)}%`);
  if (s.minFontSize > 0) rx.push(`MIN ${s.minFontSize}PX`);
  const contrastLabel: Record<ContrastMode, string> = {
    off: '',
    dark: 'DARK',
    'high-dark': 'HC DARK',
    'high-light': 'HC LIGHT',
    invert: 'INVERT',
  };
  if (s.contrast !== 'off') rx.push(contrastLabel[s.contrast]);
  if (s.colorVision !== 'off') {
    const [kind, type] = s.colorVision.startsWith('sim-')
      ? ['SIM', s.colorVision.slice(4)]
      : s.colorVision === 'grayscale'
        ? ['', 'MONO']
        : ['CORR', s.colorVision];
    rx.push(`${type.toUpperCase()}${kind ? ' ' + kind : ''}`);
  }
  if (s.saturation !== 1) rx.push(`SAT ${Math.round(s.saturation * 100)}%`);
  if (s.warmth > 0) rx.push(`WARM ${Math.round(s.warmth * 100)}`);
  if (s.font !== 'site') rx.push(s.font === 'opendyslexic' ? 'OPENDYSLEXIC' : s.font.toUpperCase());
  if (s.letterSpacing || s.wordSpacing || s.lineHeight) rx.push('SPACING');
  if (s.alignLeft) rx.push('RAGGED');
  if (s.fixation) rx.push('ANCHORS');
  if (s.ruler !== 'off') rx.push(s.ruler === 'mask' ? 'MASK' : 'RULER');
  if (s.bigCursor) rx.push('CURSOR');
  if (s.focusRing) rx.push('FOCUS');
  if (s.highlightLinks) rx.push('LINKS');
  if (s.textLens) rx.push('LENS');
  if (s.stopMotion) rx.push('STILL');
  if (s.hideClutter) rx.push('DECLUTTER');
  if (s.spotlight) rx.push('SPOTLIGHT');
  return rx;
}
