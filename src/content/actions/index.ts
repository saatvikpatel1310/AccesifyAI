import type { Feature } from '../engine';
import { live } from '../engine';
import { register } from '../router';
import { locate, runAudit } from '../audit';
import { extract } from './article';
import { findImages, setAlt } from './images';
import * as hints from './hints';
import * as reader from './reader';
import * as speech from './speech';
import * as voice from './voice';

/**
 * Wires one-shot actions into the message router. Imported for its side
 * effects by the content entry point.
 */

reader.bindSpeech(() => speech.toggle());

register(
  {
    reader: async (req, engine) => ({ open: reader.toggle(engine.settings, req.open) }),
    speak: async (req) => ({ ok: speech.control(req.action) }),
    article: async () => {
      const { title, byline, text, lang, words } = extract();
      return { title, byline, text, lang, words };
    },
    selection: async () => ({ text: getSelection()?.toString().trim() ?? '' }),
    hints: async (req) => ({ on: hints.toggle(req.on) }),
    audit: async () => runAudit(),
    locate: async (req) => ({ found: locate(req.id) }),
    images: async () => findImages(),
    'set-alt': async (req) => ({ ok: setAlt(req.id, req.alt) }),
    voice: async (req) => (req.on ? voice.start() : (voice.stop(), { ok: true })),
  },
  () => {
    speech.destroy();
    reader.close();
    hints.hide();
    voice.stop();
    live.set({ readerOpen: false, speaking: 'idle', hints: false });
  },
);

/** Keeps an open reader view in step with typography changes. */
export const readerSync: Feature = {
  name: 'reader-sync',
  keys: ['font', 'letterSpacing', 'wordSpacing', 'lineHeight'],
  apply: (s) => {
    if (reader.isOpen()) reader.refresh(s);
  },
};
