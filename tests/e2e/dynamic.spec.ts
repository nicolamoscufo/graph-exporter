import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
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
  expectToolbarHidden,
  expectToolbarVisible,
  hoverAndShowToolbar,
  toolbar,
  toolbarButton,
} from '../helpers/ui';

let session: ExtensionSession;

function barCenters(page: Page, chartSelector: string): Promise<Record<'one' | 'two' | 'three', { x: number; y: number }>> {
  return page.evaluate((selector) => {
    const chart = document.querySelector(selector)!;
    const cr = chart.getBoundingClientRect();
    const center = (barSelector: string): { x: number; y: number } => {
      const r = document.querySelector(barSelector)!.getBoundingClientRect();
      return { x: r.left - cr.left + r.width / 2, y: r.top - cr.top + r.height / 2 };
    };
    return {
      one: center(`${selector} .html-bar--one`),
      two: center(`${selector} .html-bar--two`),
      three: center(`${selector} .html-bar--three`),
    };
  }, chartSelector);
}

test.describe('Rilevamento dinamico', () => {
  test.beforeAll(async () => {
    session = await launchExtension({ viewport: { width: 1200, height: 900 } });
  });

  test.afterAll(async () => {
    await session.close();
  });

  test.beforeEach(async () => {
    await resetSettings(session.serviceWorker);
  });

  test('streaming simulato: rileva il grafico durante il flusso senza toolbar duplicate', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/streaming.html`, { waitUntil: 'domcontentloaded' });
    await waitForExtensionMarker(page);

    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1, { timeout: 4000 });
    // Il rilevamento deve essere avvenuto mentre lo streaming è ancora attivo.
    expect(await page.evaluate(() => document.body.dataset.streaming)).toBe('true');
    await expect(page.locator('#stream-chart')).toHaveAttribute('data-cge-candidate', 'html');
    await expect(page.locator('#cge-root')).toHaveCount(1);
    await expect(toolbar(page)).toHaveCount(1);

    const centers = await barCenters(page, '#stream-chart');
    await hoverAndShowToolbar(page, page.locator('#stream-chart'));
    const download = await clickDownload(page, 'download-png');
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([840, 480]);
    expect(isNearColor(pixelAt(image, centers.one.x * 2, centers.one.y * 2), [239, 68, 68, 255], 8)).toBe(true);
    expect(isNearColor(pixelAt(image, centers.two.x * 2, centers.two.y * 2), [59, 130, 246, 255], 8)).toBe(true);

    // Attende la fine dello streaming: il grafico resta uno solo e la toolbar è unica.
    await page.waitForFunction(() => document.body.dataset.streaming === 'false', undefined, { timeout: 8000 });
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#cge-root')).toHaveCount(1);
    await expect(toolbar(page)).toHaveCount(1);
    await page.close();
  });

  test('shadow DOM aperto: rileva un grafico creato dopo il primo scan ed esporta SVG/PNG', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/shadow-dom.html`);
    await waitForExtensionMarker(page);
    await page.waitForFunction(() => document.documentElement.dataset.shadowAttached === 'true');

    const shadowChart = page.locator('#shadow-chart');
    await expect(shadowChart).toHaveAttribute('data-cge-candidate', 'svg', { timeout: 5000 });
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#cge-root')).toHaveCount(1);
    await expect(toolbar(page)).toHaveCount(1);

    await hoverAndShowToolbar(page, shadowChart);
    await expect(toolbarButton(page, 'download-svg')).toBeVisible();
    const pngDownload = await clickDownload(page, 'download-png');
    expect(pngDownload.suggestedFilename()).toMatch(/^chatgpt-graph-grafico-in-shadow-dom-\d{8}-\d{6}\.png$/);
    const image = await readPng((await pngDownload.path())!);
    expect([image.width, image.height]).toEqual([840, 440]);
    expect(isNearColor(pixelAt(image, 154, 288), [249, 115, 22, 255], 8)).toBe(true);
    expect(isNearColor(pixelAt(image, 374, 250), [139, 92, 246, 255], 8)).toBe(true);
    expect(isNearColor(pixelAt(image, 594, 220), [16, 185, 129, 255], 8)).toBe(true);
    expect(isNearColor(pixelAt(image, 20, 20), [236, 254, 255, 255], 6)).toBe(true);

    await hoverAndShowToolbar(page, shadowChart);
    const svgDownload = await clickDownload(page, 'download-svg');
    const svgText = await readFile((await svgDownload.path())!, 'utf8');
    expect(svgText).toMatch(/<svg[^>]*\bwidth="420"/);
    expect(svgText).toMatch(/<svg[^>]*\bheight="220"/);
    expect(svgText).toContain('fill: rgb(249, 115, 22)');
    expect(svgText).toContain('Shadow chart');

    await page.waitForTimeout(1100);
    await expect(page.locator('#cge-root')).toHaveCount(1);
    await expect(toolbar(page)).toHaveCount(1);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await page.close();
  });

  test('navigazione SPA: pushState + DOM sostituito, pulizia e nuovo rilevamento senza duplicati', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/spa.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(0);
    await expectToolbarHidden(page);

    await page.locator('#go-chart').click();
    expect(new URL(page.url()).searchParams.get('view')).toBe('chart');
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1, { timeout: 4000 });
    await expect(page.locator('#spa-chart')).toHaveAttribute('data-cge-candidate', 'svg');
    await expect(page.locator('#spa-assistant')).not.toHaveAttribute('data-cge-candidate', /.*/);

    await hoverAndShowToolbar(page, page.locator('#spa-chart'));
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#cge-root')).toHaveCount(1);
    await expect(toolbar(page)).toHaveCount(1);
    const download = await clickDownload(page, 'download-png');
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([920, 480]);
    expect(isNearColor(pixelAt(image, 140, 326), [249, 115, 22, 255], 10)).toBe(true);
    expect(isNearColor(pixelAt(image, 692, 240), [16, 185, 129, 255], 10)).toBe(true);

    // Vista senza grafici: il candidato e la toolbar vengono rimossi.
    await page.locator('#go-empty').click();
    await expect(page.locator('#spa-chart')).toHaveCount(0);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(0, { timeout: 4000 });
    await expectToolbarHidden(page);
    await expect(page.locator('#cge-root')).toHaveCount(1);

    // Ritorno al grafico: un solo candidato, una sola toolbar, una sola roots.
    await page.locator('#go-chart').click();
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1, { timeout: 4000 });
    await hoverAndShowToolbar(page, page.locator('#spa-chart'));
    await expect(page.locator('#cge-root')).toHaveCount(1);
    await expect(toolbar(page)).toHaveCount(1);
    await expect(page.locator('#spa-chart')).toHaveAttribute('tabindex', '0');
    await page.close();
  });

  test('fuori viewport: scorrimento automatico e cattura completa; elemento oversize: cattura a riquadri', async () => {
    const page = await session.context.newPage();
    await page.setViewportSize({ width: 900, height: 700 });
    await page.goto(`${BASE_URL}/offscreen.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(2, { timeout: 5000 });
    await expect(page.locator('#far-chart')).toHaveAttribute('data-cge-candidate', 'html');
    await expect(page.locator('#oversized-chart')).toHaveAttribute('data-cge-candidate', 'html');

    // Posiziona il grafico lontano in modo che sia visibile solo una piccola
    // porzione in basso; l'hover sulla porzione visibile mostra la toolbar.
    const centers = await barCenters(page, '#far-chart');
    await page.evaluate(() => {
      const rect = document.querySelector('#far-chart')!.getBoundingClientRect();
      const absoluteTop = rect.top + window.scrollY;
      window.scrollTo(0, absoluteTop + rect.height - 48);
    });
    await page.waitForTimeout(120);
    const visible = await page.locator('#far-chart').boundingBox();
    expect(visible).not.toBeNull();
    expect(visible!.y).toBeLessThan(0);
    await page.mouse.move(visible!.x + 120, visible!.y + visible!.height - 18);
    await expectToolbarVisible(page);

    const download = await clickDownload(page, 'download-png');
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([840, 480]);
    expect(isNearColor(pixelAt(image, centers.one.x * 2, centers.one.y * 2), [239, 68, 68, 255], 8)).toBe(true);
    expect(isNearColor(pixelAt(image, centers.two.x * 2, centers.two.y * 2), [59, 130, 246, 255], 8)).toBe(true);
    // Il bordo superiore del grafico (sfondo e titolo) è presente: nessun taglio.
    expect(isNearColor(pixelAt(image, 40, 20), [248, 250, 252, 255], 5)).toBe(true);
    expect(
      Array.from({ length: 240 }, (_, i) => pixelAt(image, 40 + i, 46)).some(([r, g, b]) => r < 90 && g < 100 && b < 120),
    ).toBe(true);

    // Elemento più grande della viewport (1200×900 in 900×700): cattura a
    // riquadri (2×2) senza errore e senza tagli, con dimensioni 2400×1800 a 2x.
    await page.locator('#oversized-chart').scrollIntoViewIfNeeded();
    const bigCenters = await barCenters(page, '#oversized-chart');
    const bigBox = await page.locator('#oversized-chart').boundingBox();
    expect(bigBox).not.toBeNull();
    const left = Math.max(bigBox!.x, 0);
    const right = Math.min(bigBox!.x + bigBox!.width, 900);
    const top = Math.max(bigBox!.y, 0);
    const bottom = Math.min(bigBox!.y + bigBox!.height, 700);
    await page.mouse.move((left + right) / 2, (top + bottom) / 2);
    await expect(toolbar(page)).toHaveAttribute('aria-label', /Grafico gigante/);
    await expectToolbarVisible(page);

    const bigDownload = await clickDownload(page, 'download-png');
    const bigImage = await readPng((await bigDownload.path())!);
    expect([bigImage.width, bigImage.height]).toEqual([2400, 1800]);
    expect(isNearColor(pixelAt(bigImage, bigCenters.one.x * 2, bigCenters.one.y * 2), [239, 68, 68, 255], 10)).toBe(true);
    expect(isNearColor(pixelAt(bigImage, bigCenters.two.x * 2, bigCenters.two.y * 2), [59, 130, 246, 255], 10)).toBe(true);
    // Sfondo in alto a sinistra (dentro il bordo arrotondato) e angolo opposto.
    expect(isNearColor(pixelAt(bigImage, 40, 20), [248, 250, 252, 255], 6)).toBe(true);
    await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('PNG scaricato');
    await page.close();
  });
});
