import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'src/assets/icon.svg');
const outputDir = path.join(root, 'src/icons');
const sizes = [16, 32, 48, 128];

const svg = await readFile(source);
await mkdir(outputDir, { recursive: true });

for (const size of sizes) {
  const target = path.join(outputDir, `icon${size}.png`);
  await sharp(svg, { density: 384 })
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(target);
  console.log(`icona generata: src/icons/icon${size}.png`);
}
