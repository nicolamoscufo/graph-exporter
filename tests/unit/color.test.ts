import { describe, expect, it } from 'vitest';
import {
  compositeColor,
  flattenBackgroundLayers,
  parseCssColor,
  rgbaToCss,
  rgbaToHex,
} from '../../src/shared/color';

describe('colori CSS', () => {
  it('interpreta rgb, rgba, hex e transparent', () => {
    expect(parseCssColor('rgb(239, 68, 68)')).toEqual({ r: 239, g: 68, b: 68, a: 1 });
    expect(parseCssColor('rgba(15, 23, 42, 0.5)')).toEqual({ r: 15, g: 23, b: 42, a: 0.5 });
    expect(parseCssColor('rgb(15 23 42 / 50%)')).toEqual({ r: 15, g: 23, b: 42, a: 0.5 });
    expect(parseCssColor('rgb(100% 0% 0% / 25%)')).toEqual({ r: 255, g: 0, b: 0, a: 0.25 });
    expect(parseCssColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseCssColor('#11223380')?.a).toBeCloseTo(128 / 255, 4);
    expect(parseCssColor('#0000')).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    expect(parseCssColor('transparent')).toEqual({ r: 0, g: 0, b: 0, a: 0 });
  });

  it('restituisce null per valori non riconosciuti', () => {
    expect(parseCssColor('')).toBeNull();
    expect(parseCssColor(null)).toBeNull();
    expect(parseCssColor('not-a-color')).toBeNull();
    expect(parseCssColor('#12')).toBeNull();
    expect(parseCssColor('rgb(1, 2)')).toBeNull();
    expect(parseCssColor('rgb(a, b, c)')).toBeNull();
  });

  it('composita correttamente alpha e arrotonda i canali', () => {
    expect(compositeColor({ r: 0, g: 0, b: 0, a: 0.5 }, { r: 255, g: 255, b: 255, a: 1 })).toEqual({
      r: 128,
      g: 128,
      b: 128,
      a: 1,
    });
    expect(compositeColor({ r: 255, g: 0, b: 0, a: 0.5 }, { r: 0, g: 0, b: 255, a: 1 })).toEqual({
      r: 128,
      g: 0,
      b: 128,
      a: 1,
    });
    expect(compositeColor({ r: 10, g: 20, b: 30, a: 0 }, { r: 0, g: 0, b: 0, a: 0 })).toEqual({
      r: 0,
      g: 0,
      b: 0,
      a: 0,
    });
  });

  it('compone i livelli dal più vicino al più lontano con fallback opaco', () => {
    const nearest = { r: 0, g: 0, b: 0, a: 0.5 };
    const farthest = { r: 255, g: 0, b: 0, a: 1 };
    expect(flattenBackgroundLayers([nearest, farthest], { r: 0, g: 255, b: 0, a: 1 })).toEqual({
      r: 128,
      g: 0,
      b: 0,
      a: 1,
    });
    expect(flattenBackgroundLayers([{ r: 10, g: 20, b: 30, a: 0.5 }], { r: 255, g: 255, b: 255, a: 1 })).toEqual({
      r: 133,
      g: 138,
      b: 143,
      a: 1,
    });
    expect(flattenBackgroundLayers([], { r: 18, g: 18, b: 18, a: 1 })).toEqual({ r: 18, g: 18, b: 18, a: 1 });
  });

  it('serializza in CSS e hex', () => {
    expect(rgbaToCss({ r: 255, g: 255, b: 255, a: 1 })).toBe('rgb(255, 255, 255)');
    expect(rgbaToCss({ r: 17, g: 24, b: 39, a: 0.5 })).toBe('rgba(17, 24, 39, 0.5)');
    expect(rgbaToCss({ r: 300, g: -5, b: 12.6, a: 2 })).toBe('rgb(255, 0, 13)');
    expect(rgbaToHex({ r: 17, g: 24, b: 39, a: 1 })).toBe('#111827');
    expect(rgbaToHex({ r: 255, g: 0, b: 128, a: 1 })).toBe('#ff0080');
  });
});
