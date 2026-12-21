import { describe, expect, it } from 'vitest';
import {
  boxFromPoints,
  chooseViewportMapping,
  clampBoxToViewport,
  iframeContentOffset,
  isEffectivelyInViewport,
  isLargerThanViewport,
  mapRectToScreenshot,
  MAX_CANVAS_DIMENSION,
  MAX_CANVAS_PIXELS,
  targetPixelSize,
  validateOutputSize,
} from '../../src/shared/geometry';

describe('geometria di output', () => {
  it('calcola la dimensione PNG come pixel CSS × scala con arrotondamento', () => {
    expect(targetPixelSize(480, 270, 1)).toEqual({ width: 480, height: 270 });
    expect(targetPixelSize(480, 270, 2)).toEqual({ width: 960, height: 540 });
    expect(targetPixelSize(480, 270, 4)).toEqual({ width: 1920, height: 1080 });
    expect(targetPixelSize(333.333, 111.5, 2)).toEqual({ width: 667, height: 223 });
    expect(targetPixelSize(0.1, 0.1, 1)).toEqual({ width: 1, height: 1 });
  });

  it('rifiuta output oltre i limiti sicuri del canvas', () => {
    expect(validateOutputSize(960, 540)).toBeNull();
    expect(validateOutputSize(MAX_CANVAS_DIMENSION, 100)).toBeNull();
    expect(validateOutputSize(MAX_CANVAS_DIMENSION + 1, 100)).toMatch(/massimo/);
    expect(validateOutputSize(10_000, 10_000)).toMatch(/troppo grande/i);
    expect(validateOutputSize(0, 10)).toMatch(/non valide/);
    expect(validateOutputSize(Number.NaN, 10)).toMatch(/non valide/);
    const side = Math.floor(Math.sqrt(MAX_CANVAS_PIXELS));
    expect(validateOutputSize(side, side)).toBeNull();
    expect(validateOutputSize(side + 10, side + 10)).toMatch(/troppo grande/i);
  });

  it('costruisce rettangoli da punti in qualsiasi direzione e li ritaglia nella viewport', () => {
    const box = boxFromPoints(300, 220, 100, 40);
    expect(box).toMatchObject({ left: 100, top: 40, right: 300, bottom: 220, width: 200, height: 180 });
    const clamped = clampBoxToViewport({ left: -50, top: 20, right: 1200, bottom: 900, width: 1250, height: 880 }, 1000, 700);
    expect(clamped).toMatchObject({ left: 0, top: 20, right: 1000, bottom: 700, width: 1000, height: 680 });
  });
});

describe('verifica viewport', () => {
  it('considera la tolleranza sub-pixel e rifiuta elementi tagliati o nulli', () => {
    const rect = { left: -0.4, top: 10, right: 1000.5, bottom: 700.2, width: 1000.9, height: 690.2 };
    expect(isEffectivelyInViewport(rect, 1000, 700)).toBe(true);
    expect(isEffectivelyInViewport({ ...rect, left: -2 }, 1000, 700)).toBe(false);
    expect(isEffectivelyInViewport({ ...rect, bottom: 703 }, 1000, 700)).toBe(false);
    expect(isEffectivelyInViewport({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }, 1000, 700)).toBe(false);
  });

  it('riconosce elementi più grandi della viewport', () => {
    expect(isLargerThanViewport(1200, 900, 900, 700)).toBe(true);
    expect(isLargerThanViewport(1000.5, 240, 1000, 700)).toBe(false);
    expect(isLargerThanViewport(1002, 240, 1000, 700)).toBe(true);
  });
});

describe('mappatura rettangolo CSS → pixel screenshot', () => {
  it('con DPR 1 e viewport coincidenti', () => {
    const crop = mapRectToScreenshot({ left: 100, top: 50, right: 500, bottom: 290 }, 1000, 700, 1000, 700);
    expect(crop).toEqual({ sx: 100, sy: 50, sw: 400, sh: 240 });
  });

  it('con DPR 2 e coordinate frazionarie', () => {
    const crop = mapRectToScreenshot({ left: 100.25, top: 50.5, right: 500.75, bottom: 290.75 }, 2000, 1400, 1000, 700);
    expect(crop).toEqual({ sx: 201, sy: 101, sw: 801, sh: 481 });
    for (const value of Object.values(crop)) expect(Number.isInteger(value)).toBe(true);
  });

  it('con zoom browser 125% (viewport CSS ridotta, bitmap 1000×700)', () => {
    // 1000×700 bitmap / 800×560 CSS = 1.25
    const crop = mapRectToScreenshot({ left: 200, top: 100, right: 600, bottom: 340 }, 1000, 700, 800, 560);
    expect(crop).toEqual({ sx: 250, sy: 125, sw: 500, sh: 300 });
  });

  it('con DPR 1.5 e zoom 125% (1.875) e relativo ritaglio', () => {
    // 1500×1050 bitmap / 800×560 CSS = 1.875
    const crop = mapRectToScreenshot({ left: 12, top: 8, right: 412, bottom: 248 }, 1500, 1050, 800, 560);
    expect(crop).toEqual({ sx: 23, sy: 15, sw: 750, sh: 450 });
    // Un rettangolo di 400×240 CSS viene ritagliato da 750×450 pixel reali.
    expect(crop.sw / crop.sh).toBeCloseTo(400 / 240, 5);
  });

  it('ritaglia parzialmente fuori viewport senza uscire dalla bitmap', () => {
    const crop = mapRectToScreenshot({ left: -50, top: -20, right: 1050, bottom: 800 }, 2000, 1400, 1000, 700);
    expect(crop).toEqual({ sx: 0, sy: 0, sw: 2000, sh: 1400 });
    const empty = mapRectToScreenshot({ left: 1200, top: 800, right: 1400, bottom: 900 }, 1000, 700, 1000, 700);
    expect(empty.sw).toBe(0);
    expect(empty.sh).toBe(0);
  });

  it('restituisce un ritaglio vuoto per dimensioni non valide', () => {
    expect(mapRectToScreenshot({ left: 0, top: 0, right: 10, bottom: 10 }, 0, 100, 100, 100)).toEqual({ sx: 0, sy: 0, sw: 0, sh: 0 });
    expect(mapRectToScreenshot({ left: 0, top: 0, right: 10, bottom: 10 }, 100, 100, 0, 100)).toEqual({ sx: 0, sy: 0, sw: 0, sh: 0 });
  });

  it('sceglie la viewport di mappatura corretta in presenza di scrollbar classiche', () => {
    const base = { innerWidth: 1000, innerHeight: 700, clientWidth: 985, clientHeight: 685, devicePixelRatio: 1 };
    // Screenshot con scrollbar inclusa: bitmap 1000×700 → innerWidth/innerHeight.
    expect(chooseViewportMapping(1000, 700, base)).toEqual({ width: 1000, height: 700 });
    // Screenshot senza scrollbar: bitmap 985×685 → clientWidth/clientHeight.
    expect(chooseViewportMapping(985, 685, base)).toEqual({ width: 985, height: 685 });
    // Solo scrollbar verticale, con DPR 2.
    const dpr2 = { innerWidth: 1000, innerHeight: 700, clientWidth: 985, clientHeight: 700, devicePixelRatio: 2 };
    expect(chooseViewportMapping(2000, 1400, dpr2)).toEqual({ width: 1000, height: 700 });
    expect(chooseViewportMapping(1970, 1400, dpr2)).toEqual({ width: 985, height: 700 });
    // Scrollbar overlay: inner e client coincidono.
    const overlay = { innerWidth: 1000, innerHeight: 700, clientWidth: 1000, clientHeight: 700, devicePixelRatio: 1.25 };
    expect(chooseViewportMapping(1250, 875, overlay)).toEqual({ width: 1000, height: 700 });
  });

  it('calcola l’offset del contenuto di un iframe rispetto al border box', () => {
    expect(
      iframeContentOffset({
        borderLeftWidth: '2px',
        borderTopWidth: '3px',
        paddingLeft: '4px',
        paddingTop: '5px',
      }),
    ).toEqual({ x: 6, y: 8 });
    expect(
      iframeContentOffset({ borderLeftWidth: 'medium', borderTopWidth: '', paddingLeft: '0px', paddingTop: '1.5px' }),
    ).toEqual({ x: 0, y: 1.5 });
  });
});
