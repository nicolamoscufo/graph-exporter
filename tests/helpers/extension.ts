import { chromium, type BrowserContext, type Worker } from '@playwright/test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import type { Settings } from '../../src/shared/types';

export const TEST_EXTENSION_DIR = '/tmp/opencode/cge-test-extension';
export const BASE_URL = 'http://127.0.0.1:4173';
export const CROSS_ORIGIN_URL = 'http://127.0.0.1:4174';
export const PROFILE_BASE = '/tmp/opencode/cge-profiles';

export interface LaunchOptions {
  viewport?: { width: number; height: number };
  deviceScaleFactor?: number;
  colorScheme?: 'light' | 'dark';
  locale?: string;
  userDataDir?: string;
  extensionDir?: string;
}

export interface ExtensionSession {
  context: BrowserContext;
  serviceWorker: Worker;
  extensionId: string;
  userDataDir: string;
  close: () => Promise<void>;
}

export const DEFAULT_SETTINGS: Settings = {
  scale: 2,
  defaultFormat: 'png',
  transparentBackground: false,
  autoDetect: true,
};

export async function launchExtension(options: LaunchOptions = {}): Promise<ExtensionSession> {
  await mkdir(PROFILE_BASE, { recursive: true });
  const userDataDir = options.userDataDir ?? (await mkdtemp(path.join(PROFILE_BASE, 'profile-')));
  const ownsProfile = !options.userDataDir;
  const extensionDir = options.extensionDir ?? TEST_EXTENSION_DIR;
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: true,
    channel: 'chromium',
    args: [
      `--disable-extensions-except=${extensionDir}`,
      `--load-extension=${extensionDir}`,
      '--no-first-run',
      '--disable-default-apps',
    ],
    viewport: options.viewport ?? { width: 1100, height: 800 },
    deviceScaleFactor: options.deviceScaleFactor ?? 1,
    locale: options.locale ?? 'it-IT',
    colorScheme: options.colorScheme ?? 'light',
    acceptDownloads: true,
  });

  let serviceWorker = context.serviceWorkers()[0];
  if (!serviceWorker) serviceWorker = await context.waitForEvent('serviceworker', { timeout: 15_000 });
  const extensionId = new URL(serviceWorker.url()).host;
  // Attende che onInstalled abbia inizializzato le chiavi predefinite, così
  // le impostazioni scritte dai test non vengono sovrascritte.
  await serviceWorker.evaluate(async () => {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const stored = await chrome.storage.local.get(null);
      if (Object.prototype.hasOwnProperty.call(stored, 'autoDetect')) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  });

  return {
    context,
    serviceWorker,
    extensionId,
    userDataDir,
    close: async () => {
      await context.close();
      if (ownsProfile) await rm(userDataDir, { recursive: true, force: true });
    },
  };
}

export async function resetSettings(serviceWorker: Worker, patch: Partial<Settings> = {}): Promise<Settings> {
  const next = { ...DEFAULT_SETTINGS, ...patch };
  await serviceWorker.evaluate(async (settings) => {
    await chrome.storage.local.set(settings);
  }, next);
  return next;
}

export async function setSettings(serviceWorker: Worker, patch: Partial<Settings>): Promise<void> {
  await serviceWorker.evaluate(async (partial) => {
    await chrome.storage.local.set(partial);
  }, patch);
}

export async function getSettings(serviceWorker: Worker): Promise<Record<string, unknown>> {
  return serviceWorker.evaluate(async () => chrome.storage.local.get(null));
}

export async function startManualViaWorker(serviceWorker: Worker): Promise<unknown> {
  return serviceWorker.evaluate(async () => {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const tab = tabs[0];
    if (!tab?.id) throw new Error('Nessuna scheda attiva');
    return chrome.tabs.sendMessage(tab.id, { type: 'CGE_START_MANUAL' });
  });
}

export async function setActiveTabZoom(serviceWorker: Worker, zoom: number): Promise<void> {
  await serviceWorker.evaluate(async (factor) => {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const tab = tabs[0];
    if (!tab?.id) throw new Error('Nessuna scheda attiva');
    await chrome.tabs.setZoom(tab.id, factor);
  }, zoom);
}

export async function resetActiveTabZoom(serviceWorker: Worker): Promise<void> {
  await serviceWorker.evaluate(async () => {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const tab = tabs[0];
    if (!tab?.id) return;
    await chrome.tabs.setZoom(tab.id, 1);
  });
}

export async function waitForExtensionMarker(page: import('@playwright/test').Page): Promise<void> {
  await page.waitForFunction(() => !!document.getElementById('cge-root'), undefined, { timeout: 10_000 });
}
