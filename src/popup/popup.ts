import { loadSettings, normalizeFormat, normalizeScale, saveSettings } from '../shared/settings';
import type { RuntimeResponse } from '../shared/messages';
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
    const response = await requestTabStatus(activeTabId);
    if (response) {
      contentReady = true;
      manualButton.disabled = false;
      const tabStatus = response.status;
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
    } else {
      setStatus('Apri chatgpt.com per selezionare un grafico.');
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
    if (!response || response.ok !== true) throw new Error('Selezione non avviata');
    window.close();
  } catch {
    contentReady = false;
    manualButton.disabled = true;
    setStatus('Impossibile avviare la selezione. Ricarica la pagina e riprova.', 'error');
  }
}

async function init(): Promise<void> {
  try {
    versionElement.textContent = `v${chrome.runtime.getManifest().version}`;
  } catch {
    versionElement.textContent = 'v1.5.0';
  }
  settings = await loadSettings();
  render();
  bindControls();
  await checkActiveTab();
}

void init();
