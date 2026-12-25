export type CaptureErrorCode = 'permission' | 'inactive' | 'rate_limited' | 'failed';

export interface ContentStatus {
  autoDetect: boolean;
  candidateCount: number;
  manualActive: boolean;
}

export type RuntimeRequest =
  | { type: 'CGE_CAPTURE_VISIBLE' }
  | { type: 'CGE_FETCH_IMAGE'; url: string }
  | { type: 'CGE_PROBE_SVG'; url: string }
  | { type: 'CGE_START_MANUAL' }
  | { type: 'CGE_PING' }
  | { type: 'CGE_GET_STATUS' };

export type RuntimeResponse =
  | { ok: true; dataUrl?: string; isSvg?: boolean; version?: string; status?: ContentStatus }
  | { ok: false; error: string; code?: CaptureErrorCode };

export function isRuntimeRequest(value: unknown): value is RuntimeRequest {
  if (!value || typeof value !== 'object') return false;
  const type = (value as { type?: unknown }).type;
  if (type === 'CGE_FETCH_IMAGE' || type === 'CGE_PROBE_SVG') {
    return typeof (value as { url?: unknown }).url === 'string';
  }
  return (
    type === 'CGE_CAPTURE_VISIBLE' ||
    type === 'CGE_START_MANUAL' ||
    type === 'CGE_PING' ||
    type === 'CGE_GET_STATUS'
  );
}

export const EXTENSION_VERSION = '2.3.2';
