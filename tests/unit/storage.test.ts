import { describe, expect, it } from 'vitest';
import { hostOf, resolve } from '../../src/shared/storage';
import { DEFAULTS } from '../../src/shared/settings';

describe('hostOf', () => {
  it('extracts hostnames for web pages', () => {
    expect(hostOf('https://news.example.com/a?b#c')).toBe('news.example.com');
    expect(hostOf('http://localhost:8080/')).toBe('localhost');
  });

  it('groups local files together', () => {
    expect(hostOf('file:///C:/notes.html')).toBe('file://');
  });

  it('ignores browser and extension pages', () => {
    expect(hostOf('chrome://settings')).toBeNull();
    expect(hostOf('chrome-extension://abc/panel.html')).toBeNull();
    expect(hostOf('not a url')).toBeNull();
    expect(hostOf(undefined)).toBeNull();
  });
});

describe('resolve', () => {
  it('falls back to defaults with empty storage', () => {
    expect(resolve({}, 'a.com')).toEqual({ settings: DEFAULTS, scope: 'global', host: 'a.com' });
  });

  it('prefers a site entry over global', () => {
    const r = resolve({ global: { textScale: 2 }, sites: { 'a.com': { textScale: 1.2 } } }, 'a.com');
    expect(r.scope).toBe('site');
    expect(r.settings.textScale).toBe(1.2);
  });

  it('uses global for other sites', () => {
    const r = resolve({ global: { textScale: 2 }, sites: { 'a.com': { textScale: 1.2 } } }, 'b.com');
    expect(r.scope).toBe('global');
    expect(r.settings.textScale).toBe(2);
  });
});
