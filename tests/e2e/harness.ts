import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';

/**
 * Launches Chromium with the built extension loaded, serves the fixtures
 * over http (content scripts don't run on about:blank), and opens the side
 * panel page as a normal tab pinned to the page under test.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const DIST = join(ROOT, 'dist');
const FIXTURES = join(ROOT, 'tests/fixtures');
const TYPES: Record<string, string> = { '.html': 'text/html', '.svg': 'image/svg+xml', '.gif': 'image/gif', '.png': 'image/png' };

export function serveFixtures(): Promise<{ server: Server; url: string }> {
  const server = createServer(async (req, res) => {
    const path = join(FIXTURES, decodeURIComponent(new URL(req.url!, 'http://x').pathname));
    if (!path.startsWith(FIXTURES)) return res.writeHead(403).end();
    try {
      const body = await readFile(path);
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => {
    const port = (server.address() as { port: number }).port;
    ok({ server, url: `http://127.0.0.1:${port}` });
  }));
}

export async function launch(opts: { width?: number; height?: number; dark?: boolean } = {}): Promise<{ context: BrowserContext; extensionId: string }> {
  const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'accesify-')), {
    channel: 'chromium',
    headless: true,
    viewport: { width: opts.width ?? 1280, height: opts.height ?? 860 },
    colorScheme: opts.dark ? 'dark' : 'light',
    args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
  });
  let [worker] = context.serviceWorkers();
  worker ??= await context.waitForEvent('serviceworker');
  const extensionId = new URL(worker.url()).host;
  return { context, extensionId };
}

export async function tabIdOf(context: BrowserContext, extensionId: string, url: string): Promise<number> {
  const probe = await context.newPage();
  await probe.goto(`chrome-extension://${extensionId}/panel/index.html`);
  const id = await probe.evaluate(async (u) => (await chrome.tabs.query({ url: u }))[0]?.id ?? -1, url);
  await probe.close();
  return id;
}

export async function openPanel(context: BrowserContext, extensionId: string, tabId: number, size = { width: 400, height: 900 }): Promise<Page> {
  const panel = await context.newPage();
  await panel.setViewportSize(size);
  await panel.goto(`chrome-extension://${extensionId}/panel/index.html?tab=${tabId}`);
  await panel.locator('.profiles').waitFor();
  return panel;
}
