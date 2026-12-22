import { beforeAll, describe, expect, it, vi } from 'vitest';
import { resampleImageData } from '../../src/content/resample';

class FakeImageData {
  data: Uint8ClampedArray;
  width: number;
  height: number;

  constructor(dataOrWidth: Uint8ClampedArray | number, widthOrHeight: number, height?: number) {
    if (typeof dataOrWidth === 'number') {
      this.width = dataOrWidth;
      this.height = widthOrHeight;
      this.data = new Uint8ClampedArray(this.width * this.height * 4);
    } else {
      this.data = new Uint8ClampedArray(dataOrWidth);
      this.width = widthOrHeight;
      this.height = height ?? 1;
    }
  }
}

beforeAll(() => {
  vi.stubGlobal('ImageData', FakeImageData);
});

function makeImage(width: number, height: number, pixel: (x: number, y: number) => [number, number, number, number]): InstanceType<typeof FakeImageData> {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a] = pixel(x, y);
      const index = (y * width + x) * 4;
      data[index] = r;
      data[index + 1] = g;
      data[index + 2] = b;
      data[index + 3] = a;
    }
  }
  return new FakeImageData(data, width, height);
}

function pixel(image: InstanceType<typeof FakeImageData>, x: number, y: number): [number, number, number, number] {
  const index = (y * image.width + x) * 4;
  return [image.data[index]!, image.data[index + 1]!, image.data[index + 2]!, image.data[index + 3]!];
}

describe('ricampionamento Lanczos-3 delle catture', () => {
  it('ingrandisce un’immagine uniforme senza alterarne i colori', () => {
    const source = makeImage(3, 2, () => [17, 24, 39, 255]);
    const result = resampleImageData(source as unknown as ImageData, 9, 8);
    expect([result.width, result.height]).toEqual([9, 8]);
    for (let y = 0; y < result.height; y += 1) {
      for (let x = 0; x < result.width; x += 1) {
        expect(pixel(result as unknown as InstanceType<typeof FakeImageData>, x, y)).toEqual([17, 24, 39, 255]);
      }
    }
  });

  it('mantiene nitidi i bordi netti e i colori pieni in ingrandimento', () => {
    // 2×2: colonna sinistra rossa, colonna destra blu.
    const source = makeImage(2, 2, (x) => (x === 0 ? [239, 68, 68, 255] : [59, 130, 246, 255]));
    const result = resampleImageData(source as unknown as ImageData, 8, 8) as unknown as InstanceType<typeof FakeImageData>;
    expect([result.width, result.height]).toEqual([8, 8]);
    // Lanczos-3 può avere un lieve ringing sui bordi netti: i pixel al bordo
    // restano comunque decisamente rossi a sinistra e blu a destra.
    for (const [x, y] of [
      [0, 0],
      [0, 7],
    ] as Array<[number, number]>) {
      const [r, , b, a] = pixel(result, x, y);
      expect(r).toBeGreaterThan(180);
      expect(b).toBeLessThan(120);
      expect(a).toBe(255);
    }
    for (const [x, y] of [
      [7, 0],
      [7, 7],
    ] as Array<[number, number]>) {
      const [r, , b, a] = pixel(result, x, y);
      expect(b).toBeGreaterThan(180);
      expect(r).toBeLessThan(120);
      expect(a).toBe(255);
    }
    // I pixel vicini ai bordi restano pienamente opachi (nessun alone trasparente).
    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 8; x += 1) {
        expect(pixel(result, x, y)[3]).toBe(255);
      }
    }
    // Tutti i pixel restano opachi; il passaggio tra rosso e blu può avere
    // lieve overshoot/undershoot per il ringing di Lanczos ma nessun colore
    // estraneo (es. bianco pieno).
    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 8; x += 1) {
        const [r, g, b, a] = pixel(result, x, y);
        expect(a).toBe(255);
        expect(r + g + b).toBeLessThan(740);
      }
    }
  });

  it('a parità di dimensioni copia i pixel 1:1 senza interpolazione', () => {
    const source = makeImage(2, 2, (x, y) => [x * 100, y * 80, (x + y) * 50, 255]);
    const result = resampleImageData(source as unknown as ImageData, 2, 2) as unknown as InstanceType<typeof FakeImageData>;
    expect(Array.from(result.data)).toEqual(Array.from(source.data));
    result.data[0] = 0;
    expect(source.data[0]).toBe(0); // il primo pixel sorgente era 0
    result.data[4] = 1;
    expect(source.data[4]).toBe(100); // copia indipendente
  });

  it('riduce le dimensioni con filtro anti-alias', () => {
    const source = makeImage(4, 4, (x) => (x < 2 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
    const result = resampleImageData(source as unknown as ImageData, 2, 2) as unknown as InstanceType<typeof FakeImageData>;
    expect([result.width, result.height]).toEqual([2, 2]);
    const left = pixel(result, 0, 0);
    const right = pixel(result, 1, 0);
    // La colonna sinistra resta prevalentemente rossa, la destra blu.
    expect(left[0]).toBeGreaterThan(left[2]);
    expect(right[2]).toBeGreaterThan(right[0]);
    expect(left[3]).toBe(255);
    expect(right[3]).toBe(255);
  });
});
