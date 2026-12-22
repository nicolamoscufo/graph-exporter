import { loadSettings, normalizeFormat, normalizeScale, saveSettings } from '../shared/settings';
import type { ContentStatus, RuntimeResponse } from '../shared/messages';
import type { Settings } from '../shared/types';

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Elemento popup mancante: #${id}`);
  return element as T;
}

const scaleValue = byId<HTMLSpanElement>('scale-value');
const transparentToggle = byId<HTMLInputElement>('transparentBackground');
const autoDetectToggle = byId<HTMLInputElement>('autoDetect');
const manualButton = byId<HTMLButtonElement>('manualButton');
const statusElement = byId<HTMLParagraphElement>('status');
const savedNote = byId<HTMLSpanElement>('savedNote');
const versionElement = byId<HTMLSpanElement>('version');

const scaleInputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="scale"]'));
const formatInputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="defaultFormat"]'));

let settings: Settings;
let savedTimer: number | null = null;
let activeTabId: number | null = null;
let activeTabUrl = '';
let contentReady = false;
let persistChain: Promise<void> = Promise.resolve();

function setStatus(message: string, tone: 'neutral' | 'ok' | 'error' = 'neutral'): void {
  statusElement.textContent = message;
  statusElement.classList.toggle('ok', tone === 'ok');
  statusElement.classList.toggle('error', tone === 'error');
}

function render(): void {
  for (const input of scaleInputs) {
    input.checked = Number(input.value) === settings.scale;
  }
  for (const input of formatInputs) {
    input.checked = input.value === settings.defaultFormat;
  }
  transparentToggle.checked = settings.transparentBackground;
  autoDetectToggle.checked = settings.autoDetect;
  scaleValue.textContent = `${settings.scale}x`;
}

function flashSaved(): void {
  savedNote.textContent = 'Salvato';
  savedNote.classList.add('visible');
  if (savedTimer !== null) window.clearTimeout(savedTimer);
  savedTimer = window.setTimeout(() => {
    savedNote.classList.remove('visible');
    savedTimer = null;
  }, 1300);
}

function persist(patch: Partial<Settings>): Promise<void> {
  // Serializza le scritture: modifiche rapide consecutive non devono
  // sovrascriversi a vicenda (loadSettings + storage.set non sono atomici).
  persistChain = persistChain.then(async () => {
    try {
      settings = await saveSettings(patch);
      render();
      flashSaved();
    } catch {
      setStatus('Impossibile salvare le impostazioni. Riprova.', 'error');
    }
  });
  return persistChain;
}

function bindControls(): void {
  for (const input of scaleInputs) {
    input.addEventListener('change', () => {
      if (!input.checked) return;
      void persist({ scale: normalizeScale(input.value, settings.scale) });
    });
  }
  for (const input of formatInputs) {
    input.addEventListener('change', () => {
      if (!input.checked) return;
      void persist({ defaultFormat: normalizeFormat(input.value, settings.defaultFormat) });
    });
  }
  transparentToggle.addEventListener('change', () => {
    void persist({ transparentBackground: transparentToggle.checked });
  });
  autoDetectToggle.addEventListener('change', () => {
    void persist({ autoDetect: autoDetectToggle.checked }).then(() => {
      if (contentReady) void checkActiveTab();
    });
  });
  manualButton.addEventListener('click', () => {
    void startManualSelection();
  });
}

function applyTabStatus(tabStatus: ContentStatus | undefined): void {
  if (tabStatus && !tabStatus.autoDetect) {
    setStatus('Rilevamento automatico disattivato: attivalo qui sopra oppure usa la selezione manuale.');
  } else if (tabStatus && tabStatus.candidateCount === 0) {
    setStatus(
      'Pronto sulla scheda attiva · nessun grafico rilevato automaticamente. Usa la selezione manuale se il grafico è visibile.',
      'ok',
    );
  } else {
    const count = tabStatus?.candidateCount ?? 0;
    setStatus(`Pronto sulla scheda attiva · ${count} ${count === 1 ? 'grafico rilevato' : 'grafici rilevati'}.`, 'ok');
  }
}

async function refreshStatusLive(): Promise<void> {
  if (!contentReady || activeTabId === null) return;
  const response = await requestTabStatus(activeTabId);
  if (response) applyTabStatus(response.status);
}

async function requestTabStatus(tabId: number): Promise<Extract<RuntimeResponse, { ok: true }> | null> {
  try {
    const response = (await chrome.tabs.sendMessage(tabId, { type: 'CGE_GET_STATUS' })) as
      | RuntimeResponse
      | undefined;
    return response && response.ok === true ? response : null;
  } catch {
    return null;
  }
}

function isInjectableUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Su pagine diverse da chatgpt.com il content script può non essere ancora
 * presente: con il permesso activeTab concesso dall'apertura del popup (o un
 * host permission) lo iniettiamo al volo, così la selezione manuale e il
 * rilevamento funzionano su qualsiasi pagina http/https.
 */
async function injectContentScript(tabId: number): Promise<boolean> {
  try {
    if (!chrome.scripting?.executeScript) return false;
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    return true;
  } catch {
    return false;
  }
}

async function checkActiveTab(): Promise<void> {
  contentReady = false;
  activeTabId = null;
  activeTabUrl = '';
  manualButton.disabled = true;
  setStatus('Controllo della scheda attiva…');
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    if (!tab || tab.id === undefined) throw new Error('Nessuna scheda attiva');
    activeTabId = tab.id;
    activeTabUrl = tab.url ?? '';
    let response = await requestTabStatus(activeTabId);
    if (!response && isInjectableUrl(activeTabUrl) && (await injectContentScript(activeTabId))) {
      // Attende che il content script iniettato abbia creato l'overlay e
      // completato la prima scansione.
      for (let attempt = 0; attempt < 12 && !response; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 75));
        response = await requestTabStatus(activeTabId);
      }
    }
    if (response) {
      contentReady = true;
      manualButton.disabled = false;
      applyTabStatus(response.status);
      return;
    }
    throw new Error('Content script non disponibile');
  } catch {
    contentReady = false;
    manualButton.disabled = true;
    let isChatGPT = false;
    try {
      const url = new URL(activeTabUrl);
      isChatGPT = url.hostname === 'chatgpt.com' || url.hostname.endsWith('.chatgpt.com');
    } catch {
      isChatGPT = false;
    }
    if (isChatGPT) {
      setStatus('Ricarica la pagina di ChatGPT per attivare l’estensione su questa scheda.');
    } else if (isInjectableUrl(activeTabUrl)) {
      setStatus('Impossibile accedere a questa pagina (il browser blocca l’iniezione, es. pagine del browser o store).');
    } else {
      setStatus('Apri chatgpt.com o una pagina web (http/https) per selezionare un grafico.');
    }
  }
}

async function startManualSelection(): Promise<void> {
  if (!contentReady || activeTabId === null || manualButton.disabled) return;
  manualButton.disabled = true;
  setStatus('Attivazione della selezione…');
  try {
    const response = (await chrome.tabs.sendMessage(activeTabId, { type: 'CGE_START_MANUAL' })) as
      | RuntimeResponse
      | undefined;
    if (!response || response.ok !== true) {
      throw new Error(response && response.ok === false ? response.error : 'Selezione non avviata');
    }
    window.close();
  } catch (error) {
    manualButton.disabled = false;
    setStatus(
      error instanceof Error && error.message ? error.message : 'Impossibile avviare la selezione. Ricarica la pagina e riprova.',
      'error',
    );
  }
}

async function init(): Promise<void> {
  try {
    versionElement.textContent = `v${chrome.runtime.getManifest().version}`;
  } catch {
    versionElement.textContent = 'v2.0.0';
  }
  settings = await loadSettings();
  render();
  bindControls();
  await checkActiveTab();
  // Aggiorna il contatore candidati mentre il popup resta aperto.
  window.setInterval(() => {
    void refreshStatusLive();
  }, 1500);
}

void init();
