import { cp, mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const popupRoot = path.join(root, 'src/popup');

async function buildPopup() {
  await build({
    configFile: false,
    root: popupRoot,
    base: './',
    publicDir: false,
    logLevel: 'warn',
    build: {
      outDir: dist,
      emptyOutDir: false,
      target: 'chrome116',
      cssCodeSplit: false,
      rollupOptions: {
        input: path.join(popupRoot, 'popup.html'),
      },
    },
  });
}

async function buildBackground() {
  await build({
    configFile: false,
    root,
    publicDir: false,
    logLevel: 'warn',
    build: {
      outDir: dist,
      emptyOutDir: false,
      target: 'chrome116',
      lib: {
        entry: path.join(root, 'src/background.ts'),
        formats: ['es'],
        fileName: () => 'background.js',
      },
    },
  });
}

async function buildContent() {
  await build({
    configFile: false,
    root,
    publicDir: false,
    logLevel: 'warn',
    build: {
      outDir: dist,
      emptyOutDir: false,
      target: 'chrome116',
      lib: {
        entry: path.join(root, 'src/content/index.ts'),
        formats: ['iife'],
        name: 'ChatGPTGraphExporterContent',
        fileName: () => 'content.js',
      },
    },
  });
}

async function copyStatic() {
  await cp(path.join(root, 'src/manifest.json'), path.join(dist, 'manifest.json'));
  await cp(path.join(root, 'src/icons'), path.join(dist, 'icons'), { recursive: true });
}

async function verifyOutput() {
  const required = ['manifest.json', 'background.js', 'content.js', 'popup.html', 'icons/icon16.png', 'icons/icon32.png', 'icons/icon48.png', 'icons/icon128.png'];
  for (const file of required) {
    try {
      await readdir(path.dirname(path.join(dist, file)));
    } catch {
      throw new Error(`Build incompleta: manca ${file}`);
    }
  }
  const topLevel = (await readdir(dist)).sort();
  console.log(`Build completata in dist/: ${topLevel.join(', ')}`);
}

async function buildOnce() {
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });
  await buildPopup();
  await buildBackground();
  await buildContent();
  await copyStatic();
  await verifyOutput();
}

await buildOnce();
if (process.argv.includes('--watch')) {
  console.log('Modalità watch attiva: modifica i file in src/ e ricarica l’estensione.');
  const { watch } = await import('node:fs');
  let timer = null;
  let building = false;
  let pending = false;
  const trigger = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(async () => {
      if (building) {
        pending = true;
        return;
      }
      building = true;
      try {
        await buildOnce();
      } catch (error) {
        console.error(error);
      } finally {
        building = false;
        if (pending) {
          pending = false;
          trigger();
        }
      }
    }, 180);
  };
  try {
    watch(path.join(root, 'src'), { recursive: true }, trigger);
  } catch (error) {
    console.warn('Watch ricorsivo non supportato su questo sistema:', error.message);
    process.exit(0);
  }
}
