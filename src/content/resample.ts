import type { ScreenshotCrop } from '../shared/geometry';

const LANCZOS_A = 3;

interface TapWeights {
  start: number;
  weights: Float32Array;
}

function sinc(value: number): number {
  if (value === 0) return 1;
  const angle = Math.PI * value;
  return Math.sin(angle) / angle;
}

function lanczos(value: number): number {
  const absolute = Math.abs(value);
  if (absolute >= LANCZOS_A) return 0;
  return sinc(absolute) * sinc(absolute / LANCZOS_A);
}

/**
 * Pesi di ricampionamento per una dimensione. In ingrandimento il kernel ha
 * supporto 3; in riduzione viene allargato in base al fattore di scala per
 * evitare aliasing (equivalente a un filtro anti-alias).
 */
function buildWeights(sourceSize: number, destSize: number): TapWeights[] {
  const ratio = sourceSize / destSize;
  const filterScale = Math.max(1, ratio);
  const support = LANCZOS_A * filterScale;
  const result: TapWeights[] = new Array(destSize);
  for (let dest = 0; dest < destSize; dest += 1) {
    const center = (dest + 0.5) * ratio - 0.5;
    const start = Math.floor(center - support) + 1;
    const end = Math.floor(center + support);
    const count = Math.max(1, end - start + 1);
    const weights = new Float32Array(count);
    let sum = 0;
    for (let index = 0; index < count; index += 1) {
      const weight = lanczos((center - (start + index)) / filterScale);
      weights[index] = weight;
      sum += weight;
    }
    if (Math.abs(sum) > 1e-8) {
      for (let index = 0; index < count; index += 1) weights[index] = (weights[index] ?? 0) / sum;
    } else {
      weights.fill(1 / count);
    }
    result[dest] = { start, weights };
  }
  return result;
}

/**
 * Ricampionamento separabile Lanczos-3 su ImageData RGBA.
 * Gli screenshot sono opachi, quindi i canali vengono interpolati
 * direttamente senza premoltiplicazione; i pesi sono normalizzati a 1.
 */
export function resampleImageData(source: ImageData, destWidth: number, destHeight: number): ImageData {
  const srcWidth = source.width;
  const srcHeight = source.height;
  const destW = Math.max(1, Math.round(destWidth));
  const destH = Math.max(1, Math.round(destHeight));
  if (srcWidth === destW && srcHeight === destH) {
    return new ImageData(new Uint8ClampedArray(source.data), srcWidth, srcHeight);
  }
  const src = source.data;
  const horizontalWeights = buildWeights(srcWidth, destW);
  const verticalWeights = buildWeights(srcHeight, destH);

  // Passaggio orizzontale: srcHeight righe → destW colonne.
  const intermediate = new Float32Array(srcHeight * destW * 4);
  for (let y = 0; y < srcHeight; y += 1) {
    const sourceRow = y * srcWidth * 4;
    const destRow = y * destW * 4;
    for (let x = 0; x < destW; x += 1) {
      const { start, weights } = horizontalWeights[x]!;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let k = 0; k < weights.length; k += 1) {
        let sx = start + k;
        if (sx < 0) sx = 0;
        else if (sx >= srcWidth) sx = srcWidth - 1;
        const weight = weights[k]!;
        const index = sourceRow + sx * 4;
        r += (src[index] ?? 0) * weight;
        g += (src[index + 1] ?? 0) * weight;
        b += (src[index + 2] ?? 0) * weight;
        a += (src[index + 3] ?? 0) * weight;
      }
      const out = destRow + x * 4;
      intermediate[out] = r;
      intermediate[out + 1] = g;
      intermediate[out + 2] = b;
      intermediate[out + 3] = a;
    }
  }

  // Passaggio verticale: srcHeight righe → destH righe.
  const output = new Uint8ClampedArray(destW * destH * 4);
  for (let y = 0; y < destH; y += 1) {
    const { start, weights } = verticalWeights[y]!;
    const outRow = y * destW * 4;
    for (let x = 0; x < destW; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let k = 0; k < weights.length; k += 1) {
        let sy = start + k;
        if (sy < 0) sy = 0;
        else if (sy >= srcHeight) sy = srcHeight - 1;
        const weight = weights[k]!;
        const index = (sy * destW + x) * 4;
        r += intermediate[index]! * weight;
        g += intermediate[index + 1]! * weight;
        b += intermediate[index + 2]! * weight;
        a += intermediate[index + 3]! * weight;
      }
      const out = outRow + x * 4;
      output[out] = r;
      output[out + 1] = g;
      output[out + 2] = b;
      output[out + 3] = a;
    }
  }
  return new ImageData(output, destW, destH);
}

/** Estrae il ritaglio integer-pixel dallo screenshot senza interpolazione. */
export function cropScreenshotPixels(image: HTMLImageElement, crop: ScreenshotCrop, doc: Document): ImageData {
  if (crop.sw < 1 || crop.sh < 1) throw new Error('Ritaglio screenshot vuoto.');
  const canvas = doc.createElement('canvas');
  canvas.width = crop.sw;
  canvas.height = crop.sh;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas 2D non disponibile per il ricampionamento.');
  context.imageSmoothingEnabled = false;
  context.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.sw, crop.sh);
  return context.getImageData(0, 0, crop.sw, crop.sh);
}

/**
 * Ritaglia lo screenshot e lo porta alla dimensione richiesta con Lanczos-3.
 * Se sorgente e destinazione coincidono, i pixel vengono copiati 1:1 senza
 * alcuna interpolazione (massima nitidezza possibile).
 */
export function resampleScreenshotCrop(
  image: HTMLImageElement,
  crop: ScreenshotCrop,
  destWidth: number,
  destHeight: number,
  doc: Document,
): ImageData {
  const pixels = cropScreenshotPixels(image, crop, doc);
  return resampleImageData(pixels, destWidth, destHeight);
}
