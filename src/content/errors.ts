export type ExportErrorCode =
  | 'SVG_EMPTY'
  | 'SVG_RASTER'
  | 'SVG_NOT_AVAILABLE'
  | 'CANVAS_TAINTED'
  | 'CANVAS_FAILED'
  | 'TOO_LARGE'
  | 'CLIPBOARD_UNAVAILABLE'
  | 'CLIPBOARD_FAILED'
  | 'CAPTURE_PERMISSION'
  | 'CAPTURE_INACTIVE'
  | 'CAPTURE_RATE_LIMITED'
  | 'CAPTURE_OFFSCREEN'
  | 'CAPTURE_TOO_LARGE'
  | 'CAPTURE_FAILED'
  | 'NO_ELEMENT'
  | 'UNKNOWN';

export class ExportError extends Error {
  readonly code: ExportErrorCode;

  constructor(code: ExportErrorCode, message: string) {
    super(message);
    this.name = 'ExportError';
    this.code = code;
  }
}

export function readableError(error: unknown, fallback = 'Operazione non riuscita.'): string {
  if (error instanceof ExportError) return error.message;
  if (error instanceof Error) {
    const message = error.message.trim();
    if (!message) return fallback;
    if (/activeTab|<all_urls>|permission/i.test(message) && /capture|tab|all_urls|activeTab/i.test(message)) {
      return 'Cattura schermo non consentita su questa scheda. Apri il popup dell’estensione cliccando la sua icona, poi riprova.';
    }
    return message;
  }
  if (typeof error === 'string' && error.trim()) return error.trim();
  return fallback;
}
