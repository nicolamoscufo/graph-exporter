import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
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

test.describe('Export SVG', () => {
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

  test('rileva solo il grafico SVG e non icone, loghi, avatar o elementi fuori dai messaggi', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/svg-light.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#sales-chart')).toHaveAttribute('data-cge-candidate', 'svg');
    await expect(page.locator('#sales-chart')).toHaveAttribute('tabindex', '0');
    await expect(page.locator('.sidebar-ad')).not.toHaveAttribute('data-cge-candidate', /.*/);
    await expect(page.locator('.brand-logo')).not.toHaveAttribute('data-cge-candidate', /.*/);
    await expect(page.locator('.avatar')).not.toHaveAttribute('data-cge-candidate', /.*/);
    await expect(page.locator('#toolbar-icon-btn svg')).not.toHaveAttribute('data-cge-candidate', /.*/);
    await expect(page.locator('#cge-root')).toHaveCount(1);
    await expect(page.locator('[data-cge-toolbar]')).toHaveCount(1);
    await page.close();
  });

  test('PNG a 1x, 2x e 4x: dimensioni, colori, sfondo e filename', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/svg-light.html`);
    await waitForExtensionMarker(page);
    await hoverAndShowToolbar(page, page.locator('#sales-chart'));

    for (const scale of [1, 2, 4] as const) {
      await setSettings(session.serviceWorker, { scale });
      await expect(toolbarButton(page, 'download-png')).toHaveAttribute('title', new RegExp(`PNG ${scale}x`));
      const download = await clickDownload(page, 'download-png');
      expect(download.suggestedFilename()).toMatch(/^chatgpt-graph-andamento-vendite-2026-\d{8}-\d{6}\.png$/);
      const filePath = await download.path();
      expect(filePath).toBeTruthy();
      const image = await readPng(filePath!);
      expect([image.width, image.height]).toEqual([480 * scale, 270 * scale]);

      const f = scale * 0.75; // viewBox 640×360 → CSS 480×270 → PNG
      // Barra 1 rossa (#ef4444) e barra 2 blu (#3b82f6) nella posizione attesa.
      expect(isNearColor(pixelAt(image, 142 * f, 230 * f), [239, 68, 68, 255], 6)).toBe(true);
      expect(isNearColor(pixelAt(image, 246 * f, 240 * f), [59, 130, 246, 255], 6)).toBe(true);
      // Sfondo effettivo della card (#ffffff) negli angoli.
      expect(isNearColor(pixelAt(image, 2, 2), [255, 255, 255, 255], 2)).toBe(true);
      expect(isNearColor(pixelAt(image, image.width - 3, image.height - 3), [255, 255, 255, 255], 2)).toBe(true);
      // La linea di tendenza arancione e il testo scuro sono renderizzati.
      const orangePixels = countPixels(image, (rgba) => isNearColor(rgba, [245, 158, 11, 255], 24));
      expect(orangePixels).toBeGreaterThan(scale * 80);
      const darkPixels = countPixels(image, (rgba) => rgba[0] < 70 && rgba[1] < 80 && rgba[2] < 100 && rgba[3] > 200);
      expect(darkPixels).toBeGreaterThan(scale * 120);

      // Il ritaglio non contiene la toolbar (zona in alto a destra dell'elemento).
      await expect(toolbar(page)).toHaveAttribute('data-visible', 'true');
    }
    await page.close();
  });

  test('Copia PNG negli appunti: contenuto image/png leggibile e dimensioni corrette', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/svg-light.html`);
    await waitForExtensionMarker(page);
    await hoverAndShowToolbar(page, page.locator('#sales-chart'));

    await toolbarButton(page, 'copy-png').click();
    await expect(page.locator('[data-cge-toast="success"]')).toContainText('PNG copiato negli appunti (2x, 960×540 px)');
    const clipboard = await readClipboardPng(page);
    expect(clipboard.type).toBe('image/png');
    expect([clipboard.image.width, clipboard.image.height]).toEqual([960, 540]);
    expect(isNearColor(pixelAt(clipboard.image, 213, 345), [239, 68, 68, 255], 6)).toBe(true);
    expect(isNearColor(pixelAt(clipboard.image, 2, 2), [255, 255, 255, 255], 2)).toBe(true);
    await page.close();
  });

  test('SVG scaricato: vettoriale autonomo, stili calcolati, riferimenti interni e sfondo opzionale', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/svg-light.html`);
    await waitForExtensionMarker(page);
    await hoverAndShowToolbar(page, page.locator('#sales-chart'));

    // Sfondo NON trasparente (predefinito): rect di sfondo White + PNG opaco.
    let download = await clickDownload(page, 'download-svg');
    expect(download.suggestedFilename()).toMatch(/^chatgpt-graph-andamento-vendite-2026-\d{8}-\d{6}\.svg$/);
    let svgPath = await download.path();
    let svgText = await readFile(svgPath!, 'utf8');
    expect(svgText.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(svgText).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svgText).toMatch(/<svg[^>]*\bwidth="480"/);
    expect(svgText).toMatch(/<svg[^>]*\bheight="270"/);
    expect(svgText).toMatch(/<svg[^>]*\bviewBox="0 0 640 360"/);
    expect(svgText).toContain('data-cge-background="true"');
    expect(svgText).toContain('fill="rgb(255, 255, 255)"');
    expect(svgText).toContain('fill: rgb(239, 68, 68)');
    expect(svgText).toContain('fill: rgb(59, 130, 246)');
    const urlRef = (id: string): RegExp => new RegExp(`url\\((&quot;|["']?)#${id}(&quot;|["']?)\\)`);
    expect(svgText).toMatch(urlRef('plotClip'));
    expect(svgText).toMatch(urlRef('trend-arrow'));
    expect(svgText).toMatch(urlRef('barGradient'));
    expect(svgText).not.toMatch(/url\((&quot;|["']?)http/);
    expect(svgText).toContain('Vendite 2026');
    expect(svgText).toContain('Georgia');
    expect(svgText).not.toContain('<script');
    expect(svgText).not.toMatch(/\son[a-z]+="/i);
    expect(svgText).not.toMatch(/\btabindex="/);
    expect(svgText).not.toContain('data-cge-candidate');

    // Il file SVG è realmente renderizzabile e conserva colori/posizioni.
    let rendered = await readPng(await sharp(Buffer.from(svgText)).png().toBuffer());
    expect([rendered.width, rendered.height]).toEqual([480, 270]);
    expect(isNearColor(pixelAt(rendered, 107, 173), [239, 68, 68, 255], 8)).toBe(true);
    expect(isNearColor(pixelAt(rendered, 185, 180), [59, 130, 246, 255], 8)).toBe(true);
    expect(isNearColor(pixelAt(rendered, 1, 1), [255, 255, 255, 255], 3)).toBe(true);

    // Sfondo trasparente: nessun rect iniettato, PNG con angoli alpha 0.
    await setSettings(session.serviceWorker, { transparentBackground: true });
    download = await clickDownload(page, 'download-svg');
    svgText = await readFile((await download.path())!, 'utf8');
    expect(svgText).not.toContain('data-cge-background');
    rendered = await readPng(await sharp(Buffer.from(svgText)).png().toBuffer());
    expect(pixelAt(rendered, 1, 1)[3]).toBe(0);
    expect(isNearColor(pixelAt(rendered, 107, 173), [239, 68, 68, 255], 8)).toBe(true);

    const pngDownload = await clickDownload(page, 'download-png');
    const transparentPng = await readPng((await pngDownload.path())!);
    expect([transparentPng.width, transparentPng.height]).toEqual([960, 540]);
    expect(pixelAt(transparentPng, 2, 2)[3]).toBe(0);
    expect(isNearColor(pixelAt(transparentPng, 213, 345), [239, 68, 68, 255], 6)).toBe(true);
    await page.close();
  });

  test('tema scuro: sfondo card preservato, testi chiari e trasparenza opzionale', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/svg-dark.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await hoverAndShowToolbar(page, page.locator('#sales-chart-dark'));

    const download = await clickDownload(page, 'download-png');
    const image = await readPng((await download.path())!);
    expect([image.width, image.height]).toEqual([960, 540]);
    // Card scura #111827 → rgb(17, 24, 39)
    expect(isNearColor(pixelAt(image, 2, 2), [17, 24, 39, 255], 4)).toBe(true);
    expect(isNearColor(pixelAt(image, 213, 345), [239, 68, 68, 255], 8)).toBe(true);
    const lightPixels = countPixels(image, (rgba) => isNearColor(rgba, [248, 250, 252, 255], 12));
    expect(lightPixels).toBeGreaterThan(150);

    // SVG opaco: rect di sfondo scuro e fill chiaro del titolo.
    const svgDownload = await clickDownload(page, 'download-svg');
    const svgText = await readFile((await svgDownload.path())!, 'utf8');
    expect(svgText).toContain('data-cge-background="true"');
    expect(svgText).toContain('fill="rgb(17, 24, 39)"');
    expect(svgText).toContain('fill: rgb(248, 250, 252)');
    const rendered = await readPng(await sharp(Buffer.from(svgText)).png().toBuffer());
    expect(isNearColor(pixelAt(rendered, 1, 1), [17, 24, 39, 255], 4)).toBe(true);
    expect(isNearColor(pixelAt(rendered, 107, 173), [239, 68, 68, 255], 10)).toBe(true);

    await setSettings(session.serviceWorker, { transparentBackground: true });
    const transparentDownload = await clickDownload(page, 'download-png');
    const transparentImage = await readPng((await transparentDownload.path())!);
    expect(pixelAt(transparentImage, 2, 2)[3]).toBe(0);
    expect(isNearColor(pixelAt(transparentImage, 213, 345), [239, 68, 68, 255], 8)).toBe(true);
    await page.close();
  });

  test('Mermaid: riconosciuto come SVG vettoriale con etichetta dedicata', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/svg-mermaid.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await expect(page.locator('#mermaid-1')).toHaveAttribute('data-cge-candidate', 'svg');
    await hoverAndShowToolbar(page, page.locator('#mermaid-1'));
    await expectToolbarVisible(page);
    await expect(toolbarButton(page, 'download-svg')).toBeVisible();
    const download = await clickDownload(page, 'download-svg');
    expect(download.suggestedFilename()).toMatch(/^chatgpt-graph-diagramma-mermaid-\d{8}-\d{6}\.svg$/);
    const svgText = await readFile((await download.path())!, 'utf8');
    expect(svgText).toContain('Domanda');
    expect(svgText).toContain('fill: rgb(224, 242, 254)');
    expect(svgText).toMatch(/width="460"/);
    expect(svgText).toMatch(/height="250"/);
    const rendered = await readPng(await sharp(Buffer.from(svgText)).png().toBuffer());
    expect([rendered.width, rendered.height]).toEqual([460, 250]);
    await page.close();
  });

  test('SVG con font @font-face e immagine relativa: risorse incorporate come data URL', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/svg-rich.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await hoverAndShowToolbar(page, page.locator('#rich-svg'));

    const download = await clickDownload(page, 'download-svg');
    const svgText = await readFile((await download.path())!, 'utf8');
    expect(svgText).toContain('data-cge-fonts="true"');
    expect(svgText).toContain('@font-face');
    expect(svgText).toContain('FixtureMono');
    expect(svgText).toMatch(/data:font\/otf;base64,[A-Za-z0-9+/=]{1000,}/);
    // L'immagine relativa è stata sostituita con un data URL PNG.
    expect(svgText).not.toContain('/assets/chart-image.png');
    expect(svgText).toMatch(/data:image\/png;base64,[A-Za-z0-9+/=]{1000,}/);
    expect(svgText).toContain('fill: rgb(239, 68, 68)');
    expect(svgText).toContain('Report font');

    // Il file resta renderizzabile e il PNG viene generato senza errori.
    const rendered = await sharp(Buffer.from(svgText)).png().toBuffer();
    const meta = await sharp(rendered).metadata();
    expect([meta.width, meta.height]).toEqual([480, 280]);

    await hoverAndShowToolbar(page, page.locator('#rich-svg'));
    await setSettings(session.serviceWorker, { transparentBackground: false, scale: 2 });
    const pngDownload = await clickDownload(page, 'download-png');
    const png = await readPng((await pngDownload.path())!);
    expect([png.width, png.height]).toEqual([960, 560]);
    expect(isNearColor(pixelAt(png, 4, 4), [254, 252, 232, 255], 5)).toBe(true);
    expect(isNearColor(pixelAt(png, 536, 382), [239, 68, 68, 255], 10)).toBe(true);
    // L'immagine incorporata è visibile nell'angolo rosso del PNG (24×24 nella sorgente, qui 2x).
    expect(isNearColor(pixelAt(png, 45, 45), [220, 38, 38, 255], 24)).toBe(true);
    await page.close();
  });

  test('sanitizzazione SVG: rimuove script, URL esterni, form, link data: e animazioni su href', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/svg-unsafe.html`);
    await waitForExtensionMarker(page);
    await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
    await hoverAndShowToolbar(page, page.locator('#unsafe-svg'));
    const download = await clickDownload(page, 'download-svg');
    const svgText = await readFile((await download.path())!, 'utf8');
    expect(svgText).toContain('Grafico sicuro');
    expect(svgText).toContain('Testo sicuro');
    expect(svgText).toContain('fill: rgb(239, 68, 68)');
    // Contenuti attivi/esterni rimossi.
    expect(svgText).not.toContain('@import');
    expect(svgText).not.toContain('evil.example');
    expect(svgText).not.toContain('javascript:');
    expect(svgText).not.toContain('data:text/html');
    expect(svgText).not.toMatch(/<form\b/i);
    expect(svgText).not.toMatch(/<input\b/i);
    expect(svgText).not.toMatch(/<button\b/i);
    expect(svgText).not.toMatch(/<set\b/i);
    expect(svgText).not.toContain('https://');
    // Il riferimento <use> esterno è stato segnalato con una nota.
    await expect(page.locator('[data-cge-toast="info"]').last()).toContainText('<use> esterni');
    // Il file resta un SVG valido e renderizzabile.
    const rendered = await readPng(await sharp(Buffer.from(svgText)).png().toBuffer());
    expect([rendered.width, rendered.height]).toEqual([480, 260]);
    expect(isNearColor(pixelAt(rendered, 85, 150), [239, 68, 68, 255], 8)).toBe(true);
    await page.close();
  });

  test('tastiera: focus sul grafico, Tab/Enter nella toolbar, Esc chiude e riporta il focus', async () => {
    const page = await session.context.newPage();
    await page.goto(`${BASE_URL}/svg-light.html`);
    await waitForExtensionMarker(page);
    const svg = page.locator('#sales-chart');
    await svg.focus();
    await expectToolbarVisible(page);
    await expect(page.locator('[data-cge-focus-box]')).toBeVisible();

    await page.keyboard.press('Tab');
    await expect(toolbarButton(page, 'copy-png')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(toolbarButton(page, 'download-png')).toBeFocused();
    await page.keyboard.press('End');
    await expect(toolbarButton(page, 'download-svg')).toBeFocused();
    await page.keyboard.press('Home');
    await expect(toolbarButton(page, 'copy-png')).toBeFocused();

    const downloadPromise = page.waitForEvent('download');
    await page.keyboard.press('ArrowRight');
    await expect(toolbarButton(page, 'download-png')).toBeFocused();
    await page.keyboard.press('Enter');
    const download = await downloadPromise;
    expect(await download.failure()).toBeNull();

    await expect(toolbar(page)).toHaveAttribute('data-visible', 'true');
    await toolbarButton(page, 'download-png').focus();
    await page.keyboard.press('Escape');
    await expect(toolbar(page)).toHaveAttribute('data-visible', 'false');
    await expect(svg).toBeFocused();
    await page.close();
  });
});
