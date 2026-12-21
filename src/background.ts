import { EXTENSION_VERSION, isRuntimeRequest, type CaptureErrorCode, type RuntimeResponse } from './shared/messages';
import { DEFAULT_SETTINGS } from './shared/settings';

/** Inizializza solo le chiavi mancanti: nessuna sincronizzazione cloud. */
chrome.runtime.onInstalled.addListener(() => {
  void (async () => {
    try {
      const keys = Object.keys(DEFAULT_SETTINGS) as Array<keyof typeof DEFAULT_SETTINGS>;
      const stored = await chrome.storage.local.get(keys);
      const patch: Record<string, unknown> = {};
      for (const key of keys) {
        if (stored[key] === undefined) patch[key] = DEFAULT_SETTINGS[key];
      }
      if (Object.keys(patch).length > 0) await chrome.storage.local.set(patch);
    } catch {
      // Le impostazioni hanno comunque fallback nei moduli che le leggono.
    }
  })();
});

interface CaptureFailure {
  code: CaptureErrorCode;
  error: string;
}

function classifyCaptureError(error: unknown): CaptureFailure {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const clean = raw.replace(/^Error:\s*/i, '').trim();
  if (/activeTab|<all_urls>|permission/i.test(clean)) {
    return {
      code: 'permission',
      error: 'Cattura schermo non consentita su questa scheda. Apri il popup dell’estensione cliccando la sua icona, poi riprova.',
    };
  }
  if (/active tab|not active|no tab/i.test(clean)) {
    return {
      code: 'inactive',
      error: 'La scheda non è attiva: porta in primo piano la scheda con il grafico e riprova.',
    };
  }
  if (/MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND|quota/i.test(clean)) {
    return {
      code: 'rate_limited',
      error: 'Troppe catture ravvicinate: attendi un istante e riprova.',
    };
  }
  return {
    code: 'failed',
    error: `Cattura schermo non riuscita${clean ? `: ${clean}` : '.'}`,
  };
}

async function captureVisibleTab(sender: chrome.runtime.MessageSender): Promise<RuntimeResponse> {
  const tab = sender.tab;
  if (!tab || tab.id === undefined || sender.frameId !== 0) {
    return { ok: false, code: 'failed', error: 'Richiesta di cattura non valida.' };
  }
  if (!tab.active) {
    return {
      ok: false,
      code: 'inactive',
      error: 'La scheda non è attiva: porta in primo piano la scheda con il grafico e riprova.',
    };
  }
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    if (!dataUrl) {
      return { ok: false, code: 'failed', error: 'Il browser non ha restituito alcuna immagine.' };
    }
    return { ok: true, dataUrl };
  } catch (error) {
    const failure = classifyCaptureError(error);
    return { ok: false, code: failure.code, error: failure.error };
  }
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse: (response: RuntimeResponse) => void) => {
  if (sender.id !== chrome.runtime.id) return false;
  if (!isRuntimeRequest(message)) return false;

  if (message.type === 'CGE_PING') {
    sendResponse({ ok: true, version: EXTENSION_VERSION });
    return false;
  }

  if (message.type === 'CGE_CAPTURE_VISIBLE') {
    void captureVisibleTab(sender).then(sendResponse);
    return true;
  }

  // CGE_START_MANUAL è gestito direttamente dal content script della scheda.
  return false;
});
