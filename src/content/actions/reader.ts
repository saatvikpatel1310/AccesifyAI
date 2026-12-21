import type { Settings } from '../../shared/settings';
import { Sheet, overlay, overlayStyle } from '../dom';
import { live } from '../engine';
import { familyOf, fontFaces } from '../features/typography';
import { extract } from './article';

/**
 * Reader view: the article alone, set in a calm, adjustable page. Renders in
 * the shadow-root overlay above the site, so closing it returns you to the
 * exact scroll position you left.
 */

type Theme = 'paper' | 'sepia' | 'night';

const CSS = `
  .reader {
    --bg: #f7f3ea; --fg: #1d1a16; --muted: #6a6157; --rule: #e2dacb; --accent: #a8401a; --mark: rgba(255, 196, 0, .35);
    position: fixed; inset: 0;
    pointer-events: auto;
    background: var(--bg); color: var(--fg);
    overflow-y: auto; overscroll-behavior: contain;
    font-family: var(--face), Georgia, serif;
    font-size: var(--size); line-height: var(--leading);
    letter-spacing: var(--tracking); word-spacing: var(--wordsp);
    animation: rise .22s ease-out;
  }
  .reader[data-theme="sepia"] { --bg: #f1e5cc; --fg: #2b2116; --muted: #6f5d45; --rule: #ddcba8; --accent: #94400f; }
  .reader[data-theme="night"] { --bg: #14120f; --fg: #ece4d6; --muted: #a59a88; --rule: #2d2923; --accent: #f0a35e; --mark: rgba(240, 163, 94, .3); }
  @keyframes rise { from { opacity: 0; transform: translateY(6px); } }
  @media (prefers-reduced-motion: reduce) { .reader { animation: none; } }

  .progress { position: sticky; top: 0; height: 3px; background: transparent; z-index: 2; }
  .progress > i { display: block; height: 100%; width: 100%; background: var(--accent); transform-origin: 0 0; transform: scaleX(0); }

  .bar {
    position: sticky; top: 3px; z-index: 1;
    display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
    max-width: calc(var(--measure) + 48px); margin: 0 auto; padding: 10px 24px;
    background: var(--bg);
    font: 500 14px/1 system-ui, -apple-system, "Segoe UI", sans-serif; letter-spacing: 0; word-spacing: 0;
  }
  .bar .spacer { flex: 1; }
  .bar button {
    appearance: none; border: 1px solid var(--rule); background: transparent; color: var(--fg);
    font: inherit; min-height: 34px; min-width: 34px; padding: 0 12px; border-radius: 999px; cursor: pointer;
  }
  .bar button:hover { border-color: var(--muted); }
  .bar button[aria-pressed="true"] { background: var(--fg); color: var(--bg); border-color: var(--fg); }
  .bar button:focus-visible, .reader a:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
  .bar .group { display: inline-flex; gap: 4px; }

  article { max-width: var(--measure); margin: 0 auto; padding: 28px 24px 30vh; }
  .meta { font: 600 12px/1.4 ui-monospace, "Cascadia Mono", "SF Mono", monospace; letter-spacing: .14em; text-transform: uppercase; color: var(--muted); margin: 0 0 18px; word-spacing: 0; }
  h1.title { font-size: 1.9em; line-height: 1.15; letter-spacing: -0.01em; margin: 0 0 .4em; text-wrap: balance; }
  .byline { color: var(--muted); margin: 0 0 2.2em; font-size: .9em; }
  .body h2 { font-size: 1.35em; line-height: 1.25; margin: 1.8em 0 .5em; }
  .body h3, .body h4 { font-size: 1.12em; margin: 1.6em 0 .4em; }
  .body p, .body ul, .body ol, .body blockquote, .body figure, .body pre, .body table { margin: 0 0 1.1em; }
  .body img, .body video, .body picture { max-width: 100%; height: auto; border-radius: 6px; }
  .body figcaption { font-size: .82em; color: var(--muted); margin-top: .5em; }
  .body blockquote { border-left: 3px solid var(--accent); padding-left: 1em; color: var(--muted); margin-left: 0; }
  .body a { color: var(--accent); text-underline-offset: 3px; }
  .body pre, .body code { font-family: ui-monospace, "Cascadia Mono", monospace; font-size: .85em; }
  .body pre { overflow-x: auto; padding: 1em; background: color-mix(in srgb, var(--fg) 6%, transparent); border-radius: 6px; }
  .body table { border-collapse: collapse; display: block; overflow-x: auto; }
  .body td, .body th { border: 1px solid var(--rule); padding: .4em .6em; }
  .body hr { border: 0; border-top: 1px solid var(--rule); margin: 2em 0; }
  ::highlight(accesify-sentence) { background-color: var(--mark); }
  ::highlight(accesify-word) { background-color: var(--accent); color: var(--bg); }
`;

const fontSheet = new Sheet('reader-fonts');
const lockSheet = new Sheet('reader-lock');

let root: HTMLElement | null = null;
let previousFocus: Element | null = null;
let theme: Theme = 'paper';
let size = 21;
let onToggleSpeech: (() => void) | null = null;

/** Lets the speech module offer a Listen button without a circular import. */
export function bindSpeech(fn: () => void): void {
  onToggleSpeech = fn;
}

/** The article element while the reader is open (speech reads from it). */
export function readerArticle(): HTMLElement | null {
  return root?.querySelector<HTMLElement>('.body') ?? null;
}

export function isOpen(): boolean {
  return !!root;
}

function applyLook(s: Settings): void {
  if (!root) return;
  const font = s.font === 'site' ? 'atkinson' : s.font;
  fontSheet.set(fontFaces(font));
  root.dataset.theme = theme;
  root.style.setProperty('--face', `'${familyOf(font)}'`);
  root.style.setProperty('--size', `${size}px`);
  root.style.setProperty('--leading', String(s.lineHeight || 1.7));
  root.style.setProperty('--tracking', `${s.letterSpacing}em`);
  root.style.setProperty('--wordsp', `${s.wordSpacing}em`);
  root.style.setProperty('--measure', s.font === 'opendyslexic' ? '64ch' : '68ch');
  root.querySelectorAll<HTMLButtonElement>('[data-theme-btn]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.themeBtn === theme));
  });
}

export function open(s: Settings): void {
  if (root) return;
  const article = extract();
  previousFocus = document.activeElement;
  theme = s.contrast === 'dark' || s.contrast === 'high-dark' || s.contrast === 'invert' ? 'night' : 'paper';

  overlayStyle('reader', CSS);
  root = document.createElement('div');
  root.className = 'reader';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', `Reader view: ${article.title}`);
  root.lang = article.lang;

  const minutes = Math.max(1, Math.round(article.words / 230));
  root.innerHTML = `
    <div class="progress" aria-hidden="true"><i></i></div>
    <div class="bar" role="toolbar" aria-label="Reader controls">
      <button type="button" data-act="close" aria-label="Close reader view (Escape)">✕ Close</button>
      <span class="spacer"></span>
      <span class="group" role="group" aria-label="Text size">
        <button type="button" data-act="smaller" aria-label="Smaller text">A−</button>
        <button type="button" data-act="larger" aria-label="Larger text">A+</button>
      </span>
      <span class="group" role="group" aria-label="Theme">
        <button type="button" data-theme-btn="paper">Paper</button>
        <button type="button" data-theme-btn="sepia">Sepia</button>
        <button type="button" data-theme-btn="night">Night</button>
      </span>
      <button type="button" data-act="listen" aria-label="Read aloud">▶ Listen</button>
    </div>
    <article>
      <p class="meta"></p>
      <h1 class="title"></h1>
      <p class="byline"></p>
      <div class="body"></div>
    </article>`;

  root.querySelector('.meta')!.textContent = `${article.site} · ${minutes} min read`;
  root.querySelector('.title')!.textContent = article.title;
  const byline = root.querySelector('.byline')!;
  if (article.byline) byline.textContent = article.byline;
  else byline.remove();
  root.querySelector('.body')!.innerHTML = article.html;
  // Images inside the article must not steal the dialog's title.
  root.querySelectorAll('.body h1').forEach((h) => {
    if (h.textContent?.trim() === article.title.trim()) h.remove();
  });

  root.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest('button');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'close') close();
    if (act === 'smaller') size = Math.max(14, size - 2);
    if (act === 'larger') size = Math.min(40, size + 2);
    if (act === 'listen') onToggleSpeech?.();
    if (btn.dataset.themeBtn) theme = btn.dataset.themeBtn as Theme;
    applyLook(s);
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  });
  const bar = root.querySelector<HTMLElement>('.progress > i')!;
  root.addEventListener(
    'scroll',
    () => {
      const max = root!.scrollHeight - root!.clientHeight;
      bar.style.transform = `scaleX(${max > 0 ? root!.scrollTop / max : 1})`;
    },
    { passive: true },
  );

  lockSheet.set('html, body { overflow: hidden !important; }');
  overlay().appendChild(root);
  applyLook(s);
  root.querySelector<HTMLButtonElement>('[data-act="close"]')!.focus();
  live.set({ readerOpen: true });
}

/** Keep the reader's typography in step with live settings changes. */
export function refresh(s: Settings): void {
  applyLook(s);
}

export function close(): void {
  if (!root) return;
  root.remove();
  root = null;
  fontSheet.remove();
  lockSheet.remove();
  if (previousFocus instanceof HTMLElement) previousFocus.focus();
  previousFocus = null;
  live.set({ readerOpen: false });
}

export function toggle(s: Settings, want?: boolean): boolean {
  const shouldOpen = want ?? !root;
  if (shouldOpen) open(s);
  else close();
  return !!root;
}
