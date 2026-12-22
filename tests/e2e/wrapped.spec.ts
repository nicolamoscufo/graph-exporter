import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import {
  BASE_URL,
  launchExtension,
  resetSettings,
  startManualViaWorker,
  waitForExtensionMarker,
  type ExtensionSession,
} from '../helpers/extension';
import { isNearColor, pixelAt, readPng } from '../helpers/png';
import {
  clickDownload,
  expectToolbarVisible,
  hoverAndShowToolbar,
  readClipboardPng,
  toolbar,
  toolbarButton,
} from '../helpers/ui';

let session: ExtensionSession;

function countRegion(
  image: Awaited<ReturnType<typeof readPng>>,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  expected: [number, number, number],
  tolerance: number,
): number {
  let count = 0;
  for (let y = Math.max(0, Math.round(y0)); y < Math.min(image.height, Math.round(y1)); y += 1) {
    for (let x = Math.max(0, Math.round(x0)); x < Math.min(image.width, Math.round(x1)); x += 1) {
      if (isNearColor(pixelAt(image, x, y), [...expected, 255], tolerance)) count += 1;
    }
  }
  return count;
}

async function innerPointInWrapper(page: Page, wrapperSelector: string, svgX: number, svgY: number): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ([wrapperSel, sx, sy]) => {
      const wrapper = document.querySelector(wrapperSel as string)!.getBoundingClientRect();
      const svg = document.querySelector('#inner-diagram')!.getBoundingClientRect();
      return {
        x: svg.left - wrapper.left + ((sx as number) * svg.width) / 480,
        y: svg.top - wrapper.top + ((sy as number) * svg.height) / 280,
      };
    },
    [wrapperSelector, svgX, svgY] as const,
  );
}

test.describe('Wrapper completo invece dell’elemento più interno', () => {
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

  test('wrapper HTML con SVG interno: PNG e clipboard catturano tutto il wrapper, SVG esporta il vettoriale interno', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/wrapped-diagram.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#wrapped-diagram')).toHaveAttribute('data-cge-candidate', 'html');
    await expect(page.locator('#inner-diagram')).not.toHaveAttribute('data-cge-candidate', /.*/);
    await expect(page.locator('#cge-root')).toHaveCount(1);

    const wrapperBox = await page.locator('#wrapped-diagram').boundingBox();
    expect(wrapperBox).not.toBeNull();
    const expectedWidth = Math.round(wrapperBox!.width * 2);
    const expectedHeight = Math.round(wrapperBox!.height * 2);
    // Il wrapper è più grande del solo SVG interno (480×280 → 960×560 a 2x).
    expect(expectedWidth).toBeGreaterThan(1400);

    // Hover sull'SVG interno: la toolbar è quella del wrapper completo.
    await page.locator('#inner-diagram').hover();
    await expectToolbarVisible(page);
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Diagramma rete neurale');
    await expect(toolbarButton(page, 'download-svg')).toBeVisible();
    await expect(toolbarButton(page, 'download-svg')).toHaveAttribute('title', /grafico interno/i);
    await expect(page.locator('[data-cge-limit]')).toBeHidden();

    const purple = await innerPointInWrapper(page, '#wrapped-diagram', 46, 70);
    const download = await clickDownload(page, 'download-png');
    expect(download.suggestedFilename()).toMatch(/^chatgpt-graph-diagramma-rete-neurale-\d{8}-\d{6}\.png$/);
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([expectedWidth, expectedHeight]);

    // Sfondo e bordo del wrapper (#0b1220), non il solo SVG.
    expect(isNearColor(pixelAt(image, 24, 24), [11, 18, 32, 255], 6)).toBe(true);
    // Titolo HTML e chip in alto, fuori dall'SVG.
    const headerLight = countRegion(image, 60, 40, 1100, 130, [248, 250, 252], 30);
    expect(headerLight).toBeGreaterThan(120);
    // Etichette HTML "Forward Pass" (blu) e "Backward Pass" (rosso) ai lati dell'SVG.
    const forwardBlue = countRegion(image, 56, 360, 250, 500, [96, 165, 250], 28);
    const backwardRed = countRegion(image, expectedWidth - 250, 360, expectedWidth - 56, 500, [248, 113, 113], 28);
    expect(forwardBlue).toBeGreaterThan(80);
    expect(backwardRed).toBeGreaterThan(80);
    // Cerchio viola dentro l'SVG interno, nella posizione attesa.
    expect(isNearColor(pixelAt(image, purple.x * 2, purple.y * 2), [139, 92, 246, 255], 14)).toBe(true);
    // Pulsanti e footer HTML del wrapper in basso.
    const footerText = countRegion(image, 60, expectedHeight - 120, expectedWidth - 60, expectedHeight - 20, [148, 163, 184], 34);
    expect(footerText).toBeGreaterThan(60);

    // Copia PNG: stesso wrapper completo negli appunti.
    await hoverAndShowToolbar(page, page.locator('#inner-diagram'));
    await toolbarButton(page, 'copy-png').click();
    await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('PNG copiato negli appunti');
    const clipboard = await readClipboardPng(page);
    expect([clipboard.image.width, clipboard.image.height]).toEqual([expectedWidth, expectedHeight]);
    expect(isNearColor(pixelAt(clipboard.image, 24, 24), [11, 18, 32, 255], 6)).toBe(true);
    expect(countRegion(clipboard.image, 56, 360, 250, 500, [96, 165, 250], 28)).toBeGreaterThan(80);

    // Scarica SVG: vettoriale interno (senza titolo/etichette/pulsanti HTML del wrapper).
    await hoverAndShowToolbar(page, page.locator('#inner-diagram'));
    const svgDownload = await clickDownload(page, 'download-svg');
    expect(svgDownload.suggestedFilename()).toMatch(/^chatgpt-graph-diagramma-rete-neurale-\d{8}-\d{6}\.svg$/);
    const svgText = await readFile((await svgDownload.path())!, 'utf8');
    expect(svgText).toMatch(/<svg[^>]*\bwidth="480"/);
    expect(svgText).toMatch(/<svg[^>]*\bheight="280"/);
    expect(svgText).toContain('viewBox="0 0 480 280"');
    expect(svgText).toContain('Layer 1 — W₁');
    expect(svgText).toContain('fill: rgb(139, 92, 246)');
    expect(svgText).not.toContain('Diagramma di esempio');
    expect(svgText).not.toContain('Forward<br');
    const rendered = await readPng(await sharp(Buffer.from(svgText)).png().toBuffer());
    expect([rendered.width, rendered.height]).toEqual([480, 280]);
    expect(isNearColor(pixelAt(rendered, 46, 70), [139, 92, 246, 255], 10)).toBe(true);
    expect(isNearColor(pixelAt(rendered, 6, 6), [11, 18, 32, 255], 6)).toBe(true);

    // Selettore area nella toolbar: passa da Card a Solo grafico e torna a Card.
    await hoverAndShowToolbar(page, page.locator('#inner-diagram'));
    const scopeButton = page.locator('[data-cge-scope]');
    await expect(scopeButton).toBeVisible();
    await expect(scopeButton).toContainText('Solo grafico');
    await expect(scopeButton).toHaveAttribute('data-cge-scope-current', 'wrapper');
    await expect(scopeButton).toHaveAttribute('data-cge-scope-next', 'graphic');
    await scopeButton.click();
    await expect(scopeButton).toHaveAttribute('data-cge-scope-current', 'graphic');
    await expect(scopeButton).toContainText('Card');
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Rete neurale');
    await expect(toolbarButton(page, 'download-svg')).toHaveAttribute('title', /vettoriale/);
    const innerOnly = await clickDownload(page, 'download-png');
    const innerOnlyImage = await readPng((await innerOnly.path())!);
    expect([innerOnlyImage.width, innerOnlyImage.height]).toEqual([960, 560]);
    // Torna alla card completa cliccando di nuovo il selettore area.
    await scopeButton.click();
    await expect(scopeButton).toHaveAttribute('data-cge-scope-current', 'wrapper');
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Diagramma rete neurale');
    await expect(toolbarButton(page, 'download-svg')).toHaveAttribute('title', /grafico interno/i);
    await page.close();
  });

  test('wrapper con due grafici: il contenitore esterno non assorbe, restano due candidati separati', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/wrapped-multi.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(2);
    await expect(page.locator('#multi-wrapper')).not.toHaveAttribute('data-cge-candidate', /.*/);
    await expect(page.locator('#multi-chart-a')).toHaveAttribute('data-cge-candidate', 'html');
    await expect(page.locator('#multi-chart-b')).toHaveAttribute('data-cge-candidate', 'html');

    await hoverAndShowToolbar(page, page.locator('#multi-chart-a'));
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Grafico A');
    const first = await clickDownload(page, 'download-png');
    const firstImage = await readPng((await first.path())!);
    expect([firstImage.width, firstImage.height]).toEqual([840, 480]);

    await hoverAndShowToolbar(page, page.locator('#multi-chart-b'));
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Grafico B');
    const second = await clickDownload(page, 'download-png');
    const secondImage = await readPng((await second.path())!);
    expect([secondImage.width, secondImage.height]).toEqual([840, 480]);
    await page.close();
  });

  test('wrapper annidati: viene scelta la card interna, senza esportare la prosa del contenitore esterno', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/wrapped-nested.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#inner-card')).toHaveAttribute('data-cge-candidate', 'html');
    await expect(page.locator('#outer-vis')).not.toHaveAttribute('data-cge-candidate', /.*/);
    await expect(page.locator('#nested-card-svg')).not.toHaveAttribute('data-cge-candidate', /.*/);

    const cardBox = await page.locator('#inner-card').boundingBox();
    expect(cardBox).not.toBeNull();
    await page.locator('#nested-card-svg').hover();
    await expectToolbarVisible(page);
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Card grafico annidata');
    const download = await clickDownload(page, 'download-png');
    const image = await readPng((await download.path())!);
    // Solo la card interna (560×~280), non il contenitore esterno da 860 px con la prosa.
    expect([image.width, image.height]).toEqual([Math.round(cardBox!.width * 2), Math.round(cardBox!.height * 2)]);
    expect(image.width).toBeLessThan(1200);
    expect(isNearColor(pixelAt(image, 20, 20), [11, 18, 32, 255], 6)).toBe(true);
    // Il viola dell'SVG interno è presente; il testo della card è incluso.
    expect(countRegion(image, 700, 60, 1000, 260, [139, 92, 246], 30)).toBeGreaterThan(100);

    // Ciclo delle aree: Card → Solo grafico → Contenitore esterno → Card.
    await hoverAndShowToolbar(page, page.locator('#nested-card-svg'));
    const scopeButton = page.locator('[data-cge-scope]');
    await expect(scopeButton).toHaveAttribute('data-cge-scope-current', 'wrapper');
    await expect(scopeButton).toContainText('Solo grafico');
    await scopeButton.click();
    await expect(scopeButton).toHaveAttribute('data-cge-scope-current', 'graphic');
    await expect(scopeButton).toContainText('Contenitore esterno');
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Grafico annidato');
    await scopeButton.click();
    await expect(scopeButton).toHaveAttribute('data-cge-scope-current', 'container');
    await expect(scopeButton).toContainText('Card');
    await scopeButton.click();
    await expect(scopeButton).toHaveAttribute('data-cge-scope-current', 'wrapper');
    await expect(scopeButton).toContainText('Solo grafico');
    await page.close();
  });

  test('selezione manuale: cliccando lo sfondo del wrapper viene esportato il wrapper intero, non l’SVG interno', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/wrapped-diagram.html`);
    await waitForExtensionMarker(page);
    await startManualViaWorker(session.serviceWorker);
    const wrapper = page.locator('#wrapped-diagram');
    const wrapperBox = await wrapper.boundingBox();
    expect(wrapperBox).not.toBeNull();
    await wrapper.hover({ position: { x: 14, y: 14 } });
    const pickBox = await page.locator('[data-cge-pick-box]').boundingBox();
    expect(pickBox).not.toBeNull();
    expect(Math.abs(pickBox!.width - wrapperBox!.width)).toBeLessThan(2.5);
    expect(Math.abs(pickBox!.height - wrapperBox!.height)).toBeLessThan(2.5);
    await wrapper.click({ position: { x: 14, y: 14 } });
    await expect(page.locator('[data-cge-manual-hud]')).toBeHidden();
    await expectToolbarVisible(page);
    // Il wrapper manuale è HTML: nessun pulsante SVG (l'SVG interno non sostituisce la selezione).
    await expect(toolbarButton(page, 'download-svg')).toBeHidden();
    const download = await clickDownload(page, 'download-png');
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([
      Math.round(wrapperBox!.width * 2),
      Math.round(wrapperBox!.height * 2),
    ]);
    expect(isNearColor(pixelAt(image, 24, 24), [11, 18, 32, 255], 6)).toBe(true);
    await page.close();
  });
});
