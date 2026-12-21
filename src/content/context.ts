import { DEFAULTS, type Settings } from '../shared/settings';
import type { Engine } from './engine';

/** Read access to the settings the page is rendered with, for actions. */
let engine: Engine | null = null;

export function bindEngine(e: Engine | null): void {
  engine = e;
}

export function settings(): Settings {
  return engine?.settings ?? DEFAULTS;
}
