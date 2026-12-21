import { expect, test } from '@playwright/test';
import {
  BASE_URL,
  launchExtension,
  resetSettings,
  setSettings,
  waitForExtensionMarker,
  type ExtensionSession,
} from '../helpers/extension';
import { countPixels, isNearColor, pixelAt, readPng } from '../helpers/png';
import {
  clickDownload,
  hoverAndShowToolbar,
  readClipboardPng,
  toolbarButton,
} from '../helpers/ui';

let session: ExtensionSession;

test.describe('Canvas', () => {
  test.beforeAll(async () => {
    session = await launchExtension({ viewport: { width: 1200, height: 900 } });
    await session.context.grantPermissions(['clipboard-read'], { origin: BASE_URL });
  });

  test.afterAll(async () => {
    await session.close();
  });

  test.beforeEach(async () => {
    await resetSettings(session.serviceWorker);
  });

  test('export nativo PNG a 1x/2x/4x, trasparenza, clipboard e nessun SVG', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/canvas.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#chart-canvas')).toHaveAttribute('data-cge-candidate', 'canvas');
    await page.locator('#chart-canvas').scrollIntoViewIfNeeded();

    for (const scale of [1, 2, 4] as const) {
      await setSettings(session.serviceWorker, { scale });
      await hoverAndShowToolbar(page, page.locator('#chart-canvas'));
      await expect(toolbarButton(page, 'download-svg')).toBeHidden();
      const download = await clickDownload(page, 'download-png');
      expect(download.suggestedFilename()).toMatch(/^chatgpt-graph-grafico-canvas-vendite-\d{8}-\d{6}\.png$/);
      const image = await readPng((await download.path())!);
      expect([image.width, image.height]).toEqual([480 * scale, 270 * scale]);

      const f = scale / 2; // coordinate canvas 960×540 → PNG (CSS 480×270 × scale)
      expect(isNearColor(pixelAt(image, 210 * f, 350 * f), [239, 68, 68, 255], 8)).toBe(true);
      expect(isNearColor(pixelAt(image, 430 * f, 310 * f), [59, 130, 246, 255], 8)).toBe(true);
      expect(isNearColor(pixelAt(image, 650 * f, 300 * f), [34, 197, 94, 255], 8)).toBe(true);
      expect(isNearColor(pixelAt(image, 3, 3), [255, 255, 255, 255], 3)).toBe(true);
      const darkPixels = countPixels(image, (rgba) => rgba[0] < 50 && rgba[1] < 60 && rgba[2] < 80 && rgba[3] === 255);
      expect(darkPixels).toBeGreaterThan(scale * 100);
    }

    // Trasparenza nativa: il canvas non dipinge lo sfondo, quindi gli angoli restano alpha 0.
    await setSettings(session.serviceWorker, { scale: 2, transparentBackground: true });
    await hoverAndShowToolbar(page, page.locator('#chart-canvas'));
    const transparentDownload = await clickDownload(page, 'download-png');
    const transparentImage = await readPng((await transparentDownload.path())!);
    expect([transparentImage.width, transparentImage.height]).toEqual([960, 540]);
    expect(pixelAt(transparentImage, 2, 2)[3]).toBe(0);
    expect(isNearColor(pixelAt(transparentImage, 210, 350), [239, 68, 68, 255], 8)).toBe(true);

    // Copia negli appunti dal canvas nativo.
    await setSettings(session.serviceWorker, { transparentBackground: false, scale: 2 });
    await hoverAndShowToolbar(page, page.locator('#chart-canvas'));
    await toolbarButton(page, 'copy-png').click();
    await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('PNG copiato negli appunti (2x, 960×540 px)');
    const clipboard = await readClipboardPng(page);
    expect([clipboard.image.width, clipboard.image.height]).toEqual([960, 540]);
    expect(isNearColor(pixelAt(clipboard.image, 210, 350), [239, 68, 68, 255], 8)).toBe(true);
    expect(isNearColor(pixelAt(clipboard.image, 2, 2), [255, 255, 255, 255], 3)).toBe(true);
    await page.close();
  });

  test('canvas contaminato: fallback captureVisibleTab, dimensioni, colori e clipboard', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/canvas-tainted.html`);
    await page.waitForFunction(() => document.documentElement.dataset.fixtureReady === 'true');
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#tainted-canvas')).toHaveAttribute('data-cge-candidate', 'canvas');
    await page.locator('#tainted-canvas').scrollIntoViewIfNeeded();

    await hoverAndShowToolbar(page, page.locator('#tainted-canvas'));
    await expect(toolbarButton(page, 'download-svg')).toBeHidden();
    const download = await clickDownload(page, 'download-png');
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([960, 540]);
    // Immagine di sfondo cross-origin + barra rossa disegnata sopra dal canvas.
    expect(isNearColor(pixelAt(image, 10, 10), [220, 38, 38, 255], 14)).toBe(true);
    expect(isNearColor(pixelAt(image, 100, 450), [239, 68, 68, 255], 14)).toBe(true);
    // Overlay scuro rgba(15,23,42,.86) composito sull'immagine chiara.
    expect(isNearColor(pixelAt(image, 500, 50), [48, 54, 69, 255], 18)).toBe(true);
    expect(isNearColor(pixelAt(image, 500, 300), [245, 158, 11, 255], 20)).toBe(true);
    await expect(page.locator('[data-cge-toast="info"]')).toContainText('Il canvas non è leggibile direttamente');
    await expect(page.locator('[data-cge-toast="success"]')).toContainText('PNG scaricato');

    // Anche la copia negli appunti usa il fallback ed è leggibile.
    await hoverAndShowToolbar(page, page.locator('#tainted-canvas'));
    await toolbarButton(page, 'copy-png').click();
    await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('PNG copiato negli appunti');
    const clipboard = await readClipboardPng(page);
    expect([clipboard.image.width, clipboard.image.height]).toEqual([960, 540]);
    expect(isNearColor(pixelAt(clipboard.image, 100, 450), [239, 68, 68, 255], 14)).toBe(true);
    await page.close();
  });
});
