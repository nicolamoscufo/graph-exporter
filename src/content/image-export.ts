import { rgbaToCss } from '../shared/color';
import { targetPixelSize, validateOutputSize } from '../shared/geometry';
import { resolveEffectiveBackground } from './dom';
import { ExportError } from './errors';
import { fetchResourceBlob, MAX_RESOURCE_BYTES } from './resource-fetch';
import { canvasToPngBlob, type RasterizedPng } from './svg-export';

export interface ImageExportOptions {
  scale: number;
  transparentBackground: boolean;
  targetDocument?: Document;
}

const DECODE_TIMEOUT_MS = 15_000;

async function fetchImageBlob(image: HTMLImageElement): Promise<Blob> {
  const rawSrc = (image.currentSrc || image.getAttribute('src') || '').trim();
  if (!rawSrc) throw new ExportError('IMAGE_FAILED', 'L’immagine non ha un URL sorgente utilizzabile.');
  const blob = await fetchResourceBlob(rawSrc, image.ownerDocument);
  if (blob.size > MAX_RESOURCE_BYTES) {
    throw new ExportError('IMAGE_FAILED', 'L’immagine sorgente è troppo grande.');
  }
  return blob;
}

function decodeImageBlob(blob: Blob): Promise<{ element: HTMLImageElement; release: () => void }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const element = new Image();
    element.decoding = 'async';
    let settled = false;
    const release = (): void => URL.revokeObjectURL(url);
    const finish = (fn: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };
    const timer = setTimeout(() => {
      finish(() => {
        release();
        reject(new ExportError('IMAGE_FAILED', 'Decodifica dell’immagine non completata in tempo.'));
      });
    }, DECODE_TIMEOUT_MS);
    element.onload = () => {
      finish(() => {
        if (!(element.naturalWidth > 0) || !(element.naturalHeight > 0)) {
          release();
          reject(new ExportError('IMAGE_FAILED', 'L’immagine sorgente è vuota.'));
          return;
        }
        resolve({ element, release });
      });
    };
    element.onerror = () => {
      finish(() => {
        release();
        reject(new ExportError('IMAGE_FAILED', 'Impossibile decodificare l’immagine sorgente.'));
      });
    };
    element.src = url;
  });
}

function drawWithObjectFit(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  objectFit: string,
): void {
  const fit = objectFit || 'fill';
  if (fit === 'contain' || fit === 'scale-down') {
    let scale = Math.min(targetWidth / sourceWidth, targetHeight / sourceHeight);
    if (fit === 'scale-down') scale = Math.min(1, scale);
    const width = sourceWidth * scale;
    const height = sourceHeight * scale;
    context.drawImage(source, (targetWidth - width) / 2, (targetHeight - height) / 2, width, height);
    return;
  }
  if (fit === 'cover') {
    const scale = Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight);
    const width = sourceWidth * scale;
    const height = sourceHeight * scale;
    context.drawImage(source, (targetWidth - width) / 2, (targetHeight - height) / 2, width, height);
    return;
  }
  if (fit === 'none') {
    context.drawImage(
      source,
      (targetWidth - sourceWidth) / 2,
      (targetHeight - sourceHeight) / 2,
      sourceWidth,
      sourceHeight,
    );
    return;
  }
  context.drawImage(source, 0, 0, sourceWidth, sourceHeight, 0, 0, targetWidth, targetHeight);
}

async function waitForDomImage(image: HTMLImageElement): Promise<void> {
  if (image.complete) {
    if (image.naturalWidth > 0 && image.naturalHeight > 0) return;
    throw new ExportError('IMAGE_FAILED', 'L’immagine non è stata caricata correttamente.');
  }
  try {
    await image.decode();
  } catch {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new ExportError('IMAGE_FAILED', 'Caricamento immagine non completato.')),
        DECODE_TIMEOUT_MS,
      );
      const cleanup = (): void => {
        clearTimeout(timer);
        image.removeEventListener('load', onLoad);
        image.removeEventListener('error', onError);
      };
      const onLoad = (): void => {
        cleanup();
        resolve();
      };
      const onError = (): void => {
        cleanup();
        reject(new ExportError('IMAGE_FAILED', 'Impossibile caricare l’immagine dalla pagina.'));
      };
      image.addEventListener('load', onLoad, { once: true });
      image.addEventListener('error', onError, { once: true });
    });
  }
  if (!(image.naturalWidth > 0) || !(image.naturalHeight > 0)) {
    throw new ExportError('IMAGE_FAILED', 'L’immagine non ha dimensioni valide.');
  }
}

async function renderSourceToPng(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  image: HTMLImageElement,
  target: { width: number; height: number },
  options: ImageExportOptions,
): Promise<RasterizedPng> {
  const targetDocument = options.targetDocument ?? image.ownerDocument;
  const canvas = targetDocument.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;
  const context = canvas.getContext('2d');
  if (!context) throw new ExportError('IMAGE_FAILED', 'Canvas 2D non disponibile per esportare l’immagine.');

  if (!options.transparentBackground) {
    const background = resolveEffectiveBackground(image);
    context.fillStyle = rgbaToCss(background);
    context.fillRect(0, 0, target.width, target.height);
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  const style = image.ownerDocument.defaultView?.getComputedStyle(image);
  context.save();
  context.beginPath();
  context.rect(0, 0, target.width, target.height);
  context.clip();
  drawWithObjectFit(
    context,
    source,
    sourceWidth,
    sourceHeight,
    target.width,
    target.height,
    style?.objectFit ?? 'fill',
  );
  context.restore();

  const png = await canvasToPngBlob(canvas);
  return { blob: png, width: target.width, height: target.height };
}

/**
 * Esporta direttamente il contenuto dell'elemento <img> dal file sorgente,
 * senza captureVisibleTab. Cattura solo l'immagine (non la card o gli elementi
 * sovrapposti di ChatGPT). Se la sorgente è un SVG, l'exporter usa il percorso
 * vettoriale prima di arrivare qui.
 */
export async function exportImageToPng(
  image: HTMLImageElement,
  options: ImageExportOptions,
): Promise<RasterizedPng> {
  if (!image.isConnected) {
    throw new ExportError('NO_ELEMENT', 'L’immagine non è più presente nella pagina.');
  }
  const rect = image.getBoundingClientRect();
  if (!(rect.width > 0) || !(rect.height > 0)) {
    throw new ExportError('IMAGE_FAILED', 'L’immagine non ha dimensioni visibili.');
  }
  const target = targetPixelSize(rect.width, rect.height, options.scale);
  const sizeError = validateOutputSize(target.width, target.height);
  if (sizeError) throw new ExportError('TOO_LARGE', sizeError);

  await waitForDomImage(image);
  let decoded: { element: HTMLImageElement; release: () => void } | null = null;
  let fetchError: unknown = null;
  try {
    const blob = await fetchImageBlob(image);
    decoded = await decodeImageBlob(blob);
    return await renderSourceToPng(
      decoded.element,
      decoded.element.naturalWidth,
      decoded.element.naturalHeight,
      image,
      target,
      options,
    );
  } catch (error) {
    fetchError = error;
  } finally {
    decoded?.release();
  }
  // Se il fetch è bloccato ma l'immagine è già caricata e non contamina il
  // canvas (stessa origine/data/blob), la si disegna direttamente dal DOM.
  try {
    return await renderSourceToPng(image, image.naturalWidth, image.naturalHeight, image, target, options);
  } catch {
    throw fetchError instanceof ExportError
      ? fetchError
      : new ExportError('IMAGE_FAILED', 'Impossibile leggere l’immagine sorgente.');
  }
}
