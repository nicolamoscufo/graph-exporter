import { describe, expect, it } from 'vitest';
import { dataUrlToBlob } from '../../src/content/resource-fetch';

describe('data URL delle risorse', () => {
  it('decodifica base64, utf8 e parametri charset', async () => {
    const base64 = dataUrlToBlob('data:image/svg+xml;base64,PHN2Zy8+');
    expect(base64.type).toBe('image/svg+xml');
    expect(await base64.text()).toBe('<svg/>');

    const utf8 = dataUrlToBlob('data:image/svg+xml;utf8,%3Csvg%20viewBox%3D%220%200%201%201%22%3E%3C/svg%3E');
    expect(utf8.type).toBe('image/svg+xml');
    expect(await utf8.text()).toBe('<svg viewBox="0 0 1 1"></svg>');

    const charset = dataUrlToBlob('data:image/svg+xml;charset=utf-8,<svg></svg>');
    expect(await charset.text()).toBe('<svg></svg>');

    expect(() => dataUrlToBlob('non-un-data-url')).toThrow(/non validi/i);
  });
});
