import { expect, test } from '@playwright/test';
import {
  BASE_URL,
  getSettings,
  launchExtension,
  resetSettings,
  setSettings,
  waitForExtensionMarker,
  type ExtensionSession,
} from '../helpers/extension';
import { expectToolbarHidden, expectToolbarVisible, hoverAndShowToolbar, toolbarButton } from '../helpers/ui';

let session: ExtensionSession;

test.describe('Popup impostazioni', () => {
  test.beforeAll(async () => {
    session = await launchExtension({ viewport: { width: 1200, height: 900 } });
  });

  test.afterAll(async () => {
    await session.close();
  });

  test.beforeEach(async () => {
    await resetSettings(session.serviceWorker);
  });

  test('layout compatto, impostazioni persistenti e reazione immediata della toolbar', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/svg-light.html`);
    await waitForExtensionMarker(page);
    await hoverAndShowToolbar(page, page.locator('#sales-chart'));

    const popup = await session.context.newPage();
    const pageErrors: string[] = [];
    popup.on('pageerror', (error) => pageErrors.push(error.message));
    // Il popup reale è largo 352px: emuliamo la stessa viewport nella scheda.
    await popup.setViewportSize({ width: 352, height: 600 });
    await popup.goto(`chrome-extension://${session.extensionId}/popup.html`);
    await expect(popup.locator('h1')).toHaveText('ChatGPT Graph Exporter');

    // Dimensioni del popup: sta nel limite di 600px di Chrome senza scrollbar.
    const metrics = await popup.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      clientWidth: document.documentElement.clientWidth,
      clientHeight: document.documentElement.clientHeight,
    }));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(400);
    expect(metrics.scrollHeight).toBeLessThanOrEqual(600);
    expect(metrics.scrollHeight).toBe(metrics.clientHeight);
    expect(metrics.scrollWidth).toBe(metrics.clientWidth);

    // Valori iniziali (predefiniti).
    await expect(popup.locator('input[name="scale"][value="2"]')).toBeChecked();
    await expect(popup.locator('input[name="defaultFormat"][value="png"]')).toBeChecked();
    await expect(popup.locator('#transparentBackground')).not.toBeChecked();
    await expect(popup.locator('#autoDetect')).toBeChecked();
    await expect(popup.locator('#scale-value')).toHaveText('2x');
    await expect(popup.locator('#version')).toHaveText('v2.0.0');
    // La scheda attiva è la pagina del popup stesso: nessun content script.
    await expect(popup.locator('#manualButton')).toBeDisabled();
    await expect(popup.locator('#status')).toContainText('Apri chatgpt.com');

    // Qualità 4x → storage + toolbar aggiornata.
    await popup.locator('label:has(input[name="scale"][value="4"])').click();
    await expect(popup.locator('#scale-value')).toHaveText('4x');
    await expect.poll(async () => (await getSettings(session.serviceWorker)).scale).toBe(4);
    await expect.poll(async () => toolbarButton(page, 'download-png').getAttribute('title')).toContain('PNG 4x');
    await expect(toolbarButton(page, 'copy-png')).toHaveAttribute('title', /Copia PNG 4x/);
    await expect(popup.locator('#savedNote')).toHaveText('Salvato');

    // Formato predefinito SVG → Scarica SVG diventa primario e precede Scarica PNG.
    await popup.locator('label:has(input[name="defaultFormat"][value="svg"])').click();
    await expect.poll(async () => (await getSettings(session.serviceWorker)).defaultFormat).toBe('svg');
    await expect(toolbarButton(page, 'download-svg')).toBeVisible();
    await expect(toolbarButton(page, 'download-svg')).toHaveClass(/cge-btn-primary/);
    await expect(toolbarButton(page, 'download-png')).toHaveClass(/cge-btn-secondary/);
    const order = await page
      .locator('[data-cge-toolbar] button[data-cge-action]:not([data-cge-scope])')
      .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('data-cge-action')));
    expect(order).toEqual(['copy-png', 'download-svg', 'download-png']);
    await expect(page.locator('[data-cge-scope]')).toBeHidden();
    // Il tasto primario della toolbar è ora il download SVG.
    await toolbarButton(page, 'download-svg').focus();
    await page.keyboard.press('Escape');

    // Sfondo trasparente.
    await popup.locator('label:has(#transparentBackground)').click();
    await expect.poll(async () => (await getSettings(session.serviceWorker)).transparentBackground).toBe(true);
    await expect(popup.locator('#transparentBackground')).toBeChecked();

    // Rilevamento automatico disattivato: candidati e toolbar spariscono.
    await popup.locator('label:has(#autoDetect)').click();
    await expect.poll(async () => (await getSettings(session.serviceWorker)).autoDetect).toBe(false);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(0);
    await expectToolbarHidden(page);
    await expect(page.locator('#sales-chart')).not.toHaveAttribute('tabindex', /.*/);
    await expect(page.locator('#cge-root')).toHaveCount(1);

    // Riattivato: i candidati tornano e la toolbar funziona di nuovo.
    await popup.locator('label:has(#autoDetect)').click();
    await expect.poll(async () => (await getSettings(session.serviceWorker)).autoDetect).toBe(true);
    await page.bringToFront();
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1, { timeout: 4000 });
    // Sposta il puntatore fuori dal grafico: il cursore era rimasto sopra
    // l'elemento dalla verifica precedente, mentre il popup era in primo piano.
    await page.mouse.move(20, 860);
    await hoverAndShowToolbar(page, page.locator('#sales-chart'));
    await expectToolbarVisible(page);
    // Con default SVG e sfondo trasparente, il download SVG non contiene rect di sfondo.
    const downloadPromise = page.waitForEvent('download');
    await toolbarButton(page, 'download-svg').click();
    const download = await downloadPromise;
    const { readFile } = await import('node:fs/promises');
    const svgText = await readFile((await download.path())!, 'utf8');
    expect(svgText).not.toContain('data-cge-background');
    expect(pageErrors).toEqual([]);
    await page.close();
  });

  test('pulsante “Seleziona elemento o area”: ping della scheda attiva e avvio della modalità manuale', async () => {
    const fixture = await session.context.newPage();
    await fixture.goto(`${BASE_URL}/manual.html`);
    await waitForExtensionMarker(fixture);

    const popup = await session.context.newPage();
    await popup.goto(`chrome-extension://${session.extensionId}/popup.html`);
    // Il popup viene ricaricato mentre la scheda fixture è in primo piano:
    // tabs.query e il ping raggiungono il content script della scheda attiva.
    await fixture.bringToFront();
    await popup.reload({ waitUntil: 'domcontentloaded' });
    const manualButton = popup.locator('#manualButton');
    await expect(manualButton).toBeEnabled({ timeout: 5000 });
    await expect(popup.locator('#status')).toContainText('Pronto sulla scheda attiva');
    await expect(popup.locator('#status')).toContainText('nessun grafico rilevato automaticamente');
    await expect(popup.locator('#status')).toHaveClass(/ok/);

    // Il click invia CGE_START_MANUAL alla scheda attiva (cached) e chiude il popup.
    try {
      await manualButton.click({ timeout: 3000 });
    } catch {
      // Se window.close() ha già chiuso la scheda del popup, il click può
      // interrompersi: l'effetto sulla scheda fixture è ciò che verifichiamo.
    }
    await fixture.bringToFront();
    await expect(fixture.locator('[data-cge-manual-hud]')).toBeVisible({ timeout: 5000 });
    await expect(fixture.locator('[data-cge-manual]')).toHaveAttribute('data-mode', 'element');
    await fixture.keyboard.press('Escape');
    await expect(fixture.locator('[data-cge-manual-hud]')).toBeHidden();
    if (!popup.isClosed()) await popup.close();
    await fixture.close();
  });

  test('pagina web non ChatGPT: il popup inietta il content script al volo e abilita rilevamento e selezione', async () => {
    const fixture = await session.context.newPage();
    // localhost non è tra i match del content script della variante di test
    // (solo 127.0.0.1): l'iniezione deve avvenire tramite chrome.scripting.
    await fixture.goto('http://localhost:4173/html-chart.html');
    await expect(fixture.locator('#cge-root')).toHaveCount(0);

    const popup = await session.context.newPage();
    await popup.setViewportSize({ width: 352, height: 600 });
    await popup.goto(`chrome-extension://${session.extensionId}/popup.html`);
    await fixture.bringToFront();
    await popup.reload({ waitUntil: 'domcontentloaded' });
    await expect(popup.locator('#manualButton')).toBeEnabled({ timeout: 8000 });
    await expect(popup.locator('#status')).toContainText('Pronto sulla scheda attiva');
    await expect(popup.locator('#status')).toContainText('1 grafico rilevato');

    await fixture.bringToFront();
    await expect(fixture.locator('#cge-root')).toHaveCount(1);
    await expect(fixture.locator('#html-chart')).toHaveAttribute('data-cge-candidate', 'html');
    if (!popup.isClosed()) await popup.close();
    await fixture.close();
  });

  test('tema scuro del popup coerente con prefers-color-scheme', async () => {
    const darkSession = await launchExtension({ colorScheme: 'dark' });
    try {
      await setSettings(darkSession.serviceWorker, { scale: 4, autoDetect: true });
      const popup = await darkSession.context.newPage();
      await popup.setViewportSize({ width: 352, height: 600 });
      await popup.goto(`chrome-extension://${darkSession.extensionId}/popup.html`);
      await expect(popup.locator('#scale-value')).toHaveText('4x');
      const styles = await popup.evaluate(() => {
        const root = getComputedStyle(document.documentElement);
        return {
          prefersDark: window.matchMedia('(prefers-color-scheme: dark)').matches,
          bg: root.getPropertyValue('--bg').trim(),
          card: root.getPropertyValue('--card').trim(),
        };
      });
      expect(styles.prefersDark).toBe(true);
      expect(styles.bg).toBe('#0e1117');
      expect(styles.card).toBe('#161b24');
      const metrics = await popup.evaluate(() => ({
        scrollHeight: document.documentElement.scrollHeight,
        clientHeight: document.documentElement.clientHeight,
      }));
      expect(metrics.scrollHeight).toBeLessThanOrEqual(600);
      expect(metrics.scrollHeight).toBe(metrics.clientHeight);
      await popup.close();
    } finally {
      await darkSession.close();
    }
  });
});
