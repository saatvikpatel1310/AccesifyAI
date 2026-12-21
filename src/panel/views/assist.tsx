import { useEffect, useRef, useState } from 'preact/hooks';
import * as ai from '../../ai';
import { extractiveSummary, gradeLabel, gradeLevel } from '../../ai/fallback';
import type { PageImage } from '../../shared/messages';
import { Segmented, Spinner } from '../components/controls';
import { IconCopy, IconSpeak, IconStop } from '../components/icons';
import { Markdown } from '../components/markdown';
import { send, type TabInfo } from '../lib/chrome';

export interface Intent {
  kind: 'explain' | 'simplify';
  text: string;
}

interface Output {
  label: string;
  text: string;
  done: boolean;
  note?: string;
  grade?: { before: number; after: number | null };
}

const STATUS_TEXT: Record<ai.Availability, string> = {
  available: 'On-device model ready',
  downloadable: 'Model downloads on first use',
  downloading: 'Model downloading…',
  unavailable: 'Not available on this device',
  unsupported: 'Needs Chrome’s built-in AI',
};

function speak(text: string) {
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/[*#_`]/g, ''));
  speechSynthesis.speak(u);
}

export function AssistView({ tab, toast, intent, clearIntent }: { tab: TabInfo; toast: (m: string) => void; intent: Intent | null; clearIntent: () => void }) {
  const [status, setStatus] = useState<ai.AIStatus | null>(null);
  const [output, setOutput] = useState<Output | null>(null);
  const [busy, setBusy] = useState(false);
  const [download, setDownload] = useState<number | null>(null);
  const [level, setLevel] = useState<ai.SimplifyLevel>('plain');
  const [question, setQuestion] = useState('');
  const [images, setImages] = useState<(PageImage & { alt: string; state: 'idle' | 'working' | 'applied' })[] | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    void ai.status().then(setStatus);
  }, []);

  // Navigation invalidates everything that was about the old page.
  useEffect(() => {
    abort.current?.abort();
    setOutput(null);
    setImages(null);
  }, [tab.id, tab.url]);

  useEffect(() => () => abort.current?.abort(), []);

  const prompting = status ? ai.usable(status.prompt) : false;
  const summarizing = status ? ai.usable(status.summarizer) : false;
  const seeing = status ? ai.usable(status.vision) : false;

  /** Run one model task with streaming into the output card. */
  async function run(label: string, task: (opts: ai.RunOptions) => Promise<string>, extra?: Partial<Output>) {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setBusy(true);
    setDownload(null);
    setOutput({ label, text: '', done: false, ...extra });
    try {
      const text = await task({
        signal: ctl.signal,
        onText: (t) => setOutput((o) => (o ? { ...o, text: t } : o)),
        onDownload: (f) => setDownload(f < 1 ? f : null),
      });
      if (ctl.signal.aborted) return;
      setOutput((o) => {
        if (!o) return o;
        const grade = o.grade ? { ...o.grade, after: gradeLevel(text) } : undefined;
        return { ...o, text, done: true, ...(grade ? { grade } : {}) };
      });
      void ai.status().then(setStatus);
    } catch (e) {
      if (ctl.signal.aborted) return;
      setOutput(null);
      toast(`Couldn’t finish: ${(e as Error).message}`);
    } finally {
      if (abort.current === ctl) {
        setBusy(false);
        setDownload(null);
      }
    }
  }

  const article = () => send(tab.id, { type: 'article' });
  const selection = async () => (await send(tab.id, { type: 'selection' })).text;

  async function summarize(kind: ai.SummaryKind) {
    const page = await article().catch(() => null);
    if (!page?.text) return toast('Couldn’t find readable text on this page.');
    if (!summarizing) {
      const points = extractiveSummary(page.text, kind === 'tldr' ? 2 : 5);
      setOutput({
        label: kind === 'tldr' ? 'In short' : 'Key points',
        text: points.map((p) => (kind === 'tldr' ? p : `- ${p}`)).join(kind === 'tldr' ? ' ' : '\n'),
        done: true,
        note: 'Picked from the page’s own sentences. Turn on Chrome’s built-in AI for written summaries.',
      });
      return;
    }
    await run(kind === 'tldr' ? 'In short' : 'Key points', (o) => ai.summarize(page.text, kind, page.title, o));
  }

  async function simplify() {
    let text = await selection().catch(() => '');
    let from = 'your selection';
    if (!text) {
      const page = await article().catch(() => null);
      text = page?.text.split(/\n{2,}/).filter((p) => p.trim().length > 80).slice(0, 4).join('\n\n') ?? '';
      from = 'the opening of the page';
    }
    if (!text) return toast('Select some text on the page first.');
    const before = gradeLevel(text);
    await run(`Plain language · ${from}`, (o) => ai.simplify(text, level, o), before !== null ? { grade: { before, after: null } } : {});
  }

  async function explain(given?: string) {
    const text = given ?? (await selection().catch(() => ''));
    if (!text) return toast('Select a word or passage on the page first.');
    await run(`Explained · “${text.length > 40 ? text.slice(0, 39) + '…' : text}”`, (o) => ai.explain(text, tab.title, o));
  }

  async function askPage(e: Event) {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;
    const page = await article().catch(() => null);
    if (!page?.text) return toast('Couldn’t find readable text on this page.');
    await run(`Answer · ${q}`, (o) => ai.askPage(q, page, o));
  }

  // Context-menu "Explain in plain language" lands here.
  useEffect(() => {
    if (!intent || !status) return;
    clearIntent();
    if (prompting) void explain(intent.text);
    else toast('Explaining needs Chrome’s built-in AI on this device.');
  }, [intent, status]);

  async function findImages() {
    try {
      const list = await send(tab.id, { type: 'images' });
      setImages(list.map((img) => ({ ...img, alt: img.guess, state: 'idle' })));
    } catch (e) {
      toast((e as Error).message);
    }
  }

  async function describe(id: string) {
    const img = images?.find((i) => i.id === id);
    if (!img) return;
    setImages((list) => list!.map((i) => (i.id === id ? { ...i, state: 'working' } : i)));
    try {
      const alt = await ai.describeImage(img.src, img.context);
      setImages((list) => list!.map((i) => (i.id === id ? { ...i, alt, state: 'idle' } : i)));
    } catch (e) {
      setImages((list) => list!.map((i) => (i.id === id ? { ...i, state: 'idle' } : i)));
      toast(`Couldn’t describe that image: ${(e as Error).message}`);
    }
  }

  async function apply(id: string, alt: string) {
    const r = await send(tab.id, { type: 'set-alt', id, alt }).catch(() => ({ ok: false }));
    if (!r.ok) return toast('That image is no longer on the page.');
    setImages((list) => list!.map((i) => (i.id === id ? { ...i, alt, state: 'applied' } : i)));
  }

  const dotClass = (a: ai.Availability | undefined) => (a === 'available' ? 'on' : a === 'downloadable' || a === 'downloading' ? 'dl' : '');

  return (
    <>
      <div class="note" style={{ marginBottom: '16px' }}>
        <span>
          <strong>Private by design.</strong> Everything here runs on your device with Chrome’s built-in model. Page text never leaves your computer.
          <span class="ai-status" style={{ marginTop: '8px' }}>
            <span class={`dot ${dotClass(status?.prompt)}`} aria-hidden="true" />
            {status ? STATUS_TEXT[status.prompt] : 'Checking model…'}
          </span>
        </span>
      </div>

      {download !== null && (
        <div class="group" role="status">
          <p class="row-hint">Downloading the on-device model ({Math.round(download * 100)}%). This happens once.</p>
          <div class="meter">
            <i style={{ width: `${Math.round(download * 100)}%` }} />
          </div>
        </div>
      )}

      {output && (
        <section class="group" aria-live="polite" aria-busy={!output.done}>
          <div class="card">
            <div class="output-head">
              <h2 class="section-title">{output.label}</h2>
              {output.done ? (
                <>
                  <button type="button" class="btn small quiet" onClick={() => speak(output.text)} aria-label="Read this aloud">
                    <IconSpeak />
                  </button>
                  <button
                    type="button"
                    class="btn small quiet"
                    aria-label="Copy"
                    onClick={() => navigator.clipboard.writeText(output.text).then(() => toast('Copied'))}
                  >
                    <IconCopy />
                  </button>
                </>
              ) : (
                <button type="button" class="btn small quiet" onClick={() => abort.current?.abort()} aria-label="Stop">
                  <IconStop />
                </button>
              )}
            </div>
            <div class={`output${output.done ? '' : ' caret'}`}>{output.text ? <Markdown text={output.text} /> : <Spinner label="Thinking" />}</div>
            {output.grade && (
              <div class="grade">
                Reading level <b>grade {output.grade.before}</b> ({gradeLabel(output.grade.before)})
                {output.grade.after !== null && (
                  <>
                    <span class="arrow">→</span>
                    <b>grade {output.grade.after}</b> ({gradeLabel(output.grade.after)})
                  </>
                )}
              </div>
            )}
            {output.note && <p class="row-hint" style={{ padding: '0 16px 12px' }}>{output.note}</p>}
          </div>
        </section>
      )}

      <section class="group" aria-labelledby="understand-title">
        <h2 class="section-title" id="understand-title">
          Understand this page
        </h2>
        <div class="actions">
          <button type="button" class="action" disabled={busy} onClick={() => summarize('key-points')}>
            <b>Key points</b>
            <span>The page in five bullets</span>
          </button>
          <button type="button" class="action" disabled={busy} onClick={() => summarize('tldr')}>
            <b>In short</b>
            <span>Two sentences, no jargon</span>
          </button>
          <button type="button" class="action" disabled={busy || !prompting} onClick={() => explain()}>
            <b>Explain selection</b>
            <span>Select words on the page, then tap</span>
          </button>
        </div>
      </section>

      <section class="group" aria-labelledby="simplify-title">
        <h2 class="section-title" id="simplify-title">
          Plain language
        </h2>
        <div class="card">
          <Segmented
            label="Rewrite as"
            hint="Uses your selection, or the start of the page"
            value={level}
            options={[
              { value: 'plain', label: 'Plain' },
              { value: 'simple', label: 'Very simple' },
              { value: 'steps', label: 'Steps' },
            ]}
            onChange={setLevel}
          />
          <div class="row stack">
            <button type="button" class="btn primary block" disabled={busy || !prompting} onClick={simplify}>
              Rewrite
            </button>
          </div>
        </div>
      </section>

      <section class="group" aria-labelledby="ask-title">
        <h2 class="section-title" id="ask-title">
          Ask this page
        </h2>
        <form class="card row" onSubmit={askPage} style={{ gridTemplateColumns: '1fr auto' }}>
          <label class="sr-only" for="ask">
            Question about this page
          </label>
          <input
            id="ask"
            class="input"
            placeholder="e.g. What’s the deadline?"
            value={question}
            onInput={(e) => setQuestion((e.target as HTMLInputElement).value)}
            disabled={!prompting}
          />
          <button type="submit" class="btn primary" disabled={busy || !prompting || !question.trim()}>
            Ask
          </button>
        </form>
      </section>

      <section class="group" aria-labelledby="img-title">
        <h2 class="section-title" id="img-title">
          Describe images
        </h2>
        {!images ? (
          <button type="button" class="btn block" onClick={findImages}>
            Find images without alt text
          </button>
        ) : images.length === 0 ? (
          <p class="note">
            <span>Every meaningful image on this page already has a description.</span>
          </p>
        ) : (
          <ul class="card images">
            {images.map((img) => (
              <li class="image" key={img.id}>
                <img src={img.src} alt="" width={64} height={64} loading="lazy" referrerpolicy="no-referrer" />
                <div>
                  <label class="sr-only" for={`alt-${img.id}`}>
                    Description for image {img.id}
                  </label>
                  <textarea
                    id={`alt-${img.id}`}
                    class="input"
                    value={img.alt}
                    placeholder={seeing ? 'Describe it, or type your own' : 'Type a description'}
                    onInput={(e) => {
                      const alt = (e.target as HTMLTextAreaElement).value;
                      setImages((list) => list!.map((i) => (i.id === img.id ? { ...i, alt, state: i.state === 'applied' ? 'idle' : i.state } : i)));
                    }}
                  />
                  <div class="image-actions">
                    {seeing && (
                      <button type="button" class="btn small" disabled={img.state === 'working'} onClick={() => describe(img.id)}>
                        {img.state === 'working' ? <Spinner label="Describing" /> : null} Describe
                      </button>
                    )}
                    <button type="button" class="btn small primary" disabled={!img.alt.trim() || img.state === 'applied'} onClick={() => apply(img.id, img.alt)}>
                      {img.state === 'applied' ? 'Applied ✓' : 'Apply'}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {status && !prompting && (
        <p class="note warn">
          <span>
            <strong>Turn on built-in AI</strong> to rewrite, explain and answer. It needs Chrome 138+ on a supported computer. Summaries above still work without
            it, picking the page’s most important sentences.
          </span>
        </p>
      )}
    </>
  );
}
