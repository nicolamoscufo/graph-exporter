import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../..');

async function readJson<T>(relativePath: string): Promise<T> {
  return JSON.parse(await readFile(path.join(root, relativePath), 'utf8')) as T;
}

interface Manifest {
  manifest_version: number;
  name: string;
  version: string;
  description: string;
  minimum_chrome_version: string;
  permissions: string[];
  host_permissions: string[];
  optional_permissions?: string[];
  optional_host_permissions?: string[];
  web_accessible_resources?: unknown;
  externally_connectable?: unknown;
  background: { service_worker: string; type: string };
  action: { default_popup: string; default_title: string; default_icon: Record<string, string> };
  icons: Record<string, string>;
  content_scripts: Array<{ matches: string[]; js: string[]; run_at: string; all_frames?: boolean }>;
}

describe('manifest di produzione', () => {
  it('è Manifest V3: permessi API minimi, host <all_urls> per la cattura e content script solo su chatgpt.com', async () => {
    const manifest = await readJson<Manifest>('src/manifest.json');
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.name).toBe('ChatGPT Graph Exporter');
    expect(manifest.permissions).toEqual(['storage', 'activeTab', 'clipboardWrite', 'scripting']);
    // captureVisibleTab richiede <all_urls> oppure activeTab: con <all_urls> le
    // catture funzionano senza aprire il popup a ogni scheda/ricaricamento.
    expect(manifest.host_permissions).toEqual(['<all_urls>']);
    expect(manifest.optional_permissions).toBeUndefined();
    expect(manifest.optional_host_permissions).toBeUndefined();
    expect(manifest.web_accessible_resources).toBeUndefined();
    expect(manifest.externally_connectable).toBeUndefined();
    expect(manifest.description.length).toBeLessThanOrEqual(132);
    expect(manifest.description).toMatch(/locale/i);
  });

  it('dichiara service worker, popup, content script e icone coerenti con la build', async () => {
    const manifest = await readJson<Manifest>('src/manifest.json');
    expect(manifest.background).toEqual({ service_worker: 'background.js', type: 'module' });
    expect(manifest.action.default_popup).toBe('popup.html');
    expect(manifest.action.default_title).toBe('ChatGPT Graph Exporter');
    expect(manifest.content_scripts).toHaveLength(1);
    const script = manifest.content_scripts[0]!;
    expect(script.matches).toEqual(['https://chatgpt.com/*', 'https://chat.openai.com/*']);
    expect(script.js).toEqual(['content.js']);
    expect(script.run_at).toBe('document_idle');
    expect(script.all_frames ?? false).toBe(false);
    for (const size of ['16', '32', '48', '128']) {
      expect(manifest.icons[size]).toBe(`icons/icon${size}.png`);
      expect(manifest.action.default_icon[size]).toBe(`icons/icon${size}.png`);
      const info = await stat(path.join(root, 'src', manifest.icons[size]!));
      expect(info.size).toBeGreaterThan(100);
    }
  });

  it('mantiene la versione allineata con package.json', async () => {
    const manifest = await readJson<Manifest>('src/manifest.json');
    const pkg = await readJson<{ version: string; name: string; private: boolean }>('package.json');
    expect(manifest.version).toBe(pkg.version);
    expect(pkg.name).toBe('chatgpt-graph-exporter');
    expect(pkg.private).toBe(true);
  });
});
