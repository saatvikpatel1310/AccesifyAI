import { LIMITS } from '../../shared/settings';
import { hostOf, load, save } from '../../shared/storage';
import { COMMAND_HELP, parseCommand, type Command } from '../../shared/voice-commands';
import { isOurs, overlay, overlayStyle } from '../dom';
import { live } from '../engine';
import { settings } from '../context';
import * as hints from './hints';
import * as reader from './reader';
import * as speech from './speech';

/**
 * Voice control via the Web Speech API. Recognition runs in the page (that
 * is where Chrome allows microphone prompts), commands are parsed by the
 * pure parser in shared/voice-commands.ts and executed here.
 */

type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

const CSS = `
  .voice {
    position: fixed; left: 20px; bottom: 20px;
    display: flex; align-items: center; gap: 10px;
    max-width: min(460px, calc(100vw - 40px));
    padding: 10px 16px 10px 12px; border-radius: 14px;
    background: #16140f; color: #f6efe2;
    box-shadow: 0 16px 40px -10px rgba(0,0,0,.5);
    font: 500 14px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif;
    pointer-events: none;
  }
  .dot { flex: none; width: 12px; height: 12px; border-radius: 50%; background: #e4572e; box-shadow: 0 0 0 0 rgba(228,87,46,.6); animation: pulse 1.6s infinite; }
  .voice.err .dot { background: #888; animation: none; }
  @keyframes pulse { 70% { box-shadow: 0 0 0 10px rgba(228,87,46,0); } 100% { box-shadow: 0 0 0 0 rgba(228,87,46,0); } }
  @media (prefers-reduced-motion: reduce) { .dot { animation: none; } }
  .heard { color: #bfb6a6; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .did { color: #ffd23f; font-weight: 700; white-space: nowrap; }
  .help { position: fixed; left: 20px; bottom: 76px; width: min(380px, calc(100vw - 40px));
    padding: 14px 16px; border-radius: 14px; background: #16140f; color: #f6efe2;
    font: 500 13px/1.5 system-ui, sans-serif; box-shadow: 0 16px 40px -10px rgba(0,0,0,.5); }
  .help dt { font-family: ui-monospace, monospace; color: #ffd23f; }
  .help dd { margin: 0 0 6px; color: #d9d0c0; }
`;

let recognition: Recognition | null = null;
let wanted = false;
let lastError: string | null = null;
let pill: HTMLElement | null = null;
let helpEl: HTMLElement | null = null;

function ui(): HTMLElement {
  if (pill) return pill;
  overlayStyle('voice', CSS);
  pill = document.createElement('div');
  pill.className = 'voice';
  pill.setAttribute('role', 'status');
  pill.innerHTML = '<span class="dot" aria-hidden="true"></span><span class="heard">Listening…</span><span class="did"></span>';
  overlay().appendChild(pill);
  return pill;
}

function say(heard: string, did = '', error = false): void {
  const el = ui();
  el.classList.toggle('err', error);
  el.querySelector('.heard')!.textContent = heard;
  el.querySelector('.did')!.textContent = did;
}

// ── Executing commands ────────────────────────────────────────────────────

function scroller(): { scrollBy(o: ScrollToOptions): void; scrollTo(o: ScrollToOptions): void; scrollHeight: number } {
  const r = reader.readerArticle()?.closest<HTMLElement>('.reader');
  return r ?? { scrollBy: (o) => scrollBy(o), scrollTo: (o) => scrollTo(o), scrollHeight: document.documentElement.scrollHeight };
}

const behavior = (): ScrollBehavior => (settings().stopMotion ? 'auto' : 'smooth');

function accessibleText(el: Element): string {
  return (el.getAttribute('aria-label') || (el as HTMLElement).innerText || (el as HTMLInputElement).value || el.getAttribute('title') || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function clickByText(text: string): boolean {
  const wantedText = text.toLowerCase();
  const all = [...document.querySelectorAll('a[href], button, [role="button"], [role="link"], [role="tab"], [role="menuitem"], input[type="submit"], input[type="button"], summary, label')]
    .filter((el) => !isOurs(el) && (el as HTMLElement).offsetParent !== null);
  const score = (el: Element) => {
    const t = accessibleText(el);
    if (!t) return 0;
    if (t === wantedText) return 4;
    if (t.startsWith(wantedText)) return 3;
    if (new RegExp(`\\b${wantedText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(t)) return 2;
    return t.includes(wantedText) ? 1 : 0;
  };
  const inView = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight ? 1 : 0;
  };
  const best = all
    .map((el) => ({ el, s: score(el) * 2 + inView(el) }))
    .filter((x) => x.s >= 2)
    .sort((a, b) => b.s - a.s)[0];
  if (!best) return false;
  (best.el as HTMLElement).focus({ preventScroll: true });
  (best.el as HTMLElement).click();
  return true;
}

function moveHeading(dir: 'next' | 'prev'): boolean {
  const heads = [...document.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6, [role="heading"]')].filter(
    (h) => !isOurs(h) && h.offsetParent !== null && h.innerText.trim(),
  );
  const target =
    dir === 'next'
      ? heads.find((h) => h.getBoundingClientRect().top > 90)
      : heads.filter((h) => h.getBoundingClientRect().top < -10).at(-1);
  if (!target) return false;
  target.scrollIntoView({ block: 'start', behavior: behavior() });
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
  return true;
}

async function changeText(dir: 'bigger' | 'smaller' | 'reset'): Promise<string> {
  const host = hostOf(location.href);
  const { settings: s, scope } = await load(host);
  const [lo, hi] = LIMITS.textScale;
  const next = dir === 'reset' ? 1 : Math.min(hi, Math.max(lo, Math.round((s.textScale + (dir === 'bigger' ? 0.2 : -0.2)) * 10) / 10));
  await save(host, scope, { ...s, textScale: next, enabled: true });
  return `Text ${Math.round(next * 100)}%`;
}

function toggleHelp(on: boolean): void {
  helpEl?.remove();
  helpEl = null;
  if (!on) return;
  helpEl = document.createElement('dl');
  helpEl.className = 'help';
  for (const [phrase, effect] of COMMAND_HELP) {
    const dt = document.createElement('dt');
    dt.textContent = `“${phrase}”`;
    const dd = document.createElement('dd');
    dd.textContent = effect;
    helpEl.append(dt, dd);
  }
  overlay().appendChild(helpEl);
}

/** Run a parsed command. Returns a short past-tense label for feedback. */
export async function run(cmd: Command): Promise<string> {
  if (cmd.kind !== 'help') toggleHelp(false);
  const sc = scroller();
  switch (cmd.kind) {
    case 'scroll':
      sc.scrollBy({ top: (cmd.dir === 'down' ? 1 : -1) * innerHeight * (cmd.big ? 0.85 : 0.4), behavior: behavior() });
      return `Scrolled ${cmd.dir}`;
    case 'edge':
      sc.scrollTo({ top: cmd.where === 'top' ? 0 : sc.scrollHeight, behavior: behavior() });
      return cmd.where === 'top' ? 'Top' : 'Bottom';
    case 'hints':
      hints.toggle(cmd.on);
      return cmd.on ? 'Numbers shown' : 'Numbers hidden';
    case 'pick':
      if (!hints.isShowing()) {
        hints.show();
        return 'Showing numbers first';
      }
      return hints.activate(cmd.n) ? `Clicked ${cmd.n}` : `No number ${cmd.n}`;
    case 'click':
      return clickByText(cmd.text) ? `Clicked “${cmd.text}”` : `Couldn’t find “${cmd.text}”`;
    case 'nav':
      if (cmd.to === 'back') history.back();
      else if (cmd.to === 'forward') history.forward();
      else location.reload();
      return cmd.to === 'reload' ? 'Reloading' : `Going ${cmd.to}`;
    case 'read':
      speech.control(cmd.action);
      return { start: 'Reading', pause: 'Paused', resume: 'Reading', stop: 'Stopped', next: 'Next', prev: 'Previous' }[cmd.action];
    case 'reader':
      reader.toggle(settings(), cmd.open);
      return cmd.open ? 'Reader open' : 'Reader closed';
    case 'text':
      return changeText(cmd.dir);
    case 'heading':
      return moveHeading(cmd.dir) ? `${cmd.dir === 'next' ? 'Next' : 'Previous'} heading` : 'No more headings';
    case 'find': {
      const found = (window as unknown as { find(q: string, cs: boolean, back: boolean, wrap: boolean): boolean }).find(cmd.query, false, false, true);
      return found ? `Found “${cmd.query}”` : `“${cmd.query}” not found`;
    }
    case 'help':
      toggleHelp(!helpEl);
      return 'Commands';
    case 'stop-listening':
      stop();
      return 'Stopped listening';
  }
}

// ── Recognition lifecycle ─────────────────────────────────────────────────

export function start(): { ok: boolean; error?: string } {
  const Ctor = (window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition })
    .SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition;
  if (!Ctor) return { ok: false, error: 'Speech recognition is not available in this browser.' };
  if (recognition) return { ok: true };

  wanted = true;
  lastError = null;
  recognition = new Ctor();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = document.documentElement.lang || navigator.language || 'en-US';

  recognition.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const result = e.results[i]!;
      const transcript = result[0].transcript.trim();
      if (!result.isFinal) {
        say(transcript || 'Listening…');
        continue;
      }
      const cmd = parseCommand(transcript);
      live.set({ voice: { listening: true, heard: transcript, error: null } });
      if (!cmd) {
        say(transcript, 'Say “help” for commands');
        continue;
      }
      void run(cmd).then((did) => say(transcript, did));
    }
  };
  recognition.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    const message =
      e.error === 'not-allowed' || e.error === 'service-not-allowed'
        ? 'Microphone blocked for this site'
        : e.error === 'network'
          ? 'Speech service unreachable'
          : `Voice error: ${e.error}`;
    lastError = message;
    say(message, '', true);
    live.set({ voice: { listening: false, heard: '', error: message } });
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') wanted = false;
  };
  recognition.onend = () => {
    // Chrome ends continuous recognition after silence; keep it alive.
    if (wanted && recognition) {
      try {
        recognition.start();
        return;
      } catch {
        /* fall through to cleanup */
      }
    }
    cleanup();
  };

  try {
    recognition.start();
  } catch (err) {
    cleanup();
    return { ok: false, error: String(err) };
  }
  say('Listening… say “help” for commands');
  live.set({ voice: { listening: true, heard: '', error: null } });
  return { ok: true };
}

function cleanup(): void {
  recognition = null;
  pill?.remove();
  pill = null;
  toggleHelp(false);
  live.set({ voice: { listening: false, heard: '', error: lastError } });
  wanted = false;
}

export function stop(): void {
  wanted = false;
  lastError = null;
  const r = recognition;
  if (r) {
    r.onend = null;
    try {
      r.abort();
    } catch {
      /* ignore */
    }
  }
  cleanup();
}
