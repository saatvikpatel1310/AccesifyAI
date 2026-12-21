import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { ask, isBroadcast, type LiveState, type ReplyOf, type RequestOf, type RequestType } from '../../shared/messages';
import { DEFAULTS, type Settings } from '../../shared/settings';
import { hostOf, load, save, setScope, watch, type Scope } from '../../shared/storage';

/**
 * Hooks that connect the panel to the browser: which tab it is looking at,
 * that tab's settings, and the tab's live state.
 */

export interface TabInfo {
  id: number;
  url: string;
  host: string | null;
  title: string;
  /** False for chrome://, the Web Store, PDFs… where content scripts can't run. */
  scriptable: boolean;
}

/** The panel follows the active tab of its window. `?tab=ID` pins it (used by tests). */
const pinned = Number(new URLSearchParams(location.search).get('tab')) || null;

async function currentTab(): Promise<TabInfo | null> {
  const tab = pinned ? await chrome.tabs.get(pinned) : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (!tab?.id) return null;
  const url = tab.url ?? tab.pendingUrl ?? '';
  const host = hostOf(url);
  const blocked = /^https:\/\/(chrome\.google\.com\/webstore|chromewebstore\.google\.com)/.test(url);
  return { id: tab.id, url, host, title: tab.title ?? '', scriptable: !!host && !blocked };
}

export function useActiveTab(): TabInfo | null | undefined {
  const [tab, setTab] = useState<TabInfo | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const refresh = () => void currentTab().then((t) => alive && setTab(t));
    refresh();
    const onUpdated = (id: number, change: chrome.tabs.OnUpdatedInfo) => {
      if (change.url || change.status === 'complete' || change.title) refresh();
      void id;
    };
    chrome.tabs.onActivated.addListener(refresh);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.windows.onFocusChanged.addListener(refresh);
    return () => {
      alive = false;
      chrome.tabs.onActivated.removeListener(refresh);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.windows.onFocusChanged.removeListener(refresh);
    };
  }, []);
  return tab;
}

/** Make sure the tab has our content script (tabs opened before install don't). */
export async function ensureContent(tabId: number): Promise<boolean> {
  try {
    await ask(tabId, { type: 'hello' });
    return true;
  } catch {
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
      await ask(tabId, { type: 'hello' });
      return true;
    } catch {
      return false;
    }
  }
}

/** Send a request to the tab, injecting the content script first if needed. */
export async function send<T extends RequestType>(tabId: number, req: { type: T } & RequestOf<T>): Promise<ReplyOf<T>> {
  try {
    return await ask<T>(tabId, req);
  } catch {
    if (!(await ensureContent(tabId))) throw new Error('This page can’t be changed by extensions.');
    return ask<T>(tabId, req);
  }
}

// ── Settings ──────────────────────────────────────────────────────────────

export interface SettingsApi {
  settings: Settings;
  scope: Scope;
  ready: boolean;
  update(patch: Partial<Settings>): void;
  replace(next: Settings): void;
  setScope(scope: Scope): void;
}

export function useSettings(host: string | null): SettingsApi {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [scope, setScopeState] = useState<Scope>('global');
  const [ready, setReady] = useState(false);
  const latest = useRef({ settings, scope, host });
  latest.current = { settings, scope, host };

  // Coalesce rapid writes (slider drags) into at most one per frame-ish.
  const pending = useRef<Settings | null>(null);
  const timer = useRef(0);
  const flush = useCallback(() => {
    timer.current = 0;
    const next = pending.current;
    pending.current = null;
    if (next) void save(latest.current.host, latest.current.scope, next);
  }, []);

  useEffect(() => {
    setReady(false);
    void load(host).then((r) => {
      setSettings(r.settings);
      setScopeState(r.scope);
      setReady(true);
    });
    return watch(host, (r) => {
      // Ignore echoes of our own in-flight writes.
      if (pending.current) return;
      setSettings(r.settings);
      setScopeState(r.scope);
    });
  }, [host]);

  const replace = useCallback(
    (next: Settings) => {
      setSettings(next);
      pending.current = next;
      if (!timer.current) timer.current = window.setTimeout(flush, 50);
    },
    [flush],
  );

  const update = useCallback((patch: Partial<Settings>) => replace({ ...latest.current.settings, ...patch }), [replace]);

  const changeScope = useCallback(
    (next: Scope) => {
      const h = latest.current.host;
      if (!h) return;
      setScopeState(next);
      latest.current = { ...latest.current, scope: next };
      void setScope(h, next).then((r) => {
        setSettings(r.settings);
        setScopeState(r.scope);
      });
    },
    [],
  );

  return { settings, scope, ready, update, replace, setScope: changeScope };
}

// ── Live state ────────────────────────────────────────────────────────────

const IDLE: LiveState = { readerOpen: false, speaking: 'idle', hints: false, voice: { listening: false, heard: '', error: null } };

export function useLive(tab: TabInfo | null | undefined): LiveState {
  const [state, setState] = useState<LiveState>(IDLE);
  useEffect(() => {
    setState(IDLE);
    if (!tab?.scriptable) return;
    let alive = true;
    void ask(tab.id, { type: 'hello' })
      .then((r) => alive && setState(r.state))
      .catch(() => {});
    const onMessage = (msg: unknown, sender: chrome.runtime.MessageSender) => {
      if (isBroadcast(msg) && sender.tab?.id === tab.id) setState(msg.state);
    };
    chrome.runtime.onMessage.addListener(onMessage);
    return () => {
      alive = false;
      chrome.runtime.onMessage.removeListener(onMessage);
    };
  }, [tab?.id, tab?.url, tab?.scriptable]);
  return state;
}
