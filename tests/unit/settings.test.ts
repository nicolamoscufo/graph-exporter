import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  normalizeFormat,
  normalizeScale,
  normalizeSettings,
  saveSettings,
} from '../../src/shared/settings';
import { isRuntimeRequest } from '../../src/shared/messages';
import { normalizeCssUrlRefs } from '../../src/content/svg-export';

function mockStorage(initial: Record<string, unknown> = {}) {
  let store: Record<string, unknown> = { ...initial };
  const chromeMock = {
    storage: {
      local: {
        get: vi.fn(async (defaults?: Record<string, unknown>) => {
          if (defaults && typeof defaults === 'object') return { ...defaults, ...store };
          return { ...store };
        }),
        set: vi.fn(async (values: Record<string, unknown>) => {
          store = { ...store, ...values };
        }),
      },
    },
  };
  vi.stubGlobal('chrome', chromeMock);
  return { chromeMock, read: () => ({ ...store }) };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('impostazioni', () => {
  it('ha valori predefiniti sicuri e locali', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      scale: 2,
      defaultFormat: 'png',
      transparentBackground: false,
      autoDetect: true,
    });
  });

  it('normalizza scale e formato', () => {
    expect(normalizeScale(1)).toBe(1);
    expect(normalizeScale('4')).toBe(4);
    expect(normalizeScale(2)).toBe(2);
    expect(normalizeScale(3)).toBe(2);
    expect(normalizeScale('abc', 4)).toBe(4);
    expect(normalizeFormat('svg')).toBe('svg');
    expect(normalizeFormat('png')).toBe('png');
    expect(normalizeFormat('jpg')).toBe('png');
    expect(normalizeFormat(undefined, 'svg')).toBe('svg');
  });

  it('normalizza oggetti parziali o non validi', () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({ scale: 4, defaultFormat: 'svg' })).toEqual({
      scale: 4,
      defaultFormat: 'svg',
      transparentBackground: false,
      autoDetect: true,
    });
    expect(
      normalizeSettings({ scale: 9, defaultFormat: 'gif', transparentBackground: 'yes', autoDetect: 0 }),
    ).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({ autoDetect: false, transparentBackground: true })).toEqual({
      scale: 2,
      defaultFormat: 'png',
      transparentBackground: true,
      autoDetect: false,
    });
  });

  it('legge da chrome.storage.local con fallback e salva in modo normalizzato', async () => {
    const storage = mockStorage();
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(storage.chromeMock.storage.local.get).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS });

    const saved = await saveSettings({ scale: 4, transparentBackground: true });
    expect(saved).toEqual({ scale: 4, defaultFormat: 'png', transparentBackground: true, autoDetect: true });
    expect(storage.read()).toEqual(saved);

    const merged = await saveSettings({ defaultFormat: 'svg' });
    expect(merged).toEqual({ scale: 4, defaultFormat: 'svg', transparentBackground: true, autoDetect: true });
  });

  it('non lancia eccezioni se lo storage non è disponibile', async () => {
    vi.stubGlobal('chrome', undefined);
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
  });
});

describe('messaggi runtime', () => {
  it('accetta solo messaggi noti', () => {
    expect(isRuntimeRequest({ type: 'CGE_CAPTURE_VISIBLE' })).toBe(true);
    expect(isRuntimeRequest({ type: 'CGE_FETCH_IMAGE', url: 'https://example.test/img.png' })).toBe(true);
    expect(isRuntimeRequest({ type: 'CGE_FETCH_IMAGE' })).toBe(false);
    expect(isRuntimeRequest({ type: 'CGE_START_MANUAL' })).toBe(true);
    expect(isRuntimeRequest({ type: 'CGE_PING' })).toBe(true);
    expect(isRuntimeRequest({ type: 'CGE_GET_STATUS' })).toBe(true);
    expect(isRuntimeRequest({ type: 'ALTRO' })).toBe(false);
    expect(isRuntimeRequest(null)).toBe(false);
    expect(isRuntimeRequest('CGE_PING')).toBe(false);
  });
});

describe('riferimenti URL negli SVG', () => {
  const doc = { URL: 'https://chatgpt.com/c/abc-123', baseURI: 'https://chatgpt.com/c/abc-123' } as Document;

  it('normalizza i url(#id) assoluti del documento corrente', () => {
    expect(normalizeCssUrlRefs('url("#grad")', doc)).toBe('url(#grad)');
    expect(normalizeCssUrlRefs('url("#grad")', doc)).toBe('url(#grad)');
    expect(normalizeCssUrlRefs('url("https://chatgpt.com/c/abc-123#clip")', doc)).toBe('url(#clip)');
    expect(normalizeCssUrlRefs("url('https://chatgpt.com/c/abc-123#marker')", doc)).toBe('url(#marker)');
    expect(normalizeCssUrlRefs('url(https://chatgpt.com/c/abc-123#plain)', doc)).toBe('url(#plain)');
  });

  it('lascia invariati risorse esterne, data URL e riferimenti multipli misti', () => {
    const external = 'url("https://cdn.example/sprite.svg#icon")';
    expect(normalizeCssUrlRefs(external, doc)).toBe(external);
    expect(normalizeCssUrlRefs('url("data:image/png;base64,AAAA")', doc)).toBe('url("data:image/png;base64,AAAA")');
    expect(
      normalizeCssUrlRefs('url("https://chatgpt.com/c/abc-123#a"), url("https://cdn.example/x.svg#b"), url("#c")', doc),
    ).toBe('url(#a), url("https://cdn.example/x.svg#b"), url(#c)');
    expect(normalizeCssUrlRefs('none', doc)).toBe('none');
  });
});
