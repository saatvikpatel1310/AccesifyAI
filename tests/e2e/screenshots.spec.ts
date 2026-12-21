import { test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, openPanel, serveFixtures, tabIdOf } from './harness';

/**
 * Generates the README images from the real extension (not mock-ups).
 *   SCREENSHOTS=1 npx playwright test screenshots
 */

test.skip(!process.env.SCREENSHOTS, 'set SCREENSHOTS=1 to regenerate docs/images');

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/images');
mkdirSync(OUT, { recursive: true });

const PAGE = { width: 1100, height: 820 };

/** Background tabs pause transitions; bring the page forward before capturing. */
async function shoot(p: Page): Promise<Buffer> {
  await p.bringToFront();
  await p.waitForTimeout(350);
  return p.screenshot();
}
const PANEL = { width: 400, height: 820 };

/** Place a page shot and a panel shot side by side, like Chrome with the side panel open. */
async function compose(host: Page, pageShot: Buffer, panelShot: Buffer, file: string, dark = false) {
  const b64 = (b: Buffer) => `data:image/png;base64,${b.toString('base64')}`;
  await host.setViewportSize({ width: PAGE.width + PANEL.width + 1, height: PAGE.height });
  await host.setContent(`
    <style>
      html,body{margin:0;background:${dark ? '#13110e' : '#f4f0e8'}}
      .frame{display:flex;width:${PAGE.width + PANEL.width + 1}px;height:${PAGE.height}px}
      .frame img{display:block}
      .rule{width:1px;background:${dark ? '#2e2a24' : '#cfc6b5'}}
    </style>
    <div class="frame"><img src="${b64(pageShot)}"><div class="rule"></div><img src="${b64(panelShot)}"></div>`);
  await host.screenshot({ path: join(OUT, file) });
}

for (const dark of [false, true]) {
  test(`hero and feature shots (${dark ? 'dark' : 'light'})`, async () => {
    const { server, url } = await serveFixtures();
    const { context, extensionId } = await launch({ ...PAGE, dark });
    const article = `${url}/article.html`;
    const page = await context.newPage();
    await page.setViewportSize(PAGE);
    await page.goto(article);
    const tabId = await tabIdOf(context, extensionId, article);
    const panel = await openPanel(context, extensionId, tabId, PANEL);
    const host = await context.newPage();
    const suffix = dark ? '-dark' : '';

    // 1. Hero: dyslexia + focus profiles on a cluttered article.
    await panel.getByRole('button', { name: /Dyslexia/ }).click();
    await panel.getByRole('button', { name: /Focus/ }).click();
    await page.waitForTimeout(800);
    await page.bringToFront();
    await page.mouse.move(300, 230);
    await page.waitForTimeout(600);
    await compose(host, await shoot(page), await panel.screenshot(), `hero${suffix}.png`, dark);

    // 2. Audit.
    await panel.evaluate(() => chrome.storage.local.clear());
    await page.waitForTimeout(400);
    await panel.getByRole('tab', { name: 'Check' }).click();
    await panel.getByRole('button', { name: 'Run accessibility check' }).click();
    await panel.locator('.ring').waitFor();
    await panel.locator('.issue', { hasText: 'Text has enough contrast' }).locator('summary').click();
    await panel.locator('.finding', { hasText: 'Rolling stock' }).click();
    await page.waitForTimeout(900);
    await compose(host, await shoot(page), await panel.screenshot(), `audit${suffix}.png`, dark);

    if (!dark) {
      // 3. Reader view.
      await panel.getByRole('tab', { name: 'Read' }).click();
      await panel.getByRole('button', { name: /Reader view/ }).click();
      await page.waitForTimeout(500);
      await compose(host, await shoot(page), await panel.screenshot(), 'reader.png');
      await page.keyboard.press('Escape');

      // 4. Click hints + See tab.
      await panel.getByRole('tab', { name: 'See' }).click();
      await panel.getByRole('button', { name: /Low vision/ }).click();
      await page.waitForTimeout(600);
      await panel.evaluate(() => scrollTo(0, 0));
      await page.evaluate(() => scrollTo(0, 0));
      await panel.getByRole('tab', { name: 'Focus' }).click();
      await panel.getByRole('button', { name: /Click hints/ }).click();
      await page.waitForTimeout(400);
      await compose(host, await shoot(page), await panel.screenshot(), 'hints.png');
      await page.keyboard.press('Escape');
      await panel.evaluate(() => chrome.storage.local.clear());

      // 5. Colour vision: the same photo as it is, corrected, and both as
      //    someone with deuteranopia sees them (simulated in the composer).
      const grab = async (colorVision: string) => {
        await panel.evaluate((cv) => chrome.storage.local.set({ global: { colorVision: cv } }), colorVision);
        await page.waitForTimeout(500);
        return `data:image/png;base64,${(await page.locator('img[src="chart.svg"]').screenshot()).toString('base64')}`;
      };
      const original = await grab('off');
      const corrected = await grab('deutan');
      const font = readFileSync(resolve(OUT, '../../dist/fonts/atkinson-next.woff2')).toString('base64');
      const cells = [
        [original, '', 'Original'],
        [original, 'url(#d)', 'Seen with deuteranopia'],
        [corrected, '', 'Corrected by Accesify'],
        [corrected, 'url(#d)', 'Corrected, seen with deuteranopia'],
      ];
      await host.setViewportSize({ width: 1240, height: 100 });
      await host.setContent(`
        <style>
          @font-face{font-family:A;src:url(data:font/woff2;base64,${font})}
          body{margin:0;padding:20px;background:#f4f0e8;font:600 14px/1.3 A,sans-serif;color:#1b1915;display:grid;grid-template-columns:repeat(4,1fr);gap:16px}
          img{width:100%;border-radius:8px;display:block} p{margin:8px 0 0}
        </style>
        <svg width="0" height="0" style="position:absolute"><filter id="d" color-interpolation-filters="linearRGB">
          <feColorMatrix type="matrix" values="0.367322 0.860646 -0.227968 0 0  0.280085 0.672501 0.047413 0 0  -0.01182 0.04294 0.968881 0 0  0 0 0 1 0"/>
        </filter></svg>
        ${cells.map(([src, filter, label]) => `<figure style="margin:0"><img src="${src}" style="filter:${filter || 'none'}"><p>${label}</p></figure>`).join('')}`);
      await host.screenshot({ path: join(OUT, 'colour-vision.png'), fullPage: true });
    }

    await context.close();
    server.close();
  });
}
