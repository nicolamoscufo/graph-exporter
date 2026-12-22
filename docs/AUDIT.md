# Audit completo — ChatGPT Graph Exporter 1.5.0

Data: 22 dicembre 2026
Ambito: codice sorgente TypeScript (`src/`), service worker, content script, popup, build/package, test unitari ed E2E, dipendenze.
Metodo: revisione manuale modulo per modulo, `tsc --noEmit --noUnusedLocals --noUnusedParameters`, 42 test unitari Vitest, 41 test E2E Playwright (40 PASS + 1 SKIP live), `npm audit`, riproduzioni mirate con fixture temporanee.

> Nota di scope: l'estensione è progettata per `https://chatgpt.com/*`. Il manifest di produzione non dichiara `<all_urls>` e il content script non viene iniettato su altri siti (es. Google Images). Questo è coerente con i requisiti originali, ma è un limite funzionale da tenere presente.

---

## 1. Sintesi esecutiva

- **8 bug reali trovati e corretti** nella release 1.5.0 (2 di gravità alta, 4 medi, 2 bassi), ciascuno con test di regressione o verifica mirata.
- **Nessuna vulnerabilità nota** nelle dipendenze di sviluppo (`npm audit`: 0).
- **Nessuna telemetria, nessun codice remoto, permessi minimi** confermati (`storage`, `activeTab`, `clipboardWrite`, host solo `chatgpt.com`).
- Restano **limiti strutturali e aree di miglioramento** (rilevamento su DOM sconosciuti, `activeTab`, overlay con `pointer-events:none`, clipping da antenati, sicurezza SVG, performance, supporto multi-sito): dettagliati nelle sezioni 3 e 4.

---

## 1-bis. Aggiornamento 2.0.0 — stato delle modifiche richieste

Tutte le voci della roadmap applicabili in modo sicuro sono state implementate nella release **2.0.0** (42 test unitari, 44 test E2E: 43 PASS + 1 SKIP live).

| Voce audit | Stato in 2.0.0 | Dettaglio |
|---|---|---|
| A – `activeTab` / UX catture | **Migliorata** (permesso opzionale non aggiunto) | Iniezione su richiesta e messaggi d'errore più chiari; resta necessario aprire il popup una volta sulla scheda prima di una cattura schermo diretta (nessun `<all_urls>` di default). |
| B – Rilevamento / wrapper | **Risolto in parte** | Aggiunto nella toolbar il **selettore dell'area**: Solo grafico ↔ Card ↔ Contenitore esterno, con aggiornamento di pulsanti, note e anteprima. I token decorativi per `aria-label`/`alt`/`title`/`name` sono ora un sottoinsieme ristretto (`icon`, `logo`, `avatar`, `emoji`, `brand`, `favicon`), quindi titoli come «More sales 2026» non vengono più esclusi. Restano da riconoscere i wrapper senza alcun indizio strutturale. |
| C – Solo `chatgpt.com` | **Risolto** | Il popup inietta `content.js` al volo su qualsiasi pagina `http/https` tramite `activeTab` + permesso `scripting`; rilevamento automatico e selezione manuale funzionano anche su altri siti (non persistenti dopo navigazione). |
| D – Overlay `pointer-events:none` | **Risolto nello stitching** | Gli overlay `position:absolute` con `pointer-events:none` vengono abilitati temporaneamente al puntatore durante il sondaggio, nascosti se sopra il target e ripristinati; test su `none-overlay` in `tall-capture.html`. Restano possibili overlay non posizionati o presenti nella cattura singola (non a riquadri). |
| E – Clipping antenati `overflow` | **Risolto** | `getVisibleComposedRect` interseca i padding box degli antenati con overflow nascosto/scrollabile (anche nei frame genitori); test E2E `clipped.html`. |
| F – Qualità DPR 1 | **Mitigata** | Lanczos-3, copia 1:1, nota di ingrandimento e suggerimento nel popup. Non è stato aggiunto un profilo «Auto» separato per le catture. |
| G – Performance | **Migliorata** | Pruning degli observer scollegati; ricerca shadow root tardive ogni 2 battiti (~1,8 s). Ricampionamento ancora sul main thread e selezione non ottimizzata: aperti. |
| H – Sanitizzazione SVG | **Risolto** | Rimossi `<script>`, `<iframe>/<object>/<embed>`, `<meta>/<base>/<form>/<input>/<button>/<textarea>/<select>/<link>/<audio>/<video>`, animazioni SMIL su `href`/`on*`, `javascript:`/`vbscript:`, `data:` sui link `<a>`, URL esterni nei CSS (`none`), `@import`; test E2E `svg-unsafe.html`. |
| I – `<use>` esterni | **Risolto** | Rilevati come risorsa irrisolta (nota + fallback a cattura per il PNG); l'attributo esterno viene rimosso dall'SVG esportato. |
| J – Opacity cumulativa | **Risolto** | `isElementHidden` moltiplica l'opacity lungo gli antenati compositi. |
| K – Animazioni durante la cattura | **Risolto** | Constructable stylesheet temporaneo su `document.adoptedStyleSheets` congela animazioni/transizioni e nasconde il caret, ripristinato nel `finally`. |
| L – Collisione ID overlay | **Risolto** | L'overlay viene riconosciuto tramite `id` + `data-cge-root`; un elemento della pagina con lo stesso id non viene più rimosso né ignorato. |
| M – Popup live | **Risolto** | Polling leggero ogni 1,5 s dello stato della scheda attiva mentre il popup è aperto. |
| N – `CGE_START_MANUAL` durante export | **Risolto** | Il content script risponde `ok:false` con messaggio; il popup resta aperto e mostra l'errore. |
| O – Copertura test | **Migliorata** | Nuovi test E2E: selettore area, iniezione su `localhost`, clipping `overflow:hidden`, sanitizzazione SVG, `<use>` esterni. Restano aperti live ChatGPT, Edge/Brave/Windows e test di accessibilità automatici. |

---

## 2. Bug trovati e risolti in 1.5.0

| # | Gravità | Area | Bug | Evidenza / riproduzione | Correzione |
|---|---|---|---|---|---|
| 1 | **Alta** | Cattura a riquadri | Con `scroll-behavior: smooth` su un contenitore scrollabile, l'assegnazione `scrollTop +=` / `scrollLeft +=` avviava uno scroll animato; dopo un solo frame il elemento non si era mosso e la cattura falliva con «Non è stato possibile catturare l'intera area…». | Riproduzione su `tall-capture.html` con `.mock-main { scroll-behavior: smooth !important }`: nessun download, toast di errore. | `applyScroll` in `src/content/stitched-capture.ts` usa ora `element.scrollTo({behavior:'instant'})`. Le fixture `tall-capture.html` e `iframe-same-tall-inner.html` usano `scroll-behavior: smooth` per coprire la regressione. |
| 2 | **Alta** | Rilevamento wrapper | Con wrapper annidati (`.visualization` esterno con paragrafi + `.chart-wrapper` interno + SVG), veniva assorbito il wrapper **più esterno**, includendo prosa e elementi fuori dalla card del grafico. | Riproduzione: contenitore esterno 900×546 con due `<p>` e card interna 560×~280; candidato selezionato `#outer-vis`. | `selectVisualCandidates` in `src/content/detection.ts` sceglie il wrapper più esterno che **non contiene prosa** (`p, article, blockquote, pre, ul, ol, dl, table`) fuori dal wrapper interno; altrimenti scende. Nuova fixture `wrapped-nested.html` + test E2E. |
| 3 | **Media** | Export SVG | L'SVG esportato conservava `tabindex="0"` aggiunto dall'estensione al candidato (il controllo `data-cge-tabindex` non veniva mai impostato dal controller). | Export di `svg-light.html`: `<svg ... tabindex="0" ...>`. | `serializeSvgElement` rimuove sempre `tabindex` e `data-cge-tabindex` dal clone radice; test E2E aggiornato. |
| 4 | **Media** | Overlay / export | Durante un export in corso, un evento hover/focus su un candidato poteva chiamare `showToolbar`, che azzerava `busy`: rischio di cambio bersaglio o doppio export mentre la cattura era in corso. | Analisi di `handleCandidateEnter`/`handleCandidateFocus` e `Overlay.showToolbar` (nessun controllo su `busy`). | Guardie `overlay.isBusy()` in `handleCandidateEnter`/`Focus`; `showToolbar` non azzera più `busy`. |
| 5 | **Media** | Selezione manuale in iframe | `ManualSelection.refreshFrames()` confrontava solo il numero di iframe: la sostituzione di un iframe con un altro (stesso conteggio) lasciava listener sul vecchio documento. | Analisi di `src/content/manual.ts`. | Confronto per identità dei `Document`; se cambiano, i listener vengono riassociati. |
| 6 | **Media** | Popup impostazioni | Modifiche rapide consecutive potevano perdersi: `saveSettings` fa `loadSettings` + `set` non atomico e `persist` attendeva solo 30 ms fissi. | Analisi di `src/popup/popup.ts`. | Scritture serializzate tramite catena di Promise (`persistChain`). |
| 7 | **Bassa** | Tastiera in iframe | `deepActiveElement()` non entrava negli iframe same-origin: il confronto tra elemento attivo e candidato interno poteva fallire (gestione focus/Esc). | Analisi di `src/content/index.ts`. | Discesa ricorsiva in `iframe.contentDocument.activeElement`. |
| 8 | **Bassa/Media** | Memoria / observer | Gli observer delle Shadow Root rimosse dal DOM restavano in `observers` (riferimenti forti) e continuavano a osservare: leak in sessioni lunghe con re-render. | Analisi di `observeRoot`/`observeShadowRootsDeep`. | `pruneDetachedObservers()` disconnette e rimuove gli observer di root non più connesse. |

---

## 3. Problemi aperti e limiti noti

| # | Gravità | Problema | Dettagli e file | Raccomandazione |
|---|---|---|---|---|
| A | **Alta (UX)** | `activeTab` necessario per le catture | Con il manifest minimale, `captureVisibleTab` su HTML/iframe/immagini/canvas contaminati funziona solo dopo aver aperto il popup sulla scheda. Prima di allora l'utente vede un errore. (`background.ts`, `capture-core.ts`) | Onboarding chiaro nel popup; valutare permesso opzionale `<all_urls>` richiesto solo se l'utente vuole catture senza apertura popup; oppure spostare le catture in un'azione esplicita dell'estensione. |
| B | **Alta** | Rilevamento su DOM sconosciuti | Un wrapper senza classi/attributi riconoscibili (es. solo utility Tailwind) non viene assorbito; un grafico in Canvas/artifact fuori dai messaggi assistant non viene cercato se l'assistente contiene già un altro candidato; SVG con `aria-hidden="true"` vengono scartati; token decorativi troppo ampi (`more`, `check`, `copy`, `edit`) su `aria-label`/`title` possono escludere grafici validi. (`detection.ts`, `heuristics.ts`, `dom.ts`) | Aggiungere nella toolbar un selettore di livello («Solo grafico / Card / Contenitore») o un pulsante «Espandi al contenitore»; salvare selettori appresi dalle selezioni manuali; distinguere i token decorativi per tipo di attributo; test su DOM reali anonimizzati. |
| C | **Alta (UX)** | Solo `chatgpt.com` | Su altri siti (es. Google Images) l'estensione non è attiva: il popup mostra «Apri chatgpt.com». (`manifest.json`) | Se serve un uso generico: permesso `scripting` + `activeTab` per iniettare la selezione manuale su qualsiasi scheda; host opzionali opt-in per l'auto-rilevamento su siti specifici. |
| D | **Media** | Overlay non rilevati | `findDynamicBlockers` usa `elementsFromPoint` (ignora `pointer-events:none`) e non sonda i documenti interni agli iframe; overlay con `pointer-events:none` o gradienti fissi possono finire nel PNG. (`stitched-capture.ts`) | Rilevamento basato su z-index/stacking e rettangoli di sovrapposizione, oppure hiding temporaneo con verifica pixel; sondaggi anche nei frame accessibili; test con overlay `pointer-events:none`. |
| E | **Media** | Clipping da antenati `overflow:hidden` | La cattura singola verifica viewport, frame e scrollbar, ma non se un antenato non scrollabile taglia l'elemento: il PNG può risultare tagliato senza errore. (`dom.ts checkComposedVisibility`, `capture.ts`) | Calcolare l'intersezione con gli antenati che hanno `overflow` diverso da `visible` e, se il ritaglio è incompleto, passare allo stitching o mostrare errore. |
| F | **Panoramica** | Qualità catture a DPR 1 | Uno screenshot non supera la risoluzione fisica dello schermo. A DPR 1, 2x/4x sono ingrandimenti Lanczos (con lieve ringing sui bordi netti); l'utente potrebbe aspettarsi vera risoluzione. (`resample.ts`, `capture.ts`) | Valore predefinito «Auto» per le catture (1x a DPR 1, 2x a DPR ≥ 2) separato dalla qualità vettoriale; valutare rasterizzazione HTML→SVG `foreignObject` per wrapper semplici; filtri meno ringing (Lanczos-2/Mitchell) se necessario. |
| G | **Media** | Prestazioni e memoria | `resampleImageData` è sincrono sul main thread; output fino a 40 Mpx con canvas + buffer Float32 intermedi; heartbeat ogni 900 ms percorre tutto il DOM e gli iframe per trovare shadow root; `runScan` fa selezioni O(n²)/O(n³) su molti candidati. (`resample.ts`, `index.ts`, `detection.ts`) | Spostare il ricampionamento in Web Worker/OffscreenCanvas, ridurre i limiti o processare a fasce; tracciare gli shadow host via observer e diradare l'heartbeat; ottimizzare la selezione con indici padre/figlio. |
| H | **Media** | Sanitizzazione SVG migliorabile | Il file SVG esportato rimuove script/on*/iframe, ma `<style>` può contenere URL esterni (font/immagini) e `<foreignObject>` può contenere `<meta http-equiv="refresh">`, form o link `data:`. Se aperto direttamente, l'SVG può fare richieste di rete o mostrare contenuti attivi. (`svg-export.ts sanitizeClone`) | Allowlist rigorosa: rimuovere URL esterni dai CSS (tranne data:), eliminare `<meta>`, `<form>`, `<base>`, attributi SMIL che modificano `href`; test di sicurezza dedicati. |
| I | **Bassa** | `<use href="esterno.svg#id">` non incorporato | `inlineSvgImages` gestisce solo `<image>`; un `<use>` con risorsa esterna può non renderizzare nella rasterizzazione PNG senza avviso. | Rilevare risorse esterne in `<use>`/`<feImage>` e forzare fallback cattura o warning. |
| J | **Bassa** | Opacity su antenati | `isElementHidden` controlla l'opacity dell'elemento, non quella cumulativa degli antenati: elementi invisibili possono essere rilevati. | Usare `checkVisibility({opacityProperty:true, visibilityProperty:true})` o prodotto delle opacity degli antenati. |
| K | **Bassa** | Cattura singola e animazioni | Animazioni CSS/SMIL/video in corso possono differire tra i riquadri dello stitching o durante lo screenshot. | Iniettare temporaneamente `animation-play-state: paused` / `transition: none` sugli elementi del target e ripristinare. |
| L | **Bassa** | Collisione ID overlay | L'overlay rimuove qualunque elemento con `id="cge-root"` e ignora tali elementi nella scansione: un sito con lo stesso id verrebbe alterato. | Usare un id più univoco e rimuovere solo elementi con `data-cge-root`. |
| M | **Bassa** | Popup: stato non live | Il contatore candidati nel popup viene aggiornato solo all'apertura o al cambio di `autoDetect`. | Ascoltare un evento/porta dal content script o aggiornare con un polling leggero finché il popup è aperto. |
| N | **Bassa** | `CGE_START_MANUAL` durante export | Se l'overlay è occupato, il content script mostra un toast ma risponde comunque `ok:true`; il popup si chiude. | Restituire `ok:false` con messaggio e lasciare il popup aperto. |
| O | **Bassa** | Copertura test | Nessun test su Edge/Brave/Windows, nessuna esecuzione live su ChatGPT autenticato, nessun test di accessibilità automatizzato (axe) o visual regression; selezione candidati coperta solo via E2E. | CI matrix, test axe, snapshot visivi, suite live opzionale con profilo autorizzato. |

---

## 4. Aree esaminate senza bug rilevanti

- **Permessi e privacy**: manifest minimale, nessuna telemetria, `storage.local`, nessun `web_accessible_resources`/`externally_connectable`, nessun codice remoto; il pacchetto verifica l'assenza di script inline/remoti nel popup.
- **Messaggistica**: `isRuntimeRequest` valida i tipi; il service worker controlla `sender.id`, `frameId === 0` e scheda attiva; errori di quota/permissione mappati su codici dedicati con retry nello stitching.
- **Export SVG**: stili calcolati inline, riferimenti `#id` normalizzati, font e immagini incorporati con limiti di dimensione, rimozione di script/gestori evento; test con rasterizzazione Sharp.
- **Cattura**: mappatura bitmap/viewport robusta a zoom/DPR/scrollbar, retry rate-limit, ripristino overlay e overlay della pagina nel `finally`; test DPR 2, zoom 125%/150%, DPR 1.5 + zoom 125%.
- **Build e packaging**: Vite con tre build separate, ZIP riproducibile con SHA-256, verifica byte-per-byte tra `dist/` e ZIP, `npm audit` senza vulnerabilità.

---

## 5. Roadmap consigliata (priorità)

1. **P0 – Selettore di livello wrapper nella toolbar**: dopo il rilevamento automatico, consentire di scegliere tra «Solo grafico», «Card/wrapper» e «Contenitore esterno» con anteprima del perimetro. Risolve in modo deterministico l'ambiguità che ha causato i problemi segnalati dall'utente.
2. **P0 – Selezione manuale su qualsiasi sito** (opzionale): `activeTab` + `scripting` per iniettare il picker su richiesta; auto-detect solo su host autorizzati.
3. **P1 – Qualità catture**: profilo «Auto» per le catture, ricampionamento in worker, pausa animazioni, gestione clipping antenati e overlay `pointer-events:none`.
4. **P1 – Rilevamento**: selettori configurabili/appresi, test su DOM reali anonimizzati di ChatGPT (inclusi artifact/Canvas), minore aggressività dei token decorativi.
5. **P2 – Sicurezza SVG e performance**: sanitizzazione allowlist, gestione `<use>` esterni, ottimizzazione heartbeat/scansione.
6. **P2 – Qualità del progetto**: CI matrix, test accessibilità, visual regression, documentazione di troubleshooting con stato del popup.

---

## 6. Esito test dopo le correzioni (2.0.0)

| Suite | Esito |
|---|---|
| TypeScript `tsc --noEmit` (anche `--noUnusedLocals --noUnusedParameters`) | PASS |
| Unit test Vitest (6 file) | **42 / 42 PASS** |
| E2E Playwright Chromium (44 test) | **43 PASS, 1 SKIP** (live ChatGPT non attivato) |
| `npm audit` | 0 vulnerabilità |
| Caricamento ZIP 2.0.0 estratto | PASS |
