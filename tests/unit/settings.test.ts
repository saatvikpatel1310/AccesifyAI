import { describe, expect, it } from 'vitest';
import { DEFAULTS, diff, isPristine, normalize, prescription } from '../../src/shared/settings';
import { PROFILES, profileIsActive, toggleProfile } from '../../src/shared/profiles';

describe('normalize', () => {
  it('returns defaults for garbage input', () => {
    expect(normalize(null)).toEqual(DEFAULTS);
    expect(normalize('nope')).toEqual(DEFAULTS);
    expect(normalize(42)).toEqual(DEFAULTS);
  });

  it('clamps numbers into range', () => {
    const s = normalize({ textScale: 99, saturation: -3, rulerHeight: 5 });
    expect(s.textScale).toBe(2.5);
    expect(s.saturation).toBe(0);
    expect(s.rulerHeight).toBe(24);
  });

  it('rejects unknown enum values and wrong types', () => {
    const s = normalize({ contrast: 'neon', font: 7, bigCursor: 'yes', textScale: Number.NaN });
    expect(s.contrast).toBe('off');
    expect(s.font).toBe('site');
    expect(s.bigCursor).toBe(false);
    expect(s.textScale).toBe(1);
  });

  it('drops keys that are not settings', () => {
    expect(normalize({ evil: true })).not.toHaveProperty('evil');
  });

  it('keeps valid values', () => {
    const s = normalize({ contrast: 'dark', colorVision: 'sim-tritan', letterSpacing: 0.12 });
    expect(s).toMatchObject({ contrast: 'dark', colorVision: 'sim-tritan', letterSpacing: 0.12 });
  });
});

describe('diff / isPristine', () => {
  it('lists changed keys', () => {
    expect(diff(DEFAULTS, { ...DEFAULTS, fixation: true, textScale: 2 })).toEqual(['textScale', 'fixation']);
  });

  it('treats voice preferences and pausing as pristine', () => {
    expect(isPristine({ ...DEFAULTS, enabled: false, speechRate: 1.5 })).toBe(true);
    expect(isPristine({ ...DEFAULTS, stopMotion: true })).toBe(false);
  });
});

describe('prescription', () => {
  it('is empty for defaults', () => {
    expect(prescription(DEFAULTS)).toEqual([]);
  });

  it('describes active adjustments', () => {
    const rx = prescription({ ...DEFAULTS, textScale: 1.5, contrast: 'dark', colorVision: 'deutan', font: 'lexend' });
    expect(rx).toEqual(['TEXT 150%', 'DARK', 'DEUTAN CORR', 'LEXEND']);
  });

  it('labels simulations differently from corrections', () => {
    expect(prescription({ ...DEFAULTS, colorVision: 'sim-protan' })).toEqual(['PROTAN SIM']);
  });

  it('says paused when disabled', () => {
    expect(prescription({ ...DEFAULTS, enabled: false, textScale: 2 })).toEqual(['PAUSED']);
  });
});

describe('profiles', () => {
  const dyslexia = PROFILES.find((p) => p.id === 'dyslexia')!;
  const calm = PROFILES.find((p) => p.id === 'calm')!;

  it('every profile patch survives normalisation unchanged', () => {
    for (const p of PROFILES) {
      expect(normalize({ ...DEFAULTS, ...p.patch })).toMatchObject(p.patch);
    }
  });

  it('applies and detects a profile', () => {
    const s = toggleProfile(dyslexia, DEFAULTS);
    expect(profileIsActive(dyslexia, s)).toBe(true);
  });

  it('toggling twice restores defaults for the keys it owns', () => {
    const on = toggleProfile(dyslexia, DEFAULTS);
    expect(toggleProfile(dyslexia, on)).toEqual(DEFAULTS);
  });

  it('stacks without clobbering unrelated keys', () => {
    const both = toggleProfile(calm, toggleProfile(dyslexia, DEFAULTS));
    expect(profileIsActive(dyslexia, both)).toBe(true);
    expect(profileIsActive(calm, both)).toBe(true);
  });

  it('re-enables a paused page', () => {
    expect(toggleProfile(calm, { ...DEFAULTS, enabled: false }).enabled).toBe(true);
  });
});
