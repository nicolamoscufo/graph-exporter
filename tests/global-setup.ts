import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TEST_EXTENSION_DIR = '/tmp/opencode/cge-test-extension';

export default async function globalSetup(): Promise<void> {
  execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: root, stdio: 'inherit' });
  await rm(TEST_EXTENSION_DIR, { recursive: true, force: true });
  await mkdir(TEST_EXTENSION_DIR, { recursive: true });
  await cp(path.join(root, 'dist'), TEST_EXTENSION_DIR, { recursive: true });

  const manifestPath = path.join(TEST_EXTENSION_DIR, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
    host_permissions: string[];
    content_scripts: Array<{ matches: string[] }>;
  };
  // Variante SOLO per i test E2E: estende i match del content script alle
  // fixture locali. host_permissions e permessi restano quelli di produzione.
  manifest.content_scripts[0]!.matches = ['http://127.0.0.1/*'];
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
}
