import { rgbaToCss } from '../shared/color';
import { targetPixelSize, validateOutputSize } from '../shared/geometry';
import { resolveEffectiveBackground } from './dom';
import { ExportError } from './errors';
import { canvasToPngBlob, type RasterizedPng } from './svg-export';

export interface CanvasExportOptions {
  scale: number;
  transparentBackground: boolean;
  targetDocument?: Document;
}

function isTaintedError(error: unknown): boolean {
  if (!error) return false;
  if (typeof DOMException !== 'undefined' && error instanceof DOMException && error.name === 'SecurityError') return true;
  const name = (error as { name?: string }).name;
  const message = (error as { message?: string }).message ?? '';
  return name === 'SecurityError' || /tainted|insecure|origin-clean/i.test(message);
}

/**
 * Esporta il contenuto di un canvas dal suo backing store, ridisegnandolo alla
 * dimensione CSS × scala. Non produce SVG. Se il canvas è contaminato da
 * risorse cross-origin, l'errore CANVAS_TAINTED permette il fallback a
 * captureVisibleTab.
 */
export async function exportCanvasToPng(
  canvas: HTMLCanvasElement,
  options: CanvasExportOptions,
): Promise<RasterizedPng> {
  if (!(canvas.width > 0) || !(canvas.height > 0)) {
    throw new ExportError('CANVAS_FAILED', 'Il canvas è vuoto e non può essere esportato.');
  }
  const rect = canvas.getBoundingClientRect();
  if (!(rect.width > 0) || !(rect.height > 0)) {
    throw new ExportError('CANVAS_FAILED', 'Il canvas non ha dimensioni visibili.');
  }
  const target = targetPixelSize(rect.width, rect.height, options.scale);
  const sizeError = validateOutputSize(target.width, target.height);
  if (sizeError) throw new ExportError('TOO_LARGE', sizeError);

  const targetDocument = options.targetDocument ?? document;
  const output = targetDocument.createElement('canvas');
  output.width = target.width;
  output.height = target.height;
  const context = output.getContext('2d');
  if (!context) throw new ExportError('CANVAS_FAILED', 'Canvas 2D non disponibile per generare il PNG.');

  if (!options.transparentBackground) {
    const background = resolveEffectiveBackground(canvas);
    context.fillStyle = rgbaToCss(background);
    context.fillRect(0, 0, target.width, target.height);
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';

  try {
    context.drawImage(canvas, 0, 0, canvas.width, canvas.height, 0, 0, target.width, target.height);
    const blob = await canvasToPngBlob(output);
    return { blob, width: target.width, height: target.height };
  } catch (error) {
    if (isTaintedError(error)) {
      throw new ExportError(
        'CANVAS_TAINTED',
        'Il canvas contiene dati protetti da cross-origin e non può essere letto direttamente.',
      );
    }
    throw new ExportError('CANVAS_FAILED', 'Non è stato possibile esportare il contenuto del canvas.');
  }
}
