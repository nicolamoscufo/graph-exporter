import { expect, test } from '@playwright/test';
import {
  BASE_URL,
  launchExtension,
  resetSettings,
  waitForExtensionMarker,
  type ExtensionSession,
} from '../helpers/extension';
import { isNearColor, pixelAt, readPng } from '../helpers/png';
import { clickDownload, expectToolbarVisible, toolbar, toolbarButton } from '../helpers/ui';

let session: ExtensionSession;

test.describe('Robustezza del rilevamento automatico', () => {
  test.beforeAll(async () => {
    session = await launchExtension({ viewport: { width: 1200, height: 900 } });
  });

  test.afterAll(async () => {
    await session.close();
  });

  test.beforeEach(async () => {
    await resetSettings(session.serviceWorker);
  });

  test('fallback fuori dai messaggi assistant: rileva l’anteprima Canvas e ignora l’immagine caricata dall’utente', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/preview-outside.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1, { timeout: 5000 });
    await expect(page.locator('#outside-preview')).toHaveAttribute('data-cge-candidate', 'html');
    await expect(page.locator('#outside-svg')).not.toHaveAttribute('data-cge-candidate', /.*/);
    await expect(page.locator('img.user-upload')).not.toHaveAttribute('data-cge-candidate', /.*/);

    await page.locator('#outside-svg').hover();
    await expectToolbarVisible(page);
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Anteprima grafico esterno');
    const wrapper = (await page.locator('#outside-preview').boundingBox())!;
    const card = await clickDownload(page, 'download-png');
    const png = await readPng((await card.path())!);
    expect([png.width, png.height]).toEqual([wrapper.width * 2, wrapper.height * 2]);
    await page.locator('#outside-svg').hover();
    await page.locator('[data-cge-scope]').click();
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Grafico anteprima');
    await expect(toolbarButton(page, 'download-svg')).toBeVisible();
    const download = await clickDownload(page, 'download-png');
    const image = await readPng((await download.path())!);
    // Solo l'SVG interno (480×220 CSS × 2), non il wrapper esterno da 520 px.
    expect([image.width, image.height]).toEqual([960, 440]);
    expect(isNearColor(pixelAt(image, 24, 24), [11, 18, 32, 255], 6)).toBe(true);
    expect(isNearColor(pixelAt(image, 180, 310), [239, 68, 68, 255], 12)).toBe(true);
    await page.close();
  });

  test('pointermove: la toolbar compare anche senza pointerenter, con il puntatore già dentro il wrapper', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/spa.html?view=empty`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(0);

    // Inserisce dinamicamente un wrapper con SVG mentre il puntatore è già
    // nella sua area: non viene emesso alcun pointerenter sul wrapper.
    await page.evaluate(() => {
      const wrap = document.createElement('div');
      wrap.className = 'chart-wrapper';
      wrap.id = 'dynamic-wrap';
      wrap.setAttribute('aria-label', 'Grafico dinamico');
      wrap.style.cssText =
        'position:fixed;left:80px;top:140px;width:440px;height:260px;padding:20px;border-radius:16px;background:#0b1220;z-index:20;box-sizing:border-box';
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.id = 'dynamic-svg';
      svg.setAttribute('viewBox', '0 0 400 220');
      svg.setAttribute('width', '400');
      svg.setAttribute('height', '220');
      svg.style.cssText = 'display:block;width:400px;height:220px';
      svg.innerHTML =
        '<rect x="20" y="120" width="80" height="80" rx="10" fill="#ef4444"/><rect x="150" y="70" width="80" height="130" rx="10" fill="#3b82f6"/><rect x="280" y="30" width="80" height="170" rx="10" fill="#22c55e"/>';
      wrap.appendChild(svg);
      document.querySelector('[data-message-author-role="assistant"]')!.appendChild(wrap);
    });

    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1, { timeout: 5000 });
    await expect(page.locator('#dynamic-wrap')).toHaveAttribute('data-cge-candidate', 'html');
    await expect(page.locator('#dynamic-svg')).not.toHaveAttribute('data-cge-candidate', /.*/);

    // Solo pointermove (nessun pointerenter/over): deve mostrare la toolbar.
    await page.evaluate(() => {
      const svg = document.getElementById('dynamic-svg')!;
      svg.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          composed: true,
          pointerType: 'mouse',
          clientX: 300,
          clientY: 260,
        }),
      );
    });
    await expectToolbarVisible(page);
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Grafico dinamico');

    // Un secondo pointermove dentro lo stesso candidato non duplica la toolbar.
    await page.evaluate(() => {
      document.getElementById('dynamic-svg')!.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          composed: true,
          pointerType: 'mouse',
          clientX: 320,
          clientY: 280,
        }),
      );
    });
    await expect(toolbar(page)).toHaveCount(1);
    await expect(page.locator('#cge-root')).toHaveCount(1);
    await page.close();
  });

  test('iframe generico dentro una risposta dell’assistente: rilevato anche senza titolo o classe da grafico', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/iframe-generic.html`);
    await waitForExtensionMarker(page);
    await expect(page.frameLocator('#generic-frame').getByText('Cross-origin 2026')).toBeVisible();
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#generic-frame')).toHaveAttribute('data-cge-candidate', 'iframe');

    await page.locator('#generic-frame').hover({ position: { x: 4, y: 4 } });
    await expectToolbarVisible(page);
    await expect(toolbar(page)).toHaveAttribute('aria-label', 'Esporta Contenuto incorporato');
    await expect(toolbarButton(page, 'download-svg')).toBeHidden();
    await expect(page.locator('[data-cge-limit]')).toContainText('Solo area visibile');
    const download = await clickDownload(page, 'download-png');
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([960, 560]);
    expect(isNearColor(pixelAt(image, 600, 400), [14, 165, 233, 255], 18)).toBe(true);
    await page.close();
  });
});
