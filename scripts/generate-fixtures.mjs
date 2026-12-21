import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputDir = path.join(root, 'tests/fixtures/public/assets');
await mkdir(outputDir, { recursive: true });

const avatar = Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6366f1"/><stop offset="1" stop-color="#06b6d4"/></linearGradient></defs>
  <circle cx="48" cy="48" r="48" fill="url(#a)"/>
  <circle cx="48" cy="38" r="15" fill="#ffffff" fill-opacity=".92"/>
  <path d="M20 82c4-16 15-24 28-24s24 8 28 24" fill="#ffffff" fill-opacity=".92"/>
</svg>`);
await sharp(avatar).resize(96, 96).png().toFile(path.join(outputDir, 'avatar.png'));

const chartImage = Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
  <rect width="960" height="540" fill="#fff7ed"/>
  <rect x="0" y="0" width="24" height="24" fill="#dc2626"/>
  <text x="70" y="86" font-family="Georgia, serif" font-size="44" font-weight="700" fill="#7c2d12">Crescita ricavi</text>
  <line x1="90" y1="420" x2="880" y2="420" stroke="#fdba74" stroke-width="5"/>
  <rect x="130" y="260" width="110" height="160" rx="12" fill="#f97316"/>
  <rect x="290" y="200" width="110" height="220" rx="12" fill="#fb923c"/>
  <rect x="450" y="140" width="110" height="280" rx="12" fill="#f59e0b"/>
  <rect x="610" y="90" width="110" height="330" rx="12" fill="#ea580c"/>
  <path d="M140 210 C 300 170, 500 120, 780 56" fill="none" stroke="#0f766e" stroke-width="10" stroke-linecap="round"/>
  <circle cx="780" cy="56" r="16" fill="#0f766e"/>
  <text x="70" y="500" font-family="Arial, sans-serif" font-size="24" font-weight="700" fill="#9a3412">Q1 — Q4 · immagine raster 960×540</text>
</svg>`);
await sharp(chartImage).png().toFile(path.join(outputDir, 'chart-image.png'));

console.log('Asset fixture generati in tests/fixtures/public/assets/');
