import { expect, type Locator, type Page, type Download } from '@playwright/test';
import { readPng, type PngImage } from './png';

export function toolbar(page: Page): Locator {
  return page.locator('[data-cge-toolbar]');
}

export function toolbarButton(page: Page, action: 'copy-png' | 'download-png' | 'download-svg'): Locator {
  return page.locator(`[data-cge-action="${action}"]`);
}

export async function expectToolbarVisible(page: Page): Promise<void> {
  await expect(toolbar(page)).toHaveAttribute('data-visible', 'true');
  await expect(toolbarButton(page, 'copy-png')).toBeVisible();
  await expect(toolbarButton(page, 'download-png')).toBeVisible();
}

export async function expectToolbarHidden(page: Page): Promise<void> {
  await expect(toolbar(page)).toHaveAttribute('data-visible', 'false');
}

export async function hoverAndShowToolbar(page: Page, target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  await target.hover();
  await expectToolbarVisible(page);
}

export async function clickDownload(page: Page, action: 'download-png' | 'download-svg'): Promise<Download> {
  const button = toolbarButton(page, action);
  const downloadPromise = page.waitForEvent('download', { timeout: 20_000 });
  await button.click();
  const download = await downloadPromise;
  expect(await download.failure()).toBeNull();
  return download;
}

export async function downloadPng(page: Page, action: 'download-png' | 'copy-png' = 'download-png'): Promise<{ download: Download; image: PngImage }> {
  if (action === 'copy-png') {
    const download = await clickDownload(page, 'download-png');
    const path = await download.path();
    if (!path) throw new Error('Percorso download non disponibile');
    return { download, image: await readPng(path) };
  }
  const download = await clickDownload(page, 'download-png');
  const path = await download.path();
  if (!path) throw new Error('Percorso download non disponibile');
  return { download, image: await readPng(path) };
}

export async function readClipboardPng(page: Page): Promise<{ buffer: Buffer; image: PngImage; type: string }> {
  const result = await page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      if (item.types.includes('image/png')) {
        const blob = await item.getType('image/png');
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = '';
        for (let index = 0; index < bytes.length; index += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
        }
        return { type: blob.type, base64: btoa(binary) };
      }
    }
    throw new Error(`Nessun image/png negli appunti: ${items.flatMap((item) => item.types).join(', ')}`);
  });
  const buffer = Buffer.from(result.base64, 'base64');
  return { buffer, image: await readPng(buffer), type: result.type };
}

export async function collectToasts(page: Page): Promise<string[]> {
  return page.locator('[data-cge-toast]').allTextContents();
}
