import { DEFAULTS, normalize, type Settings } from './settings';

/**
 * Persistence. Settings live in chrome.storage.local under two keys:
 *
 *   global  the settings used everywhere by default
 *   sites   { [hostname]: Settings } for sites the user tuned separately
 *
 * A site entry fully replaces the global one rather than layering on top of
 * it, so "what you see in the panel is what this site gets" always holds.
 */

export type Scope = 'global' | 'site';

export interface Resolved {
  settings: Settings;
  scope: Scope;
  host: string | null;
}

interface Raw {
  global?: unknown;
  sites?: Record<string, unknown>;
}

const area = () => chrome.storage.local;

/**
 * Writes are read-modify-write on a shared object, so two quick changes
 * (pick "This site", then a profile) could interleave and lose one. Chain
 * every write onto a single queue.
 */
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

/** The storage key for a URL, or null for pages we never touch. */
export function hostOf(url: string | undefined | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:' && u.protocol !== 'file:') return null;
    return u.protocol === 'file:' ? 'file://' : u.hostname;
  } catch {
    return null;
  }
}

export function resolve(raw: Raw, host: string | null): Resolved {
  const site = host ? raw.sites?.[host] : undefined;
  if (site) return { settings: normalize(site), scope: 'site', host };
  return { settings: normalize(raw.global ?? DEFAULTS), scope: 'global', host };
}

export async function load(host: string | null): Promise<Resolved> {
  const raw = (await area().get(['global', 'sites'])) as Raw;
  return resolve(raw, host);
}

export function save(host: string | null, scope: Scope, settings: Settings): Promise<void> {
  return serial(() => saveNow(host, scope, settings));
}

async function saveNow(host: string | null, scope: Scope, settings: Settings): Promise<void> {
  const clean = normalize(settings);
  if (scope === 'global' || !host) {
    await area().set({ global: clean });
    return;
  }
  const { sites = {} } = (await area().get('sites')) as Raw;
  await area().set({ sites: { ...sites, [host]: clean } });
}

/**
 * Change where a site's settings come from. Moving to 'site' forks the
 * current global settings; moving back to 'global' forgets the fork.
 */
export function setScope(host: string, scope: Scope): Promise<Resolved> {
  return serial(() => setScopeNow(host, scope));
}

async function setScopeNow(host: string, scope: Scope): Promise<Resolved> {
  const raw = (await area().get(['global', 'sites'])) as Raw;
  const sites = { ...(raw.sites ?? {}) };
  if (scope === 'site') {
    sites[host] = normalize(sites[host] ?? raw.global ?? DEFAULTS);
  } else {
    delete sites[host];
  }
  await area().set({ sites });
  return resolve({ ...raw, sites }, host);
}

export async function siteCount(): Promise<number> {
  const { sites = {} } = (await area().get('sites')) as Raw;
  return Object.keys(sites).length;
}

/** Re-resolve whenever anything relevant to `host` changes. Returns an unsubscribe. */
export function watch(host: string | null, onChange: (r: Resolved) => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
    if (areaName !== 'local' || !('global' in changes || 'sites' in changes)) return;
    void load(host).then(onChange);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
