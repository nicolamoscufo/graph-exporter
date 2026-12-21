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
  expectToolbarHidden,
  expectToolbarVisible,
  readClipboardPng,
  toolbar,
  toolbarButton,
} from '../helpers/ui';

let session: ExtensionSession;

async function relativeBarCenter(page: Page, containerSelector: string, barSelector: string): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ([container, bar]) => {
      const cr = document.querySelector(container!)!.getBoundingClientRect();
      const br = document.querySelector(bar!)!.getBoundingClientRect();
      return { x: br.left - cr.left + br.width / 2, y: br.top - cr.top + br.height / 2 };
    },
    [containerSelector, barSelector],
  );
}

test.describe('Selezione manuale', () => {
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

  test('elemento non riconosciuto: evidenziazione, click, export PNG, clipboard e chiusura con Esc', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/manual.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(0);

    await startManualViaWorker(session.serviceWorker);
    const hud = page.locator('[data-cge-manual-hud]');
    await expect(hud).toBeVisible();
    await expect(page.locator('[data-cge-manual]')).toHaveAttribute('data-mode', 'element');
    await expect(page.locator('[data-cge-mode="element"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(hud).toContainText('Passa il mouse e clicca un elemento');

    const mystery = page.locator('#mystery-viz');
    const targetBox = await mystery.boundingBox();
    expect(targetBox).not.toBeNull();
    // Un punto sul padding del contenitore (non sopra una barra figlia).
    await mystery.hover({ position: { x: 10, y: 10 } });
    const pick = page.locator('[data-cge-pick-box]');
    await expect(pick).toBeVisible();
    const pickBox = await pick.boundingBox();
    expect(pickBox).not.toBeNull();
    expect(Math.abs(pickBox!.x - targetBox!.x)).toBeLessThan(2.5);
    expect(Math.abs(pickBox!.y - targetBox!.y)).toBeLessThan(2.5);
    expect(Math.abs(pickBox!.width - targetBox!.width)).toBeLessThan(2.5);
    expect(Math.abs(pickBox!.height - targetBox!.height)).toBeLessThan(2.5);

    // Il click seleziona l'elemento senza attivare il listener della pagina.
    await mystery.click({ position: { x: 10, y: 10 } });
    await expect(hud).toBeHidden();
    await expectToolbarVisible(page);
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Vista creativa');
    await expect(toolbarButton(page, 'download-svg')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.dataset.manualClicked ?? null)).toBeNull();

    const barThree = await relativeBarCenter(page, '#mystery-viz', '#mystery-viz .mystery-bar--3');
    const download = await clickDownload(page, 'download-png');
    expect(download.suggestedFilename()).toMatch(/^chatgpt-graph-vista-creativa-\d{8}-\d{6}\.png$/);
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([840, 480]);
    // Sfondo blu scuro #172554 e barra con gradiente sky→indigo.
    expect(isNearColor(pixelAt(image, 16, 200), [23, 37, 84, 255], 8)).toBe(true);
    expect(isNearColor(pixelAt(image, barThree.x * 2, barThree.y * 2), [78, 146, 245, 255], 26)).toBe(true);
    expect(pixelAt(image, 2, 2)[3]).toBe(255);

    // La selezione manuale resta fissata: toolbar ancora visibile e copia negli appunti.
    await expectToolbarVisible(page);
    await toolbarButton(page, 'copy-png').click();
    await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('PNG copiato negli appunti (2x, 840×480 px)');
    const clipboard = await readClipboardPng(page);
    expect([clipboard.image.width, clipboard.image.height]).toEqual([840, 480]);
    expect(isNearColor(pixelAt(clipboard.image, barThree.x * 2, barThree.y * 2), [78, 146, 245, 255], 26)).toBe(true);

    await page.keyboard.press('Escape');
    await expectToolbarHidden(page);
    await expect(page.locator('#cge-root')).toHaveCount(1);
    await page.close();
  });

  test('SVG sotto soglia: la selezione manuale consente l’export vettoriale', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/manual.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(0);

    await startManualViaWorker(session.serviceWorker);
    const smallSvg = page.locator('#small-manual-svg');
    await smallSvg.hover();
    await smallSvg.click();
    await expect(page.locator('[data-cge-manual-hud]')).toBeHidden();
    await expectToolbarVisible(page);
    await expect(toolbarButton(page, 'download-svg')).toBeVisible();
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Mini diagramma');

    const svgDownload = await clickDownload(page, 'download-svg');
    expect(svgDownload.suggestedFilename()).toMatch(/^chatgpt-graph-mini-diagramma-\d{8}-\d{6}\.svg$/);
    const svgText = await readFile((await svgDownload.path())!, 'utf8');
    expect(svgText).toMatch(/<svg[^>]*\bwidth="120"/);
    expect(svgText).toMatch(/<svg[^>]*\bheight="70"/);
    expect(svgText).toContain('viewBox="0 0 120 70"');
    expect(svgText).toContain('fill: rgb(239, 68, 68)');
    expect(svgText).toContain('fill: rgb(59, 130, 246)');
    const rendered = await readPng(await sharp(Buffer.from(svgText)).png().toBuffer());
    expect([rendered.width, rendered.height]).toEqual([120, 70]);
    expect(isNearColor(pixelAt(rendered, 34, 35), [239, 68, 68, 255], 8)).toBe(true);
    expect(isNearColor(pixelAt(rendered, 80, 35), [59, 130, 246, 255], 8)).toBe(true);

    const pngDownload = await clickDownload(page, 'download-png');
    const png = await readPng((await pngDownload.path())!);
    expect([png.width, png.height]).toEqual([240, 140]);
    expect(isNearColor(pixelAt(png, 68, 70), [239, 68, 68, 255], 8)).toBe(true);

    await page.keyboard.press('Escape');
    await expectToolbarHidden(page);
    await page.close();
  });

  test('area: modalità Area, trascinamento con evidenziazione, export PNG, annullamento su scroll', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/manual.html`);
    await waitForExtensionMarker(page);
    await startManualViaWorker(session.serviceWorker);

    const areaButton = page.locator('[data-cge-mode="area"]');
    await expect(areaButton).toBeVisible();
    await areaButton.click();
    await expect(areaButton).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-cge-mode="element"]')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('[data-cge-manual]')).toHaveAttribute('data-mode', 'area');
    await expect(page.locator('[data-cge-manual-hud]')).toContainText('Trascina per selezionare un’area');

    const target = page.locator('#area-target');
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    expect(box).not.toBeNull();
    const startX = box!.x + 8;
    const startY = box!.y + 8;
    const endX = box!.x + box!.width - 8;
    const endY = box!.y + box!.height - 8;

    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move((startX + endX) / 2, (startY + endY) / 2, { steps: 5 });
    await page.mouse.move(endX, endY, { steps: 5 });
    const areaBox = page.locator('[data-cge-area-box]');
    await expect(areaBox).toBeVisible();
    const dragBox = await areaBox.boundingBox();
    expect(dragBox).not.toBeNull();
    expect(Math.abs(dragBox!.width - (endX - startX))).toBeLessThan(2.5);
    expect(Math.abs(dragBox!.height - (endY - startY))).toBeLessThan(2.5);
    await expect(page.locator('[data-cge-area-size]')).toContainText('×');
    const widthCss = dragBox!.width;
    const heightCss = dragBox!.height;
    await page.mouse.up();

    await expect(page.locator('[data-cge-manual-hud]')).toBeHidden();
    await expectToolbarVisible(page);
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Area selezionata');
    await expect(toolbarButton(page, 'download-svg')).toBeHidden();

    const download = await clickDownload(page, 'download-png');
    expect(download.suggestedFilename()).toMatch(/^chatgpt-graph-area-selezionata-\d{8}-\d{6}\.png$/);
    const image = await readPng((await download.path())!);
    const expectedWidth = Math.round(widthCss * 2);
    const expectedHeight = Math.round(heightCss * 2);
    expect([image.width, image.height]).toEqual([expectedWidth, expectedHeight]);
    // Gradiente arancione→rosa→viola: in alto a sinistra è arancione.
    expect(isNearColor(pixelAt(image, 6, 6), [249, 115, 22, 255], 24)).toBe(true);
    // Cerchio giallo in basso a destra (#fde047), relativo all'area ritagliata.
    const swatchX = (box!.width - 54 - 8) * 2;
    const swatchY = (box!.height - 54 - 8) * 2;
    expect(swatchX).toBeGreaterThan(20);
    expect(swatchY).toBeGreaterThan(20);
    expect(isNearColor(pixelAt(image, swatchX, swatchY), [253, 224, 71, 255], 18)).toBe(true);
    expect(pixelAt(image, 2, 2)[3]).toBe(255);

    // Scorrimento con area fissata: selezione annullata con notifica.
    await expectToolbarVisible(page);
    await page.mouse.move(600, 420);
    await page.mouse.wheel(0, 260);
    await expectToolbarHidden(page);
    await expect(page.locator('[data-cge-toast="info"]').last()).toContainText('Selezione area annullata dopo lo scorrimento');
    await page.close();
  });

  test('HUD: Annulla, Esc e avvio ripetuto non duplicano overlay o toolbar', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/manual.html`);
    await waitForExtensionMarker(page);

    await startManualViaWorker(session.serviceWorker);
    await startManualViaWorker(session.serviceWorker);
    await expect(page.locator('[data-cge-manual-hud]')).toBeVisible();
    await expect(page.locator('#cge-root')).toHaveCount(1);
    await expect(page.locator('[data-cge-manual]')).toHaveCount(1);
    await expect(toolbar(page)).toHaveCount(1);

    await page.keyboard.press('Escape');
    await expect(page.locator('[data-cge-manual-hud]')).toBeHidden();
    await expectToolbarHidden(page);

    await startManualViaWorker(session.serviceWorker);
    await expect(page.locator('[data-cge-manual-hud]')).toBeVisible();
    await page.locator('[data-cge-cancel]').click();
    await expect(page.locator('[data-cge-manual-hud]')).toBeHidden();
    await expect(page.locator('#cge-root')).toHaveCount(1);
    await expect(toolbar(page)).toHaveCount(1);
    await page.close();
  });
});
