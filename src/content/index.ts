/**
 * Content script entry. Runs at document_start on every page so adjustments
 * are in place before first paint (no flash of the unadjusted page).
 *
 *   storage ──► Engine.render(settings) ──► features restyle the page
 *   panel   ──► router (one-shot actions) ──► reader, speech, audit, …
 */
import { hostOf, load, watch } from '../shared/storage';
import { purge } from './dom';
import { Engine } from './engine';
import { route, destroyActions } from './router';
import { features } from './features';
import { readerSync } from './actions';
import { bindEngine } from './context';

const TAKEOVER = 'accesify:takeover';

function main(): void {
  // After an extension update the old copy of this script is still running
  // but can no longer reach the extension. Ask it to clean up, then start fresh.
  document.dispatchEvent(new CustomEvent(TAKEOVER));
  purge();

  const engine = new Engine([...features, readerSync]);
  bindEngine(engine);
  const host = hostOf(location.href);

  void load(host).then((r) => engine.render(r.settings));
  const unwatch = watch(host, (r) => engine.render(r.settings));

  const onMessage = (msg: unknown, _sender: chrome.runtime.MessageSender, reply: (r: unknown) => void) => {
    const handled = route(msg, engine);
    if (!handled) return false;
    handled.then(reply, (err: unknown) => reply({ error: String(err) }));
    return true; // keep the channel open for the async reply
  };
  chrome.runtime.onMessage.addListener(onMessage);

  document.addEventListener(
    TAKEOVER,
    () => {
      unwatch();
      try {
        chrome.runtime.onMessage.removeListener(onMessage);
      } catch {
        /* context already invalidated */
      }
      destroyActions();
      engine.destroy();
      bindEngine(null);
    },
    { once: true },
  );
}

main();
