/**
 * Minimal typings for Chrome's built-in AI APIs (Gemini Nano, on device).
 * https://developer.chrome.com/docs/ai/built-in-apis
 * Only the surface Accesify uses is declared.
 */

type AIAvailability = 'unavailable' | 'downloadable' | 'downloading' | 'available';

interface AIDownloadProgressEvent extends Event {
  loaded: number;
}

interface AICreateMonitor extends EventTarget {
  addEventListener(type: 'downloadprogress', listener: (e: AIDownloadProgressEvent) => void): void;
}

interface AICreateOptions {
  signal?: AbortSignal;
  monitor?: (m: AICreateMonitor) => void;
}

interface SummarizerOptions extends AICreateOptions {
  type?: 'key-points' | 'tldr' | 'teaser' | 'headline';
  format?: 'markdown' | 'plain-text';
  length?: 'short' | 'medium' | 'long';
  sharedContext?: string;
  expectedInputLanguages?: string[];
  outputLanguage?: string;
}

interface SummarizerInstance {
  summarize(input: string, options?: { context?: string; signal?: AbortSignal }): Promise<string>;
  summarizeStreaming(input: string, options?: { context?: string; signal?: AbortSignal }): ReadableStream<string>;
  readonly inputQuota?: number;
  measureInputUsage?(input: string): Promise<number>;
  destroy(): void;
}

declare const Summarizer:
  | {
      availability(options?: Omit<SummarizerOptions, keyof AICreateOptions>): Promise<AIAvailability>;
      create(options?: SummarizerOptions): Promise<SummarizerInstance>;
    }
  | undefined;

type LMContentPart = { type: 'text'; value: string } | { type: 'image'; value: Blob | ImageBitmap | HTMLImageElement | HTMLCanvasElement };

interface LMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | LMContentPart[];
}

interface LMExpected {
  type: 'text' | 'image' | 'audio';
  languages?: string[];
}

interface LanguageModelOptions extends AICreateOptions {
  initialPrompts?: LMMessage[];
  expectedInputs?: LMExpected[];
  expectedOutputs?: LMExpected[];
  temperature?: number;
  topK?: number;
}

interface LanguageModelSession {
  prompt(input: string | LMMessage[], options?: { signal?: AbortSignal }): Promise<string>;
  promptStreaming(input: string | LMMessage[], options?: { signal?: AbortSignal }): ReadableStream<string>;
  readonly inputQuota?: number;
  readonly inputUsage?: number;
  destroy(): void;
}

declare const LanguageModel:
  | {
      availability(options?: Omit<LanguageModelOptions, keyof AICreateOptions | 'initialPrompts'>): Promise<AIAvailability>;
      create(options?: LanguageModelOptions): Promise<LanguageModelSession>;
    }
  | undefined;
