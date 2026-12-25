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
| Rasterizzazione SVG | Gli SVG caricati come immagine non scaricano risorse esterne e la CSP della pagina può influire su blob URL. | Risorse incorporate, blob URL, rendering su canvas; nessun fallback screenshot, errore leggibile in caso di fallimento. |
| Canvas | Il buffer può essere contaminato (tainted) da immagini cross-origin; il backing store può avere risoluzione diversa dal layout. | Export nativo dal buffer scalato con ridisegno ad alta qualità; in caso di errore/taint fallback a `captureVisibleTab`. Nessun SVG nativo per canvas. |
| HTML / iframe / immagini | Layout, ombre, bordi, filtri e contenuti compositi non sono serializzabili in modo affidabile. | `captureVisibleTab` dal service worker + ritaglio in coordinate bitmap mappate da `innerWidth/innerHeight` a dimensione reale dello screenshot (copre DPR e zoom). |
| Fuori viewport / elementi oversize | `captureVisibleTab` cattura solo la viewport. | Scorrimento automatico (`scrollIntoView` istantaneo) per elementi che stanno nella viewport; per elementi più grandi (in altezza, larghezza o entrambe), inclusi iframe alti e contenuti in iframe same-origin più piccoli del grafico, cattura a riquadri con stitching (`stitched-capture.ts`): griglia con sovrapposizione, scroll della catena di contenitori/finestre/frame, occultamento temporaneo di header/composer fissi o sticky estranei e ripristino nel `finally`. Se un riquadro non è rivelabile o l'output supera i limiti del canvas: errore leggibile, nessun file parziale. |
| Iframe | Gli iframe same-origin sono accessibili; quelli cross-origin sono opachi. | Scansione ricorsiva dei documenti same-origin con coordinate composte; per iframe cross-origin con titolo/attributi da grafico si offre solo cattura dell'area visibile con limitazione segnalata. |
| Permessi | `captureVisibleTab` richiede `<all_urls>` oppure `activeTab`. | Manifest di produzione: permessi API `storage`, `activeTab`, `clipboardWrite`, `scripting`; `host_permissions: <all_urls>` per far funzionare le catture schermo e il recupero delle immagini nel service worker senza aprire il popup. Il content script automatico resta limitato a `https://chatgpt.com/*`; su altre pagine viene iniettato solo su richiesta dal popup. I test E2E estendono solo i match del content script a `127.0.0.1`; il manifest di produzione è verificato in `production-permission.spec.ts`. |

## Moduli

- `src/background.ts`: service worker; risponde a `CGE_CAPTURE_VISIBLE` usando
  `chrome.tabs.captureVisibleTab`, a `CGE_FETCH_IMAGE`/`CGE_PROBE_SVG` per
  recuperare/analizzare immagini CDN, reinietta `content.js` nei tab ChatGPT
  aperti e inizializza le impostazioni locali.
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
- `src/content/image-export.ts`: export diretto dell'elemento `<img>` raster dal
  file sorgente (fetch pagina o service worker, `object-fit`, trasparenza
  opzionale), senza fallback screenshot.
- `src/content/resource-fetch.ts`: recupero risorse via pagina/service worker,
  decodifica data URL e probe dinamico per riconoscere endpoint SVG.
- `src/content/svg-export.ts`: oltre alla serializzazione dell'SVG DOM,
  `prepareStandaloneSvg` prepara e sanitizza SVG da markup remoto/data URL.
- `src/content/exporter.ts`: orchestrazione azioni, fallback e nomi file.
- `src/content/overlay.ts` + `styles.ts`: Shadow DOM, toolbar, barre azioni
  persistenti sotto ogni grafico (`.cge-inline-bar`), toast, evidenziazioni e
  HUD selezione manuale.
- `src/content/manual.ts`: selezione manuale di elemento o area.
- `src/content/controller.ts`: observer, riconciliazione, eventi hover/focus,
  navigazione SPA, impostazioni.
- `src/popup/*`: popup impostazioni e avvio selezione manuale.

## Selezione dei candidati e wrapper

`detection.ts` raccoglie tutti i candidati grezzi (wrapper HTML con indizi,
SVG, canvas, immagini, iframe) e poi sceglie i rappresentanti:

- Per ogni elemento grafico risale gli antenati fino al confine del messaggio,
  indicizzando quali elementi appartengono a ogni pannello. Figure, indizi
  strutturali, sfondo, bordi, titoli e didascalie aiutano a distinguere una
  scheda da una riga di layout o da prosa esterna.
- Più componenti della stessa scheda condividono un solo candidato HTML e
  un’unica barra. Le figure autonome di una griglia restano separate.
- «Solo grafico» permette di selezionare un pannello annidato o una sorgente
  singola. Una scheda composta non dichiara come proprio SVG uno dei figli.
- La selezione manuale esporta il nodo evidenziato senza sostituirlo con un
  discendente. Gli iframe accessibili non duplicano la barra dei figli.

Durante la cattura a riquadri, oltre agli overlay `fixed`/`sticky` estranei,
una griglia di `document.elementsFromPoint` sul riquadro rileva overlay dinamici
(es. `position:absolute`) e li nasconde temporaneamente con `opacity:0` e
`pointer-events:none`, ripristinandoli nel `finally`.

## Rilevamento automatico: ambito e hover

- La scansione parte dai turni `[data-message-author-role="assistant"]` e
  `[data-turn="assistant"]`, poi cerca anche immagini e anteprime nei portal,
  senza includere i turni `user`. Le conversazioni `/c/` e `/share/` non
  richiedono un composer per il fallback sul documento.
- `MutationObserver` ed eventi `load`/`error` in cattura seguono il documento,
  i frame same-origin e gli shadow root aperti. Il controller ripete la scansione
  anche a fine animazione/transizione e al resize; scollega gli observer e i
  listener dei candidati se il rilevamento viene spento. L'heartbeat ripristina
  lo stesso host se la pagina lo stacca durante l'idratazione.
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
   - SVG → serializzazione vettoriale (o `prepareStandaloneSvg` per markup
     remoto) → rasterizzazione PNG oppure download SVG, senza screenshot;
   - Canvas → export nativo dal buffer (fallback a cattura solo se contaminato);
   - Immagine/SVG da `<img>`/`<object>`/endpoint → export vettoriale (se la
     sorgente è SVG, riconosciuta anche con probe dinamico) oppure export
     diretto del raster dal file sorgente, senza fallback screenshot;
   - HTML/iframe/area → cattura visibile con ritaglio.
3. Solo per HTML/iframe/area (o canvas contaminato) prima della cattura
   l'overlay viene nascosto per due frame; l'elemento viene portato
   completamente in viewport; lo screenshot viene ritagliato usando il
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
- **M12** – Solo `<img>` per le immagini generate, export diretto delle immagini,
  toolbar posizionata sotto il grafico, catture schermo senza popup tramite
  `host_permissions: <all_urls>` con content script solo su ChatGPT; release 2.1.0.
- **M13** – Estrazione vettoriale dal DOM senza screenshot: SVG inline anche in
  button/aria-hidden, wrapper solo come alternativa, SVG da `<img>`/`<object>`/data
  URL/endpoint con probe dinamico, manuale che risolve l'SVG interno; release 2.2.0.
- **M14** – Barre azioni persistenti sotto ogni grafico, auto-iniezione nei tab
  ChatGPT aperti, scansione immagini in portal/lightbox e immagini contenuto con
  `aria-hidden`/`role=presentation`; release 2.3.0.
