/**
 * Service worker. Deliberately thin: it wires browser chrome (toolbar button,
 * keyboard shortcuts, context menu) to the content script and side panel.
 * It holds no state, because MV3 workers are killed whenever they idle.
 */
import { ask } from '../shared/messages';

const MENU = {
  readSelection: 'accesify:read-selection',
  reader: 'accesify:reader',
  explain: 'accesify:explain',
} as const;

/** Handed to the side panel through session storage when it opens. */
export interface PendingIntent {
  kind: 'explain' | 'simplify';
  text: string;
  at: number;
}

function setup() {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU.readSelection, title: 'Read aloud', contexts: ['selection'] });
    chrome.contextMenus.create({ id: MENU.explain, title: 'Explain in plain language', contexts: ['selection'] });
    chrome.contextMenus.create({ id: MENU.reader, title: 'Open in reader view', contexts: ['page'] });
  });
}

/** Content scripts only run on page load; reach tabs that were already open. */
async function injectIntoOpenTabs() {
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
  await Promise.allSettled(
    tabs.map((tab) =>
      tab.id === undefined || tab.discarded
        ? Promise.resolve()
        : chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] }),
    ),
  );
}

chrome.runtime.onInstalled.addListener(({ reason }) => {
  setup();
  if (reason === 'install' || reason === 'update') void injectIntoOpenTabs();
});

chrome.runtime.onStartup.addListener(setup);

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === 'open-panel') {
    // Must stay synchronous with the gesture: no awaits before open().
    if (tab?.windowId !== undefined) void chrome.sidePanel.open({ windowId: tab.windowId });
    return;
  }
  const tabId = tab?.id ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id;
  if (tabId === undefined) return;
  try {
    if (command === 'toggle-reader') await ask(tabId, { type: 'reader' });
    if (command === 'read-aloud') await ask(tabId, { type: 'speak', action: 'toggle' });
    if (command === 'click-hints') await ask(tabId, { type: 'hints' });
  } catch {
    // No content script on this page (chrome://, the Web Store, PDFs): nothing to do.
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (tab?.id === undefined) return;
  const tabId = tab.id;

  if (info.menuItemId === MENU.explain && info.selectionText) {
    // Open first, while we still hold the user gesture, then leave a note.
    void chrome.sidePanel.open({ tabId });
    const intent: PendingIntent = { kind: 'explain', text: info.selectionText, at: Date.now() };
    void chrome.storage.session.set({ intent });
    return;
  }
  if (info.menuItemId === MENU.readSelection) void ask(tabId, { type: 'speak', action: 'start' }).catch(() => {});
  if (info.menuItemId === MENU.reader) void ask(tabId, { type: 'reader', open: true }).catch(() => {});
});
