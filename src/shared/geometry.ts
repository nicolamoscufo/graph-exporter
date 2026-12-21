import type { Box } from './types';

export const MAX_CANVAS_PIXELS = 40_000_000;
export const MAX_CANVAS_DIMENSION = 16_384;
export const VIEWPORT_TOLERANCE = 0.75;

export interface ScreenshotCrop {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface PixelSize {
  width: number;
  height: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function boxFromRect(rect: { left: number; top: number; width: number; height: number }): Box {
  return {
    left: rect.left,
    top: rect.top,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    width: rect.width,
    height: rect.height,
  };
}

export function boxFromEdges(left: number, top: number, right: number, bottom: number): Box {
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
  };
}

/** Normalizza un rettangolo disegnato fra due punti (in qualsiasi direzione). */
export function boxFromPoints(x1: number, y1: number, x2: number, y2: number): Box {
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const right = Math.max(x1, x2);
  const bottom = Math.max(y1, y2);
  return boxFromEdges(left, top, right, bottom);
}

export function clampBoxToViewport(rect: Box, viewportWidth: number, viewportHeight: number): Box {
  const left = clamp(rect.left, 0, viewportWidth);
  const top = clamp(rect.top, 0, viewportHeight);
  const right = clamp(rect.right, 0, viewportWidth);
  const bottom = clamp(rect.bottom, 0, viewportHeight);
  return boxFromEdges(left, top, right, bottom);
}

/**
 * Dimensione in pixel del PNG richiesto: pixel CSS dell'elemento × fattore.
 * Arrotondamento coerente con il canvas che verrà creato.
 */
export function targetPixelSize(cssWidth: number, cssHeight: number, scale: number): PixelSize {
  return {
    width: Math.max(1, Math.round(cssWidth * scale)),
    height: Math.max(1, Math.round(cssHeight * scale)),
  };
}

/** Restituisce un messaggio leggibile se il canvas supererebbe i limiti sicuri. */
export function validateOutputSize(width: number, height: number): string | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    return 'Dimensioni di output non valide.';
  }
  if (width > MAX_CANVAS_DIMENSION || height > MAX_CANVAS_DIMENSION) {
    return `Output troppo grande (${width}×${height} px, massimo ${MAX_CANVAS_DIMENSION} px per lato). Riduci la qualità o la dimensione dell'elemento.`;
  }
  if (width * height > MAX_CANVAS_PIXELS) {
    return `Output troppo grande (${width}×${height} px). Riduci la qualità (es. 2x) o ingrandisci meno la finestra.`;
  }
  return null;
}

/** L'elemento è interamente dentro la viewport (con tolleranza sub-pixel)? */
export function isEffectivelyInViewport(
  rect: Pick<Box, 'left' | 'top' | 'right' | 'bottom' | 'width' | 'height'>,
  viewportWidth: number,
  viewportHeight: number,
  tolerance = VIEWPORT_TOLERANCE,
): boolean {
  if (rect.width <= 0 || rect.height <= 0) return false;
  return (
    rect.left >= -tolerance &&
    rect.top >= -tolerance &&
    rect.right <= viewportWidth + tolerance &&
    rect.bottom <= viewportHeight + tolerance
  );
}

/** L'elemento è più grande della viewport visibile? */
export function isLargerThanViewport(
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number,
  tolerance = 1,
): boolean {
  return width > viewportWidth + tolerance || height > viewportHeight + tolerance;
}

/**
 * Mappa un rettangolo CSS (coordinate viewport) nei pixel dello screenshot.
 * Usare il rapporto bitmap/viewport invece di assumere devicePixelRatio:
 * copre DPR frazionari, zoom del browser e arrotondamenti dello screenshot.
 */
export function mapRectToScreenshot(
  rect: Pick<Box, 'left' | 'top' | 'right' | 'bottom'>,
  imageWidth: number,
  imageHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): ScreenshotCrop {
  if (imageWidth <= 0 || imageHeight <= 0 || viewportWidth <= 0 || viewportHeight <= 0) {
    return { sx: 0, sy: 0, sw: 0, sh: 0 };
  }
  const scaleX = imageWidth / viewportWidth;
  const scaleY = imageHeight / viewportHeight;
  const x0 = clamp(Math.round(rect.left * scaleX), 0, imageWidth);
  const y0 = clamp(Math.round(rect.top * scaleY), 0, imageHeight);
  const x1 = clamp(Math.round(rect.right * scaleX), 0, imageWidth);
  const y1 = clamp(Math.round(rect.bottom * scaleY), 0, imageHeight);
  return { sx: x0, sy: y0, sw: Math.max(0, x1 - x0), sh: Math.max(0, y1 - y0) };
}

export interface ViewportMappingMetrics {
  innerWidth: number;
  innerHeight: number;
  clientWidth: number;
  clientHeight: number;
  devicePixelRatio: number;
}

/**
 * Sceglie la larghezza/altezza CSS da usare nella mappatura dello screenshot.
 * Con scrollbar classiche `innerWidth` include la scrollbar e `clientWidth` no:
 * a seconda che captureVisibleTab includa o escluda la barra, la dimensione
 * della bitmap è più vicina a innerWidth × DPR oppure a clientWidth × DPR.
 * Senza scrollbar (o con scrollbar overlay) i valori coincidono.
 */
export function chooseViewportMapping(
  imageWidth: number,
  imageHeight: number,
  metrics: ViewportMappingMetrics,
): { width: number; height: number } {
  const dpr = metrics.devicePixelRatio > 0 ? metrics.devicePixelRatio : 1;
  const pick = (bitmap: number, inner: number, client: number): number => {
    if (!(inner > 0)) return client;
    if (!(client > 0)) return inner;
    const diffInner = Math.abs(bitmap - inner * dpr);
    const diffClient = Math.abs(bitmap - client * dpr);
    return diffClient + 0.5 < diffInner ? client : inner;
  };
  return {
    width: pick(imageWidth, metrics.innerWidth, metrics.clientWidth),
    height: pick(imageHeight, metrics.innerHeight, metrics.clientHeight),
  };
}

/** Offset del contenuto di un iframe rispetto al suo border box (CSS px). */
export function iframeContentOffset(style: {
  borderLeftWidth: string;
  borderTopWidth: string;
  paddingLeft: string;
  paddingTop: string;
}): { x: number; y: number } {
  const num = (value: string): number => {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  return {
    x: num(style.borderLeftWidth) + num(style.paddingLeft),
    y: num(style.borderTopWidth) + num(style.paddingTop),
  };
}
