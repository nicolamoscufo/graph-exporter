import { buildExportFilename } from '../shared/heuristics';
import type { CandidateKind, DefaultFormat, Settings } from '../shared/types';
import { exportCanvasToPng } from './canvas-export';
import {
  captureViewportRectToPng,
  captureVisibleElementToPng,
  type CaptureOverlayHooks,
} from './capture';
import { resolveEffectiveBackground } from './dom';
import { ExportError, readableError } from './errors';
import { exportImageToPng } from './image-export';
import { fetchResourceText } from './resource-fetch';
import type { ToolbarAction } from './overlay';
import {
  prepareStandaloneSvg,
  rasterizePreparedSvg,
  serializeSvgElement,
  type PreparedSvg,
  type RasterizedPng,
} from './svg-export';
import type { CandidateRecord } from './types';

export interface ExportOutcome {
  action: ToolbarAction;
  kind: CandidateKind;
  format: DefaultFormat;
  blob: Blob;
  filename: string;
  /** Dimensioni in pixel per i PNG; dimensioni CSS per gli SVG. */
  width: number;
  height: number;
  bytes: number;
  notice?: string;
  usedFallback: boolean;
}

interface PngResult extends RasterizedPng {
  notice?: string;
  usedFallback: boolean;
}

function combineNotices(...notices: Array<string | undefined | null>): string | undefined {
  const unique = [...new Set(notices.filter((notice): notice is string => !!notice && notice.trim().length > 0))];
  return unique.length > 0 ? unique.join(' ') : undefined;
}

function captureHooks(overlay: { setHiddenForCapture: (hidden: boolean) => void }): CaptureOverlayHooks {
  return {
    hideOverlay: () => overlay.setHiddenForCapture(true),
    showOverlay: () => overlay.setHiddenForCapture(false),
  };
}

const TRANSPARENT_CAPTURE_NOTICE =
  'Sfondo trasparente non disponibile per la cattura schermo: è stato mantenuto lo sfondo visibile.';

async function captureRecordAsPng(
  record: CandidateRecord,
  scale: number,
  transparentRequested: boolean,
  hooks: CaptureOverlayHooks,
): Promise<PngResult> {
  let raster: RasterizedPng;
  if (record.kind === 'area' || record.areaRect) {
    if (!record.areaRect) throw new ExportError('NO_ELEMENT', 'Area di selezione non disponibile.');
    raster = await captureViewportRectToPng(record.areaRect, { scale, ...hooks });
  } else {
    if (!record.element || !record.element.isConnected) {
      throw new ExportError('NO_ELEMENT', 'L’elemento non è più presente nella pagina.');
    }
    const captured = await captureVisibleElementToPng(record.element, { scale, ...hooks });
    raster = {
      blob: captured.blob,
      width: captured.width,
      height: captured.height,
      ...(captured.notice ? { notice: captured.notice } : {}),
    };
  }
  return {
    ...raster,
    notice: combineNotices(raster.notice, transparentRequested ? TRANSPARENT_CAPTURE_NOTICE : undefined),
    usedFallback: false,
  };
}

async function prepareVectorSvg(record: CandidateRecord, settings: Settings): Promise<PreparedSvg> {
  if (record.vectorUrl) {
    const text = await fetchResourceText(record.vectorUrl, record.document);
    const rect = record.element?.getBoundingClientRect();
    const background = record.element ? resolveEffectiveBackground(record.element) : undefined;
    return prepareStandaloneSvg(text, {
      ...(rect && rect.width > 0 ? { width: rect.width } : {}),
      ...(rect && rect.height > 0 ? { height: rect.height } : {}),
      transparentBackground: settings.transparentBackground,
      ...(background ? { backgroundColor: background } : {}),
      baseDocument: record.document,
    });
  }
  const vectorSource = record.vectorElement ?? (record.kind === 'svg' ? record.element : null);
  if (!vectorSource) {
    throw new ExportError(
      'SVG_NOT_AVAILABLE',
      'SVG non disponibile: questa visualizzazione non è vettoriale e viene esportata solo come PNG.',
    );
  }
  return serializeSvgElement(vectorSource as SVGSVGElement, {
    transparentBackground: settings.transparentBackground,
  });
}

async function pngFromSvg(record: CandidateRecord, settings: Settings): Promise<PngResult> {
  if (!record.vectorUrl && !record.vectorElement && record.kind === 'svg' && !record.element) {
    throw new ExportError('NO_ELEMENT', 'SVG non più presente nella pagina.');
  }
  const prepared = await prepareVectorSvg(record, settings);
  try {
    const raster = await rasterizePreparedSvg(prepared, settings.scale);
    return {
      ...raster,
      usedFallback: false,
      notice: combineNotices(prepared.warnings[0]),
    };
  } catch (rasterError) {
    throw new ExportError(
      rasterError instanceof ExportError ? rasterError.code : 'SVG_RASTER',
      readableError(rasterError, 'Rasterizzazione SVG non riuscita.'),
    );
  }
}

async function pngFromImage(record: CandidateRecord, settings: Settings): Promise<PngResult> {
  if (!record.element) throw new ExportError('NO_ELEMENT', 'Immagine non più presente nella pagina.');
  const image = record.element;
  if (image.localName.toLowerCase() !== 'img') {
    throw new ExportError('NO_ELEMENT', 'L’elemento selezionato non è un’immagine.');
  }
  try {
    const raster = await exportImageToPng(image as HTMLImageElement, {
      scale: settings.scale,
      transparentBackground: settings.transparentBackground,
    });
    return { ...raster, usedFallback: false };
  } catch (error) {
    if (error instanceof ExportError && error.code === 'TOO_LARGE') throw error;
    throw new ExportError(
      error instanceof ExportError ? error.code : 'IMAGE_FAILED',
      readableError(error, 'Export dell’immagine non riuscito.'),
    );
  }
}

async function pngFromCanvas(
  record: CandidateRecord,
  settings: Settings,
  hooks: CaptureOverlayHooks,
): Promise<PngResult> {
  if (!record.element) throw new ExportError('NO_ELEMENT', 'Canvas non più presente nella pagina.');
  const canvas = record.element as HTMLCanvasElement;
  try {
    const raster = await exportCanvasToPng(canvas, {
      scale: settings.scale,
      transparentBackground: settings.transparentBackground,
    });
    return { ...raster, usedFallback: false };
  } catch (error) {
    if (error instanceof ExportError && error.code === 'TOO_LARGE') throw error;
    try {
      const fallback = await captureRecordAsPng(record, settings.scale, settings.transparentBackground, hooks);
      return {
        ...fallback,
        usedFallback: true,
        notice: combineNotices(
          'Il canvas non è leggibile direttamente (contenuto cross-origin): PNG creato con cattura schermo.',
          fallback.notice,
        ),
      };
    } catch (captureError) {
      throw new ExportError(
        captureError instanceof ExportError ? captureError.code : 'CANVAS_FAILED',
        `${readableError(error, 'Export del canvas non riuscito.')} Anche la cattura schermo di riserva non è riuscita: ${readableError(captureError)}`,
      );
    }
  }
}

async function createPng(
  record: CandidateRecord,
  settings: Settings,
  hooks: CaptureOverlayHooks,
): Promise<PngResult> {
  // Qualsiasi candidato con sorgente vettoriale viene renderizzato dall'SVG
  // (mai con screenshot), anche se il contenitore è un wrapper o un <img>.
  if (record.vector && (record.vectorUrl || record.vectorElement || record.kind === 'svg')) {
    return pngFromSvg(record, settings);
  }
  switch (record.kind) {
    case 'canvas':
      return pngFromCanvas(record, settings, hooks);
    case 'image':
      return pngFromImage(record, settings);
    case 'html':
    case 'iframe':
    case 'area':
      return captureRecordAsPng(record, settings.scale, settings.transparentBackground, hooks);
    default:
      throw new ExportError('UNKNOWN', 'Tipo di visualizzazione non supportato.');
  }
}

/** Copia un PNG negli appunti tramite Clipboard API (PNG image). */
export async function copyPngToClipboard(blob: Blob): Promise<void> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard || typeof navigator.clipboard.write !== 'function') {
    throw new ExportError(
      'CLIPBOARD_UNAVAILABLE',
      'La copia di immagini negli appunti non è supportata da questo browser. Usa “Scarica PNG”.',
    );
  }
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  } catch (error) {
    const name = (error as { name?: string }).name;
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      throw new ExportError(
        'CLIPBOARD_FAILED',
        'Il browser non ha consentito la copia negli appunti. Concedi il permesso o usa “Scarica PNG”.',
      );
    }
    throw new ExportError(
      'CLIPBOARD_FAILED',
      `Copia negli appunti non riuscita${error instanceof Error && error.message ? `: ${error.message}` : '.'}`,
    );
  }
}

/** Avvia il download locale di un Blob con nome file esplicito. */
export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  (document.body ?? document.documentElement).appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export interface ExportOverlayHook {
  setHiddenForCapture: (hidden: boolean) => void;
}

/**
 * Esegue l'azione richiesta. Per "copy-png" copia negli appunti; per i
 * download restituisce anche il nome file usato. Le notifiche sono gestite dal
 * chiamante tramite l'outcome o l'eccezione ExportError.
 */
export async function executeExport(
  record: CandidateRecord,
  action: ToolbarAction,
  settings: Settings,
  overlay: ExportOverlayHook,
  date: Date = new Date(),
): Promise<ExportOutcome> {
  const hooks = captureHooks(overlay);

  if (action === 'download-svg') {
    const hasVectorSource = Boolean(record.vectorUrl || record.vectorElement || (record.kind === 'svg' && record.element));
    if (!record.vector || !hasVectorSource) {
      throw new ExportError(
        'SVG_NOT_AVAILABLE',
        'SVG non disponibile: questa visualizzazione non è vettoriale e viene esportata solo come PNG.',
      );
    }
    try {
      const prepared = await prepareVectorSvg(record, settings);
      const blob = new Blob([prepared.text], { type: 'image/svg+xml;charset=utf-8' });
      const filename = buildExportFilename({ format: 'svg', label: record.label, date });
      triggerDownload(blob, filename);
      return {
        action,
        kind: record.kind,
        format: 'svg',
        blob,
        filename,
        width: prepared.width,
        height: prepared.height,
        bytes: blob.size,
        notice: combineNotices(prepared.warnings[0]),
        usedFallback: false,
      };
    } catch (error) {
      if (error instanceof ExportError) throw error;
      throw new ExportError('UNKNOWN', readableError(error, 'Esportazione SVG non riuscita.'));
    }
  }

  const png = await createPng(record, settings, hooks);
  const filename = buildExportFilename({ format: 'png', label: record.label, date });
  if (action === 'copy-png') {
    await copyPngToClipboard(png.blob);
  } else {
    triggerDownload(png.blob, filename);
  }
  return {
    action,
    kind: record.kind,
    format: 'png',
    blob: png.blob,
    filename,
    width: png.width,
    height: png.height,
    bytes: png.blob.size,
    notice: png.notice,
    usedFallback: png.usedFallback,
  };
}
