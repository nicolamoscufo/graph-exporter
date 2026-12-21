import { expect, test, type Page } from '@playwright/test';
import {
  BASE_URL,
  launchExtension,
  resetActiveTabZoom,
  setActiveTabZoom,
  setSettings,
  waitForExtensionMarker,
  type ExtensionSession,
} from '../helpers/extension';
import { isNearColor, pixelAt, readPng } from '../helpers/png';
import { clickDownload, hoverAndShowToolbar, toolbar } from '../helpers/ui';

async function expectQuadrantPng(page: Page): Promise<void> {
  await hoverAndShowToolbar(page, page.locator('#quadrant-chart'));
  const download = await clickDownload(page, 'download-png');
  const image = await readPng((await download.path())!);
  expect([image.width, image.height]).toEqual([800, 480]);
  // Rosso in alto a sinistra, verde in alto a destra, blu in basso a sinistra, giallo in basso a destra.
  expect(isNearColor(pixelAt(image, 6, 6), [239, 68, 68, 255], 16)).toBe(true);
  expect(isNearColor(pixelAt(image, image.width - 7, 6), [34, 197, 94, 255], 16)).toBe(true);
  expect(isNearColor(pixelAt(image, 6, image.height - 7), [59, 130, 246, 255], 16)).toBe(true);
  expect(isNearColor(pixelAt(image, image.width - 7, image.height - 7), [250, 204, 21, 255], 16)).toBe(true);
  // Punti lontani dai bordi: nessuno slittamento visibile del ritaglio.
  expect(isNearColor(pixelAt(image, 80, 80), [239, 68, 68, 255], 6)).toBe(true);
  expect(isNearColor(pixelAt(image, 720, 80), [34, 197, 94, 255], 6)).toBe(true);
  expect(isNearColor(pixelAt(image, 80, 400), [59, 130, 246, 255], 6)).toBe(true);
  expect(isNearColor(pixelAt(image, 720, 400), [250, 204, 21, 255], 6)).toBe(true);
  // Il bordo del canvas PNG non contiene pixel trasparenti.
  expect(pixelAt(image, 0, 0)[3]).toBe(255);
  expect(pixelAt(image, image.width - 1, image.height - 1)[3]).toBe(255);
  await expect(toolbar(page)).toHaveAttribute('data-visible', 'true');
}

test.describe('DPR, zoom e viewport', () => {
  test('devicePixelRatio 2: ritaglio preciso a 2x e 4x', async () => {
    const session: ExtensionSession = await launchExtension({
      viewport: { width: 1000, height: 700 },
      deviceScaleFactor: 2,
    });
    try {
      const page = await session.context.newPage();
      await page.goto(`${BASE_URL}/zoom.html`);
      await waitForExtensionMarker(page);
      expect(await page.evaluate(() => window.devicePixelRatio)).toBe(2);
      await expect(page.locator('#quadrant-chart')).toHaveAttribute('data-cge-candidate', 'html');
      await setSettings(session.serviceWorker, { scale: 2 });
      await expectQuadrantPng(page);

      await setSettings(session.serviceWorker, { scale: 4 });
      await page.locator('#quadrant-chart').hover();
      await expect(toolbar(page)).toHaveAttribute('data-visible', 'true');
      const download = await clickDownload(page, 'download-png');
      const image = await readPng((await download.path())!);
      expect([image.width, image.height]).toEqual([1600, 960]);
      expect(isNearColor(pixelAt(image, 12, 12), [239, 68, 68, 255], 12)).toBe(true);
      expect(isNearColor(pixelAt(image, 1588, 12), [34, 197, 94, 255], 12)).toBe(true);
      expect(isNearColor(pixelAt(image, 12, 948), [59, 130, 246, 255], 12)).toBe(true);
      expect(isNearColor(pixelAt(image, 1588, 948), [250, 204, 21, 255], 12)).toBe(true);
      await page.close();
    } finally {
      await session.close();
    }
  });

  test('zoom reale del browser (125% e 150%) con DPR 1: mappatura bitmap/viewport', async () => {
    const session = await launchExtension({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 });
    try {
      const page = await session.context.newPage();
      await page.goto(`${BASE_URL}/zoom.html`);
      await waitForExtensionMarker(page);
      await setSettings(session.serviceWorker, { scale: 2 });

      for (const factor of [1.25, 1.5]) {
        const before = await page.evaluate(() => window.devicePixelRatio);
        await setActiveTabZoom(session.serviceWorker, factor);
        await page.waitForFunction((previous) => Math.abs(window.devicePixelRatio - previous) > 0.01, before);
        const metrics = await page.evaluate(() => ({
          dpr: window.devicePixelRatio,
          innerWidth: window.innerWidth,
          innerHeight: window.innerHeight,
        }));
        expect(metrics.dpr).toBeCloseTo(factor, 2);
        expect(metrics.innerWidth).toBeLessThan(1000);
        await expect(page.locator('#quadrant-chart')).toBeVisible();
        await expectQuadrantPng(page);
      }
      await resetActiveTabZoom(session.serviceWorker);
      await page.close();
    } finally {
      await session.close();
    }
  });

  test('DPR frazionario 1.5 + zoom 125%: crop senza offset o clipping', async () => {
    const session = await launchExtension({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1.5 });
    try {
      const page = await session.context.newPage();
      await page.goto(`${BASE_URL}/zoom.html`);
      await waitForExtensionMarker(page);
      await setSettings(session.serviceWorker, { scale: 2 });
      const before = await page.evaluate(() => window.devicePixelRatio);
      expect(before).toBeCloseTo(1.5, 2);
      await setActiveTabZoom(session.serviceWorker, 1.25);
      await page.waitForFunction((previous) => Math.abs(window.devicePixelRatio - previous) > 0.01, before);
      const dpr = await page.evaluate(() => window.devicePixelRatio);
      expect(dpr).toBeCloseTo(1.875, 2);
      await expectQuadrantPng(page);
      await resetActiveTabZoom(session.serviceWorker);
      await page.close();
    } finally {
      await session.close();
    }
  });
});
