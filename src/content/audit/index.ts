import { ATTR, isOurs, overlay, overlayStyle } from '../dom';
import { RULES, type Ctx } from './rules';
import type { AuditReport, Impact, RuleResult } from './types';

/**
 * Runs every rule and scores the page. Accesify's own stylesheets are
 * switched off for the duration so the audit measures the site as its
 * authors built it, not as the user has adjusted it.
 */

const WEIGHT: Record<Impact, number> = { critical: 10, serious: 6, moderate: 3, minor: 1 };

/**
 * 100 minus a penalty per failing rule. Repeats of the same problem count
 * logarithmically, so 40 unlabelled icons hurt more than 1 but don't zero
 * the score on their own.
 */
export function score(results: Pick<RuleResult, 'findings'>[]): number {
  let penalty = 0;
  for (const r of results) {
    if (!r.findings.length) continue;
    const worst = r.findings.reduce((w, f) => Math.max(w, WEIGHT[f.impact]), 0);
    penalty += Math.min(worst * (1 + Math.log2(r.findings.length)), worst * 3);
  }
  return Math.max(0, Math.round(100 - penalty));
}

let registry = new Map<string, WeakRef<Element>>();

function rendered(el: Element): boolean {
  if (typeof el.checkVisibility === 'function') return el.checkVisibility({ visibilityProperty: true });
  return el.getClientRects().length > 0;
}

function visible(el: Element): boolean {
  if (typeof el.checkVisibility === 'function') {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
  }
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

export function runAudit(): AuditReport {
  const t0 = performance.now();
  registry = new Map();
  let next = 0;

  const ours = [...document.querySelectorAll<HTMLStyleElement>(`style[${ATTR}]`)];
  ours.forEach((s) => s.sheet && (s.sheet.disabled = true));
  const ctx: Ctx = {
    doc: document,
    visible,
    rendered,
    ours: (el) => isOurs(el),
    track(el) {
      const id = `f${++next}`;
      registry.set(id, new WeakRef(el));
      return id;
    },
  };

  let results: RuleResult[];
  try {
    results = RULES.map((rule) => {
      try {
        const { findings, checked } = rule.run(ctx);
        return { rule: rule.meta, checked, findings: findings.map((f) => ({ ...f, rule: rule.meta.id })) };
      } catch (err) {
        console.warn(`[Accesify] rule ${rule.meta.id} failed`, err);
        return { rule: rule.meta, checked: 0, findings: [] };
      }
    });
  } finally {
    ours.forEach((s) => s.sheet && (s.sheet.disabled = false));
  }

  return {
    url: location.href,
    title: document.title,
    score: score(results),
    durationMs: Math.round(performance.now() - t0),
    results,
  };
}

// ── Locate ────────────────────────────────────────────────────────────────

const CSS = `
  .locate {
    position: fixed; top: 0; left: 0; pointer-events: none;
    border: 3px solid #e4572e; border-radius: 6px;
    box-shadow: 0 0 0 4px rgba(228, 87, 46, .25), 0 0 0 200vmax rgba(14, 12, 9, .35);
    animation: ping .9s ease-out 2;
  }
  .locate span {
    position: absolute; left: -3px; bottom: 100%; margin-bottom: 6px;
    padding: 4px 8px; border-radius: 6px; background: #e4572e; color: #fff;
    font: 700 12px/1 ui-monospace, "Cascadia Mono", monospace; white-space: nowrap;
  }
  @keyframes ping { 50% { box-shadow: 0 0 0 10px rgba(228, 87, 46, .15), 0 0 0 200vmax rgba(14, 12, 9, .35); } }
  @media (prefers-reduced-motion: reduce) { .locate { animation: none; } }
`;

let marker: HTMLElement | null = null;
let markerTimer = 0;

export function locate(id: string): boolean {
  const el = registry.get(id)?.deref();
  if (!el || !el.isConnected) return false;
  el.scrollIntoView({ block: 'center', inline: 'nearest' });
  overlayStyle('locate', CSS);
  marker?.remove();
  clearTimeout(markerTimer);
  marker = document.createElement('div');
  marker.className = 'locate';
  const label = document.createElement('span');
  label.textContent = el.tagName.toLowerCase();
  marker.append(label);
  overlay().appendChild(marker);

  const place = () => {
    if (!marker) return;
    const r = el.getBoundingClientRect();
    const w = Math.max(r.width, 8);
    const h = Math.max(r.height, 8);
    marker.style.transform = `translate(${r.left - 5}px, ${r.top - 5}px)`;
    marker.style.width = `${w + 10}px`;
    marker.style.height = `${h + 10}px`;
  };
  place();
  const onScroll = () => place();
  addEventListener('scroll', onScroll, { passive: true, capture: true });
  markerTimer = window.setTimeout(() => {
    removeEventListener('scroll', onScroll, true);
    marker?.remove();
    marker = null;
  }, 3200);

  if (el instanceof HTMLElement && el.tabIndex >= 0) el.focus({ preventScroll: true });
  return true;
}
