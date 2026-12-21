export type CaptureErrorCode = 'permission' | 'inactive' | 'rate_limited' | 'failed';

export type RuntimeRequest =
  | { type: 'CGE_CAPTURE_VISIBLE' }
  | { type: 'CGE_START_MANUAL' }
  | { type: 'CGE_PING' };

export type RuntimeResponse =
  | { ok: true; dataUrl?: string; version?: string }
  | { ok: false; error: string; code?: CaptureErrorCode };

export function isRuntimeRequest(value: unknown): value is RuntimeRequest {
  if (!value || typeof value !== 'object') return false;
  const type = (value as { type?: unknown }).type;
  return type === 'CGE_CAPTURE_VISIBLE' || type === 'CGE_START_MANUAL' || type === 'CGE_PING';
}

export const EXTENSION_VERSION = '1.3.0';
