import type { RuntimeResponse } from '../shared/messages';
import { ExportError } from './errors';

export interface CaptureOverlayHooks {
  /** Nasconde toolbar, evidenziazioni e HUD prima dello screenshot. */
  hideOverlay: () => void;
  /** Ripristina l'overlay dopo lo screenshot. */
  showOverlay: () => void;
}

const CAPTURE_TIMEOUT_MS = 10_000;

/** Richiede al service worker uno screenshot PNG della viewport visibile. */
export function requestVisibleCapture(): Promise<string> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };
    const timer = setTimeout(() => {
      finish(() => reject(new ExportError('CAPTURE_FAILED', 'Il service worker non ha risposto in tempo.')));
    }, CAPTURE_TIMEOUT_MS);

    try {
      chrome.runtime.sendMessage({ type: 'CGE_CAPTURE_VISIBLE' }, (response: RuntimeResponse | undefined) => {
        const lastError = chrome.runtime.lastError;
        if (lastError) {
          finish(() =>
            reject(
              new ExportError(
                'CAPTURE_FAILED',
                lastError.message ?? 'Impossibile comunicare con il service worker dell’estensione.',
              ),
            ),
          );
          return;
        }
        if (!response) {
          finish(() => reject(new ExportError('CAPTURE_FAILED', 'Nessuna risposta dal service worker dell’estensione.')));
          return;
        }
        if (!response.ok) {
          if (response.code === 'permission') {
            finish(() =>
              reject(
                new ExportError(
                  'CAPTURE_PERMISSION',
                  'Cattura schermo non consentita su questa scheda. Apri il popup dell’estensione cliccando la sua icona, poi riprova.',
                ),
              ),
            );
          } else if (response.code === 'inactive') {
            finish(() => reject(new ExportError('CAPTURE_INACTIVE', response.error)));
          } else if (response.code === 'rate_limited') {
            finish(() => reject(new ExportError('CAPTURE_RATE_LIMITED', response.error)));
          } else {
            finish(() => reject(new ExportError('CAPTURE_FAILED', response.error)));
          }
          return;
        }
        if (!response.dataUrl) {
          finish(() => reject(new ExportError('CAPTURE_FAILED', 'Lo screenshot non contiene dati immagine.')));
          return;
        }
        finish(() => resolve(response.dataUrl as string));
      });
    } catch (error) {
      finish(() =>
        reject(
          new ExportError(
            'CAPTURE_FAILED',
            error instanceof Error ? error.message : 'Chiamata di cattura non riuscita.',
          ),
        ),
      );
    }
  });
}

export function loadScreenshot(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new ExportError('CAPTURE_FAILED', 'Lo screenshot ricevuto non è un’immagine valida.'));
    image.src = dataUrl;
  });
}

/**
 * Nota leggibile quando il PNG richiesto supera i pixel nativi dello
 * screenshot (es. schermo a DPR 1 e qualità 2x/4x): l'immagine viene
 * ingrandita con Lanczos-3 ma non può acquisire dettaglio oltre lo schermo.
 */
export function buildUpscaleNotice(
  nativeWidth: number,
  nativeHeight: number,
  targetWidth: number,
  targetHeight: number,
  scale: number,
): string | undefined {
  if (targetWidth <= nativeWidth + 0.5 && targetHeight <= nativeHeight + 0.5) return undefined;
  return `Cattura schermo nativa ${Math.max(1, Math.round(nativeWidth))}×${Math.max(1, Math.round(nativeHeight))} px: il PNG ${scale}x (${targetWidth}×${targetHeight} px) è un ingrandimento. Per la massima nitidezza usa 1x oppure l’export SVG/nativo.`;
}

/**
 * Congela animazioni/transizioni e nasconde il caret durante la cattura,
 * usando un constructable stylesheet (non soggetto alla CSP della pagina).
 * Restituisce la funzione di ripristino; in caso di errore non fa nulla.
 */
export function pauseAnimationsForCapture(): () => void {
  try {
    if (typeof CSSStyleSheet === 'undefined' || !('adoptedStyleSheets' in document)) return () => {};
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      '*, *::before, *::after { animation-play-state: paused !important; transition: none !important; caret-color: transparent !important; }',
    );
    const previous = document.adoptedStyleSheets;
    document.adoptedStyleSheets = [...previous, sheet];
    return () => {
      try {
        document.adoptedStyleSheets = previous;
      } catch {
        // ignora
      }
    };
  } catch {
    return () => {};
  }
}
