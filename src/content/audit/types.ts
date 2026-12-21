export type Impact = 'critical' | 'serious' | 'moderate' | 'minor';

export interface Finding {
  /** Stable within one audit run; used to locate the element again. */
  id: string;
  rule: string;
  impact: Impact;
  /** Short, plain-language summary of the problem. */
  message: string;
  /** A trimmed snippet identifying the element (tag, text, src). */
  target: string;
  /** Extra detail, e.g. the measured contrast ratio. */
  detail?: string;
}

export interface RuleMeta {
  id: string;
  title: string;
  /** WCAG 2.2 success criterion, e.g. "1.1.1", or "best practice". */
  wcag: string;
  level: 'A' | 'AA' | 'AAA' | 'BP';
  /** Why it matters to a person, in one sentence. */
  why: string;
  /** How to fix it, in one sentence. */
  fix: string;
}

export interface RuleResult {
  rule: RuleMeta;
  findings: Finding[];
  /** Elements the rule inspected; 0 means it did not apply. */
  checked: number;
}

export interface AuditReport {
  url: string;
  title: string;
  score: number;
  durationMs: number;
  results: RuleResult[];
}
