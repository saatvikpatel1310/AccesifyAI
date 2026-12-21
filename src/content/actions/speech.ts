import type { SpeechAction } from '../../shared/messages';
import { Sheet, isOurs, overlay, overlayStyle, textNodes } from '../dom';
import { live } from '../engine';
import { settings } from '../context';
import { readerArticle } from './reader';
import { buildMap, rangeOf, sentences, wordLength, type TextMap } from './textmap';

/**
 * Read aloud with live highlighting.
 *
 * The page is split into blocks (paragraphs, list items, headings), each
 * block into sentences, and each sentence becomes one utterance (short
 * utterances also dodge Chrome's habit of stalling long ones). Word boundary
 * events are mapped back to DOM ranges and painted with the CSS Custom
 * Highlight API: no wrappers, no DOM mutation, nothing for the site's
 * framework to trip over.
 */

const HL_WORD = 'accesify-word';
const HL_SENTENCE = 'accesify-sentence';
const highlightSheet = new Sheet('speech-highlight');

interface Block {
  el: Element;
  map: TextMap;
}

let blocks: Block[] = [];
let blockIdx = 0;
let sentenceIdx = 0;
let parts: [number, number][] = [];
let state: 'idle' | 'playing' | 'paused' = 'idle';
let token = 0; // invalidates callbacks from cancelled utterances
let player: HTMLElement | null = null;
let gotBoundary = false;

const PLAYER_CSS = `
  .player {
    position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%);
    display: flex; align-items: center; gap: 4px;
    padding: 6px; border-radius: 999px;
    background: #16140f; color: #f6efe2;
    box-shadow: 0 16px 40px -10px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.06) inset;
    font: 600 13px/1 system-ui, -apple-system, "Segoe UI", sans-serif;
    pointer-events: auto;
    animation: pop .18s ease-out;
  }
  @keyframes pop { from { opacity: 0; transform: translate(-50%, 8px); } }
  @media (prefers-reduced-motion: reduce) { .player { animation: none; } }
  .player button {
    appearance: none; border: 0; background: transparent; color: inherit; cursor: pointer;
    min-width: 38px; height: 38px; padding: 0 10px; border-radius: 999px; font: inherit;
    display: inline-flex; align-items: center; justify-content: center;
  }
  .player button:hover { background: rgba(255,255,255,.1); }
  .player button:focus-visible { outline: 2px solid #f5b83d; outline-offset: 1px; }
  .player .main { background: #f5b83d; color: #16140f; min-width: 44px; height: 44px; }
  .player .main:hover { background: #ffc94f; }
  .player .pos { padding: 0 10px; font-family: ui-monospace, "Cascadia Mono", monospace; font-size: 12px; color: #bfb6a6; white-space: nowrap; }
  .player svg { width: 16px; height: 16px; fill: currentColor; }
`;

const ICON = {
  play: '<svg viewBox="0 0 16 16"><path d="M4 2.5v11l9-5.5z"/></svg>',
  pause: '<svg viewBox="0 0 16 16"><path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z"/></svg>',
  prev: '<svg viewBox="0 0 16 16"><path d="M3 3h2v10H3zM14 3v10L6 8z"/></svg>',
  next: '<svg viewBox="0 0 16 16"><path d="M11 3h2v10h-2zM2 3v10l8-5z"/></svg>',
  stop: '<svg viewBox="0 0 16 16"><path d="M3.5 3.5h9v9h-9z"/></svg>',
};

// ── Finding what to read ──────────────────────────────────────────────────

const displayCache = new WeakMap<Element, boolean>();
function isBlock(el: Element): boolean {
  let v = displayCache.get(el);
  if (v === undefined) {
    const d = getComputedStyle(el).display;
    v = !d.startsWith('inline') && d !== 'contents' && d !== 'ruby';
    displayCache.set(el, v);
  }
  return v;
}

function blockOf(node: Text): Element | null {
  for (let el = node.parentElement; el; el = el.parentElement) if (isBlock(el)) return el;
  return null;
}

function mainRoot(): Element {
  const reader = readerArticle();
  if (reader) return reader;
  const candidates = [...document.querySelectorAll('article, main, [role="main"]')];
  const best = candidates.sort((a, b) => (b.textContent?.length ?? 0) - (a.textContent?.length ?? 0))[0];
  return best && (best.textContent?.length ?? 0) > 400 ? best : document.body;
}

const CHROME = 'nav, header, footer, aside, [role="navigation"], [role="banner"], [role="contentinfo"], [aria-hidden="true"]';

/** Group visible text nodes under `root` by their nearest block ancestor. */
function collect(root: Element): Block[] {
  const inReader = root === readerArticle();
  const groups: { el: Element; nodes: Text[] }[] = [];
  for (const t of textNodes(root, 1)) {
    const parent = t.parentElement!;
    if (!inReader && (isOurs(parent) || parent.closest(CHROME))) continue;
    if (!inReader && parent.checkVisibility && !parent.checkVisibility()) continue;
    const el = blockOf(t);
    if (!el) continue;
    const last = groups.at(-1);
    if (last && last.el === el) last.nodes.push(t);
    else groups.push({ el, nodes: [t] });
  }
  return groups
    .map((g) => ({ el: g.el, map: buildMap(g.nodes) }))
    .filter((b) => /[\p{L}\p{N}]/u.test(b.map.text));
}

function startIndex(list: Block[]): number {
  const sel = getSelection();
  if (sel && !sel.isCollapsed && sel.rangeCount) {
    const range = sel.getRangeAt(0);
    const i = list.findIndex((b) => range.intersectsNode(b.el));
    if (i >= 0) return i;
  }
  const i = list.findIndex((b) => b.el.getBoundingClientRect().bottom > 0);
  return Math.max(0, i);
}

// ── Voices ────────────────────────────────────────────────────────────────

function pickVoice(lang: string): SpeechSynthesisVoice | null {
  const voices = speechSynthesis.getVoices();
  const wanted = settings().speechVoice;
  if (wanted) {
    const v = voices.find((v) => v.voiceURI === wanted);
    if (v) return v;
  }
  const base = lang.toLowerCase().split('-')[0]!;
  const sameLang = voices.filter((v) => v.lang.toLowerCase().startsWith(base));
  // Local voices emit word-boundary events; most network voices do not.
  return (
    sameLang.find((v) => v.localService && v.default) ??
    sameLang.find((v) => v.localService) ??
    sameLang[0] ??
    null
  );
}

// ── Highlighting ──────────────────────────────────────────────────────────

function paint(name: string, range: Range | null): void {
  if (!('highlights' in CSS)) return;
  if (range) CSS.highlights.set(name, new Highlight(range));
  else CSS.highlights.delete(name);
}

function follow(range: Range): void {
  const r = range.getBoundingClientRect();
  const reader = readerArticle()?.closest<HTMLElement>('.reader');
  const viewTop = 70;
  const viewBottom = innerHeight - 110; // keep clear of the player
  if (r.top >= viewTop && r.bottom <= viewBottom) return;
  const behavior: ScrollBehavior = settings().stopMotion ? 'auto' : 'smooth';
  const delta = r.top - innerHeight * 0.35;
  if (reader) reader.scrollBy({ top: delta, behavior });
  else scrollBy({ top: delta, behavior });
}

// ── Playback ──────────────────────────────────────────────────────────────

function speakCurrent(): void {
  const myToken = ++token;
  const block = blocks[blockIdx];
  if (!block) return stop();
  if (sentenceIdx === 0 || !parts.length) parts = sentences(block.map.text, document.documentElement.lang);
  const part = parts[sentenceIdx];
  if (!part) {
    blockIdx++;
    sentenceIdx = 0;
    parts = [];
    return speakCurrent();
  }

  const [start, end] = part;
  const lang = (block.el.closest('[lang]') as HTMLElement | null)?.lang || document.documentElement.lang || navigator.language;
  const utter = new SpeechSynthesisUtterance(block.map.text.slice(start, end));
  utter.lang = lang;
  utter.rate = settings().speechRate;
  const voice = pickVoice(lang);
  if (voice) utter.voice = voice;

  const sentenceRange = rangeOf(block.map, start, end);
  paint(HL_SENTENCE, sentenceRange);
  paint(HL_WORD, null);
  if (sentenceRange && !gotBoundary) follow(sentenceRange);

  utter.onboundary = (e) => {
    if (myToken !== token || e.name !== 'word') return;
    gotBoundary = true;
    const at = start + e.charIndex;
    const len = e.charLength || wordLength(block.map.text, at);
    const range = rangeOf(block.map, at, at + len);
    paint(HL_WORD, range);
    if (range) follow(range);
  };
  utter.onend = () => {
    if (myToken !== token || state !== 'playing') return;
    sentenceIdx++;
    speakCurrent();
  };
  utter.onerror = (e) => {
    if (myToken !== token || e.error === 'interrupted' || e.error === 'canceled') return;
    console.warn('[Accesify] speech error', e.error);
    stop();
  };

  updatePlayer();
  speechSynthesis.speak(utter);
}

function setState(next: typeof state): void {
  state = next;
  live.set({ speaking: next });
  updatePlayer();
}

export function start(): boolean {
  stopSilently();
  blocks = collect(mainRoot());
  if (!blocks.length) return false;
  blockIdx = startIndex(blocks);
  sentenceIdx = 0;
  parts = [];
  gotBoundary = false;
  highlightSheet.set(`
    ::highlight(${HL_SENTENCE}) { background-color: rgba(255, 196, 0, .28); }
    ::highlight(${HL_WORD}) { background-color: #1d1a16; color: #ffd166; }
  `);
  mountPlayer();
  setState('playing');
  speakCurrent();
  return true;
}

function jump(delta: number): void {
  if (state === 'idle') return;
  blockIdx = Math.max(0, Math.min(blocks.length - 1, blockIdx + delta));
  sentenceIdx = 0;
  parts = [];
  token++;
  speechSynthesis.cancel();
  if (state === 'paused') setState('playing');
  speakCurrent();
}

export function pause(): void {
  if (state !== 'playing') return;
  token++;
  speechSynthesis.cancel(); // pause() is unreliable in Chrome; resume re-speaks the sentence
  setState('paused');
}

export function resume(): void {
  if (state !== 'paused') return;
  setState('playing');
  speakCurrent();
}

function stopSilently(): void {
  token++;
  speechSynthesis.cancel();
  paint(HL_WORD, null);
  paint(HL_SENTENCE, null);
}

export function stop(): void {
  stopSilently();
  blocks = [];
  player?.remove();
  player = null;
  highlightSheet.remove();
  if (state !== 'idle') setState('idle');
}

export function toggle(): void {
  if (state === 'playing') pause();
  else if (state === 'paused') resume();
  else start();
}

export function control(action: SpeechAction): boolean {
  switch (action) {
    case 'toggle':
      toggle();
      break;
    case 'start':
      return start();
    case 'pause':
      pause();
      break;
    case 'resume':
      resume();
      break;
    case 'stop':
      stop();
      break;
    case 'next':
      jump(1);
      break;
    case 'prev':
      jump(-1);
      break;
  }
  return true;
}

// ── Player ────────────────────────────────────────────────────────────────

function mountPlayer(): void {
  if (player) return;
  overlayStyle('player', PLAYER_CSS);
  player = document.createElement('div');
  player.className = 'player';
  player.setAttribute('role', 'toolbar');
  player.setAttribute('aria-label', 'Read aloud controls');
  player.innerHTML = `
    <button type="button" data-a="prev" aria-label="Previous paragraph">${ICON.prev}</button>
    <button type="button" data-a="toggle" class="main" aria-label="Pause"></button>
    <button type="button" data-a="next" aria-label="Next paragraph">${ICON.next}</button>
    <span class="pos" aria-live="off"></span>
    <button type="button" data-a="stop" aria-label="Stop reading">${ICON.stop}</button>`;
  player.addEventListener('click', (e) => {
    const a = (e.target as Element).closest('button')?.dataset.a as SpeechAction | undefined;
    if (a) control(a);
  });
  overlay().appendChild(player);
}

function updatePlayer(): void {
  if (!player) return;
  const main = player.querySelector<HTMLButtonElement>('.main')!;
  main.innerHTML = state === 'playing' ? ICON.pause : ICON.play;
  main.setAttribute('aria-label', state === 'playing' ? 'Pause' : 'Resume');
  player.querySelector('.pos')!.textContent = `${Math.min(blockIdx + 1, blocks.length)} / ${blocks.length}`;
}

export function destroy(): void {
  stop();
}
