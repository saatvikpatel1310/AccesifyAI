/**
 * The typed protocol between the side panel, the service worker and the
 * content script. Settings never travel through messages (they flow through
 * storage); messages are only for one-shot actions and live status.
 */
import type { AuditReport } from '../content/audit/types';

export type SpeechAction = 'toggle' | 'start' | 'pause' | 'resume' | 'stop' | 'next' | 'prev';

export interface PageArticle {
  title: string;
  byline: string | null;
  text: string;
  lang: string;
  words: number;
}

export interface PageImage {
  id: string;
  src: string;
  width: number;
  height: number;
  /** Nearby text (caption, heading, link text) that helps describe the image. */
  context: string;
  /** Heuristic description used when no on-device model is available. */
  guess: string;
}

export interface LiveState {
  readerOpen: boolean;
  speaking: 'idle' | 'playing' | 'paused';
  hints: boolean;
  voice: { listening: boolean; heard: string; error: string | null };
}

/** Panel / worker → content script. The `R` field documents the reply type. */
export type Request =
  | { type: 'hello'; R: { ok: true; state: LiveState } }
  | { type: 'reader'; open?: boolean; R: { open: boolean } }
  | { type: 'speak'; action: SpeechAction; R: { ok: boolean } }
  | { type: 'hints'; on?: boolean; R: { on: boolean } }
  | { type: 'voice'; on: boolean; R: { ok: boolean; error?: string } }
  | { type: 'audit'; R: AuditReport }
  | { type: 'locate'; id: string; R: { found: boolean } }
  | { type: 'article'; R: PageArticle }
  | { type: 'selection'; R: { text: string } }
  | { type: 'images'; R: PageImage[] }
  | { type: 'set-alt'; id: string; alt: string; R: { ok: boolean } };

export type RequestType = Request['type'];
export type RequestOf<T extends RequestType> = Omit<Extract<Request, { type: T }>, 'R'>;
export type ReplyOf<T extends RequestType> = Extract<Request, { type: T }>['R'];

/** Content script → everyone (the panel filters on sender tab). */
export type Broadcast = { type: 'live'; state: LiveState };

export function isBroadcast(msg: unknown): msg is Broadcast {
  return !!msg && typeof msg === 'object' && (msg as { type?: unknown }).type === 'live';
}

/** Send a typed request to a tab's content script. */
export function ask<T extends RequestType>(tabId: number, req: { type: T } & RequestOf<T>): Promise<ReplyOf<T>> {
  return chrome.tabs.sendMessage(tabId, req) as Promise<ReplyOf<T>>;
}
