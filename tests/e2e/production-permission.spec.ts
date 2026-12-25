import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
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
  toolbarButton,
} from '../helpers/ui';

/**
 * Verifica il manifest di PRODUZIONE: le catture schermo devono funzionare
 * senza aprire il popup (host_permissions <all_urls>), mentre il content
 * script automatico resta limitato a chatgpt.com. Per le fixture locali viene
 * esteso solo matches del content script, non i permessi del manifest.
 */
const PROD_VARIANT = '/tmp/opencode/cge-production-variant';
const PROJECT_ROOT = process.cwd();

test.describe('Manifest di produzione: cattura senza popup e content script solo ChatGPT', () => {
  let session: ExtensionSession;

  test.beforeAll(async () => {
    await rm(PROD_VARIANT, { recursive: true, force: true });
    await mkdir(PROD_VARIANT, { recursive: true });
    await cp(path.join(PROJECT_ROOT, 'dist'), PROD_VARIANT, { recursive: true });
    const manifestPath = path.join(PROD_VARIANT, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
      permissions: string[];
      host_permissions: string[];
      content_scripts: Array<{ matches: string[] }>;
    };
    expect(manifest.permissions).toEqual(['storage', 'activeTab', 'clipboardWrite', 'scripting']);
    expect(manifest.host_permissions).toEqual(['<all_urls>']);
    // I match originali del content script restano solo su ChatGPT.
    const sourceManifest = JSON.parse(
      await readFile(path.join(PROJECT_ROOT, 'src/manifest.json'), 'utf8'),
    ) as { content_scripts: Array<{ matches: string[] }> };
    expect(sourceManifest.content_scripts[0]!.matches).toEqual(['https://chatgpt.com/*', 'https://chat.openai.com/*']);
    manifest.content_scripts[0]!.matches = ['http://127.0.0.1/*'];
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2));

    session = await launchExtension({ viewport: { width: 1200, height: 900 }, extensionDir: PROD_VARIANT });
    await resetSettings(session.serviceWorker);
  });

  test.afterAll(async () => {
    await session.close();
  });

  test('grafico HTML: download PNG riuscito al primo avvio, senza aprire il popup', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/html-chart.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await hoverAndShowToolbar(page, page.locator('#html-chart'));
    const download = await clickDownload(page, 'download-png');
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([840, 480]);
    await expect(page.locator('[data-cge-toast="error"]')).toHaveCount(0);
    await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('PNG scaricato');
    await page.close();
  });

  test('immagine e canvas contaminato: export diretto/fallback senza popup; SVG e canvas nativi invariati', async () => {
    const imagePage = await session.context.newPage();
    await imagePage.goto(`${BASE_URL}/image.html`);
    await waitForExtensionMarker(imagePage);
    await hoverAndShowToolbar(imagePage, imagePage.locator('#raster-image'));
    const imageDownload = await clickDownload(imagePage, 'download-png');
    const imagePng = await readPng((await imageDownload.path())!);
    expect([imagePng.width, imagePng.height]).toEqual([960, 540]);
    expect(isNearColor(pixelAt(imagePng, 12, 12), [220, 38, 38, 255], 22)).toBe(true);
    await imagePage.close();

    const svgPage = await session.context.newPage();
    await svgPage.goto(`${BASE_URL}/svg-light.html`);
    await waitForExtensionMarker(svgPage);
    await hoverAndShowToolbar(svgPage, svgPage.locator('#sales-chart'));
    const svgDownload = await clickDownload(svgPage, 'download-svg');
    expect(svgDownload.suggestedFilename()).toMatch(/\.svg$/);
    const svgText = await readFile((await svgDownload.path())!, 'utf8');
    expect(svgText).toContain('Vendite 2026');
    await svgPage.close();

    const canvasPage = await session.context.newPage();
    await canvasPage.goto(`${BASE_URL}/canvas.html`);
    await waitForExtensionMarker(canvasPage);
    await hoverAndShowToolbar(canvasPage, canvasPage.locator('#chart-canvas'));
    const canvasDownload = await clickDownload(canvasPage, 'download-png');
    const canvasPng = await readPng((await canvasDownload.path())!);
    expect([canvasPng.width, canvasPng.height]).toEqual([960, 540]);
    expect(isNearColor(pixelAt(canvasPng, 210, 350), [239, 68, 68, 255], 8)).toBe(true);
    await canvasPage.close();

    const taintedPage = await session.context.newPage();
    await taintedPage.goto(`${BASE_URL}/canvas-tainted.html`);
    await taintedPage.waitForFunction(() => document.documentElement.dataset.fixtureReady === 'true');
    await waitForExtensionMarker(taintedPage);
    await hoverAndShowToolbar(taintedPage, taintedPage.locator('#tainted-canvas'));
    const taintedDownloadPromise = taintedPage.waitForEvent('download');
    await toolbarButton(taintedPage, 'download-png').click();
    const taintedDownload = await taintedDownloadPromise;
    await expect(taintedPage.locator('[data-cge-toast="error"]')).toHaveCount(0);
    const taintedPng = await readPng((await taintedDownload.path())!);
    expect([taintedPng.width, taintedPng.height]).toEqual([960, 540]);
    expect(isNearColor(pixelAt(taintedPng, 100, 450), [239, 68, 68, 255], 14)).toBe(true);
    await expect(taintedPage.locator('[data-cge-toast="info"]')).toContainText(
      'Il canvas non è leggibile direttamente',
    );
    await expectToolbarVisible(taintedPage);
    await taintedPage.close();
  });
});
