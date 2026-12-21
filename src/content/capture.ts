import {
  boxFromEdges,
  chooseViewportMapping,
  isEffectivelyInViewport,
  isLargerThanViewport,
  mapRectToScreenshot,
  targetPixelSize,
  validateOutputSize,
  type ViewportMappingMetrics,
} from '../shared/geometry';
import type { RuntimeResponse } from '../shared/messages';
import type { Box } from '../shared/types';
import { checkComposedVisibility, scrollIntoViewInstant, waitFrames } from './dom';
import { ExportError } from './errors';
import { canvasToPngBlob, type RasterizedPng } from './svg-export';

export interface CaptureOverlayHooks {
  /** Nasconde toolbar, evidenziazioni e HUD prima dello screenshot. */
  hideOverlay: () => void;
  /** Ripristina l'overlay dopo lo screenshot. */
  showOverlay: () => void;
}

export interface CaptureOptions extends CaptureOverlayHooks {
  scale: number;
  targetDocument?: Document;
}

const CAPTURE_TIMEOUT_MS = 10_000;

function requestVisibleCapture(): Promise<string> {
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

function loadScreenshot(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new ExportError('CAPTURE_FAILED', 'Lo screenshot ricevuto non è un’immagine valida.'));
    image.src = dataUrl;
  });
}

/**
 * Ritaglia lo screenshot e lo ridisegna alla dimensione richiesta.
 * Le coordinate sono mappate tramite il rapporto bitmap/viewport, così DPR
 * frazionari e zoom del browser non introducono offset o clipping.
 */
export async function cropScreenshotToPng(
  dataUrl: string,
  rect: Box,
  scale: number,
  options: {
    targetDocument?: Document;
    viewportWidth?: number;
    viewportHeight?: number;
    mappingMetrics?: ViewportMappingMetrics;
  } = {},
): Promise<RasterizedPng> {
  const targetDocument = options.targetDocument ?? document;
  const viewportWidth = options.viewportWidth ?? window.innerWidth;
  const viewportHeight = options.viewportHeight ?? window.innerHeight;
  const image = await loadScreenshot(dataUrl);
  let mapWidth = viewportWidth;
  let mapHeight = viewportHeight;
  if (options.mappingMetrics) {
    const chosen = chooseViewportMapping(image.naturalWidth, image.naturalHeight, options.mappingMetrics);
    mapWidth = chosen.width;
    mapHeight = chosen.height;
  }
  const crop = mapRectToScreenshot(rect, image.naturalWidth, image.naturalHeight, mapWidth, mapHeight);
  if (crop.sw < 1 || crop.sh < 1) {
    throw new ExportError(
      'CAPTURE_OFFSCREEN',
      'L’area da catturare non è visibile nella viewport: nessun file è stato creato.',
    );
  }
  const target = targetPixelSize(rect.width, rect.height, scale);
  const sizeError = validateOutputSize(target.width, target.height);
  if (sizeError) throw new ExportError('TOO_LARGE', sizeError);

  const canvas = targetDocument.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;
  const context = canvas.getContext('2d');
  if (!context) throw new ExportError('CAPTURE_FAILED', 'Canvas 2D non disponibile per elaborare la cattura.');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, target.width, target.height);
  let blob: Blob;
  try {
    blob = await canvasToPngBlob(canvas);
  } catch {
    throw new ExportError('CAPTURE_FAILED', 'Non è stato possibile convertire la cattura in PNG.');
  }
  return { blob, width: target.width, height: target.height };
}

/**
 * Cattura un rettangolo già visibile nella viewport. Nasconde l'overlay per
 * due frame, richiede lo screenshot al service worker e ritaglia.
 */
export async function captureViewportRectToPng(rect: Box, options: CaptureOptions): Promise<RasterizedPng> {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  if (!isEffectivelyInViewport(rect, viewportWidth, viewportHeight, 0.75)) {
    throw new ExportError(
      'CAPTURE_OFFSCREEN',
      'L’area selezionata non è completamente visibile nella viewport. Riselezionala o riduci lo zoom.',
    );
  }

  const root = document.documentElement;
  const mappingMetrics: ViewportMappingMetrics = {
    innerWidth: viewportWidth,
    innerHeight: viewportHeight,
    clientWidth: root.clientWidth,
    clientHeight: root.clientHeight,
    devicePixelRatio: window.devicePixelRatio || 1,
  };

  options.hideOverlay();
  let dataUrl: string;
  try {
    await waitFrames(2);
    dataUrl = await requestVisibleCapture();
  } finally {
    options.showOverlay();
  }
  return cropScreenshotToPng(dataUrl, rect, options.scale, {
    targetDocument: options.targetDocument ?? document,
    viewportWidth,
    viewportHeight,
    mappingMetrics,
  });
}

export interface PreparedCapture {
  rect: Box;
  /** true se è stato necessario scorrere la pagina. */
  scrolled: boolean;
}

/**
 * Porta l'elemento completamente in viewport (scorrimento istantaneo) e
 * verifica che non venga tagliato dalla viewport o dal suo iframe.
 */
export async function prepareElementForCapture(element: Element): Promise<PreparedCapture> {
  if (!element.isConnected) {
    throw new ExportError('NO_ELEMENT', 'L’elemento non è più presente nella pagina.');
  }
  let check = checkComposedVisibility(element);
  let scrolled = false;
  if (!check.fullyVisible) {
    scrollIntoViewInstant(element);
    await waitFrames(3);
    scrolled = true;
    check = checkComposedVisibility(element);
  }
  if (check.fullyVisible) return { rect: check.raw, scrolled };

  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const raw = check.raw;
  if (isLargerThanViewport(raw.width, raw.height, viewportWidth, viewportHeight, 1)) {
    throw new ExportError(
      'CAPTURE_TOO_LARGE',
      `L’elemento è più grande della viewport (${Math.round(raw.width)}×${Math.round(raw.height)} px rispetto a ${viewportWidth}×${viewportHeight} px): riduci lo zoom del browser o ingrandisci la finestra per esportarlo senza tagli.`,
    );
  }
  throw new ExportError(
    'CAPTURE_OFFSCREEN',
    `L’elemento non è completamente visibile nella viewport o nel contenitore iframe (${Math.round(raw.width)}×${Math.round(raw.height)} px). Riduci lo zoom o ingrandisci la finestra e riprova.`,
  );
}

/** Esporta un elemento tramite cattura visibile e ritaglio ad alta precisione. */
export async function captureVisibleElementToPng(
  element: Element,
  options: CaptureOptions,
): Promise<RasterizedPng & { scrolled: boolean }> {
  const prepared = await prepareElementForCapture(element);
  const result = await captureViewportRectToPng(prepared.rect, options);
  return { ...result, scrolled: prepared.scrolled };
}

export function isRectInsideViewport(rect: Box): boolean {
  return isEffectivelyInViewport(rect, window.innerWidth, window.innerHeight, 0.75);
}

export function viewportBox(): Box {
  return boxFromEdges(0, 0, window.innerWidth, window.innerHeight);
}
