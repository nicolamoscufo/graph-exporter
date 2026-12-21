import sharp from 'sharp';

export interface PngImage {
  width: number;
  height: number;
  data: Buffer;
}

export async function readPng(input: string | Buffer): Promise<PngImage> {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data };
}

export function pixelAt(image: PngImage, x: number, y: number): [number, number, number, number] {
  const px = Math.max(0, Math.min(image.width - 1, Math.round(x)));
  const py = Math.max(0, Math.min(image.height - 1, Math.round(y)));
  const index = (py * image.width + px) * 4;
  return [image.data[index] ?? 0, image.data[index + 1] ?? 0, image.data[index + 2] ?? 0, image.data[index + 3] ?? 0];
}

export function countPixels(
  image: PngImage,
  predicate: (rgba: [number, number, number, number]) => boolean,
): number {
  let count = 0;
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      if (predicate(pixelAt(image, x, y))) count += 1;
    }
  }
  return count;
}

export function isNearColor(
  actual: [number, number, number, number],
  expected: [number, number, number] | [number, number, number, number],
  tolerance = 10,
): boolean {
  const alphaOk = expected.length === 3 || Math.abs(actual[3] - (expected[3] ?? 255)) <= tolerance;
  return (
    Math.abs(actual[0] - expected[0]) <= tolerance &&
    Math.abs(actual[1] - expected[1]) <= tolerance &&
    Math.abs(actual[2] - expected[2]) <= tolerance &&
    alphaOk
  );
}

export function colorDistance(actual: [number, number, number, number], expected: [number, number, number]): number {
  return Math.max(
    Math.abs(actual[0] - expected[0]),
    Math.abs(actual[1] - expected[1]),
    Math.abs(actual[2] - expected[2]),
  );
}
