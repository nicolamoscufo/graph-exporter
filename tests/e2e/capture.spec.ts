import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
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
  expectToolbarVisible,
  hoverAndShowToolbar,
  readClipboardPng,
  toolbar,
  toolbarButton,
} from '../helpers/ui';

let session: ExtensionSession;

async function elementOffsetInChart(page: Page, selector: string): Promise<{ x: number; y: number }> {
  return page.evaluate((sel) => {
    const bar = document.querySelector(sel)!.getBoundingClientRect();
    const chart = document.querySelector('#html-chart')!.getBoundingClientRect();
    return { x: bar.left - chart.left + bar.width / 2, y: bar.top - chart.top + bar.height / 2 };
  }, selector);
}

test.describe('Cattura visibile, immagini e iframe', () => {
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

  test('grafico HTML: cattura ritagliata senza toolbar, colori, dimensioni, clipboard e limiti trasparenza', async () => {
    const page = await session.context.newPage();
    // Viewport bassa: la toolbar non entra né sopra né sotto il grafico e
    // viene posizionata al suo interno. La cattura deve nasconderla.
    await page.setViewportSize({ width: 1000, height: 262 });
    await page.goto(`${BASE_URL}/html-chart.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#html-chart')).toHaveAttribute('data-cge-candidate', 'html');

    // Porta il grafico quasi in cima alla viewport e aggiunge spazio sotto:
    // la toolbar finisce SOPRA il grafico, dentro il suo ritaglio. Il test
    // verifica che venga nascosta durante la cattura.
    await page.evaluate(() => {
      window.scrollTo(0, document.querySelector('#html-chart')!.getBoundingClientRect().top + window.scrollY - 4);
    });
    await page.waitForTimeout(120);

    await hoverAndShowToolbar(page, page.locator('#html-chart'));
    await expect(toolbarButton(page, 'download-svg')).toBeHidden();
    const overlap = await page.evaluate(() => {
      const shadow = document.getElementById('cge-root')!.shadowRoot!;
      const tb = shadow.querySelector('[data-cge-toolbar]')!.getBoundingClientRect();
      const chart = document.querySelector('#html-chart')!.getBoundingClientRect();
      return !(tb.right <= chart.left || tb.left >= chart.right || tb.bottom <= chart.top || tb.top >= chart.bottom);
    });
    expect(overlap).toBe(true);

    const barOne = await elementOffsetInChart(page, '.html-bar--one');
    const barTwo = await elementOffsetInChart(page, '.html-bar--two');
    const barThree = await elementOffsetInChart(page, '.html-bar--three');

    const download = await clickDownload(page, 'download-png');
    expect(download.suggestedFilename()).toMatch(/^chatgpt-graph-grafico-html-fatturato-\d{8}-\d{6}\.png$/);
    // A DPR 1 il PNG 2x è un ingrandimento: viene segnalato con una nota.
    await expect(page.locator('[data-cge-toast="info"]').last()).toContainText('ingrandimento');
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([840, 480]);

    expect(isNearColor(pixelAt(image, barOne.x * 2, barOne.y * 2), [239, 68, 68, 255], 8)).toBe(true);
    expect(isNearColor(pixelAt(image, barTwo.x * 2, barTwo.y * 2), [59, 130, 246, 255], 8)).toBe(true);
    // Terzo gradiente: a metà altezza il colore è circa la media tra #22c55e e #0ea5e9.
    expect(isNearColor(pixelAt(image, barThree.x * 2, barThree.y * 2), [24, 181, 164, 255], 22)).toBe(true);
    // Sfondo della card del grafico (#f8fafc) nella fascia alta.
    expect(isNearColor(pixelAt(image, 360, 16), [248, 250, 252, 255], 4)).toBe(true);

    // La toolbar non è stata catturata: nell'area in alto a destra non c'è
    // una macchia scura corrispondente al suo sfondo (#111827).
    let darkToolbarLike = 0;
    for (let y = 8; y < 100; y += 1) {
      for (let x = image.width - 440; x < image.width - 10; x += 1) {
        const [r, g, b] = pixelAt(image, x, y);
        if (r < 45 && g < 52 && b < 70) darkToolbarLike += 1;
      }
    }
    expect(darkToolbarLike).toBeLessThan(180);

    // Le icone della legenda in basso sono presenti (nessun clipping inferiore).
    const bottomLegendPixels = countPixels(
      {
        width: image.width,
        height: image.height,
        data: image.data.subarray((image.height - 120) * image.width * 4),
      },
      (rgba) => isNearColor(rgba, [239, 68, 68, 255], 20) || isNearColor(rgba, [59, 130, 246, 255], 20),
    );
    expect(bottomLegendPixels).toBeGreaterThan(15);

    // Copia negli appunti tramite cattura.
    await hoverAndShowToolbar(page, page.locator('#html-chart'));
    await toolbarButton(page, 'copy-png').click();
    await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('PNG copiato negli appunti (2x, 840×480 px)');
    const clipboard = await readClipboardPng(page);
    expect([clipboard.image.width, clipboard.image.height]).toEqual([840, 480]);
    expect(isNearColor(pixelAt(clipboard.image, barOne.x * 2, barOne.y * 2), [239, 68, 68, 255], 8)).toBe(true);

    // Sfondo trasparente richiesto ma non supportato dalla cattura: nota chiara.
    await setSettings(session.serviceWorker, { transparentBackground: true });
    await hoverAndShowToolbar(page, page.locator('#html-chart'));
    const transparentDownload = await clickDownload(page, 'download-png');
    const transparentImage = await readPng((await transparentDownload.path())!);
    expect(pixelAt(transparentImage, 2, 2)[3]).toBe(255);
    await expect(page.locator('[data-cge-toast="info"]').last()).toContainText('Sfondo trasparente non disponibile per la cattura schermo');
    await page.close();
  });

  test('immagine raster nella risposta: PNG via cattura, clipboard, nessun SVG e nessun falso positivo', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/image.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#raster-image')).toHaveAttribute('data-cge-candidate', 'image');
    await expect(page.locator('.avatar')).not.toHaveAttribute('data-cge-candidate', /.*/);
    await expect(page.locator('img.logo')).not.toHaveAttribute('data-cge-candidate', /.*/);
    await expect(page.locator('img.icon')).not.toHaveAttribute('data-cge-candidate', /.*/);

    await hoverAndShowToolbar(page, page.locator('#raster-image'));
    await expect(toolbarButton(page, 'download-svg')).toBeHidden();
    const download = await clickDownload(page, 'download-png');
    expect(download.suggestedFilename()).toMatch(/^chatgpt-graph-grafico-raster-crescita-ricavi-\d{8}-\d{6}\.png$/);
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([960, 540]);
    // L'immagine 960×540 viene mostrata a 480×270 e catturata a 2x: i pixel
    // corrispondono alle zone note dell'immagine sorgente.
    expect(isNearColor(pixelAt(image, 12, 12), [220, 38, 38, 255], 22)).toBe(true);
    expect(isNearColor(pixelAt(image, 500, 300), [245, 158, 11, 255], 28)).toBe(true);
    expect(isNearColor(pixelAt(image, 700, 200), [234, 88, 12, 255], 28)).toBe(true);

    await hoverAndShowToolbar(page, page.locator('#raster-image'));
    await toolbarButton(page, 'copy-png').click();
    await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('PNG copiato negli appunti (2x, 960×540 px)');
    const clipboard = await readClipboardPng(page);
    expect([clipboard.image.width, clipboard.image.height]).toEqual([960, 540]);
    expect(isNearColor(pixelAt(clipboard.image, 12, 12), [220, 38, 38, 255], 22)).toBe(true);
    await page.close();
  });

  test('iframe same-origin: rileva l’SVG interno, esporta SVG vettoriale e PNG', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/iframe-same.html`);
    await waitForExtensionMarker(page);
    const frame = page.frameLocator('#same-frame');
    const innerSvg = frame.locator('#frame-chart');
    await expect(innerSvg).toHaveCount(1);
    await expect(innerSvg).toHaveAttribute('data-cge-candidate', 'svg');
    await expect(page.locator('#same-frame')).not.toHaveAttribute('data-cge-candidate', /.*/);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(0);

    await innerSvg.hover();
    await expectToolbarVisible(page);
    await expect(toolbarButton(page, 'download-svg')).toBeVisible();
    const position = await toolbar(page).boundingBox();
    expect(position).not.toBeNull();
    expect(position!.x).toBeGreaterThan(0);
    expect(position!.y).toBeGreaterThan(0);
    expect(position!.x + position!.width).toBeLessThanOrEqual(1200);
    expect(position!.y + position!.height).toBeLessThanOrEqual(900);

    const svgDownload = await clickDownload(page, 'download-svg');
    expect(svgDownload.suggestedFilename()).toMatch(/^chatgpt-graph-grafico-incorporato-\d{8}-\d{6}\.svg$/);
    const svgText = await readFile((await svgDownload.path())!, 'utf8');
    expect(svgText).toMatch(/<svg[^>]*\bwidth="440"/);
    expect(svgText).toMatch(/<svg[^>]*\bheight="240"/);
    expect(svgText).toMatch(/viewBox="0 0 440 240"/);
    expect(svgText).toContain('fill: rgb(239, 68, 68)');
    expect(svgText).toContain('Iframe 2026');
    const rendered = await readPng(await sharp(Buffer.from(svgText)).png().toBuffer());
    expect([rendered.width, rendered.height]).toEqual([440, 240]);
    expect(isNearColor(pixelAt(rendered, 70, 170), [239, 68, 68, 255], 8)).toBe(true);

    await innerSvg.hover();
    await expectToolbarVisible(page);
    const pngDownload = await clickDownload(page, 'download-png');
    const png = await readPng((await pngDownload.path())!);
    expect([png.width, png.height]).toEqual([880, 480]);
    expect(isNearColor(pixelAt(png, 140, 340), [239, 68, 68, 255], 8)).toBe(true);
    expect(isNearColor(pixelAt(png, 2, 2), [255, 255, 255, 255], 4)).toBe(true);
    await page.close();
  });

  test('iframe cross-origin: limitazione segnalata, nessun SVG, cattura dell’area visibile', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/iframe-cross.html`);
    await waitForExtensionMarker(page);
    const inner = page.frameLocator('#cross-frame').getByText('Cross-origin 2026');
    await expect(inner).toBeVisible();
    await expect(page.locator('#cross-frame')).toHaveAttribute('data-cge-candidate', 'iframe');
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);

    await page.locator('#cross-frame').scrollIntoViewIfNeeded();
    await page.locator('#cross-frame').hover({ position: { x: 4, y: 4 } });
    await expectToolbarVisible(page);
    await expect(toolbarButton(page, 'download-svg')).toBeHidden();
    const limit = page.locator('[data-cge-limit]');
    await expect(limit).toBeVisible();
    await expect(limit).toContainText('Solo area visibile');
    await expect(limit).toHaveAttribute('title', /cross-origin/i);
    await expect(toolbar(page)).toHaveAttribute('aria-label', /Grafico interattivo cross-origin/);

    const download = await clickDownload(page, 'download-png');
    expect(download.suggestedFilename()).toMatch(/^chatgpt-graph-grafico-interattivo-cross-origin-\d{8}-\d{6}\.png$/);
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([960, 560]);
    // Sfondo azzurro dell'iframe, sfera arancione in alto a sinistra, angolo giallo in basso a destra.
    expect(isNearColor(pixelAt(image, 100, 300), [14, 165, 233, 255], 18)).toBe(true);
    expect(isNearColor(pixelAt(image, 168, 152), [249, 115, 22, 255], 26)).toBe(true);
    expect(isNearColor(pixelAt(image, 880, 490), [253, 224, 71, 255], 24)).toBe(true);
    await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('PNG scaricato');
    await page.close();
  });

  test('elemento tagliato da un antenato overflow:hidden: errore leggibile, nessun PNG tagliato', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/clipped.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#clipped-chart')).toHaveAttribute('data-cge-candidate', 'html');

    // Punta sulla porzione visibile del grafico.
    const box = await page.locator('#clipped-chart').boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + 120, box!.y + 40);
    await expect(toolbar(page)).toHaveAttribute('data-visible', 'true');
    let downloads = 0;
    page.on('download', () => {
      downloads += 1;
    });
    await page.locator('[data-cge-action="download-png"]').click();
    const errorToast = page.locator('[data-cge-toast="error"]').last();
    await expect(errorToast).toContainText('Errore:', { timeout: 8000 });
    await expect(errorToast).toContainText('non è completamente visibile');
    await page.waitForTimeout(500);
    expect(downloads).toBe(0);
    await page.close();
  });
});
