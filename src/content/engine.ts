import { DEFAULTS, type Settings } from '../shared/settings';
import type { LiveState } from '../shared/messages';

/**
 * A feature owns a slice of the settings and knows how to make the page match
 * them. `apply` must be idempotent and must fully undo itself when its
 * settings return to their defaults: the engine never calls a separate
 * "disable" hook.
 */
export interface Feature {
  name: string;
  keys: readonly (keyof Settings)[];
  apply(next: Settings, prev: Settings | null): void;
  /** Called when this copy of the script is being replaced or torn down. */
  destroy?(): void;
}

export class Engine {
  private current: Settings | null = null;

  constructor(private readonly features: Feature[]) {}

  /** The settings the page is currently rendered with. */
  get settings(): Settings {
    return this.current ?? DEFAULTS;
  }

  render(requested: Settings): void {
    // Pausing renders defaults but keeps speech preferences usable.
    const next: Settings = requested.enabled
      ? requested
      : { ...DEFAULTS, enabled: false, speechRate: requested.speechRate, speechVoice: requested.speechVoice };

    const prev = this.current;
    this.current = next;
    for (const feature of this.features) {
      if (prev && !feature.keys.some((k) => prev[k] !== next[k])) continue;
      try {
        feature.apply(next, prev);
      } catch (err) {
        console.warn(`[Accesify] ${feature.name} failed`, err);
      }
    }
  }

  destroy(): void {
    for (const feature of this.features) {
      try {
        feature.destroy?.();
      } catch {
        /* best effort */
      }
    }
    this.current = null;
  }
}

// ── Live state ────────────────────────────────────────────────────────────
// Transient, per-tab status (is the reader open, is speech playing) that the
// side panel mirrors. Unlike settings it is never persisted.

type Listener = (s: LiveState) => void;

const state: LiveState = {
  readerOpen: false,
  speaking: 'idle',
  hints: false,
  voice: { listening: false, heard: '', error: null },
};
const listeners = new Set<Listener>();

export const live = {
  get(): LiveState {
    return structuredClone(state);
  },
  set(patch: Partial<LiveState>): void {
    Object.assign(state, patch);
    const snapshot = live.get();
    listeners.forEach((l) => l(snapshot));
    try {
      chrome.runtime.sendMessage({ type: 'live', state: snapshot }).catch(() => {
        /* panel closed: nobody is listening, which is fine */
      });
    } catch {
      /* extension was reloaded and this copy is orphaned */
    }
  },
  subscribe(l: Listener): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};
