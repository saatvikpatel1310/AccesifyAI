import { DEFAULTS, type Settings } from './settings';

/**
 * One-tap profiles. Each is a patch over the defaults, not a full object, so a
 * profile only claims the settings it cares about and profiles can be stacked
 * (Dyslexia + Calm is a common pairing).
 */
export interface Profile {
  id: string;
  name: string;
  /** Who it's for, in the user's words rather than diagnostic ones. */
  hint: string;
  patch: Partial<Settings>;
}

export const PROFILES: readonly Profile[] = [
  {
    id: 'low-vision',
    name: 'Low vision',
    hint: 'Bigger text, stronger focus, magnified hover',
    patch: { textScale: 1.4, minFontSize: 16, focusRing: true, highlightLinks: true, bigCursor: true, textLens: true },
  },
  {
    id: 'dyslexia',
    name: 'Dyslexia',
    hint: 'Clear letterforms, roomy spacing, a line guide',
    patch: { font: 'lexend', letterSpacing: 0.12, wordSpacing: 0.16, lineHeight: 1.8, alignLeft: true, ruler: 'line' },
  },
  {
    id: 'focus',
    name: 'Focus',
    hint: 'Fewer distractions, anchors for wandering eyes',
    patch: { hideClutter: true, stopMotion: true, spotlight: true, fixation: true },
  },
  {
    id: 'color',
    name: 'Colour vision',
    hint: 'Re-maps reds and greens you can’t separate',
    patch: { colorVision: 'deutan' },
  },
  {
    id: 'motor',
    name: 'Motor',
    hint: 'Large pointer, visible focus, nothing that moves',
    patch: { bigCursor: true, focusRing: true, stopMotion: true, hideClutter: true },
  },
  {
    id: 'calm',
    name: 'Calm',
    hint: 'For migraines and light sensitivity',
    patch: { stopMotion: true, warmth: 0.35, saturation: 0.6, contrast: 'dark' },
  },
];

export function profileIsActive(profile: Profile, s: Settings): boolean {
  return (Object.keys(profile.patch) as (keyof Settings)[]).every((k) => s[k] === profile.patch[k]);
}

/** Toggle a profile: apply its patch, or revert exactly the keys it set. */
export function toggleProfile(profile: Profile, s: Settings): Settings {
  if (!profileIsActive(profile, s)) return { ...s, ...profile.patch, enabled: true };
  const next = { ...s };
  for (const key of Object.keys(profile.patch) as (keyof Settings)[]) {
    (next as Record<string, unknown>)[key] = DEFAULTS[key];
  }
  return next;
}
