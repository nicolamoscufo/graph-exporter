# Architettura e analisi (M0)

## Obiettivo

**ChatGPT Graph Exporter** è un'estensione Chrome Manifest V3 che riconosce le
visualizzazioni presenti nelle risposte di ChatGPT (`https://chatgpt.com/*`) e
le esporta come PNG (1x/2x/4x), SVG (solo se realmente vettoriali) o PNG negli
appunti. Ogni elaborazione avviene nel browser: nessuna richiesta di rete verso
servizi dell'estensione, nessuna telemetria, nessun codice remoto.

## Vincoli e rischi analizzati

| Area | Analisi | Mitigazione |
| --- | --- | --- |
| DOM di ChatGPT | Le risposte dell'assistente sono in `[data-message-author-role="assistant"]`, ma la struttura è soggetta a cambiamenti e il testo arriva in streaming. Le immagini possono essere su CDN cross-origin. | Si privilegiano i contenitori assistant quando presenti; in loro assenza si analizza il documento (solo in contesto chat). `MutationObserver` con debounce + max-wait e un heartbeat periodico gestiscono streaming, SPA e shadow root tardivi. |
| SPA | `pushState` non genera eventi di navigazione nel mondo isolato del content script. | MutationObserver + controllo periodico dell'URL + `popstate`/`hashchange`. |
| Shadow DOM | Gli stili della pagina non attraversano lo Shadow DOM; le mutazioni interne non risalgono al document. | Traversal ricorsivo degli open shadow root, observer dedicati e riconciliazione periodica. |
| Toolbar duplicate | Più scansioni durante lo streaming possono sovrapporsi. | Un solo host overlay con Shadow DOM, una sola toolbar e una mappa `Element -> record` con riconciliazione; listener e attributi vengono ripristinati alla rimozione. |
| Export SVG | Un SVG estratto perde gli stili del documento, riferimenti `url(#...)` possono diventare assoluti, font e immagini possono essere esterni. | Clonazione, stili calcolati inline, normalizzazione dei riferimenti interni, font e immagini incorporati quando accessibili, sanitizzazione di script/gestori eventi, sfondo effettivo opzionale. |
| Rasterizzazione SVG | Gli SVG caricati come immagine non scaricano risorse esterne e la CSP della pagina può influire su blob URL. | Risorse incorporate, blob URL, rendering su canvas; in caso di errore si ricade sulla cattura visibile. |
| Canvas | Il buffer può essere contaminato (tainted) da immagini cross-origin; il backing store può avere risoluzione diversa dal layout. | Export nativo dal buffer scalato con ridisegno ad alta qualità; in caso di errore/taint fallback a `captureVisibleTab`. Nessun SVG nativo per canvas. |
| HTML / iframe / immagini | Layout, ombre, bordi, filtri e contenuti compositi non sono serializzabili in modo affidabile. | `captureVisibleTab` dal service worker + ritaglio in coordinate bitmap mappate da `innerWidth/innerHeight` a dimensione reale dello screenshot (copre DPR e zoom). |
| Fuori viewport / elementi oversize | `captureVisibleTab` cattura solo la viewport. | Scorrimento automatico (`scrollIntoView` istantaneo) per elementi che stanno nella viewport; per elementi più grandi (in altezza, larghezza o entrambe), inclusi iframe alti e contenuti in iframe same-origin più piccoli del grafico, cattura a riquadri con stitching (`stitched-capture.ts`): griglia con sovrapposizione, scroll della catena di contenitori/finestre/frame, occultamento temporaneo di header/composer fissi o sticky estranei e ripristino nel `finally`. Se un riquadro non è rivelabile o l'output supera i limiti del canvas: errore leggibile, nessun file parziale. |
| Iframe | Gli iframe same-origin sono accessibili; quelli cross-origin sono opachi. | Scansione ricorsiva dei documenti same-origin con coordinate composte; per iframe cross-origin con titolo/attributi da grafico si offre solo cattura dell'area visibile con limitazione segnalata. |
| Permessi | `captureVisibleTab` richiede `<all_urls>` oppure `activeTab`. | Manifest di produzione minimale: `storage`, `activeTab`, `clipboardWrite`, `scripting`, host `https://chatgpt.com/*` (nessun `<all_urls>`). L'apertura del popup (gesto utente) concede `activeTab`, usato anche per iniettare `content.js` su richiesta in pagine `http/https` diverse da ChatGPT; se la cattura non è autorizzata viene mostrato un messaggio con l'azione da compiere. I test E2E usano una variante del manifest con `<all_urls>` e content script su `127.0.0.1`, perché l'automazione headless non può cliccare l'icona del browser; il manifest di produzione e il fallback senza `activeTab` sono verificati in `production-permission.spec.ts`. |

## Moduli

- `src/background.ts`: service worker; risponde a `CGE_CAPTURE_VISIBLE` usando
  `chrome.tabs.captureVisibleTab` e inizializza le impostazioni locali.
- `src/shared/*`: tipi, impostazioni, messaggi, geometria di ritaglio, colori,
  euristiche pure (testabili senza DOM).
- `src/content/detection.ts`: rilevamento di SVG, Canvas, Mermaid, contenitori
  HTML, immagini e iframe; filtri su dimensioni/contesto decorativo; supporto
  shadow DOM aperto e iframe same-origin.
- `src/content/resample.ts`: ricampionamento separabile Lanczos-3 delle catture
  (`ImageData`), copia 1:1 quando sorgente e destinazione coincidono.
- `src/content/svg-export.ts`: serializzazione SVG autosufficiente e
  rasterizzazione PNG.
- `src/content/capture-core.ts`: messaggi `CGE_CAPTURE_VISIBLE`, gestione errori
  anche di rate limit, caricamento screenshot.
- `src/content/capture.ts`: cattura visibile, scroll/verifica viewport,
  ritaglio preciso, conversione in PNG, scelta tra cattura singola e stitching.
- `src/content/stitched-capture.ts`: cattura a riquadri per elementi più grandi
  della viewport o del frame, catena di scroll, occultamento/ripristino overlay
  fissi della pagina, ricomposizione su canvas.
- `src/content/canvas-export.ts`: export nativo del canvas.
- `src/content/exporter.ts`: orchestrazione azioni, fallback e nomi file.
- `src/content/overlay.ts` + `styles.ts`: Shadow DOM, toolbar, toast,
  evidenziazioni e HUD selezione manuale.
- `src/content/manual.ts`: selezione manuale di elemento o area.
- `src/content/controller.ts`: observer, riconciliazione, eventi hover/focus,
  navigazione SPA, impostazioni.
- `src/popup/*`: popup impostazioni e avvio selezione manuale.

## Selezione dei candidati e wrapper

`detection.ts` raccoglie tutti i candidati grezzi (wrapper HTML con indizi,
SVG, canvas, immagini, iframe) e poi sceglie i rappresentanti:

- Un wrapper HTML con indizio **strutturale** (`class`, `id`, `data-testid`,
  `data-chart*`, `data-visualization`, `aria-roledescription`) che contiene una
  sola visualizzazione core viene preferito a quest'ultima. Il candidato
  composito usa il wrapper come elemento da catturare per PNG/appunti e
  conserva l'eventuale SVG interno come `vectorElement` per "Scarica SVG".
  Con wrapper annidati si parte dal più esterno ma, se contiene prosa (`p`,
  `article`, `blockquote`, `pre`, `ul`, `ol`, `dl`, `table`) fuori dal wrapper
  interno, si scende in quest'ultimo per non catturare contenuti estranei.
- Un wrapper con più visualizzazioni core (dashboard) non assorbe nulla.
- I contenitori Mermaid preferiscono l'SVG vettoriale interno.
- I wrapper senza indizi strutturali non vengono inventati.
- La selezione manuale non sostituisce il target con un figlio dominante:
  cliccando lo sfondo di un wrapper viene esportato il wrapper intero.

Durante la cattura a riquadri, oltre agli overlay `fixed`/`sticky` estranei,
una griglia di `document.elementsFromPoint` sul riquadro rileva overlay dinamici
(es. `position:absolute`) e li nasconde temporaneamente con `opacity:0` e
`pointer-events:none`, ripristinandoli nel `finally`.

## Rilevamento automatico: ambito e hover

- La scansione parte dai messaggi `[data-message-author-role="assistant"]`. Se
  non producono candidati, un fallback analizza il resto del documento (anteprime
  Canvas/artifact, pannelli, portal) ignorando le immagini raster sparse e
  mantenendo le esclusioni per controlli/navigazione.
- I candidati ascoltano `pointerenter` e `pointermove`: la toolbar compare
  anche se il puntatore era già dentro il wrapper quando la registrazione è
  stata creata o si sposta tra figli dello stesso wrapper. `handleCandidateEnter`
  non ricostruisce la toolbar se è già attiva per lo stesso record.
- Gli iframe cross-origin sono candidati anche con titoli/classe `artifact`,
  `preview`, `anteprima`, `widget`, oltre ai token di grafico; qualsiasi iframe
  visibile dentro `[data-message-author-role="assistant"]` è candidato anche
  senza indizi.
- Il popup interroga il content script con `CGE_GET_STATUS` e mostra numero di
  candidati, stato del rilevamento automatico ed eventuale assenza di grafici.

## Flusso di esportazione

1. L'utente sceglie un'azione nella toolbar (o nella selezione manuale).
2. `exporter.ts` determina la strategia in base al tipo:
   - SVG → serializzazione vettoriale → rasterizzazione PNG oppure download SVG;
   - Canvas → export nativo dal buffer (con fallback a cattura);
   - HTML/iframe/immagine/area → cattura visibile con ritaglio;
   - SVG la cui rasterizzazione fallisce → fallback a cattura.
3. Prima della cattura l'overlay viene nascosto per due frame; l'elemento viene
   portato completamente in viewport; lo screenshot viene ritagliato usando il
   rapporto tra bitmap e viewport CSS e ridisegnato alla dimensione richiesta.
4. Il PNG viene copiato con `navigator.clipboard.write` o scaricato con un
   anchor `download`; l'SVG viene scaricato come file testuale.

## Milestone

- **M0** – Analisi, architettura, repository e strumenti.
- **M1** – Rilevamento euristico e gestione dinamica.
- **M2** – Export SVG/PNG, canvas, cattura, appunti, download.
- **M3** – Toolbar Shadow DOM, popup impostazioni, selezione manuale.
- **M4** – Test unitari ed E2E Playwright su Chromium; verifica file e appunti.
- **M5** – Icone, build di produzione, `dist/`, ZIP, README e risultati test.
- **M6** – Cattura a riquadri (stitching) per elementi oltre la viewport, iframe
  alti e overlay fissi; release 1.1.0.
- **M7** – Preferenza per il wrapper HTML completo sui candidati interni,
  selezione manuale fedele all'elemento cliccato, occultamento dinamico degli
  overlay con `elementsFromPoint`; release 1.2.0.
- **M8** – Rilevamento automatico più robusto: hover tramite `pointermove`,
  fallback di scansione fuori dai messaggi assistant per anteprime/artifact,
  indizi iframe `artifact`/`preview`/`anteprima`/`widget`; release 1.3.0.
- **M9** – Ricampionamento Lanczos-3 delle catture (1:1 senza perdite, nota di
  ingrandimento), iframe generici dentro i messaggi assistant, contatore di
  candidati nel popup; release 1.4.0.
- **M10** – Audit completo e correzioni: `scrollTo({behavior:'instant'})` nello
  stitching, selezione wrapper con rilevamento prosa esterna, pulizia SVG,
  guardia busy, refresh iframe manuale, persist serializzato, observer pruning;
  release 1.5.0. Dettagli in `docs/AUDIT.md`.
- **M11** – Roadmap audit applicata: selettore area (Solo grafico/Card/Contenitore),
  iniezione `content.js` su richiesta via `activeTab` + `scripting`, clipping
  antenati overflow, pausa animazioni, sanitizzazione SVG estesa, opacity
  cumulativa, ID overlay protetto, stato live popup; release 2.0.0.
