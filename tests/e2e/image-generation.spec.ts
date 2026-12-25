import { expect, test } from '@playwright/test';
import {
  BASE_URL,
  launchExtension,
  resetSettings,
  waitForExtensionMarker,
  type ExtensionSession,
} from '../helpers/extension';
import { isNearColor, pixelAt, readPng } from '../helpers/png';
import { clickDownload, hoverAndShowToolbar, toolbar, toolbarButton } from '../helpers/ui';

let session: ExtensionSession;

test.describe('Immagini generate da ChatGPT: solo <img>, toolbar sotto e export diretto', () => {
  test.beforeAll(async () => {
    session = await launchExtension({ viewport: { width: 1200, height: 900 } });
  });

  test.afterAll(async () => {
    await session.close();
  });

  test.beforeEach(async () => {
    await resetSettings(session.serviceWorker);
  });

  test('immagine dentro bottone/card: candidato solo img, pulsanti sotto, PNG senza overlay né card', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/chatgpt-generated-image.html`);
    await waitForExtensionMarker(page);

    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#generated-image')).toHaveAttribute('data-cge-candidate', 'image');
    await expect(page.locator('#imagegen-open')).not.toHaveAttribute('data-cge-candidate', /.*/);
    await expect(page.locator('#imagegen-card')).not.toHaveAttribute('data-cge-candidate', /.*/);

    const imageBox = await page.locator('#generated-image').boundingBox();
    expect(imageBox).not.toBeNull();
    await hoverAndShowToolbar(page, page.locator('#generated-image'));
    await expect(toolbarButton(page, 'download-svg')).toBeHidden();
    await expect(toolbar(page)).toHaveAttribute('data-placement', 'below');
    const toolbarBox = await toolbar(page).boundingBox();
    expect(toolbarBox).not.toBeNull();
    // I pulsanti sono sotto l'immagine, non sopra.
    expect(toolbarBox!.y).toBeGreaterThanOrEqual(imageBox!.y + imageBox!.height - 1);
    expect(toolbarBox!.y).toBeLessThanOrEqual(imageBox!.y + imageBox!.height + 16);

    const download = await clickDownload(page, 'download-png');
    expect(download.suggestedFilename()).toMatch(/^chatgpt-graph-grafico-generato-da-chatgpt-\d{8}-\d{6}\.png$/);
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([960, 540]);
    // L'immagine sorgente è esportata direttamente: nessun bordo/padding della card.
    expect(isNearColor(pixelAt(image, 6, 6), [220, 38, 38, 255], 14)).toBe(true);
    expect(isNearColor(pixelAt(image, 500, 300), [245, 158, 11, 255], 28)).toBe(true);
    // Il pallino magenta sovrapposto nella pagina non deve finire nel PNG.
    let magenta = 0;
    for (let y = 0; y < 120; y += 1) {
      for (let x = image.width - 140; x < image.width; x += 1) {
        const [r, g, b] = pixelAt(image, x, y);
        if (r > 220 && g < 40 && b > 220) magenta += 1;
      }
    }
    expect(magenta).toBe(0);
    // Export diretto riuscito: nessun avviso di fallback alla cattura schermo.
    await expect(page.locator('[data-cge-toast="info"]')).toHaveCount(0);
    await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('PNG scaricato');

    // Il selettore area permette comunque di scegliere la card esterna.
    await hoverAndShowToolbar(page, page.locator('#generated-image'));
    const scopeButton = page.locator('[data-cge-scope]');
    await expect(scopeButton).toBeVisible();
    await expect(scopeButton).toContainText('Card');
    await expect(scopeButton).toHaveAttribute('data-cge-scope-current', 'graphic');
    await page.close();
  });

  test('immagine su CDN cross-origin senza CORS: il service worker la recupera e l’export diretto riesce', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/chatgpt-generated-image-cdn.html`);
    await waitForExtensionMarker(page);

    await expect(page.locator('#generated-cdn-image')).toHaveAttribute('data-cge-candidate', 'image');
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await hoverAndShowToolbar(page, page.locator('#generated-cdn-image'));
    const download = await clickDownload(page, 'download-png');
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([960, 540]);
    expect(isNearColor(pixelAt(image, 12, 12), [220, 38, 38, 255], 22)).toBe(true);
    expect(isNearColor(pixelAt(image, 500, 300), [245, 158, 11, 255], 28)).toBe(true);
    await expect(page.locator('[data-cge-toast="info"]')).toHaveCount(0);
    await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('PNG scaricato');
    await page.close();
  });
});
