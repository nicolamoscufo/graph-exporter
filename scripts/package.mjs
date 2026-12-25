import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync, zipSync } from 'fflate';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const releaseDir = path.join(root, 'release');

async function walk(dir, base = dir, out = []) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, base, out);
    else if (entry.isFile()) out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
let manifest;
try {
  manifest = JSON.parse(await readFile(path.join(dist, 'manifest.json'), 'utf8'));
} catch {
  throw new Error('dist/manifest.json mancante: esegui prima "npm run build".');
}
if (manifest.version !== pkg.version) {
  throw new Error(`Versione manifest (${manifest.version}) diversa da package.json (${pkg.version}).`);
}

const required = [
  'manifest.json',
  'background.js',
  'content.js',
  'popup.html',
  'icons/icon16.png',
  'icons/icon32.png',
  'icons/icon48.png',
  'icons/icon128.png',
];
const files = await walk(dist);
for (const file of required) {
  if (!files.includes(file)) throw new Error(`File richiesto mancante in dist/: ${file}`);
}

// Controlli di sicurezza della build: nessuno script remoto o inline nel popup.
const popupHtml = await readFile(path.join(dist, 'popup.html'), 'utf8');
if (/<script[^>]+\bsrc=["']https?:/i.test(popupHtml) || /<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?\S[\s\S]*?<\/script>/i.test(popupHtml)) {
  throw new Error('popup.html contiene script remoti o inline non consentiti dalla CSP MV3.');
}
// La cattura schermo senza apertura del popup richiede <all_urls>, ma il
// rilevamento automatico deve restare limitato a chatgpt.com.
const allowedMatches = ['https://chatgpt.com/*', 'https://chat.openai.com/*'];
if (manifest.content_scripts[0]?.matches?.some((match) => !allowedMatches.includes(match))) {
  throw new Error('Il content script di produzione deve essere limitato ai domini ChatGPT.');
}
if (!manifest.host_permissions?.includes('<all_urls>')) {
  throw new Error('Il manifest di produzione deve dichiarare host_permissions <all_urls> per captureVisibleTab.');
}

const archiveEntries = {};
let totalBytes = 0;
for (const file of files) {
  const data = await readFile(path.join(dist, file));
  if (data.length === 0) throw new Error(`File vuoto in dist/: ${file}`);
  archiveEntries[file] = new Uint8Array(data);
  totalBytes += data.length;
}

// mtime fisso: lo ZIP è riproducibile (stesso contenuto → stesso SHA-256).
const zipBytes = zipSync(archiveEntries, { level: 9, mtime: new Date('2026-01-01T00:00:00Z') });
const zipName = `chatgpt-graph-exporter-${pkg.version}.zip`;
const zipPath = path.join(releaseDir, zipName);
await mkdir(releaseDir, { recursive: true });
await writeFile(zipPath, zipBytes);

// Verifica l'archivio riletto: stessi file, manifest valido, nessuna corruzione.
const unzipped = unzipSync(new Uint8Array(await readFile(zipPath)));
const zipEntries = Object.keys(unzipped).sort();
const expectedEntries = [...files].sort();
if (JSON.stringify(zipEntries) !== JSON.stringify(expectedEntries)) {
  throw new Error('Contenuto dello ZIP diverso da dist/.');
}
const unzippedManifest = JSON.parse(Buffer.from(unzipped['manifest.json']).toString('utf8'));
if (unzippedManifest.version !== pkg.version || unzippedManifest.manifest_version !== 3) {
  throw new Error('Manifest non valido nello ZIP.');
}
for (const file of files) {
  const original = await readFile(path.join(dist, file));
  if (!Buffer.from(unzipped[file]).equals(original)) throw new Error(`Contenuto ZIP alterato per ${file}.`);
}

const zipInfo = await stat(zipPath);
const sha256 = createHash('sha256').update(zipBytes).digest('hex');
await writeFile(
  path.join(releaseDir, `${zipName}.sha256`),
  `${sha256}  ${zipName}\n`,
);
console.log(`Pacchetto creato: release/${zipName}`);
console.log(`  file: ${files.length} · dimensione dist: ${(totalBytes / 1024).toFixed(1)} KiB · ZIP: ${(zipInfo.size / 1024).toFixed(1)} KiB`);
console.log(`  sha256: ${sha256}`);
console.log(`  contenuto: ${zipEntries.join(', ')}`);
