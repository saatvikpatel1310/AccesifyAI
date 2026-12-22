import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import type { Server } from 'node:http';
import { launch, openPanel, serveFixtures, tabIdOf } from './harness';

/**
 * End-to-end: the real extension in real Chromium, driven through its own
 * side panel, asserting on what actually happens to the page.
 */

let server: Server;
let base: string;
let context: BrowserContext;
let extensionId: string;
let page: Page;
let panel: Page;

const ARTICLE = () => `${base}/article.html`;

test.beforeAll(async () => {
  ({ server, url: base } = await serveFixtures());
  ({ context, extensionId } = await launch());
});

test.afterAll(async () => {
  await context?.close();
  server?.close();
});

test.beforeEach(async () => {
  page = await context.newPage();
  await page.goto(ARTICLE());
  const tabId = await tabIdOf(context, extensionId, ARTICLE());
  panel = await openPanel(context, extensionId, tabId);
});

test.afterEach(async () => {
  // Reset everything through the extension's own storage.
  await panel.evaluate(() => {
    localStorage.clear();
    return chrome.storage.local.clear();
  });
  await panel.close();
  await page.close();
});

const css = (p: Page, selector: string, prop: string) =>
  p.locator(selector).first().evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop), prop);

test('panel renders the masthead, Rx strip, profiles and tabs', async () => {
  await expect(panel.getByRole('heading', { name: /Accesify/ })).toBeVisible();
  await expect(panel.locator('.site-host')).toHaveText('127.0.0.1');
  await expect(panel.locator('.rx')).toContainText('None yet');
  await expect(panel.locator('.profile')).toHaveCount(6);
  await expect(panel.getByRole('tab')).toHaveCount(5);
});

test('text size scales text but not layout', async () => {
  const before = parseFloat(await css(page, 'article p:not(.kicker)', 'font-size'));
  await panel.getByLabel('Text size').fill('1.5');
  await expect.poll(async () => parseFloat(await css(page, 'article p:not(.kicker)', 'font-size'))).toBeCloseTo(before * 1.5, 0);
  await expect(panel.locator('.rx')).toContainText('TEXT 150%');
  // No horizontal scroll introduced.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('smart dark mode inverts the page but not its photos', async () => {
  await panel.getByRole('radio', { name: 'Dark', exact: true }).click();
  await expect.poll(() => css(page, 'html', 'filter')).toContain('invert(1)');
  await expect.poll(() => css(page, 'figure img', 'filter')).toContain('invert(1)');
});

test('colour-vision correction installs a daltonisation filter', async () => {
  await panel.getByRole('radiogroup', { name: 'Correct for' }).getByRole('radio', { name: 'Deutan' }).click();
  await expect.poll(() => css(page, 'html', 'filter')).toContain('url(');
  const values = await page.locator('#accesify-filters feColorMatrix').getAttribute('values');
  expect(values?.split(/\s+/)).toHaveLength(20);
});

test('dyslexia profile applies typeface, spacing and a reading ruler', async () => {
  await panel.getByRole('button', { name: /Dyslexia/ }).click();
  await expect(panel.getByRole('button', { name: /Dyslexia/ })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => css(page, 'article p', 'font-family')).toContain('Accesify Lexend');
  await expect.poll(() => css(page, 'article p:not(.kicker)', 'text-align')).toBe('start');
  const spacing = parseFloat(await css(page, 'article p:not(.kicker)', 'letter-spacing'));
  expect(spacing).toBeGreaterThan(1);
  await expect(page.locator('#accesify-ui')).toBeAttached();
  expect(await page.evaluate(() => !!document.getElementById('accesify-ui')!.shadowRoot!.querySelector('.band'))).toBe(true);
  // The bundled font really loads from the extension.
  await expect.poll(() => page.evaluate(() => document.fonts.check('16px "Accesify Lexend"'))).toBe(true);
});

test('fixation anchors wrap words and restore the exact text when turned off', async () => {
  const original = await page.locator('article').innerText();
  await panel.getByRole('tab', { name: 'Read' }).click();
  await panel.getByRole('switch', { name: 'Fixation anchors' }).click();
  await expect.poll(() => page.locator('article [data-afx] b').count()).toBeGreaterThan(50);
  await panel.getByRole('switch', { name: 'Fixation anchors' }).click();
  await expect.poll(() => page.locator('[data-afx]').count()).toBe(0);
  expect(await page.locator('article').innerText()).toBe(original);
});

test('declutter hides the ad and cookie wall and unpins the header', async () => {
  await panel.getByRole('tab', { name: 'Focus' }).click();
  await panel.getByRole('switch', { name: 'Declutter' }).click();
  await expect(page.locator('.adsbox')).toBeHidden();
  await expect(page.locator('.cookie-banner')).toBeHidden();
  await expect.poll(() => css(page, '.top', 'position')).toBe('relative');
});

test('stop motion finishes CSS animations', async () => {
  await panel.getByRole('tab', { name: 'Focus' }).click();
  await panel.getByRole('switch', { name: 'Stop motion' }).click();
  await expect.poll(() => css(page, '.spin', 'animation-duration')).toBe('1e-06s');
});

test('pausing restores the untouched page', async () => {
  await panel.getByRole('button', { name: /Low vision/ }).click();
  await expect.poll(() => css(page, '*', 'cursor')).toContain('url(');
  await panel.getByRole('switch', { name: 'Accesify on this page' }).click();
  await expect(panel.locator('.rx')).toContainText('PAUSED');
  await expect.poll(() => page.locator('style[data-accesify]').count()).toBe(0);
  await expect.poll(() => page.locator('article p').first().getAttribute('style')).toBeFalsy();
});

test('settings can be scoped to one site', async () => {
  await panel.getByRole('radio', { name: 'This site' }).click();
  await panel.getByRole('button', { name: /Calm/ }).click();
  // The panel coalesces writes (50 ms), so wait for storage rather than reading once.
  const stored = () =>
    panel.evaluate(() => chrome.storage.local.get(['global', 'sites'])) as Promise<{
      global?: { stopMotion?: boolean };
      sites?: Record<string, { stopMotion?: boolean }>;
    }>;
  await expect.poll(async () => (await stored()).sites?.['127.0.0.1']?.stopMotion).toBe(true);
  expect((await stored()).global?.stopMotion ?? false).toBe(false);
});

test('reader view extracts the article into an isolated, closable dialog', async () => {
  await panel.getByRole('tab', { name: 'Read' }).click();
  await panel.getByRole('button', { name: /Reader view/ }).click();
  const reader = page.locator('#accesify-ui').locator('.reader');
  await expect(reader).toBeVisible();
  await expect(reader.locator('h1.title')).toHaveText('The quiet return of the night train');
  await expect(reader.locator('.body')).toContainText('Austria');
  await expect(reader.locator('.body')).not.toContainText('Subscribe');
  await expect(panel.getByRole('button', { name: /Reader view/ })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(reader).toHaveCount(0);
});

test('click hints number the controls and a typed number clicks one', async () => {
  await page.evaluate(() => {
    (window as unknown as { clicked: string }).clicked = '';
    document.querySelectorAll('a, button').forEach((el) =>
      el.addEventListener('click', (e) => {
        e.preventDefault();
        (window as unknown as { clicked: string }).clicked = (el as HTMLElement).innerText || el.tagName;
      }),
    );
  });
  await panel.getByRole('tab', { name: 'Focus' }).click();
  await panel.getByRole('button', { name: /Click hints/ }).click();
  const hints = page.locator('#accesify-ui').locator('.hint');
  await expect.poll(() => hints.count()).toBeGreaterThan(4);
  // Regression: the overlay must stack above the site's sticky header.
  const host = await page.evaluate(() => {
    const s = getComputedStyle(document.getElementById('accesify-ui')!);
    return { position: s.position, z: s.zIndex };
  });
  expect(host).toEqual({ position: 'fixed', z: '2147483647' });
  await page.bringToFront();
  await page.keyboard.press('2');
  await expect.poll(() => page.evaluate(() => (window as unknown as { clicked: string }).clicked)).toBe('Travel');
  await expect(hints).toHaveCount(0);
});

test('accessibility check finds the planted problems and locates them', async () => {
  await panel.getByRole('tab', { name: 'Check' }).click();
  await panel.getByRole('button', { name: 'Run accessibility check' }).click();
  await expect(panel.locator('.ring')).toBeVisible();
  const issues = panel.locator('.issue summary b');
  const titles = await issues.allInnerTexts();
  for (const expected of [
    'Images have text alternatives',
    'Buttons have names',
    'Form fields are labelled',
    'Zooming is allowed',
    'Text has enough contrast',
    'Links say where they go',
    'Page declares its language',
    'Headings form an outline',
  ]) {
    expect(titles, `expected “${expected}”`).toContain(expected);
  }
  expect(titles).not.toContain('Page has a title');
  expect(titles).not.toContain('Main content is marked up');
  const score = Number(await panel.locator('.ring').getAttribute('aria-label').then((s) => s!.match(/\d+/)![0]));
  expect(score).toBeLessThan(60);

  // Contrast: the faint paragraph (#b5b5b5 on white ≈ 2.0:1) is reported with its ratio.
  await panel.locator('.issue', { hasText: 'Text has enough contrast' }).locator('summary').click();
  await expect(panel.locator('.finding', { hasText: 'Rolling stock' })).toContainText(/2\.\d+:1/);

  await panel.locator('.issue', { hasText: 'Images have text alternatives' }).locator('summary').click();
  await panel.locator('.finding', { hasText: 'ticket.svg' }).click();
  await expect(page.locator('#accesify-ui').locator('.locate')).toBeVisible();
});

test('the audit measures the site, not Accesify’s own high-contrast styles', async () => {
  await panel.getByRole('radio', { name: 'HC dark' }).click();
  await expect.poll(() => css(page, 'p.faint', 'color')).toBe('rgb(255, 255, 255)');
  await panel.getByRole('tab', { name: 'Check' }).click();
  await panel.getByRole('button', { name: 'Run accessibility check' }).click();
  await panel.locator('.issue', { hasText: 'Text has enough contrast' }).locator('summary').click();
  await expect(panel.locator('.finding', { hasText: 'Rolling stock' })).toBeVisible();
});

test('images without alt text can be described and fixed', async () => {
  await panel.getByRole('tab', { name: 'Assist' }).click();
  await panel.getByRole('button', { name: 'Find images without alt text' }).click();
  const items = panel.locator('.image');
  await expect(items).toHaveCount(2);
  // The figure's caption becomes the heuristic description.
  await expect(items.first().locator('textarea')).toHaveValue('A sleeper service crossing the Alps shortly after dawn.');
  await items.first().getByRole('button', { name: 'Apply' }).click();
  await expect(page.locator('img[src="train.svg"]')).toHaveAttribute('alt', 'A sleeper service crossing the Alps shortly after dawn.');
});

test('summaries fall back to extractive key points without a model', async () => {
  await panel.getByRole('tab', { name: 'Assist' }).click();
  await panel.getByRole('button', { name: /Key points/ }).click();
  const out = panel.locator('.output');
  await expect(out).toBeVisible();
  await expect(out.locator('li').first()).toBeVisible();
  expect(await out.locator('li').count()).toBeGreaterThanOrEqual(3);
});
