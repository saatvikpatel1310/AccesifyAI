import type { Feature } from '../engine';
import { live } from '../engine';
import { register } from '../router';
import { extract } from './article';
import * as reader from './reader';
import * as speech from './speech';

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
  },
  () => {
    speech.destroy();
    reader.close();
    live.set({ readerOpen: false, speaking: 'idle' });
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
