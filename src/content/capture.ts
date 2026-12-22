import {
  chooseViewportMapping,
  isEffectivelyInViewport,
  isLargerThanViewport,
  mapRectToScreenshot,
  targetPixelSize,
  validateOutputSize,
  type ViewportMappingMetrics,
} from '../shared/geometry';
import type { Box } from '../shared/types';
import {
  buildUpscaleNotice,
  loadScreenshot,
  pauseAnimationsForCapture,
  requestVisibleCapture,
  type CaptureOverlayHooks,
} from './capture-core';
import { checkComposedVisibility, getComposedRect, scrollIntoViewInstant, waitFrames } from './dom';
import { ExportError } from './errors';
import { resampleScreenshotCrop } from './resample';
import { captureStitchedElementToPng, getRevealableViewport } from './stitched-capture';
import { canvasToPngBlob, type RasterizedPng } from './svg-export';

export type { CaptureOverlayHooks } from './capture-core';

export interface CaptureOptions extends CaptureOverlayHooks {
  scale: number;
  targetDocument?: Document;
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
  let pixels: ImageData;
  try {
    pixels = resampleScreenshotCrop(image, crop, target.width, target.height, targetDocument);
  } catch {
    throw new ExportError('CAPTURE_FAILED', 'Non è stato possibile ricampionare la cattura.');
  }
  context.putImageData(pixels, 0, 0);
  let blob: Blob;
  try {
    blob = await canvasToPngBlob(canvas);
  } catch {
    throw new ExportError('CAPTURE_FAILED', 'Non è stato possibile convertire la cattura in PNG.');
  }
  return {
    blob,
    width: target.width,
    height: target.height,
    notice: buildUpscaleNotice(crop.sw, crop.sh, target.width, target.height, scale),
  };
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
  const resumeAnimations = pauseAnimationsForCapture();
  let dataUrl: string;
  try {
    await waitFrames(2);
    dataUrl = await requestVisibleCapture();
  } finally {
    resumeAnimations();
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
    `L’elemento non è completamente visibile nella viewport o nel contenitore iframe (${Math.round(raw.width)}×${Math.round(raw.height)} px). Riduci lo zoom, ingrandisci la finestra o seleziona un’area più piccola con la selezione manuale.`,
  );
}

/**
 * Esporta un elemento tramite cattura visibile e ritaglio ad alta precisione.
 * Se l'elemento supera la viewport viene catturato a riquadri con stitching,
 * evitando header/footer fissi o sticky e sovrapposizioni.
 */
export async function captureVisibleElementToPng(
  element: Element,
  options: CaptureOptions,
): Promise<RasterizedPng & { scrolled: boolean }> {
  if (!element.isConnected) {
    throw new ExportError('NO_ELEMENT', 'L’elemento non è più presente nella pagina.');
  }
  const raw = getComposedRect(element);
  const revealable = getRevealableViewport(element);
  if (raw.width > revealable.width + 1 || raw.height > revealable.height + 1) {
    const stitched = await captureStitchedElementToPng(element, options);
    return { ...stitched, scrolled: true };
  }
  const prepared = await prepareElementForCapture(element);
  const result = await captureViewportRectToPng(prepared.rect, options);
  return { ...result, scrolled: prepared.scrolled };
}
