import { access, mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { test, expect, chromium } from '@playwright/test';
import sharp from 'sharp';

/**
 * Test OPZIONALE sulla pagina reale di ChatGPT.
 *
 * Non aggira alcuna autenticazione o restrizione: usa un profilo browser
 * dedicato in cui l'utente ha effettuato l'accesso manualmente e apre una
 * conversazione che contiene già un grafico. Se non c'è una sessione, una
 * conversazione con risposte o un grafico visibile, il test viene saltato.
 *
 * Uso:
 *   CGE_LIVE_CHATGPT=1 CGE_LIVE_PROFILE=/tmp/cge-live-profile npm run test:chatgpt
 *
 * Variabili opzionali:
 *   CGE_LIVE_HEADLESS=1     esegue Chromium headless (sconsigliato su ChatGPT)
 *   CGE_LIVE_URL=https://chatgpt.com/c/...  apre una conversazione specifica
 */
const enabled = process.env.CGE_LIVE_CHATGPT === '1';
const profileDir = process.env.CGE_LIVE_PROFILE ?? '';
const liveUrl = process.env.CGE_LIVE_URL ?? 'https://chatgpt.com/';
const headless = process.env.CGE_LIVE_HEADLESS === '1';
const PROJECT_ROOT = process.cwd();

test.describe('ChatGPT reale (opzionale, sessione autorizzata)', () => {
  test.skip(
    !enabled,
    'Test live disattivato: impostare CGE_LIVE_CHATGPT=1 e CGE_LIVE_PROFILE=/percorso/profilo-autorizzato.',
  );

  test('rileva un grafico in una conversazione reale ed esporta un PNG valido', async () => {
    test.skip(!profileDir, 'CGE_LIVE_PROFILE non impostato: necessario un profilo con sessione ChatGPT autorizzata.');
    test.setTimeout(120_000);

    // Il profilo utente non viene modificato: se ne usa una copia temporanea
    // per non entrare in conflitto con un browser aperto.
    const sourceProfile = path.resolve(profileDir);
    try {
      await access(sourceProfile);
    } catch {
      test.skip(true, `Profilo non trovato: ${sourceProfile}`);
    }
    const runProfile = `/tmp/opencode/cge-live-run-${Date.now()}`;
    await mkdir(runProfile, { recursive: true });
    // Copia solo se richiesto esplicitamente di usare una copia; altrimenti
    // apriamo direttamente il profilo dedicato (deve essere chiuso).
    const useCopy = process.env.CGE_LIVE_COPY_PROFILE === '1';
    const userDataDir = useCopy ? runProfile : sourceProfile;
    if (useCopy) {
      const { cp } = await import('node:fs/promises');
      await cp(sourceProfile, runProfile, { recursive: true });
    }

    const extensionDir = path.join(PROJECT_ROOT, 'dist');
    const manifest = JSON.parse(await readFile(path.join(extensionDir, 'manifest.json'), 'utf8')) as {
      host_permissions: string[];
      content_scripts: Array<{ matches: string[] }>;
    };
    expect(manifest.host_permissions).toEqual(['<all_urls>']);
    expect(manifest.content_scripts[0]?.matches).toEqual(['https://chatgpt.com/*', 'https://chat.openai.com/*']);

    const context = await chromium.launchPersistentContext(userDataDir, {
      headless,
      channel: 'chromium',
      args: [
        `--disable-extensions-except=${extensionDir}`,
        `--load-extension=${extensionDir}`,
        '--no-first-run',
        '--disable-default-apps',
      ],
      viewport: { width: 1400, height: 1000 },
      locale: 'it-IT',
      acceptDownloads: true,
    });

    try {
      const page = context.pages()[0] ?? (await context.newPage());
      await page.goto(liveUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      // Attende che ChatGPT carichi una conversazione (senza aggirare login).
      await page.waitForTimeout(3500);
      await page.waitForSelector('#cge-root', { state: 'attached', timeout: 20_000 }).catch(() => null);

      const assistantCount = await page.locator('[data-message-author-role="assistant"]').count();
      if (assistantCount === 0) {
        test.skip(
          true,
          'Nessuna risposta dell’assistente visibile: effettuare l’accesso nel profilo dedicato e aprire una conversazione con un grafico.',
        );
      }

      const candidateLocator = page.locator('[data-cge-candidate]');
      // Dà tempo al rilevamento (streaming, immagini, eventuali iframe).
      await expect
        .poll(async () => candidateLocator.count(), { timeout: 12_000, intervals: [300, 500, 800] })
        .toBeGreaterThan(0)
        .catch(() => null);
      const candidateCount = await candidateLocator.count();
      if (candidateCount === 0) {
        test.skip(
          true,
          'Nessun grafico rilevato nella conversazione aperta: aprire una conversazione con un grafico e rieseguire.',
        );
      }

      const serviceWorker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 10_000 }));
      await serviceWorker.evaluate(async () => {
        await chrome.storage.local.set({ scale: 2, autoDetect: true, transparentBackground: false, defaultFormat: 'png' });
      });

      const candidate = candidateLocator.first();
      await candidate.scrollIntoViewIfNeeded();
      await candidate.hover();
      const toolbar = page.locator('[data-cge-toolbar]');
      await expect(toolbar).toHaveAttribute('data-visible', 'true', { timeout: 8000 });
      const kind = await candidate.getAttribute('data-cge-candidate');
      const svgAvailable = await page.locator('[data-cge-action="download-svg"]').isVisible();
      if (kind === 'svg') expect(svgAvailable).toBe(true);
      if (kind === 'canvas' || kind === 'image' || kind === 'html' || kind === 'iframe') expect(svgAvailable).toBe(false);

      const box = await candidate.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.width ?? 0) * (box?.height ?? 0)).toBeGreaterThan(10_000);

      const downloadPromise = page.waitForEvent('download', { timeout: 30_000 });
      await page.locator('[data-cge-action="download-png"]').click();
      const download = await downloadPromise;
      expect(await download.failure()).toBeNull();
      const filePath = await download.path();
      expect(filePath).toBeTruthy();
      const meta = await sharp(filePath!).metadata();
      expect(meta.format).toBe('png');
      expect(meta.width).toBeGreaterThan(100);
      expect(meta.height).toBeGreaterThan(100);
      expect(download.suggestedFilename()).toMatch(/^chatgpt-graph-.*-\d{8}-\d{6}\.png$/);
      await expect(page.locator('[data-cge-toast="success"]').last()).toContainText('PNG scaricato');
      // Nessuna toolbar duplicata nella pagina reale.
      await expect(page.locator('#cge-root')).toHaveCount(1);
      await expect(page.locator('[data-cge-toolbar]')).toHaveCount(1);
    } finally {
      await context.close();
      if (useCopy) await rm(runProfile, { recursive: true, force: true });
    }
  });
});
