import type { ComponentChildren } from 'preact';
import { useId, useRef } from 'preact/hooks';

/**
 * Form primitives. Each is a native element (or the documented ARIA
 * pattern) so they work with screen readers, voice control and keyboard out
 * of the box: an accessibility tool has no excuse for inaccessible controls.
 */

export function Group({ title, children }: { title: string; children: ComponentChildren }) {
  const id = useId();
  return (
    <section class="group" aria-labelledby={id}>
      <h2 class="section-title" id={id}>
        {title}
      </h2>
      <div class="card">{children}</div>
    </section>
  );
}

interface RowProps {
  label: string;
  hint?: string;
  children: ComponentChildren;
  stack?: boolean;
}

/** A labelled setting. `children` receives the label via aria-labelledby. */
export function Row({ label, hint, children, stack }: RowProps) {
  return (
    <div class={`row${stack ? ' stack' : ''}`}>
      <div class="row-text">
        <span class="row-label">{label}</span>
        {hint && <span class="row-hint">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

export function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <div class="row">
      <div class="row-text">
        <span class="row-label" id={id}>
          {label}
        </span>
        {hint && (
          <span class="row-hint" id={`${id}-h`}>
            {hint}
          </span>
        )}
      </div>
      <button
        type="button"
        role="switch"
        class="switch"
        aria-checked={checked}
        aria-labelledby={id}
        aria-describedby={hint ? `${id}-h` : undefined}
        onClick={() => onChange(!checked)}
      />
    </div>
  );
}

interface SliderProps {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  ticks?: [string, string];
  onChange: (v: number) => void;
}

export function Slider({ label, hint, value, min, max, step, format, ticks, onChange }: SliderProps) {
  const id = useId();
  const fill = `${((value - min) / (max - min)) * 100}%`;
  return (
    <div class="row stack">
      <div class="slider">
        <div class="row-text">
          <label class="row-label" for={id}>
            {label}
          </label>
          {hint && <span class="row-hint">{hint}</span>}
        </div>
        <output for={id}>{format(value)}</output>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-valuetext={format(value)}
          style={{ '--fill': fill }}
          onInput={(e) => onChange(Number((e.target as HTMLInputElement).value))}
        />
        {ticks && (
          <div class="ticks" aria-hidden="true">
            <span>{ticks[0]}</span>
            <span>{ticks[1]}</span>
          </div>
        )}
      </div>
    </div>
  );
}

interface SegmentedProps<T extends string> {
  label: string;
  hint?: string;
  value: T;
  options: readonly { value: T; label: string; title?: string; style?: Record<string, string> }[];
  onChange: (v: T) => void;
  className?: string;
}

/** Radio group (WAI-ARIA pattern): one tab stop, arrow keys move the choice. */
export function Segmented<T extends string>({ label, hint, value, options, onChange, className }: SegmentedProps<T>) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const onKey = (e: KeyboardEvent) => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const i = options.findIndex((o) => o.value === value);
    const next = options[(i + dir + options.length) % options.length]!;
    onChange(next.value);
    requestAnimationFrame(() => ref.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus());
  };
  return (
    <div class="row stack">
      <div class="row-text">
        <span class="row-label" id={id}>
          {label}
        </span>
        {hint && <span class="row-hint">{hint}</span>}
      </div>
      <div class={`seg ${className ?? ''}`} role="radiogroup" aria-labelledby={id} ref={ref} onKeyDown={onKey}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            tabIndex={o.value === value ? 0 : -1}
            title={o.title}
            style={o.style}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Spinner({ label = 'Working' }: { label?: string }) {
  return <span class="spinner" role="status" aria-label={label} />;
}
