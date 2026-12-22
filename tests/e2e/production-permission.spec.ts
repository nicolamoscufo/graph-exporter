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
import { isNearColor, pixelAt } from '../helpers/png';
import {
  clickDownload,
  expectToolbarVisible,
  hoverAndShowToolbar,
  toolbar,
  toolbarButton,
} from '../helpers/ui';

/**
 * Verifica il manifest di PRODUZIONE: permessi minimi (storage, activeTab,
 * clipboardWrite; host solo chatgpt.com). In questo contesto la cattura
 * schermo non è autorizzata finché l'utente non apre il popup (gesto che
 * concede activeTab). L'automazione headless non può cliccare l'icona del
 * browser, quindi questo test verifica il messaggio di fallback e che SVG,
 * canvas nativi e il ripristino dell'overlay funzionino comunque.
 */
const PROD_VARIANT = '/tmp/opencode/cge-production-variant';
const PROJECT_ROOT = process.cwd();

test.describe('Manifest di produzione e fallback senza activeTab', () => {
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
    // Solo l'iniezione del content script viene estesa alle fixture locali:
    // i permessi e gli host_permissions restano quelli di produzione.
    expect(manifest.permissions).toEqual(['storage', 'activeTab', 'clipboardWrite', 'scripting']);
    expect(manifest.host_permissions).toEqual(['https://chatgpt.com/*']);
    manifest.content_scripts[0]!.matches = ['http://127.0.0.1/*'];
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2));

    session = await launchExtension({ viewport: { width: 1200, height: 900 }, extensionDir: PROD_VARIANT });
    await resetSettings(session.serviceWorker);
  });

  test.afterAll(async () => {
    await session.close();
  });

  test('cattura non autorizzata: errore leggibile, nessun file e overlay ripristinato', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/html-chart.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await hoverAndShowToolbar(page, page.locator('#html-chart'));

    let downloads = 0;
    page.on('download', () => {
      downloads += 1;
    });
    await toolbarButton(page, 'download-png').click();
    const errorToast = page.locator('[data-cge-toast="error"]').last();
    await expect(errorToast).toContainText('Errore:', { timeout: 8000 });
    await expect(errorToast).toContainText('Cattura schermo non consentita su questa scheda');
    await expect(errorToast).toContainText('Apri il popup dell’estensione');
    await page.waitForTimeout(400);
    expect(downloads).toBe(0);
    // L'overlay non resta nascosto dopo l'errore.
    await expect(toolbar(page)).toBeVisible();
    const hostDisplay = await page.evaluate(() => getComputedStyle(document.getElementById('cge-root')!).display);
    expect(hostDisplay).not.toBe('none');
    await page.close();
  });

  test('SVG e canvas nativi funzionano senza permesso di cattura; canvas contaminato mostra errore combinato', async () => {
    const svgPage = await session.context.newPage();
    await svgPage.goto(`${BASE_URL}/svg-light.html`);
    await waitForExtensionMarker(svgPage);
    await hoverAndShowToolbar(svgPage, svgPage.locator('#sales-chart'));

    const svgDownload = await clickDownload(svgPage, 'download-svg');
    expect(svgDownload.suggestedFilename()).toMatch(/\.svg$/);
    const svgText = await readFile((await svgDownload.path())!, 'utf8');
    expect(svgText).toContain('Vendite 2026');

    await hoverAndShowToolbar(svgPage, svgPage.locator('#sales-chart'));
    const pngDownload = await clickDownload(svgPage, 'download-png');
    const png = await readAndImport(await pngDownload.path());
    expect([png.width, png.height]).toEqual([960, 540]);
    expect(isNearColor(pixelAt(png, 213, 345), [239, 68, 68, 255], 8)).toBe(true);
    await svgPage.close();

    const canvasPage = await session.context.newPage();
    await canvasPage.goto(`${BASE_URL}/canvas.html`);
    await waitForExtensionMarker(canvasPage);
    await hoverAndShowToolbar(canvasPage, canvasPage.locator('#chart-canvas'));
    const canvasDownload = await clickDownload(canvasPage, 'download-png');
    const canvasPng = await readAndImport(await canvasDownload.path());
    expect([canvasPng.width, canvasPng.height]).toEqual([960, 540]);
    expect(isNearColor(pixelAt(canvasPng, 210, 350), [239, 68, 68, 255], 8)).toBe(true);
    await canvasPage.close();

    const taintedPage = await session.context.newPage();
    await taintedPage.goto(`${BASE_URL}/canvas-tainted.html`);
    await taintedPage.waitForFunction(() => document.documentElement.dataset.fixtureReady === 'true');
    await waitForExtensionMarker(taintedPage);
    await hoverAndShowToolbar(taintedPage, taintedPage.locator('#tainted-canvas'));
    await toolbarButton(taintedPage, 'download-png').click();
    const errorToast = taintedPage.locator('[data-cge-toast="error"]').last();
    await expect(errorToast).toContainText('Il canvas contiene dati protetti da cross-origin', { timeout: 8000 });
    await expect(errorToast).toContainText('Anche la cattura schermo di riserva non è riuscita');
    await expect(errorToast).toContainText('Cattura schermo non consentita');
    await expectToolbarVisible(taintedPage);
    await taintedPage.close();
  });
});

async function readAndImport(filePath: string | null): Promise<import('../helpers/png').PngImage> {
  if (!filePath) throw new Error('Percorso download non disponibile');
  const { readPng } = await import('../helpers/png');
  return readPng(filePath);
}
