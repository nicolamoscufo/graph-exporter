import { buildExportFilename } from '../shared/heuristics';
import type { CandidateKind, DefaultFormat, Settings } from '../shared/types';
import { exportCanvasToPng } from './canvas-export';
import {
  captureViewportRectToPng,
  captureVisibleElementToPng,
  type CaptureOverlayHooks,
} from './capture';
import { ExportError, readableError } from './errors';
import type { ToolbarAction } from './overlay';
import { rasterizePreparedSvg, serializeSvgElement, type RasterizedPng } from './svg-export';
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

async function pngFromSvg(
  record: CandidateRecord,
  settings: Settings,
  hooks: CaptureOverlayHooks,
): Promise<PngResult> {
  if (!record.element) throw new ExportError('NO_ELEMENT', 'SVG non più presente nella pagina.');
  const svg = record.element as SVGSVGElement;
  const scale = settings.scale;
  const transparent = settings.transparentBackground;

  let prepared: Awaited<ReturnType<typeof serializeSvgElement>>;
  try {
    prepared = await serializeSvgElement(svg, { transparentBackground: transparent });
  } catch (serializeError) {
    try {
      const fallback = await captureRecordAsPng(record, scale, transparent, hooks);
      return {
        ...fallback,
        usedFallback: true,
        notice: combineNotices(
          'Serializzazione SVG non riuscita: PNG creato con cattura schermo.',
          fallback.notice,
        ),
      };
    } catch (captureError) {
      throw new ExportError(
        captureError instanceof ExportError ? captureError.code : 'SVG_RASTER',
        `${readableError(serializeError, 'Serializzazione SVG non riuscita.')} Anche la cattura schermo di riserva non è riuscita: ${readableError(captureError)}`,
      );
    }
  }

  // Se l'SVG contiene risorse esterne non incorporate, la cattura visibile è
  // più fedele. Se la cattura non è consentita si tenta comunque la
  // rasterizzazione dell'SVG con le risorse disponibili.
  if (prepared.hasUnresolvedResources) {
    try {
      const fallback = await captureRecordAsPng(record, scale, transparent, hooks);
      return {
        ...fallback,
        usedFallback: true,
        notice: combineNotices(
          'Alcune risorse dell’SVG non sono state incorporate: PNG creato con cattura schermo.',
          fallback.notice,
        ),
      };
    } catch {
      // prosegue con la rasterizzazione best-effort
    }
  }

  try {
    const raster = await rasterizePreparedSvg(prepared, scale);
    return {
      ...raster,
      usedFallback: false,
      notice: combineNotices(prepared.warnings[0]),
    };
  } catch (rasterError) {
    try {
      const fallback = await captureRecordAsPng(record, scale, transparent, hooks);
      return {
        ...fallback,
        usedFallback: true,
        notice: combineNotices(
          'Il rendering vettoriale non è riuscito: PNG creato con cattura schermo.',
          fallback.notice,
        ),
      };
    } catch (captureError) {
      throw new ExportError(
        captureError instanceof ExportError ? captureError.code : 'SVG_RASTER',
        `${readableError(rasterError, 'Rasterizzazione SVG non riuscita.')} Anche la cattura schermo di riserva non è riuscita: ${readableError(captureError)}`,
      );
    }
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
  switch (record.kind) {
    case 'svg':
      return pngFromSvg(record, settings, hooks);
    case 'canvas':
      return pngFromCanvas(record, settings, hooks);
    case 'html':
    case 'iframe':
    case 'image':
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
    const vectorSource = record.vectorElement ?? (record.kind === 'svg' ? record.element : null);
    if (!record.vector || !vectorSource) {
      throw new ExportError(
        'SVG_NOT_AVAILABLE',
        'SVG non disponibile: questa visualizzazione non è vettoriale e viene esportata solo come PNG.',
      );
    }
    try {
      const prepared = await serializeSvgElement(vectorSource as SVGSVGElement, {
        transparentBackground: settings.transparentBackground,
      });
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
