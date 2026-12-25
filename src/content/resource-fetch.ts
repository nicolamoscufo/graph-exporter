import type { RuntimeResponse } from '../shared/messages';
import { ExportError } from './errors';

const FETCH_TIMEOUT_MS = 20_000;
export const MAX_RESOURCE_BYTES = 30_000_000;

export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  if (!/^data:/i.test(dataUrl) || comma < 0) {
    throw new ExportError('IMAGE_FAILED', 'Dati immagine ricevuti non validi.');
  }
  const meta = dataUrl.slice(5, comma);
  const encoded = dataUrl.slice(comma + 1);
  const parts = meta.split(';');
  const mime = parts[0]?.trim() || 'application/octet-stream';
  const isBase64 = parts.some((part) => part.trim().toLowerCase() === 'base64');
  if (!isBase64) {
    try {
      return new Blob([decodeURIComponent(encoded)], { type: mime });
    } catch {
      throw new ExportError('IMAGE_FAILED', 'Dati immagine ricevuti non decodificabili.');
    }
  }
  let binary: string;
  try {
    binary = atob(encoded);
  } catch {
    throw new ExportError('IMAGE_FAILED', 'Dati immagine ricevuti non decodificabili.');
  }
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: mime });
}

function requestBackgroundFetch(url: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };
    const timer = setTimeout(() => {
      finish(() => reject(new ExportError('IMAGE_FAILED', 'Recupero della risorsa non completato in tempo.')));
    }, FETCH_TIMEOUT_MS);

    try {
      chrome.runtime.sendMessage({ type: 'CGE_FETCH_IMAGE', url }, (response: RuntimeResponse | undefined) => {
        const lastError = chrome.runtime.lastError;
        if (lastError) {
          finish(() =>
            reject(
              new ExportError(
                'IMAGE_FAILED',
                lastError.message ?? 'Impossibile comunicare con il service worker dell’estensione.',
              ),
            ),
          );
          return;
        }
        if (!response) {
          finish(() => reject(new ExportError('IMAGE_FAILED', 'Nessuna risposta dal service worker dell’estensione.')));
          return;
        }
        if (!response.ok) {
          finish(() => reject(new ExportError('IMAGE_FAILED', response.error)));
          return;
        }
        if (!response.dataUrl) {
          finish(() => reject(new ExportError('IMAGE_FAILED', 'Il service worker non ha restituito la risorsa.')));
          return;
        }
        try {
          const blob = dataUrlToBlob(response.dataUrl);
          if (blob.size > MAX_RESOURCE_BYTES) {
            finish(() => reject(new ExportError('IMAGE_FAILED', 'La risorsa remota è troppo grande.')));
            return;
          }
          finish(() => resolve(blob));
        } catch (error) {
          finish(() =>
            reject(error instanceof ExportError ? error : new ExportError('IMAGE_FAILED', 'Risorsa non valida.')),
          );
        }
      });
    } catch (error) {
      finish(() =>
        reject(
          new ExportError(
            'IMAGE_FAILED',
            error instanceof Error ? error.message : 'Chiamata di recupero risorsa non riuscita.',
          ),
        ),
      );
    }
  });
}

function isUsableResourceBlob(blob: Blob, allowSvg: boolean): boolean {
  if (blob.size <= 0) return false;
  const type = blob.type.toLowerCase();
  if (type.startsWith('image/')) return true;
  if (type === '' || type === 'application/octet-stream' || type === 'application/xml' || type === 'text/xml') {
    return true;
  }
  if (allowSvg && type === 'text/plain') return true;
  return false;
}

/**
 * Recupera una risorsa (immagine raster o SVG) dalla pagina o, se CORS/CSP lo
 * impedisce, dal service worker con i permessi host dell'estensione.
 */
export async function fetchResourceBlob(rawUrl: string, doc: Document = document): Promise<Blob> {
  const trimmed = rawUrl.trim();
  if (!trimmed) throw new ExportError('IMAGE_FAILED', 'La risorsa non ha un URL utilizzabile.');
  let src = trimmed;
  if (!/^(data|blob):/i.test(trimmed)) {
    try {
      src = new URL(trimmed, doc.baseURI).href;
    } catch {
      src = trimmed;
    }
  }
  const allowSvg = /\.svg(?:$|[?#])/i.test(src) || /^data:image\/svg\+xml/i.test(src);

  if (/^(data|blob):/i.test(src)) {
    try {
      const response = await fetch(src);
      if (!response.ok && response.status !== 0) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      if (isUsableResourceBlob(blob, allowSvg)) return blob;
    } catch {
      // prosegue con il fallback
    }
  }

  if (/^https?:/i.test(src)) {
    try {
      const response = await fetch(src, { credentials: 'same-origin', cache: 'force-cache' });
      if (response.ok) {
        const blob = await response.blob();
        if (isUsableResourceBlob(blob, allowSvg)) return blob;
      }
    } catch {
      // CORS/CSP della pagina: si usa il service worker con i permessi host.
    }
    return requestBackgroundFetch(src);
  }
  throw new ExportError('IMAGE_FAILED', 'Impossibile leggere la risorsa sorgente.');
}

export async function fetchResourceText(rawUrl: string, doc: Document = document): Promise<string> {
  const trimmed = rawUrl.trim();
  if (/^data:/i.test(trimmed)) {
    const blob = dataUrlToBlob(trimmed);
    return blob.text();
  }
  const blob = await fetchResourceBlob(trimmed, doc);
  return blob.text();
}

function snippetLooksLikeSvg(text: string): boolean {
  const trimmed = text.replace(/^\uFEFF/, '').trimStart();
  return (
    /^<svg\b/i.test(trimmed) ||
    (/^<(\?xml|!--|!doctype)/i.test(trimmed) && /<svg\b/i.test(trimmed))
  );
}

function requestBackgroundSvgProbe(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: boolean): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(false), 15_000);
    try {
      chrome.runtime.sendMessage({ type: 'CGE_PROBE_SVG', url }, (response: RuntimeResponse | undefined) => {
        if (chrome.runtime.lastError || !response || !response.ok) {
          finish(false);
          return;
        }
        finish(response.isSvg === true);
      });
    } catch {
      finish(false);
    }
  });
}

const svgProbeCache = new Map<string, Promise<boolean>>();

async function probeSvgUncached(rawUrl: string, doc: Document): Promise<boolean> {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (/^data:/i.test(trimmed)) {
    if (/^data:image\/svg\+xml/i.test(trimmed)) return true;
    if (/^data:image\//i.test(trimmed)) return false;
    try {
      return snippetLooksLikeSvg(await dataUrlToBlob(trimmed).text());
    } catch {
      return false;
    }
  }
  let src = trimmed;
  try {
    src = new URL(trimmed, doc.baseURI).href;
  } catch {
    src = trimmed;
  }
  if (/^(blob|https?):/i.test(src)) {
    try {
      const response = await fetch(src, { credentials: 'same-origin', cache: 'force-cache' });
      if (response.ok) {
        const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
        if (contentType.includes('svg')) {
          try {
            await response.body?.cancel();
          } catch {
            // ignora
          }
          return true;
        }
        if (contentType.startsWith('image/') && !contentType.includes('xml')) {
          try {
            await response.body?.cancel();
          } catch {
            // ignora
          }
          return false;
        }
        const reader = response.body?.getReader();
        if (reader) {
          const chunks: Uint8Array[] = [];
          let total = 0;
          while (total < 4096) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value) continue;
            const remaining = 4096 - total;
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
          return snippetLooksLikeSvg(new TextDecoder('utf-8', { fatal: false }).decode(merged));
        }
        return snippetLooksLikeSvg((await response.text()).slice(0, 4096));
      }
    } catch {
      // CORS/CSP: si usa il probe nel service worker.
    }
  }
  if (/^https?:/i.test(src)) return requestBackgroundSvgProbe(src);
  return false;
}

/** Determina dinamicamente se una risorsa immagine è in realtà un SVG. */
export function probeSvgUrl(rawUrl: string, doc: Document = document): Promise<boolean> {
  const key = `${doc.baseURI}|${rawUrl.trim()}`;
  const cached = svgProbeCache.get(key);
  if (cached) return cached;
  const promise = probeSvgUncached(rawUrl, doc).catch(() => false);
  svgProbeCache.set(key, promise);
  return promise;
}
