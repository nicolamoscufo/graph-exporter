import type { DefaultFormat, ExportScale, Settings } from './types';

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  scale: 2,
  defaultFormat: 'png',
  transparentBackground: false,
  autoDetect: true,
});

const VALID_SCALES: readonly ExportScale[] = [1, 2, 4];
const VALID_FORMATS: readonly DefaultFormat[] = ['png', 'svg'];

export function normalizeScale(value: unknown, fallback: ExportScale = DEFAULT_SETTINGS.scale): ExportScale {
  const numeric = typeof value === 'string' ? Number(value) : value;
  return VALID_SCALES.includes(numeric as ExportScale) ? (numeric as ExportScale) : fallback;
}

export function normalizeFormat(
  value: unknown,
  fallback: DefaultFormat = DEFAULT_SETTINGS.defaultFormat,
): DefaultFormat {
  return VALID_FORMATS.includes(value as DefaultFormat) ? (value as DefaultFormat) : fallback;
}

/** Normalizza dati provenienti da storage o messaggi, senza fidarsi della forma. */
export function normalizeSettings(input: unknown): Settings {
  const source = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  return {
    scale: normalizeScale(source.scale),
    defaultFormat: normalizeFormat(source.defaultFormat),
    transparentBackground:
      typeof source.transparentBackground === 'boolean'
        ? source.transparentBackground
        : DEFAULT_SETTINGS.transparentBackground,
    autoDetect: typeof source.autoDetect === 'boolean' ? source.autoDetect : DEFAULT_SETTINGS.autoDetect,
  };
}

/** Legge le impostazioni da chrome.storage.local (nessuna sincronizzazione cloud). */
export async function loadSettings(): Promise<Settings> {
  try {
    const stored = await chrome.storage.local.get({ ...DEFAULT_SETTINGS });
    return normalizeSettings(stored);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** Salva una modifica parziale e restituisce le impostazioni normalizzate. */
export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await loadSettings();
  const next = normalizeSettings({ ...current, ...patch });
  await chrome.storage.local.set(next);
  return next;
}
