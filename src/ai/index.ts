/**
 * On-device AI, via Chrome's built-in Gemini Nano (Summarizer + Prompt API).
 * Nothing is sent to a server: no API key, no account, no network once the
 * model is downloaded. Every entry point feature-detects and reports what is
 * available so the UI can fall back gracefully.
 */

export type Availability = AIAvailability | 'unsupported';

export interface AIStatus {
  summarizer: Availability;
  prompt: Availability;
  vision: Availability;
}

export interface RunOptions {
  signal?: AbortSignal;
  /** Called with the full text so far, every time it grows. */
  onText?: (text: string) => void;
  /** Model download progress, 0–1. */
  onDownload?: (fraction: number) => void;
}

const has = {
  summarizer: () => typeof Summarizer !== 'undefined' && !!Summarizer,
  prompt: () => typeof LanguageModel !== 'undefined' && !!LanguageModel,
};

const TEXT_OUT: LMExpected[] = [{ type: 'text', languages: ['en'] }];

async function safeAvailability(fn: () => Promise<AIAvailability>): Promise<Availability> {
  try {
    return await fn();
  } catch {
    return 'unavailable';
  }
}

export async function status(): Promise<AIStatus> {
  const unsupported: Availability = 'unsupported';
  const [summarizer, prompt, vision] = await Promise.all([
    has.summarizer() ? safeAvailability(() => Summarizer!.availability({ type: 'key-points', format: 'markdown' })) : unsupported,
    has.prompt() ? safeAvailability(() => LanguageModel!.availability({ expectedOutputs: TEXT_OUT })) : unsupported,
    has.prompt()
      ? safeAvailability(() => LanguageModel!.availability({ expectedInputs: [{ type: 'image' }], expectedOutputs: TEXT_OUT }))
      : unsupported,
  ]);
  return { summarizer, prompt, vision };
}

export const usable = (a: Availability) => a === 'available' || a === 'downloadable' || a === 'downloading';

function monitor(opts: RunOptions) {
  return (m: AICreateMonitor) => m.addEventListener('downloadprogress', (e) => opts.onDownload?.(e.loaded));
}

/**
 * Drain a model stream. Chrome changed streams from cumulative snapshots to
 * deltas in 2025; handle both so the extension works across versions.
 */
async function drain(stream: ReadableStream<string>, opts: RunOptions): Promise<string> {
  let text = '';
  const reader = stream.getReader();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      text = value.startsWith(text) && text.length > 0 ? value : text + value;
      opts.onText?.(text);
    }
  } finally {
    reader.releaseLock();
  }
  return text.trim();
}

/** Trim input to what the model accepts, keeping the start (the most important part of most pages). */
async function fit(text: string, measure: ((s: string) => Promise<number>) | undefined, quota: number | undefined, fallbackChars: number): Promise<string> {
  let t = text.length > fallbackChars * 2 ? text.slice(0, fallbackChars * 2) : text;
  if (!measure || !quota) return t.slice(0, fallbackChars);
  for (let i = 0; i < 6; i++) {
    try {
      if ((await measure(t)) <= quota * 0.9) return t;
    } catch {
      break;
    }
    t = t.slice(0, Math.floor(t.length * 0.7));
  }
  return t.slice(0, fallbackChars);
}

// ── Summaries ─────────────────────────────────────────────────────────────

export type SummaryKind = 'key-points' | 'tldr';

export async function summarize(text: string, kind: SummaryKind, context: string, opts: RunOptions = {}): Promise<string> {
  if (!has.summarizer()) throw new Error('unsupported');
  const s = await Summarizer!.create({
    type: kind,
    format: kind === 'key-points' ? 'markdown' : 'plain-text',
    length: 'medium',
    sharedContext: 'A web page the user is reading. Write in plain language that is easy to follow.',
    outputLanguage: 'en',
    monitor: monitor(opts),
    ...(opts.signal ? { signal: opts.signal } : {}),
  });
  try {
    const input = await fit(text, s.measureInputUsage?.bind(s), s.inputQuota, 12_000);
    return await drain(s.summarizeStreaming(input, { context, ...(opts.signal ? { signal: opts.signal } : {}) }), opts);
  } finally {
    s.destroy();
  }
}

// ── Prompt API helpers ────────────────────────────────────────────────────

async function session(system: string, opts: RunOptions, vision = false): Promise<LanguageModelSession> {
  if (!has.prompt()) throw new Error('unsupported');
  return LanguageModel!.create({
    initialPrompts: [{ role: 'system', content: system }],
    expectedInputs: vision ? [{ type: 'text' }, { type: 'image' }] : [{ type: 'text' }],
    expectedOutputs: TEXT_OUT,
    monitor: monitor(opts),
    ...(opts.signal ? { signal: opts.signal } : {}),
  });
}

async function promptOnce(system: string, user: string, opts: RunOptions): Promise<string> {
  const s = await session(system, opts);
  try {
    return await drain(s.promptStreaming(user, opts.signal ? { signal: opts.signal } : undefined), opts);
  } finally {
    s.destroy();
  }
}

// ── Plain language ────────────────────────────────────────────────────────

export type SimplifyLevel = 'plain' | 'simple' | 'steps';

const SIMPLIFY_SYSTEM = `You rewrite text in plain language for people with reading, cognitive or learning disabilities, and for people reading in a second language.
Rules:
- Keep every fact, number, name and warning. Never add facts.
- Short sentences. Common words. Active voice.
- If a technical term is unavoidable, explain it in brackets the first time.
- Output only the rewritten text. No preamble, no notes.`;

const LEVEL_INSTRUCTION: Record<SimplifyLevel, string> = {
  plain: 'Rewrite this in plain English, around a grade 8 reading level. Keep paragraphs.',
  simple: 'Rewrite this very simply, around a grade 5 reading level. Use sentences of 12 words or fewer.',
  steps: 'Turn this into a short list. If it describes a process, use numbered steps; otherwise use bullet points with one idea each. Use Markdown list syntax.',
};

export function simplify(text: string, level: SimplifyLevel, opts: RunOptions = {}): Promise<string> {
  return promptOnce(SIMPLIFY_SYSTEM, `${LEVEL_INSTRUCTION[level]}\n\nText:\n"""\n${text.slice(0, 6000)}\n"""`, opts);
}

export function explain(text: string, pageTitle: string, opts: RunOptions = {}): Promise<string> {
  return promptOnce(
    'You explain things clearly and kindly in plain language. Be brief: two to four short sentences. If the text contains a specialist term, define it. Output only the explanation.',
    `The user selected this on a page titled "${pageTitle}" and asked what it means:\n"""\n${text.slice(0, 3000)}\n"""`,
    opts,
  );
}

// ── Ask the page ──────────────────────────────────────────────────────────

export async function askPage(question: string, page: { title: string; text: string }, opts: RunOptions = {}): Promise<string> {
  const s = await session(
    `You answer questions about one web page, titled "${page.title}". Use only the page text below. If the answer isn't in it, say "I couldn't find that on this page." Answer in one to three short, plain sentences.`,
    opts,
  );
  try {
    const budget = s.inputQuota ? Math.max(2000, Math.floor((s.inputQuota - (s.inputUsage ?? 0)) * 2.8)) : 9000;
    const context = page.text.slice(0, Math.min(budget, 14_000));
    return await drain(
      s.promptStreaming(`Page text:\n"""\n${context}\n"""\n\nQuestion: ${question}`, opts.signal ? { signal: opts.signal } : undefined),
      opts,
    );
  } finally {
    s.destroy();
  }
}

// ── Image descriptions ────────────────────────────────────────────────────

/** Decode any image the panel can fetch (including SVG) into something the model accepts. */
export async function loadImage(src: string): Promise<ImageBitmap | HTMLCanvasElement> {
  const res = await fetch(src, { credentials: 'omit' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  try {
    return await createImageBitmap(blob);
  } catch {
    // SVG and some formats can't go through createImageBitmap; rasterise.
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 512;
      canvas.height = img.naturalHeight || 512;
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

export async function describeImage(src: string, context: string, opts: RunOptions = {}): Promise<string> {
  const image = await loadImage(src);
  const s = await session(
    'You write alt text for images on web pages, for people using screen readers. One sentence, under 125 characters. Describe what matters for understanding the page. Never begin with "Image of" or "Picture of". If text appears in the image, include it. Output only the alt text.',
    opts,
    true,
  );
  try {
    const prompt: LMMessage[] = [
      {
        role: 'user',
        content: [
          { type: 'text', value: context ? `Context from the page: ${context}` : 'No surrounding context.' },
          { type: 'image', value: image },
        ],
      },
    ];
    const out = await drain(s.promptStreaming(prompt, opts.signal ? { signal: opts.signal } : undefined), opts);
    return out.replace(/^["“]|["”]$/g, '').replace(/^(alt( text)?:\s*)/i, '').trim();
  } finally {
    s.destroy();
  }
}
