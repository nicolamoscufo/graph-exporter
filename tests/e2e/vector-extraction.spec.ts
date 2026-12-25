import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import {
  BASE_URL,
  launchExtension,
  resetSettings,
  waitForExtensionMarker,
  type ExtensionSession,
} from '../helpers/extension';
import { isNearColor, pixelAt, readPng } from '../helpers/png';
import {
  clickDownload,
  expectToolbarVisible,
  hoverAndShowToolbar,
  toolbar,
  toolbarButton,
} from '../helpers/ui';

let session: ExtensionSession;

test.describe('Estrazione vettoriale dal DOM (senza screenshot)', () => {
  test.beforeAll(async () => {
    session = await launchExtension({ viewport: { width: 1200, height: 900 } });
    // Dimostra che i grafici vettoriali non passano da captureVisibleTab:
    // qualsiasi tentativo di screenshot fallisce in questa suite.
    await session.serviceWorker.evaluate(() => {
      chrome.tabs.captureVisibleTab = (() => {
        throw new Error('SCREENSHOT_VIETATO: export vettoriale non deve usare screenshot');
      }) as typeof chrome.tabs.captureVisibleTab;
    });
  });

  test.afterAll(async () => {
    await session.close();
  });

  test.beforeEach(async () => {
    await resetSettings(session.serviceWorker);
  });

  test('SVG inline dentro button e wrapper Recharts: candidato solo SVG, PNG vettoriale e SVG senza card/overlay', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/chatgpt-vector-chart.html`);
    await waitForExtensionMarker(page);

    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#chatgpt-vector-svg')).toHaveAttribute('data-cge-candidate', 'svg');
    await expect(page.locator('#chatgpt-vector-card')).not.toHaveAttribute('data-cge-candidate', /.*/);
    await expect(page.locator('#chatgpt-chart-open')).not.toHaveAttribute('data-cge-candidate', /.*/);

    // La barra azioni compare da sola sotto il grafico, senza hover né popup.
    const inlineBar = page.locator('[data-cge-inline-bar]');
    await expect(inlineBar).toBeVisible();
    await expect(toolbar(page)).toHaveAttribute('data-visible', 'false');
    const svgBox = await page.locator('#chatgpt-vector-svg').boundingBox();
    const barBox = await inlineBar.boundingBox();
    expect(svgBox).not.toBeNull();
    expect(barBox).not.toBeNull();
    expect(barBox!.y).toBeGreaterThanOrEqual(svgBox!.y + svgBox!.height - 1);
    const inlineSvgButton = page.locator('[data-cge-inline-action="download-svg"]');
    await expect(inlineSvgButton).toBeVisible();
    const inlineDownloadPromise = page.waitForEvent('download');
    await inlineSvgButton.click();
    const inlineDownload = await inlineDownloadPromise;
    const inlineSvgText = await readFile((await inlineDownload.path())!, 'utf8');
    expect(inlineSvgText).toContain('Vendite vettoriali');
    await expect(toolbar(page)).toHaveAttribute('data-visible', 'false');

    await hoverAndShowToolbar(page, page.locator('#chatgpt-vector-svg'));
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Grafico vettoriale ChatGPT');
    await expect(toolbar(page)).toHaveAttribute('data-placement', 'below');
    await expect(toolbarButton(page, 'download-svg')).toBeVisible();
    if (!(await page.locator('#chatgpt-vector-card').count())) throw new Error('card mancante');

    const pngDownload = await clickDownload(page, 'download-png');
    const png = await readPng((await pngDownload.path())!);
    expect([png.width, png.height]).toEqual([960, 540]);
    expect(isNearColor(pixelAt(png, 180, 390), [239, 68, 68, 255], 12)).toBe(true);
    expect(isNearColor(pixelAt(png, 390, 345), [59, 130, 246, 255], 12)).toBe(true);
    expect(isNearColor(pixelAt(png, 600, 300), [34, 197, 94, 255], 12)).toBe(true);
    expect(isNearColor(pixelAt(png, 810, 150), [139, 92, 246, 255], 20)).toBe(true);
    // Nessun pixel dell'overlay magenta della pagina.
    let magenta = 0;
    for (let y = 0; y < 140; y += 1) {
      for (let x = png.width - 160; x < png.width; x += 1) {
        const [r, g, b] = pixelAt(png, x, y);
        if (r > 220 && g < 40 && b > 220) magenta += 1;
      }
    }
    expect(magenta).toBe(0);

    await hoverAndShowToolbar(page, page.locator('#chatgpt-vector-svg'));
    const svgDownload = await clickDownload(page, 'download-svg');
    expect(svgDownload.suggestedFilename()).toMatch(/^chatgpt-graph-grafico-vettoriale-chatgpt-\d{8}-\d{6}\.svg$/);
    const svgText = await readFile((await svgDownload.path())!, 'utf8');
    expect(svgText).toMatch(/<svg[^>]*\bwidth="480"/);
    expect(svgText).toMatch(/<svg[^>]*\bheight="270"/);
    expect(svgText).toContain('viewBox="0 0 640 360"');
    expect(svgText).toContain('Vendite vettoriali');
    expect(svgText).not.toContain('Grafico interattivo');
    expect(svgText).not.toContain('Condividi');
    const rendered = await readPng(await sharp(Buffer.from(svgText)).png().toBuffer());
    expect([rendered.width, rendered.height]).toEqual([480, 270]);
    await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('SVG scaricato');
    await page.close();
  });

  test('immagine con URL senza estensione: il DOM viene analizzato dinamicamente e il candidato diventa vettoriale', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/chatgpt-vector-endpoint.html`);
    await waitForExtensionMarker(page);
    const image = page.locator('#opaque-vector-image');
    // Il probe asincrono legge il content-type/bytes e promuove l'<img> a SVG.
    await expect(image).toHaveAttribute('data-cge-candidate', 'svg', { timeout: 5000 });
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await hoverAndShowToolbar(page, image);
    await expect(toolbarButton(page, 'download-svg')).toBeVisible();
    const svgDownload = await clickDownload(page, 'download-svg');
    const svgText = await readFile((await svgDownload.path())!, 'utf8');
    expect(svgText).toContain('Vettoriale da file');
    expect(svgText).toMatch(/<svg[^>]*\bwidth="480"/);
    await hoverAndShowToolbar(page, image);
    const pngDownload = await clickDownload(page, 'download-png');
    const png = await readPng((await pngDownload.path())!);
    expect([png.width, png.height]).toEqual([960, 540]);
    expect(isNearColor(pixelAt(png, 180, 390), [239, 68, 68, 255], 14)).toBe(true);
    await expect(page.locator('[data-cge-toast="error"]')).toHaveCount(0);
    await page.close();
  });

  test('immagine SVG (<img src=".svg">) e <object>: estrazione vettoriale, mai screenshot', async () => {
    const imgPage = await session.context.newPage();
    await imgPage.goto(`${BASE_URL}/chatgpt-vector-image.html`);
    await waitForExtensionMarker(imgPage);
    await expect(imgPage.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(imgPage.locator('#vector-image')).toHaveAttribute('data-cge-candidate', 'svg');

    await hoverAndShowToolbar(imgPage, imgPage.locator('#vector-image'));
    await expect(toolbarButton(imgPage, 'download-svg')).toBeVisible();
    const imgPngDownload = await clickDownload(imgPage, 'download-png');
    const imgPng = await readPng((await imgPngDownload.path())!);
    expect([imgPng.width, imgPng.height]).toEqual([960, 540]);
    expect(isNearColor(pixelAt(imgPng, 180, 390), [239, 68, 68, 255], 14)).toBe(true);
    expect(isNearColor(pixelAt(imgPng, 390, 345), [59, 130, 246, 255], 14)).toBe(true);
    expect(isNearColor(pixelAt(imgPng, 810, 150), [139, 92, 246, 255], 24)).toBe(true);

    await hoverAndShowToolbar(imgPage, imgPage.locator('#vector-image'));
    const imgSvgDownload = await clickDownload(imgPage, 'download-svg');
    const imgSvgText = await readFile((await imgSvgDownload.path())!, 'utf8');
    expect(imgSvgText).toMatch(/<svg[^>]*\bwidth="480"/);
    expect(imgSvgText).toMatch(/<svg[^>]*\bheight="270"/);
    expect(imgSvgText).toContain('viewBox="0 0 640 360"');
    expect(imgSvgText).toContain('Vettoriale da file');
    expect(imgSvgText).not.toContain('<script');
    await expect(imgPage.locator('[data-cge-toast="error"]')).toHaveCount(0);
    await imgPage.close();

    const objectPage = await session.context.newPage();
    await objectPage.goto(`${BASE_URL}/chatgpt-vector-object.html`);
    await waitForExtensionMarker(objectPage);
    await expect(objectPage.locator('#vector-object')).toHaveAttribute('data-cge-candidate', 'svg');
    await expect(objectPage.locator('[data-cge-candidate]')).toHaveCount(1);
    await hoverAndShowToolbar(objectPage, objectPage.locator('#vector-object'));
    await expectToolbarVisible(objectPage);
    const objectDownload = await clickDownload(objectPage, 'download-svg');
    const objectSvgText = await readFile((await objectDownload.path())!, 'utf8');
    expect(objectSvgText).toContain('Vettoriale da file');
    expect(objectSvgText).toMatch(/<svg[^>]*\bwidth="480"/);
    await objectPage.close();
  });
});
