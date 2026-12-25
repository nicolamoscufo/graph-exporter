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

async function wrapperBox(page: Page, selector: string): Promise<{ width: number; height: number }> {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`Bounding box non disponibile per ${selector}`);
  return { width: box.width, height: box.height };
}

test.describe('Grafici vettoriali dentro wrapper HTML: estrazione SVG e selettore area', () => {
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

  test('wrapper HTML con SVG: default Card, il selettore area permette il solo SVG vettoriale', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/wrapped-diagram.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#wrapped-diagram')).toHaveAttribute('data-cge-candidate', 'html');
    await expect(page.locator('#inner-diagram')).not.toHaveAttribute('data-cge-candidate', /.*/);
    await expect(page.locator('#cge-root')).toHaveCount(1);

    await page.locator('#inner-diagram').hover();
    await expectToolbarVisible(page);
    const area = page.locator('[data-cge-scope]');
    await expect(area).toHaveAttribute('data-cge-scope-current', 'wrapper');
    await expect(toolbarButton(page, 'download-svg')).toBeHidden();
    await toolbarButton(page, 'copy-png').click();
    await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('PNG copiato');
    const cardCopy = await readClipboardPng(page);
    const bounds = await wrapperBox(page, '#wrapped-diagram');
    expect([cardCopy.image.width, cardCopy.image.height]).toEqual([Math.round(bounds.width * 2), Math.round(bounds.height * 2)]);
    await hoverAndShowToolbar(page, page.locator('#inner-diagram'));
    await area.click();
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Rete neurale');
    await expect(toolbarButton(page, 'download-svg')).toBeVisible();
    await expect(toolbarButton(page, 'download-svg')).toHaveAttribute('title', /vettoriale/);
    await expect(page.locator('[data-cge-limit]')).toBeHidden();

    // PNG dal solo SVG (480×280 CSS × 2), non dalla card HTML.
    const download = await clickDownload(page, 'download-png');
    expect(download.suggestedFilename()).toMatch(/^chatgpt-graph-rete-neurale-\d{8}-\d{6}\.png$/);
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([960, 560]);
    expect(isNearColor(pixelAt(image, 6, 6), [11, 18, 32, 255], 6)).toBe(true);
    expect(isNearColor(pixelAt(image, 92, 140), [139, 92, 246, 255], 14)).toBe(true);
    expect(isNearColor(pixelAt(image, 420, 266), [139, 92, 246, 255], 14)).toBe(false);

    // Copia PNG: stesso SVG vettoriale negli appunti.
    await hoverAndShowToolbar(page, page.locator('#inner-diagram'));
    await toolbarButton(page, 'copy-png').click();
    await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('PNG copiato negli appunti');
    const clipboard = await readClipboardPng(page);
    expect([clipboard.image.width, clipboard.image.height]).toEqual([960, 560]);
    expect(isNearColor(pixelAt(clipboard.image, 92, 140), [139, 92, 246, 255], 14)).toBe(true);

    // Scarica SVG: vettoriale interno (senza titolo/etichette/pulsanti HTML del wrapper).
    await hoverAndShowToolbar(page, page.locator('#inner-diagram'));
    const svgDownload = await clickDownload(page, 'download-svg');
    expect(svgDownload.suggestedFilename()).toMatch(/^chatgpt-graph-rete-neurale-\d{8}-\d{6}\.svg$/);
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

    // Selettore area: Solo grafico → Card (wrapper HTML, cattura) → Solo grafico.
    await hoverAndShowToolbar(page, page.locator('#inner-diagram'));
    const scopeButton = page.locator('[data-cge-scope]');
    await expect(scopeButton).toBeVisible();
    await expect(scopeButton).toContainText('Card');
    await expect(scopeButton).toHaveAttribute('data-cge-scope-current', 'graphic');
    await expect(scopeButton).toHaveAttribute('data-cge-scope-next', 'wrapper');
    await scopeButton.click();
    await expect(scopeButton).toHaveAttribute('data-cge-scope-current', 'wrapper');
    await expect(scopeButton).toHaveAttribute('data-cge-scope-next', 'graphic');
    await expect(scopeButton).toContainText('Solo grafico');
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Diagramma rete neurale');
    await expect(toolbarButton(page, 'download-svg')).toBeHidden();
    const wrapper = await wrapperBox(page, '#wrapped-diagram');
    const cardDownload = await clickDownload(page, 'download-png');
    const cardImage = await readPng((await cardDownload.path())!);
    expect([cardImage.width, cardImage.height]).toEqual([
      Math.round(wrapper.width * 2),
      Math.round(wrapper.height * 2),
    ]);
    const headerLight = countRegion(cardImage, 60, 40, 1100, 130, [248, 250, 252], 30);
    expect(headerLight).toBeGreaterThan(120);
    const footerText = countRegion(
      cardImage,
      60,
      cardImage.height - 120,
      cardImage.width - 60,
      cardImage.height - 20,
      [148, 163, 184],
      34,
    );
    expect(footerText).toBeGreaterThan(60);
    await scopeButton.click();
    await expect(scopeButton).toHaveAttribute('data-cge-scope-current', 'graphic');
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Rete neurale');
    await expect(toolbarButton(page, 'download-svg')).toBeVisible();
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

  test('wrapper annidati: default Card interna, poi SVG e Contenitore esterno nel selettore area', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/wrapped-nested.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#inner-card')).toHaveAttribute('data-cge-candidate', 'html');
    await expect(page.locator('#nested-card-svg')).not.toHaveAttribute('data-cge-candidate', /.*/);
    await expect(page.locator('#outer-vis')).not.toHaveAttribute('data-cge-candidate', /.*/);

    await page.locator('#nested-card-svg').hover();
    await expectToolbarVisible(page);
    const scopeButton = page.locator('[data-cge-scope]');
    await expect(scopeButton).toHaveAttribute('data-cge-scope-current', 'wrapper');
    await expect(scopeButton).toHaveAttribute('data-cge-scope-next', 'graphic');
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Card grafico annidata');
    const cardBox = await wrapperBox(page, '#inner-card');
    const cardDownload = await clickDownload(page, 'download-png');
    const cardImage = await readPng((await cardDownload.path())!);
    expect([cardImage.width, cardImage.height]).toEqual([
      Math.round(cardBox.width * 2),
      Math.round(cardBox.height * 2),
    ]);
    expect(cardImage.width).toBeLessThan(1200);
    expect(isNearColor(pixelAt(cardImage, 20, 20), [11, 18, 32, 255], 6)).toBe(true);
    await scopeButton.click();
    await expect(scopeButton).toHaveAttribute('data-cge-scope-current', 'graphic');
    await expect(scopeButton).toContainText('Contenitore esterno');
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Grafico annidato');
    await expect(toolbarButton(page, 'download-svg')).toBeVisible();
    const download = await clickDownload(page, 'download-png');
    const image = await readPng((await download.path())!);
    // Solo l'SVG interno (500×220 CSS × 2), non la card da 560 px né il wrapper esterno da 860 px.
    expect([image.width, image.height]).toEqual([1000, 440]);
    expect(isNearColor(pixelAt(image, 20, 20), [11, 18, 32, 255], 6)).toBe(true);
    expect(countRegion(image, 780, 60, 960, 200, [139, 92, 246], 30)).toBeGreaterThan(100);

    await scopeButton.click();
    await expect(scopeButton).toHaveAttribute('data-cge-scope-current', 'container');
    await expect(scopeButton).toHaveAttribute('data-cge-scope-next', 'wrapper');
    await scopeButton.click();
    await expect(scopeButton).toHaveAttribute('data-cge-scope-current', 'wrapper');
    await page.close();
  });

  test('selezione manuale: cliccando il wrapper si esporta l’intera card evidenziata', async () => {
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
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Diagramma rete neurale');
    await expect(toolbarButton(page, 'download-svg')).toBeHidden();
    const download = await clickDownload(page, 'download-png');
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([Math.round(wrapperBox!.width * 2), Math.round(wrapperBox!.height * 2)]);
    await page.close();
  });
});
