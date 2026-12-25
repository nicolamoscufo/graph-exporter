import { EXTENSION_VERSION, isRuntimeRequest, type CaptureErrorCode, type RuntimeResponse } from './shared/messages';
import { DEFAULT_SETTINGS } from './shared/settings';

/** Inizializza solo le chiavi mancanti: nessuna sincronizzazione cloud. */
function isChatGptPageUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'chatgpt.com' || host.endsWith('.chatgpt.com') || host === 'chat.openai.com';
  } catch {
    return false;
  }
}

async function ensureContentScript(tabId: number): Promise<void> {
  try {
    if (!chrome.scripting?.executeScript) return;
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
  } catch {
    // Pagina non iniettabile o scheda chiusa: ignora.
  }
}

async function injectOpenChatGptTabs(): Promise<void> {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (tab.id === undefined) continue;
      if (!isChatGptPageUrl(tab.url)) continue;
      await ensureContentScript(tab.id);
    }
  } catch {
    // ignora
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void (async () => {
    try {
      const keys = Object.keys(DEFAULT_SETTINGS) as Array<keyof typeof DEFAULT_SETTINGS>;
      const stored = await chrome.storage.local.get(keys);
      const patch: Record<string, unknown> = {};
      for (const key of keys) {
        if (stored[key] === undefined) patch[key] = DEFAULT_SETTINGS[key];
      }
      if (Object.keys(patch).length > 0) await chrome.storage.local.set(patch);
    } catch {
      // Le impostazioni hanno comunque fallback nei moduli che le leggono.
    }
    // Reinietta subito il content script nei tab ChatGPT già aperti dopo
    // installazione/aggiornamento dell'estensione, senza richiedere il popup.
    await injectOpenChatGptTabs();
  })();
});

chrome.runtime.onStartup.addListener(() => {
  void injectOpenChatGptTabs();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete') return;
  if (!isChatGptPageUrl(tab.url)) return;
  void ensureContentScript(tabId);
});

interface CaptureFailure {
  code: CaptureErrorCode;
  error: string;
}

function classifyCaptureError(error: unknown): CaptureFailure {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const clean = raw.replace(/^Error:\s*/i, '').trim();
  if (/activeTab|<all_urls>|permission/i.test(clean)) {
    return {
      code: 'permission',
      error: 'Cattura schermo non consentita su questa scheda. Verifica i permessi dell’estensione e riprova.',
    };
  }
  if (/active tab|not active|no tab/i.test(clean)) {
    return {
      code: 'inactive',
      error: 'La scheda non è attiva: porta in primo piano la scheda con il grafico e riprova.',
    };
  }
  if (/MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND|quota/i.test(clean)) {
    return {
      code: 'rate_limited',
      error: 'Troppe catture ravvicinate: attendi un istante e riprova.',
    };
  }
  return {
    code: 'failed',
    error: `Cattura schermo non riuscita${clean ? `: ${clean}` : '.'}`,
  };
}

async function captureVisibleTab(sender: chrome.runtime.MessageSender): Promise<RuntimeResponse> {
  const tab = sender.tab;
  if (!tab || tab.id === undefined || sender.frameId !== 0) {
    return { ok: false, code: 'failed', error: 'Richiesta di cattura non valida.' };
  }
  if (!tab.active) {
    return {
      ok: false,
      code: 'inactive',
      error: 'La scheda non è attiva: porta in primo piano la scheda con il grafico e riprova.',
    };
  }
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    if (!dataUrl) {
      return { ok: false, code: 'failed', error: 'Il browser non ha restituito alcuna immagine.' };
    }
    return { ok: true, dataUrl };
  } catch (error) {
    const failure = classifyCaptureError(error);
    return { ok: false, code: failure.code, error: failure.error };
  }
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse: (response: RuntimeResponse) => void) => {
  if (sender.id !== chrome.runtime.id) return false;
  if (!isRuntimeRequest(message)) return false;

  if (message.type === 'CGE_PING') {
    sendResponse({ ok: true, version: EXTENSION_VERSION });
    return false;
  }

  if (message.type === 'CGE_CAPTURE_VISIBLE') {
    void captureVisibleTab(sender).then(sendResponse);
    return true;
  }

  if (message.type === 'CGE_FETCH_IMAGE') {
    void fetchImageDataUrl(message.url).then(sendResponse);
    return true;
  }

  if (message.type === 'CGE_PROBE_SVG') {
    void probeSvgUrl(message.url).then(sendResponse);
    return true;
  }

  // CGE_START_MANUAL è gestito direttamente dal content script della scheda.
  return false;
});

const MAX_IMAGE_BYTES = 30_000_000;
const IMAGE_FETCH_TIMEOUT_MS = 20_000;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

async function fetchImageDataUrl(url: string): Promise<RuntimeResponse> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, error: 'URL immagine non valido.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Protocollo immagine non supportato.' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(parsed.href, {
      credentials: 'omit',
      cache: 'force-cache',
      signal: controller.signal,
    });
    if (!response.ok) {
      return { ok: false, error: `Download immagine non riuscito (HTTP ${response.status}).` };
    }
    const rawType = (response.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
    const looksSvg = /\.svg(?:$|[?#])/i.test(parsed.pathname + parsed.search);
    const allowedType =
      !rawType ||
      rawType.startsWith('image/') ||
      rawType === 'application/octet-stream' ||
      rawType === 'application/xml' ||
      rawType === 'text/xml' ||
      (looksSvg && rawType === 'text/plain');
    if (!allowedType) {
      return { ok: false, error: 'La risorsa remota non è un’immagine o un SVG.' };
    }
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength === 0) {
      return { ok: false, error: 'La risorsa remota è vuota.' };
    }
    if (buffer.byteLength > MAX_IMAGE_BYTES) {
      return { ok: false, error: 'La risorsa remota supera il limite di 30 MB.' };
    }
    const mime = rawType || (looksSvg ? 'image/svg+xml' : 'application/octet-stream');
    return { ok: true, dataUrl: `data:${mime};base64,${arrayBufferToBase64(buffer)}` };
  } catch (error) {
    const message = error instanceof Error && error.name === 'AbortError' ? 'timeout' : error instanceof Error ? error.message : '';
    return {
      ok: false,
      error: `Impossibile scaricare l’immagine${message ? `: ${message}` : '.'}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

const PROBE_TIMEOUT_MS = 12_000;
const PROBE_SNIPPET_BYTES = 4096;

function snippetLooksLikeSvg(text: string): boolean {
  const trimmed = text.replace(/^\uFEFF/, '').trimStart();
  return (
    /^<svg\b/i.test(trimmed) ||
    (/^<(\?xml|!--|!doctype)/i.test(trimmed) && /<svg\b/i.test(trimmed))
  );
}

async function probeSvgUrl(url: string): Promise<RuntimeResponse> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, error: 'URL risorsa non valido.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Protocollo risorsa non supportato.' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const response = await fetch(parsed.href, {
      credentials: 'omit',
      cache: 'force-cache',
      signal: controller.signal,
    });
    if (!response.ok) return { ok: true, isSvg: false };
    const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
    if (contentType.includes('svg')) {
      controller.abort();
      return { ok: true, isSvg: true };
    }
    if (contentType.startsWith('image/') && !contentType.includes('xml')) {
      controller.abort();
      return { ok: true, isSvg: false };
    }
    const reader = response.body?.getReader();
    if (!reader) {
      const text = (await response.text()).slice(0, PROBE_SNIPPET_BYTES);
      return { ok: true, isSvg: snippetLooksLikeSvg(text) };
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (total < PROBE_SNIPPET_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const remaining = PROBE_SNIPPET_BYTES - total;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(slice);
      total += slice.byteLength;
    }
    try {
      await reader.cancel();
    } catch {
      // ignora
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const text = new TextDecoder('utf-8', { fatal: false }).decode(merged);
    return { ok: true, isSvg: snippetLooksLikeSvg(text) };
  } catch {
    return { ok: false, error: 'Impossibile analizzare la risorsa remota.' };
  } finally {
    clearTimeout(timer);
  }
}

// Al risveglio/ricarica del service worker reinietta il content script nei
// tab ChatGPT già aperti (senza aspettare apertura del popup o reload manuale).
void injectOpenChatGptTabs();
