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
  toolbar,
  toolbarButton,
} from '../helpers/ui';

let session: ExtensionSession;

const BAND_COLORS: Array<[string, [number, number, number]]> = [
  ['#ef4444', [239, 68, 68]],
  ['#f97316', [249, 115, 22]],
  ['#f59e0b', [245, 158, 11]],
  ['#22c55e', [34, 197, 94]],
  ['#10b981', [16, 185, 129]],
  ['#06b6d4', [6, 182, 212]],
  ['#3b82f6', [59, 130, 246]],
  ['#6366f1', [99, 102, 241]],
  ['#8b5cf6', [139, 92, 246]],
  ['#d946ef', [217, 70, 239]],
  ['#ec4899', [236, 72, 153]],
  ['#f43f5e', [244, 63, 94]],
  ['#64748b', [100, 116, 139]],
];

test.describe('Cattura a riquadri di elementi più grandi della viewport', () => {
  test.beforeAll(async () => {
    session = await launchExtension({ viewport: { width: 900, height: 700 } });
  });

  test.afterAll(async () => {
    await session.close();
  });

  test.beforeEach(async () => {
    await resetSettings(session.serviceWorker);
  });

  test('elemento 560×1300 in contenitore scrollabile con header e composer fissi: stitching senza sovrapposizioni', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/tall-capture.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#tall-chart')).toHaveAttribute('data-cge-candidate', 'html');

    const box = await page.locator('#tall-chart').boundingBox();
    expect(box).not.toBeNull();
    // Punta su una porzione visibile del grafico, sotto l'header fisso.
    const hoverX = box!.x + box!.width / 2;
    const hoverY = Math.max(box!.y + 40, 90);
    expect(hoverY).toBeLessThan(640);
    await page.mouse.move(hoverX, hoverY);
    await expectToolbarVisible(page);
    await expect(toolbar(page)).toHaveAttribute('aria-label', /Grafico alto a strisce/);
    await expect(toolbarButton(page, 'download-svg')).toBeHidden();

    expect(await page.evaluate(() => getComputedStyle(document.getElementById('mock-header')!).opacity)).toBe('1');
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('mock-composer')!).opacity)).toBe('1');
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('absolute-overlay')!).opacity)).toBe('1');

    const download = await clickDownload(page, 'download-png');
    expect(download.suggestedFilename()).toMatch(/^chatgpt-graph-grafico-alto-a-strisce-\d{8}-\d{6}\.png$/);
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([1120, 2600]);

    // Tutte le 13 bande da 100 px CSS sono presenti, alla posizione e colore attesi.
    for (let index = 0; index < BAND_COLORS.length; index += 1) {
      const [, color] = BAND_COLORS[index]!;
      const cssX = 420; // lontano dalle etichette centrali e dal bordo sinistro decorato
      const cssY = index * 100 + 50;
      expect(isNearColor(pixelAt(image, cssX * 2, cssY * 2), [...color, 255], 10), `banda ${index}`).toBe(true);
    }
    // Il primo pixel in alto è la banda rossa, non l'header fisso (#202123).
    expect(isNearColor(pixelAt(image, 420 * 2, 2), [239, 68, 68, 255], 10)).toBe(true);
    // L'ultimo pixel in basso è la banda grigio-blu, non il composer fisso (#111827).
    expect(isNearColor(pixelAt(image, 420 * 2, 2597), [100, 116, 139, 255], 10)).toBe(true);
    // Attorno alla giunzione tra i due riquadri (y CSS 700) non ci sono righe bianche o salti.
    expect(isNearColor(pixelAt(image, 420 * 2, 699.5 * 2), [59, 130, 246, 255], 10)).toBe(true);
    expect(isNearColor(pixelAt(image, 420 * 2, 700.5 * 2), [99, 102, 241, 255], 10)).toBe(true);
    for (let pngY = 1388; pngY <= 1412; pngY += 1) {
      const pixel = pixelAt(image, 420 * 2, pngY);
      const isBlue = isNearColor(pixel, [59, 130, 246, 255], 12);
      const isIndigo = isNearColor(pixel, [99, 102, 241, 255], 12);
      expect(isBlue || isIndigo, `pixel y=${pngY}: ${pixel.join(',')}`).toBe(true);
    }

    // Anche la fascia con position:absolute in basso (non rilevata come
    // fixed/sticky) viene nascosta dinamicamente: la banda 6 resta blu.
    expect(isNearColor(pixelAt(image, 420 * 2, 670 * 2), [59, 130, 246, 255], 10)).toBe(true);
    expect(isNearColor(pixelAt(image, 420 * 2, 684 * 2), [59, 130, 246, 255], 10)).toBe(true);
    // L'overlay assoluto con pointer-events:none (y CSS 560..580) non copre
    // la banda 5 ciano: viene rilevato abilitando temporaneamente il puntatore.
    expect(isNearColor(pixelAt(image, 420 * 2, 570 * 2), [6, 182, 212, 255], 10)).toBe(true);
    expect(isNearColor(pixelAt(image, 420 * 2, 570 * 2), [168, 85, 247, 255], 10)).toBe(false);

    // Header, composer e overlay assoluto vengono ripristinati dopo la cattura.
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('mock-header')!).opacity)).toBe('1');
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('mock-composer')!).opacity)).toBe('1');
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('absolute-overlay')!).opacity)).toBe('1');
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('none-overlay')!).pointerEvents)).toBe('none');
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('none-overlay')!).opacity)).toBe('1');
    await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('PNG scaricato');
    await page.close();
  });

  test('grafico 400×900 dentro iframe same-origin 480×300: stitching con scroll interno al frame', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/iframe-same-tall.html`);
    await waitForExtensionMarker(page);
    const frame = page.frameLocator('#same-frame-tall');
    const inner = frame.locator('#inner-tall');
    await expect(inner).toHaveCount(1);
    await expect(inner).toHaveAttribute('data-cge-candidate', 'html');
    await expect(page.locator('#same-frame-tall')).not.toHaveAttribute('data-cge-candidate', /.*/);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(0);

    await inner.hover();
    await expectToolbarVisible(page);
    await expect(toolbar(page)).toHaveAttribute('aria-label', /Grafico interno alto/);
    await expect(toolbarButton(page, 'download-svg')).toBeHidden();

    const download = await clickDownload(page, 'download-png');
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([800, 1800]);
    for (let index = 0; index < 9; index += 1) {
      const color = BAND_COLORS[index]![1];
      const cssX = 330;
      const cssY = index * 100 + 50;
      expect(isNearColor(pixelAt(image, cssX * 2, cssY * 2), [...color, 255], 10), `banda interna ${index}`).toBe(true);
    }
    // Bordo superiore e inferiore del grafico interno, senza parti tagliate.
    expect(isNearColor(pixelAt(image, 330 * 2, 2), [239, 68, 68, 255], 10)).toBe(true);
    expect(isNearColor(pixelAt(image, 330 * 2, 1797), [139, 92, 246, 255], 10)).toBe(true);
    // Controlla l'assenza di righe vuote lungo una colonna continua (salti tra riquadri).
    for (let cssY = 5; cssY < 895; cssY += 7) {
      const pixel = pixelAt(image, 330 * 2, cssY * 2);
      const band = Math.min(8, Math.floor(cssY / 100));
      expect(isNearColor(pixel, [...BAND_COLORS[band]![1], 255], 16), `y=${cssY}: ${pixel.join(',')}`).toBe(true);
    }
    await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('PNG scaricato');
    await page.close();
  });

  test('iframe cross-origin alto 500×1100: cattura a strisce dell’intero riquadro, con nota di limitazione', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/iframe-cross-tall.html`);
    await waitForExtensionMarker(page);
    await expect(page.frameLocator('#cross-frame-tall').getByText('Cross-origin 2026')).toBeVisible();
    await expect(page.locator('#cross-frame-tall')).toHaveAttribute('data-cge-candidate', 'iframe');

    const box = await page.locator('#cross-frame-tall').boundingBox();
    expect(box).not.toBeNull();
    // Un punto sul bordo superiore dell'iframe, visibile nella viewport.
    await page.mouse.move(box!.x + 4, Math.max(box!.y + 4, 70));
    // Se l'iframe parte sotto la viewport, scorri quanto basta per portarne in vista l'inizio.
    if (box!.y + 4 > 690) {
      await page.evaluate(() => window.scrollTo(0, 60));
      const updated = await page.locator('#cross-frame-tall').boundingBox();
      await page.mouse.move(updated!.x + 4, updated!.y + 4);
    }
    await expect(toolbar(page)).toHaveAttribute('aria-label', /Grafico cross-origin alto/);
    await expectToolbarVisible(page);
    await expect(toolbarButton(page, 'download-svg')).toBeHidden();
    await expect(page.locator('[data-cge-limit]')).toContainText('Solo area visibile');

    const download = await clickDownload(page, 'download-png');
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([1000, 2200]);
    // Parte alta: sfera arancione e sfondo azzurro.
    expect(isNearColor(pixelAt(image, 168, 152), [249, 115, 22, 255], 26)).toBe(true);
    expect(isNearColor(pixelAt(image, 600, 600), [14, 165, 233, 255], 18)).toBe(true);
    // Parte bassa (secondo riquadro): angolo giallo in basso a destra e azzurro in basso a sinistra.
    expect(isNearColor(pixelAt(image, 928, 2128), [253, 224, 71, 255], 24)).toBe(true);
    expect(isNearColor(pixelAt(image, 60, 2150), [14, 165, 233, 255], 18)).toBe(true);
    await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('PNG scaricato');
    await page.close();
  });
});
