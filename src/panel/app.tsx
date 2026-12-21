import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { PROFILES, profileIsActive, toggleProfile } from '../shared/profiles';
import { DEFAULTS, isPristine, prescription } from '../shared/settings';
import type { PendingIntent } from '../background';
import { Mark } from './components/icons';
import { useActiveTab, useLive, useSettings, type SettingsApi, type TabInfo } from './lib/chrome';
import { AssistView, type Intent } from './views/assist';
import { AuditView } from './views/audit';
import { FocusView } from './views/focus';
import { ReadView } from './views/read';
import { SeeView } from './views/see';

type TabId = 'see' | 'read' | 'focus' | 'audit' | 'assist';

const TABS: { id: TabId; label: string }[] = [
  { id: 'see', label: 'See' },
  { id: 'read', label: 'Read' },
  { id: 'focus', label: 'Focus' },
  { id: 'audit', label: 'Check' },
  { id: 'assist', label: 'Assist' },
];

function useToast(): [string | null, (m: string) => void] {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef(0);
  const show = useCallback((m: string) => {
    setMessage(m);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(null), 3200);
  }, []);
  return [message, show];
}

function Masthead({ api, tab }: { api: SettingsApi; tab: TabInfo | null }) {
  const { settings: s, update, scope, setScope } = api;
  return (
    <header class="mast">
      <div class="mast-row">
        <span class="mark">
          <Mark />
        </span>
        <h1 class="wordmark">
          Accesify
          <small>v{__VERSION__} · on-device</small>
        </h1>
        <span class="spacer" />
        <span class="row-hint" aria-hidden="true">
          {s.enabled ? 'On' : 'Paused'}
        </span>
        <button
          type="button"
          role="switch"
          class="switch"
          aria-checked={s.enabled}
          aria-label="Accesify on this page"
          disabled={!tab?.scriptable}
          onClick={() => update({ enabled: !s.enabled })}
        />
      </div>
      {tab?.host && (
        <div class="site">
          <span class="site-host" title={tab.url}>
            {tab.host === 'file://' ? 'Local files' : tab.host}
          </span>
          <div class="seg" role="radiogroup" aria-label="Apply settings to">
            {(['site', 'global'] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={scope === v}
                tabIndex={scope === v ? 0 : -1}
                onClick={() => setScope(v)}
                onKeyDown={(e) => {
                  if (e.key.startsWith('Arrow')) {
                    e.preventDefault();
                    setScope(scope === 'site' ? 'global' : 'site');
                  }
                }}
              >
                {v === 'site' ? 'This site' : 'Everywhere'}
              </button>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}

function Rx({ api }: { api: SettingsApi }) {
  const items = prescription(api.settings);
  const paused = !api.settings.enabled;
  return (
    <div class={`rx${paused ? ' paused' : ''}`} aria-live="polite" aria-label="Active adjustments">
      {items.length ? (
        <ul class="rx-items">
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      ) : (
        <span class="rx-empty">None yet. Pick a profile or adjust below.</span>
      )}
    </div>
  );
}

function Profiles({ api }: { api: SettingsApi }) {
  return (
    <section class="profiles" aria-labelledby="profiles-title">
      <h2 class="section-title" id="profiles-title">
        Profiles
      </h2>
      <div class="profile-grid">
        {PROFILES.map((p) => {
          const on = api.settings.enabled && profileIsActive(p, api.settings);
          return (
            <button key={p.id} type="button" class="profile" aria-pressed={on} onClick={() => api.replace(toggleProfile(p, api.settings))}>
              <b>{p.name}</b>
              <span>{p.hint}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Footer({ api }: { api: SettingsApi }) {
  const [commands, setCommands] = useState<chrome.commands.Command[]>([]);
  useEffect(() => {
    void chrome.commands.getAll().then(setCommands);
  }, []);
  const shortcut = (name: string) => commands.find((c) => c.name === name)?.shortcut;
  const pristine = isPristine(api.settings);
  return (
    <footer>
      <details>
        <summary class="foot" style={{ cursor: 'pointer', borderTop: '1px solid var(--rule)' }}>
          <span>Keyboard shortcuts</span>
          <span class="spacer" />
          <button
            type="button"
            class="btn small quiet"
            disabled={pristine}
            onClick={(e) => {
              e.preventDefault();
              api.replace({ ...DEFAULTS, speechVoice: api.settings.speechVoice, speechRate: api.settings.speechRate });
            }}
          >
            Reset {api.scope === 'site' ? 'this site' : 'all'}
          </button>
        </summary>
        <dl class="shortcuts">
          {[
            ['open-panel', 'Open this panel'],
            ['toggle-reader', 'Reader view'],
            ['read-aloud', 'Read aloud / pause'],
            ['click-hints', 'Click hints'],
          ].map(([name, label]) => (
            <div key={name} style={{ display: 'contents' }}>
              <dt>
                <kbd>{shortcut(name!) || 'Not set'}</kbd>
              </dt>
              <dd>{label}</dd>
            </div>
          ))}
          <dt />
          <dd>
            <button type="button" class="btn small" onClick={() => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })}>
              Change shortcuts
            </button>
          </dd>
        </dl>
      </details>
    </footer>
  );
}

function Unavailable({ tab }: { tab: TabInfo | null }) {
  return (
    <div class="empty">
      <h2>Nothing to adjust here</h2>
      <p>
        {tab?.url.startsWith('chrome')
          ? 'Chrome doesn’t let extensions change its own pages or the Web Store. Open any website and Accesify is ready.'
          : 'Open a website in this tab and Accesify will be ready.'}
      </p>
    </div>
  );
}

export function App() {
  const tab = useActiveTab();
  const api = useSettings(tab?.host ?? null);
  const live = useLive(tab);
  const [view, setView] = useState<TabId>(() => (localStorage.getItem('view') as TabId) || 'see');
  const [issues, setIssues] = useState<number | null>(null);
  const [intent, setIntent] = useState<Intent | null>(null);
  const [toast, showToast] = useToast();

  useEffect(() => localStorage.setItem('view', view), [view]);

  // The context menu leaves an intent in session storage before opening us.
  useEffect(() => {
    const take = () =>
      void chrome.storage.session.get('intent').then((items) => {
        const i = items.intent as PendingIntent | undefined;
        if (!i || Date.now() - i.at > 30_000) return;
        void chrome.storage.session.remove('intent');
        setIntent({ kind: i.kind, text: i.text });
        setView('assist');
      });
    take();
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'session' && changes.intent?.newValue) take();
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => chrome.storage.onChanged.removeListener(onChange);
  }, []);

  const onTabKey = (e: KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.id === view);
    const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const t = TABS[(next + TABS.length) % TABS.length]!;
    setView(t.id);
    requestAnimationFrame(() => document.getElementById(`tab-${t.id}`)?.focus());
  };

  if (tab === undefined) return null;
  const usable = !!tab?.scriptable;

  return (
    <>
      <Masthead api={api} tab={tab} />
      {!usable ? (
        <Unavailable tab={tab} />
      ) : (
        <>
          <div style={{ marginTop: '12px' }} />
          <Rx api={api} />
          <Profiles api={api} />
          <div class="tabs" role="tablist" aria-label="Sections" onKeyDown={onTabKey}>
            {TABS.map((t) => (
              <button
                key={t.id}
                id={`tab-${t.id}`}
                type="button"
                role="tab"
                class="tab"
                aria-selected={view === t.id}
                aria-controls={`view-${t.id}`}
                tabIndex={view === t.id ? 0 : -1}
                onClick={() => setView(t.id)}
              >
                {t.label}
                {t.id === 'audit' && issues !== null && issues > 0 && <span class="count">{issues}</span>}
              </button>
            ))}
          </div>
          <main>
          <div class="view" id={`view-${view}`} role="tabpanel" aria-labelledby={`tab-${view}`}>
            {view === 'see' && <SeeView api={api} />}
            {view === 'read' && <ReadView api={api} tab={tab!} live={live} toast={showToast} />}
            {view === 'focus' && <FocusView api={api} tab={tab!} live={live} toast={showToast} />}
            {view === 'audit' && <AuditView tab={tab!} toast={showToast} onReport={setIssues} />}
            {view === 'assist' && <AssistView tab={tab!} toast={showToast} intent={intent} clearIntent={() => setIntent(null)} />}
          </div>
          </main>
          <Footer api={api} />
        </>
      )}
      {toast && (
        <div class="toast" role="status">
          {toast}
        </div>
      )}
    </>
  );
}
