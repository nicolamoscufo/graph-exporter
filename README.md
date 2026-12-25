# ChatGPT Graph Exporter

Estensione **Chrome Manifest V3** che riconosce ed esporta i grafici, i diagrammi, le visualizzazioni interattive e le immagini presenti nelle risposte di ChatGPT su [`chatgpt.com`](https://chatgpt.com/).

Tutto viene elaborato **localmente nel browser**: nessuna telemetria, nessun server dell'estensione, nessun codice remoto. Le uniche richieste di rete sono quelle effettuate dalla pagina per leggere risorse già presenti nella risposta (ad esempio un font o un'immagine interna a un SVG) e il recupero dell'immagine sorgente selezionata quando si esporta un `<img>` (anche su CDN cross-origin), senza credenziali cross-origin.

![Toolbar sul grafico SVG di esempio](docs/screenshots/toolbar-svg.png)

| Popup · tema chiaro | Popup · tema scuro |
| --- | --- |
| ![Popup chiaro](docs/screenshots/popup-light.png) | ![Popup scuro](docs/screenshots/popup-dark.png) |

---

## Caratteristiche

- **Rilevamento automatico e dinamico** di SVG, Canvas, diagrammi Mermaid, grafici HTML/CSS, immagini raster e iframe same-origin o cross-origin con indizi da grafico.
- **Pulsanti sempre visibili sotto ogni grafico**: appena il content script rileva un grafico o un'immagine, una barra azioni compatta (**Copia PNG / Scarica PNG / Scarica SVG**) compare automaticamente sotto l'elemento, senza hover e senza aprire il popup. Al passaggio del mouse la barra lascia spazio alla toolbar completa.
- **Toolbar discreta** in Shadow DOM, visibile al passaggio del mouse o al focus da tastiera e posizionata **sotto il grafico/immagine** (sopra solo se sotto non c'è spazio nella viewport), con:
  - **Copia PNG** negli appunti (utile per Obsidian, Word e altri editor);
  - **Scarica PNG** a **1x / 2x / 4x**;
  - **Scarica SVG** solo quando la visualizzazione è realmente vettoriale (SVG, anche dentro iframe same-origin o Shadow DOM aperto).
- **Una barra per grafico composto**: la scheda completa viene rilevata risalendo il DOM dagli SVG, canvas e immagini. Il PNG include titolo, legenda, didascalia e sfondo. Un SVG singolo resta esportabile come vettoriale tramite «Solo grafico».
- **Analisi dinamica della sorgente**: oltre agli `<svg>` inline (anche con `aria-hidden`, Shadow DOM o iframe same-origin), vengono estratti SVG da `<img src="...svg">`, `data:image/svg+xml`, `<object>`/`<embed>` e endpoint senza estensione che restituiscono SVG: un probe asincrono legge content-type/prime righe e promuove il candidato a vettoriale.
- **Immagini singole**: il download diretto della sorgente resta disponibile per le anteprime apribili, senza la cornice dei comandi della pagina.
- **Selettore dell'area nella toolbar**: quando esistono più livelli (Solo grafico, Card, Contenitore esterno), un pulsante nella toolbar permette di passare dall'uno all'altro con un clic; pulsante di download, nome e anteprima si aggiornano di conseguenza.
- **Si attiva da solo, anche nei tab già aperti**: il service worker reinietta `content.js` nei tab `chatgpt.com`/`chat.openai.com` a installazione, aggiornamento, avvio del browser, ricarica del service worker e completamento del caricamento pagina. Non serve aprire il popup né ricaricare manualmente la scheda dopo un aggiornamento.
- **Funziona anche su altre pagine web**: aprendo il popup su una qualsiasi pagina `http/https` (es. Google Images), il content script viene iniettato al volo tramite `scripting`; rilevamento automatico e selezione manuale sono disponibili anche fuori da ChatGPT. Il content script automatico resta limitato ai domini ChatGPT.
- **Rilevamento automatico robusto**: la toolbar compare anche se il puntatore è già dentro il wrapper quando la scansione termina o si sposta tra i suoi figli (`pointermove` oltre a `pointerenter`); vengono cercate anche anteprime Canvas/artifact fuori dai messaggi, indipendentemente da quanti grafici contiene la risposta (ignorando le immagini caricate dall'utente); qualsiasi iframe visibile dentro una risposta dell'assistente viene considerato contenuto esportabile anche senza titolo o classe parlanti; il popup mostra il numero di grafici rilevati sulla scheda attiva.
- **Preservazione dell'aspetto**: stili calcolati incorporati nell'SVG, colori, font, dimensioni, proporzioni, gradienti, clip-path, marker, tema chiaro/scuro e sfondo effettivo.
- **Risorse SVG autonome**: font `@font-face` e immagini interne vengono incorporati come data URL quando accessibili; script, gestori di eventi e riferimenti pericolosi vengono rimossi.
- **Cattura visibile ad alta precisione senza aprire il popup** solo per i casi non vettoriali (grafici HTML/CSS, iframe, canvas contaminati, area manuale): `chrome.tabs.captureVisibleTab` dal service worker + ritaglio mappato su bitmap/viewport, con gestione di `devicePixelRatio`, zoom reale del browser (testato 125%, 150%), DPR frazionari (1.5, 1.875, 2) e scrollbar. Il permesso host `<all_urls>` serve per `captureVisibleTab` e per il recupero nel service worker delle sorgenti immagini/SVG; il content script automatico continua a girare solo su `chatgpt.com`.
- **Ricampionamento di qualità**: i pixel delle catture vengono copiati 1:1 quando la dimensione coincide, altrimenti ricampionati con **Lanczos-3 separabile** (più nitido del ridimensionamento bilineare del canvas) sia in ingrandimento sia in riduzione, anche nei riquadri dello stitching. Se il PNG richiesto supera i pixel nativi dello schermo (es. DPR 1 con qualità 2x/4x), una nota leggibile lo segnala e suggerisce 1x o l'export SVG/nativo.
- **Cattura a riquadri con stitching** per elementi più grandi della viewport (in altezza, larghezza o entrambe), anche dentro iframe same-origin più piccoli del contenuto: header, composer, sidebar e altri elementi fissi/sticky estranei al grafico vengono nascosti solo durante la cattura e ripristinati subito dopo; le giunzioni tra i riquadri sono sovrapposte senza tagli né righe vuote. Un controllo dinamico con `elementsFromPoint` nasconde anche overlay non fissi (es. barre `position:absolute`) che coprono un riquadro.
- **Selezione manuale** di un elemento o di un'area rettangolare, con evidenziazione visiva e HUD dedicato, per grafici non riconosciuti automaticamente o sotto soglia.
- **Robustezza dinamica**: streaming, navigazione SPA (`pushState`), DOM sostituito, Shadow DOM aperti anche creati in ritardo, iframe same-origin, prevenzione di toolbar duplicate.
- **Errori leggibili** e fallback: nessun file parziale o tagliato; limitazioni segnalate (iframe cross-origin, contenitori che non permettono di rivelare tutto l'elemento, sfondo trasparente non disponibile nelle catture, output oltre i limiti di sicurezza).
- **Permessi API minimi**: `storage`, `activeTab`, `clipboardWrite`, `scripting`; host `<all_urls>` per consentire la cattura schermo senza apertura del popup, con content script automatico solo su `chatgpt.com`.
- **Popup impostazioni** in italiano, adattivo a tema chiaro/scuro, con layout entro i 600 px di altezza di Chrome.

---

## Installazione

**Se i pulsanti non compaiono**: in `chrome://extensions` controlla di avere una sola copia attiva della versione **2.3.2** e che possa accedere a `chatgpt.com`. Se Chrome punta a una vecchia cartella estratta, carica la nuova cartella con `manifest.json` (o `dist/` per lo sviluppo). Ricarica l’estensione e la scheda della conversazione. Nel popup verifica che **Rilevamento automatico** sia acceso. Le barre seguono i grafici visibili; su miniature strette compaiono solo le icone. Il codice SVG come testo non è un’anteprima renderizzata.

### 1. Dal pacchetto ZIP (consigliato)

Il pacchetto pronto è:

```
release/chatgpt-graph-exporter-2.3.2.zip
```

1. Estrai lo ZIP in una cartella permanente (Chrome non installa direttamente uno ZIP non firmato: va estratto).
2. Apri `chrome://extensions` (su Edge `edge://extensions`, su Brave `brave://extensions`).
3. Attiva **Modalità sviluppatore**.
4. Clicca **Carica estensione non pacchettizzata** e seleziona la cartella appena estratta (deve contenere `manifest.json`).
5. Apri o ricarica `https://chatgpt.com/`.

In alternativa, la cartella [`dist/`](dist/) nel repository è già pronta per essere caricata con lo stesso procedimento.

> **Nessuna apertura del popup necessaria per esportare.** Chrome richiede il permesso host `<all_urls>` (oppure `activeTab`) per `captureVisibleTab`: con `<all_urls>` dichiarato nel manifest le catture schermo funzionano al primo avvio e dopo ogni ricarica, senza dover cliccare l'icona dell'estensione. Il content script automatico e il rilevamento restano attivi solo su `https://chatgpt.com/*`; l'iniezione su altre pagine avviene solo su richiesta dal popup. Le immagini `<img>` vengono esportate direttamente dal file sorgente anche senza screenshot.

### 2. Da sorgente

Requisiti: Node.js 20+ (sviluppato con Node 24.21) e npm.

```bash
npm install
npm run build
```

Carica la cartella `dist/` da `chrome://extensions` con **Carica estensione non pacchettizzata**.

Per lo sviluppo con ricompilazione automatica:

```bash
npm run dev
```

### Compatibilità

- Chrome / Chromium / Edge / Brave basati su Chromium con Manifest V3 e `minimum_chrome_version: 116`.
- La suite E2E è stata eseguita su **Chromium 161 (Chrome for Testing)** in ambiente Linux. Il manifest e le API usate sono standard Chromium; **Edge, Brave e Windows non sono stati testati separatamente** in questo ambiente.
- Firefox e Safari non sono supportati (mancano `captureVisibleTab` con queste modalità e API clipboard compatibili).

---

## Uso

### Grafico composto

![Scheda con due SVG e un’unica barra di esportazione](docs/screenshots/wrapper-chatgpt.png)

[Esempio di PNG esportato dalla pagina simulata](docs/screenshots/wrapper-esportato.png). La barra dell’estensione è sotto la scheda e non finisce nel file. I pulsanti disegnati da ChatGPT dentro la scheda fanno parte del contenuto. Con **Solo grafico** puoi limitarti al pannello interno quando viene riconosciuto.

### Toolbar al passaggio del mouse

Appena la pagina viene analizzata, sotto ogni grafico/immagine riconosciuta compare una **barra azioni persistente** (Copia PNG / Scarica PNG / Scarica SVG) senza bisogno di hover o popup; cliccandone un pulsante parte subito l'export. Passando il mouse su un grafico compare inoltre la toolbar completa **sotto l'elemento** (sopra solo se sotto non c'è spazio nella viewport):

| Pulsante | Azione |
| --- | --- |
| **Copia PNG** | Copia un'immagine PNG negli appunti tramite Clipboard API (`image/png`). |
| **Scarica PNG** | Scarica `<nome>.png` nella cartella Download del browser, alla qualità configurata (1x/2x/4x). |
| **Scarica SVG** | Visibile solo per SVG vettoriali. Scarica un file SVG autonomo con stili calcolati inline. |

Il **formato predefinito** scelto nel popup decide quale download è evidenziato e messo per primo (dopo Copia PNG): PNG sempre, SVG solo se vettoriale.

I file scaricati hanno nome `chatgpt-graph-<etichetta>-AAAAMMGG-HHmmss.<png|svg>` (timestamp locale).

### Tastiera

1. Porta il focus su un grafico con `Tab` (i candidati automatici ricevono `tabindex="0"`; l'attributo viene rimosso quando il grafico non è più candidato).
2. La toolbar appare e un riquadro indica il bersaglio.
3. `Tab` porta al primo pulsante; `Enter`/`Spazio` portano al pulsante predefinito.
4. Nella toolbar: `←`/`→`/`↑`/`↓`, `Home`, `End` spostano il focus; `Enter` esegue; `Esc` chiude e riporta il focus al grafico.

### Selezione manuale

Dal popup clicca **Seleziona elemento o area**:

- **Modalità Elemento**: passa il mouse sulla pagina, il riquadro blu evidenzia l'elemento sotto il puntatore; clicca per selezionarlo. Se il puntatore è dentro un SVG viene selezionato l'intero SVG. Se scegli un contenitore, il PNG include tutto il rettangolo evidenziato, anche quando contiene un unico SVG. Il clic non attiva link o gestori della pagina.
- **Modalità Area**: clicca **Area** nell'HUD e trascina un rettangolo; l'esportazione sarà sempre una cattura PNG dell'area.
- `Esc`, **Annulla**, un clic fuori dalla toolbar o lo scorrimento con un'area selezionata annullano la selezione. Lo scorrimento con un elemento selezionato è consentito: la toolbar segue l'elemento.

La selezione manuale ignora le soglie automatiche: è il modo previsto per SVG piccoli, grafici con classi non riconosciute, canvas/iframe/immagini non rilevati.

### Impostazioni del popup

| Impostazione | Valori | Comportamento |
| --- | --- | --- |
| **Qualità PNG** | `1x`, `2x` (predefinito), `4x` | Dimensione output = pixel CSS dell'elemento × fattore, arrotondata. |
| **Formato predefinito** | `PNG` (predefinito), `SVG` | Evidenzia e ordina il download predefinito; SVG resta disponibile solo per i vettoriali. |
| **Sfondo trasparente** | spento (predefinito) / acceso | Quando supportato (SVG, canvas nativi, export diretto delle immagini): nessuno sfondo aggiunto. Per le catture schermo è ignorato con nota informativa. |
| **Rilevamento automatico** | acceso (predefinito) / spento | Se spento, rimuove candidati, toolbar, `tabindex` aggiunti e osserva solo la navigazione; la selezione manuale resta disponibile. |

Le impostazioni sono salvate in `chrome.storage.local` (nessuna sincronizzazione cloud) e applicate subito alle schede aperte. Sotto il pulsante di selezione manuale il popup mostra lo stato della scheda attiva: numero di grafici rilevati automaticamente, «nessun grafico rilevato automaticamente» oppure «Rilevamento automatico disattivato». In questo modo è immediato capire se il problema è il riconoscimento o l'hover.

---

## Rilevamento

Il content script cerca prima le risposte (`[data-message-author-role="assistant"]` o `[data-turn="assistant"]`), poi le anteprime esterne. Nelle risposte sono ammesse anche miniature SVG e immagini da 80×80 px o strisce da 180×48 px. Le regole generiche sono riportate sotto.

| Tipo | Come viene riconosciuto | Note / esclusioni |
| --- | --- | --- |
| **SVG** | `<svg>` radice visibile con dimensione ≥ 160×80 e area ≥ 12.800 px², oppure striscia ≥ 280×60 e area ≥ 16.800 px². Sono vettoriali anche `<img src="...svg">`, `data:image/svg+xml`, `<object>`/`<embed>` SVG e immagini il cui endpoint viene riconosciuto SVG dal probe dinamico. | Esclusi SVG annidati, nascosti (`display/visibility/opacity`), dentro `code` o con nomi/contesto decorativi (`icon`, `logo`, `avatar`, `emoji`, `spinner`, …). Sono ammessi SVG dentro `<button>`/`<a>` (anteprime cliccabili) e con `aria-hidden` se visibili e sopra soglia. Mermaid riconosciuto tramite contenitore `.mermaid`/`[data-processed]`, id/classe `mermaid`, `aria-roledescription` o nomi specifici. |
| **Canvas** | `<canvas>` visibile ≥ 160×80 (stesse soglie SVG) con backing store non nullo. | Esclusi canvas piccoli/decorativi o in controlli. Export nativo dal buffer, fallback a cattura solo se contaminato. |
| **Grafico HTML/CSS e wrapper** | Contenitore con indizi in `class`, `id`, `data-testid`, `data-chart`, `data-chart-type`, `data-visualization`, `aria-roledescription`, `aria-label` o `role` (token come `chart`, `recharts`, `plotly`, `highcharts`, `vega`, `observablehq`, `echarts`, `apexcharts`, `diagram`, `mermaid`, `heatmap`, `treemap`, `sankey`, `grafico`, `diagramma`, `visualizzazione`, …), almeno un figlio e dimensione ≥ 160×80. | Nessun wrapper HTML assorbe più la visualizzazione interna: il candidato predefinito è sempre l'elemento grafico reale (SVG, canvas, immagine o grafico HTML/CSS), così non si cattura la card con screenshot. I wrapper con indizi strutturali restano selezionabili come «Card» (più vicino) e «Contenitore esterno» (annidati con prosa esterna) nel selettore area. Un contenitore vuoto o un semplice testo con classe `chart` non viene rilevato. |
| **Immagini** | `<img>` visibile ≥ 120×80 e area ≥ 9.600 px², oppure ≥ 240×60 e area ≥ 14.400 px². | Esclusi avatar, icone e loghi dell’interfaccia. Un’immagine visibile può avere `role="presentation"` o `role="none"` anche senza `alt`. Le immagini dentro `<button>`/`<a>` (es. anteprime generate da ChatGPT che aprono il lightbox) **sono valide**: il candidato è solo l'elemento `<img>`, non la card o gli overlay. Se la sorgente è SVG il candidato diventa `svg` (anche via probe dinamico); altrimenti export diretto del file raster originale. Nessun fallback screenshot. |
| **Iframe** | Accessibile same-origin: scansione ricorsiva del documento interno (max 2 livelli) e del suo Shadow DOM; il candidato è la visualizzazione interna. Dimensione ≥ 200×120. **Dentro una risposta dell'assistente** qualsiasi iframe visibile è candidato (anche con titolo generico come «Contenuto incorporato»); fuori dai messaggi dell'assistente servono indizi in titolo, `aria-label`, `name`, classe/id, `src` o `data-chart`/`data-cge-chart` (`chart`, `grafico`, `diagramma`, `visualization`, `artifact`, `preview`, `anteprima`, `widget`, …). | Iframe cross-origin: cattura dell'area visibile, nessun SVG, nota **Solo area visibile** nella toolbar. |
| **Shadow DOM** | Traversal ricorsivo degli open shadow root (`element.shadowRoot`) con observer dedicati; controllo ogni ~1,8 s per cogliere `attachShadow` tardivi. | Gli shadow root chiusi non sono accessibili per definizione. |

**Wrapper e selettore area**: la scheda del grafico è la selezione iniziale. Il pulsante nella toolbar mostra l’area successiva. «Solo grafico» esporta il pannello interno completo oppure, quando c’è una sola sorgente, il singolo grafico nativo. Le schede HTML non sono SVG: per queste è disponibile il PNG. Le figure indipendenti in una griglia mantengono barre separate.

**Dinamica**: `MutationObserver` con debounce 160 ms e max-wait 700 ms (streaming continuo), riconciliazione `Element → record`, heartbeat per URL e shadow root tardivi, eventi `popstate`/`hashchange`. Un solo host overlay e una sola toolbar vengono creati e riutilizzati; listener, `tabindex` e attributi aggiunti vengono rimossi quando il candidato sparisce.

**Ambito di scansione e fallback**: immagini, SVG, canvas, iframe, object ed embed nei portal vengono esaminati anche se esistono già grafici nei messaggi. Sono esclusi i turni `user`. In assenza di messaggi riconoscibili su ChatGPT viene esaminato il documento se c’è un composer o se il percorso è una conversazione (`/c/…`, `/share/…`).

**Hover**: ogni candidato ascolta sia `pointerenter` sia `pointermove`; la toolbar viene mostrata una sola volta e non viene ricreata a ogni movimento. In questo modo funziona anche con wrapper grandi, contenuti inseriti in streaming sotto il puntatore o dopo una nuova scansione.

---

## Strategia di esportazione

| Tipo | PNG | SVG | Trasparenza |
| --- | --- | --- | --- |
| **SVG** | Serializzazione del DOM (stili calcolati) o preparazione del markup SVG remoto → rasterizzazione su canvas; **nessun fallback screenshot**: in caso di errore viene mostrato un messaggio leggibile. | Serializzazione/preparazione vettoriale autonoma e sanitizzata. | Supportata: con sfondo trasparente nessun rect viene iniettato; altrimenti viene aggiunto un rect con lo sfondo effettivo. |
| **Canvas** | Export nativo dal backing store ridisegnato a `CSS × scala`; se il canvas è contaminato (cross-origin) o la lettura fallisce → cattura visibile. | Non disponibile. | Supportata nell'export nativo (alpha preservato); non nella cattura. |
| **Grafico HTML/CSS** | Cattura visibile + ritaglio dell'elemento (o del wrapper scelto come Card); se supera la viewport, cattura a riquadri con stitching. | Non disponibile (non è vettoriale). | Non supportata per la cattura (lo screenshot è opaco); nota informativa. |
| **Iframe** | Cattura visibile del riquadro (o SVG/Canvas interno se same-origin e rilevato); se l'iframe (o il contenuto interno same-origin) supera la viewport, cattura a riquadri. | Solo se il candidato è l'SVG interno di un iframe same-origin. | Come sopra. |
| **Immagine** | Se SVG (estensione, data URL, `<object>` o probe dinamico) → percorso vettoriale. Altrimenti export diretto dal file raster sorgente ridisegnato a `CSS × scala` (rispetta `object-fit`); card, bordi e overlay esterni esclusi. **Nessun fallback screenshot**: se la sorgente non è recuperabile viene mostrato un errore. | Se la sorgente è SVG viene esportato il SVG sanitizzato; per raster non disponibile. | Supportata nell'export diretto (alpha preservato con sfondo trasparente); non nella cattura. |
| **Area manuale** | Cattura visibile + ritaglio. | Non disponibile. | Non supportata; nota informativa. |

### SVG serializzato

- Clonazione dell'SVG e inline degli **stili calcolati** (fill, stroke, marker, clip-path, mask, filtri, tipografia, transform, geometria delle forme, …). Per il contenuto HTML dentro `<foreignObject>` viene copiato un sottoinsieme ampio di proprietà CSS.
- Riferimenti interni `url(#id)` normalizzati (anche se `getComputedStyle` li serializza come URL assoluti del documento); `xmlns` e `xmlns:xlink` presenti; `width`/`height` espliciti e `viewBox` preservato (o `0 0 larghezza altezza` se assente).
- **Font**: le regole `@font-face` utilizzate vengono cercate nei fogli di stile accessibili (documento, shadow root, `<style>` dell'SVG) e incorporate come data URL se il file è recuperabile (limiti: 2 MB per regola, 5 MB totali, max 10 regole). In caso contrario restano la famiglia e le metriche calcolate.
- **Immagini** `<image>`: sostituite con data URL se recuperabili (limiti: 6 MB ciascuna, 12 MB totali). Se una risorsa non è incorporabile, il PNG viene rasterizzato best-effort senza screenshot e l'SVG scaricato mantiene l'URL assoluto con una nota.
- **Sanitizzazione**: rimozione di `<script>`, `iframe`/`object`/`embed` dentro `foreignObject`, attributi `on*`, URL `javascript:` e `@import` nei fogli di stile interni.
- **Sfondo effettivo**: composizione dei `background-color` degli antenati (attraversando shadow host e iframe same-origin), con fallback bianco o scuro in base a `color-scheme`/`prefers-color-scheme`. Gradient e immagini di sfondo della pagina non vengono replicati nell'SVG: viene usato il colore di sfondo composito.

### Cattura visibile

1. L'elemento viene portato al centro della viewport con `scrollIntoView` istantaneo e se ne verifica la visibilità completa, anche attraverso iframe same-origin.
2. L'overlay (toolbar, HUD, evidenziazioni, toast) viene nascosto con `display:none` per due frame, poi viene richiesto lo screenshot al service worker.
3. Il rettangolo CSS viene mappato nei pixel reali dello screenshot usando il rapporto **bitmap / viewport** (non solo `devicePixelRatio`): questo copre DPR frazionari, zoom del browser e arrotondamenti. La viewport di mappatura viene scelta confrontando la larghezza della bitmap con `innerWidth × DPR` e `clientWidth × DPR`, per gestire anche scrollbar classiche che riducono lo spazio di layout.
4. Il ritaglio viene portato alla dimensione `round(larghezza CSS × scala) × round(altezza CSS × scala)` con ricampionamento **Lanczos-3 separabile** (`resample.ts`); se sorgente e destinazione coincidono i pixel vengono copiati 1:1 senza interpolazione. Il risultato viene codificato in PNG. Se la destinazione supera i pixel nativi dello screenshot, l'estensione mostra una nota informativa sull'ingrandimento.

### Cattura a riquadri (elementi più grandi della viewport)

Quando l'elemento supera la viewport del documento top o quella dell'iframe same-origin che lo contiene, l'esportazione non si interrompe: viene composto un PNG completo a partire da più screenshot.

1. Si individua la catena degli elementi scrollabili che possono muovere il bersaglio: contenitori interni, finestra del documento, finestra dell'iframe e contenitori dei frame genitori. La stessa logica viene usata per allineare ogni riquadro all'interno del frame quando l'elemento è in un iframe same-origin più piccolo del contenuto.
2. Header, composer, sidebar o pulsanti flottanti con `position: fixed`/`sticky` estranei all'elemento bersaglio (e ai suoi antenati/discendenti) vengono resi temporaneamente trasparenti (`opacity: 0 !important`, `pointer-events: none !important`) e ripristinati nel `finally`. L'overlay dell'estensione resta nascosto con `display:none`. Prima di ogni screenshot, una griglia di sondaggi `document.elementsFromPoint` sul riquadro rileva anche eventuali **overlay dinamici** non fissi (es. barre `position:absolute` o elementi di terze parti) e li nasconde allo stesso modo, aggiungendoli alla lista da ripristinare. **Effetto collaterale visibile:** durante la cattura, per una frazione di secondo, l'header o il composer della pagina possono apparire scomparsi.
3. L'elemento viene suddiviso in una griglia di riquadri di dimensione pari alla viewport (o alla viewport dell'iframe), con sovrapposizione di 4 px CSS. Il primo pixel CSS di ogni riquadro successivo al primo viene scartato e lasciato a quello precedente, evitando artefatti di antialiasing sulle giunzioni; per gli elementi in iframe si lascia anche un margine interno di 4 px dal bordo del frame.
4. Ogni riquadro viene catturato, mappato su bitmap/viewport e disegnato nella posizione esatta del canvas di output. Se `captureVisibleTab` segnala il limite di frequenza, la richiesta viene ritentata dopo un'attesa.
5. Se un riquadro non può essere rivelato (ad esempio un contenitore non scrollabile che taglia l'elemento, un frame troppo piccolo o un limite di sicurezza dell'output), viene mostrato un errore leggibile e **nessun file parziale** viene creato.

Esempi verificati: elemento 560×1300 in contenitore scrollabile con header, composer fissi e overlay assoluto → PNG 1120×2600 a 2x; elemento 1200×900 in viewport 900×700 → PNG 2400×1800 (griglia 2×2); grafico 400×900 dentro iframe same-origin 480×300 → PNG 800×1800 con scroll interno al frame; iframe cross-origin 500×1100 → PNG 1000×2200; wrapper HTML 760×~430 con SVG interno, titolo, etichette e footer → PNG completo del wrapper e SVG vettoriale interno separato.

### Qualità delle catture

- **1:1 senza perdite** quando il PNG richiesto corrisponde ai pixel dello screenshot (es. DPR 1 con qualità 1x, oppure DPR 2 con qualità 2x): nessuna interpolazione, testo e linee restano nitidi come sullo schermo.
- **Lanczos-3 separabile** in tutti gli altri casi, con pesi normalizzati e supporto allargato in riduzione per evitare aliasing. È più nitido del ridimensionamento bilineare predefinito del canvas, impiegato fino alla 1.3.0.
- **Limite fisico**: uno screenshot non contiene più dettaglio della risoluzione fisica dello schermo. A DPR 1, un PNG 2x o 4x è un ingrandimento ad alta qualità, non vera risoluzione aggiuntiva. La nota mostrata dopo l'esportazione e il suggerimento nel popup lo ricordano; per la massima nitidezza delle catture usare **1x**, mentre SVG, canvas nativi e conversione SVG→PNG sfruttano la scala piena.
- Il ricampionatore è coperto da test unitari dedicati (immagine uniforme, bordi netti, copia 1:1, riduzione anti-alias).

---

## Limiti reali e trasparenza

- **Permesso host `<all_urls>`**: Chrome richiede `<all_urls>` oppure `activeTab` per `captureVisibleTab`. L'estensione dichiara `<all_urls>` in `host_permissions` proprio per far funzionare le catture (e il recupero delle immagini CDN) senza aprire il popup a ogni scheda/ricarica. Il content script automatico continua a essere iniettato **solo su `chatgpt.com`**; Chrome mostra l'avviso di accesso ai siti al momento dell'installazione. Se la cattura non è comunque autorizzata viene mostrato un errore leggibile e nessun file viene creato.
- **Nessun SVG nativo per Canvas, immagini raster, HTML o iframe**: il pulsante Scarica SVG è nascosto. Per un `<img>` la cui sorgente è SVG il pulsante è disponibile e l'export è vettoriale. Non viene mai proposto un finto SVG.
- **Screenshot solo per elementi non vettoriali**: SVG (inline, da file/data URL, `<object>`, endpoint SVG) e immagini (vettoriali o raster) non usano mai `captureVisibleTab`; lo screenshot resta per grafici HTML/CSS, iframe, canvas contaminati e area manuale. Se si seleziona esplicitamente «Card»/«Contenitore esterno» di un SVG, quella scelta viene catturata come HTML (screenshot) per includere titolo/footer della card.
- **Catture e risoluzione**: lo screenshot ha la risoluzione fisica dello schermo per l'area visibile. Se il fattore richiesto supera i pixel dello screenshot, il PNG viene ingrandito con Lanczos-3 (non vengono inventati dettagli) e una nota lo segnala. Per catture native usare 1x su schermi DPR 1 o 2x su schermi DPR 2. Canvas e SVG vengono ridisegnati alla risoluzione richiesta dal loro contenuto vettoriale/backing store.
- **Canvas nativo e decorazioni CSS**: l'export nativo usa il buffer del canvas; `border-radius`, `box-shadow`, filtri CSS o overlay HTML sopra il canvas non vengono inclusi (il fallback di cattura li includerebbe solo se il canvas fosse illeggibile). Un canvas con backing store inferiore a `CSS × scala` viene sovracampionato.
- **Immagini raster**: esportate direttamente dal file sorgente (qualità nativa, nessuno screenshot); eventuali filtri CSS, bordi arrotondati, ombre o overlay della pagina non vengono inclusi. Se il recupero diretto fallisce viene mostrato un errore (nessun fallback screenshot).
- **Fuori viewport ed elementi più grandi della viewport**: un elemento normale viene scrollato automaticamente; un elemento più grande della viewport viene catturato a riquadri con stitching (vedi sopra), compresi iframe cross-origin alti e contenuti interni di iframe same-origin più piccoli del grafico. Restano possibili errori leggibili, senza file parziali, se l'elemento non è rivelabile per intero (contenitore non scrollabile che lo taglia, frame troppo piccolo, elemento fisso non scorrevole) o se l'output supera i limiti di sicurezza del canvas (16.384 px per lato, 40 milioni di pixel). Le selezioni manuali ad area vengono annullate se la pagina scorre o cambia dimensione.
- **Iframe cross-origin**: il contenuto interno è opaco. Sono rilevati solo con indizi da grafico e sono esportabili solo tramite cattura dell'area visibile, con nota **Solo area visibile**. Il contenuto ritagliato dal iframe stesso non è recuperabile. Iframe same-origin sono attraversati ricorsivamente (max 2 livelli). Trasformazioni CSS degli iframe non sono gestite nella mappatura delle coordinate.
- **Font**: l'incorporamento dipende dall'accessibilità e dalle regole CORS delle risorse; font di sistema o non recuperabili restano come stack `font-family` calcolato. `@font-face` con molti subset/unicode-range può superare i limiti e non essere incorporato.
- **SVG complessi**: `<foreignObject>` con layout HTML complesso è supportato in modo best-effort; se la rasterizzazione fallisce viene mostrato un errore (nessuno screenshot di riserva). La CSP della pagina può bloccare blob/immagini: in tal caso il PNG può non includere quelle risorse. L'SVG esportato include molti stili inline (file più grandi ma autoconsistenti).
- **Sfondi**: per l'SVG viene replicato solo il colore di sfondo composito, non gradienti o immagini di sfondo della pagina. Le catture includono tutto ciò che è visibile.
- **Clipping da contenitori `overflow:hidden`**: la cattura a riquadri copre viewport, scrollable, frame e scrollbar; un elemento tagliato da un antenato con `overflow:hidden` non scrollabile non può essere rivelato oltre il ritaglio e produce un errore leggibile. Non è stato testato un caso di questo tipo.
- **Header/composer/overlay nascosti durante lo stitching**: per non catturarli vengono resi trasparenti solo durante l'esportazione e ripristinati sempre; l'utente può notare un breve sfarfallio della pagina. Elementi fissi/sticky che sono antenati o discendenti del bersaglio non vengono nascosti; un overlay con `pointer-events:none` non viene rilevato da `elementsFromPoint` e può comparire nella cattura.
- **Rilevamento euristico**: soglie e parole chiave possono mancare visualizzazioni con classi inedite o molto piccole, o rilevare contenitori con nomi simili a grafici. La selezione manuale è il fallback previsto. Il DOM di ChatGPT può cambiare: i test E2E usano fixture fedeli ma non garantiscono ogni futura versione dell'interfaccia.
- **ChatGPT reale**: non è stata disponibile una sessione autorizzata in questo ambiente. Il test live opzionale è incluso ma **saltato** (vedi [Test live](#test-live-chatgpt)). Su `chatgpt.com` senza sessione, in headless, è stata osservata una pagina di verifica ("Ci siamo quasi…"): il content script si è inizializzato (overlay presente, nessun errore JS) ma nessun grafico era verificabile. Nessun tentativo di aggirare la verifica o l'autenticazione.
- **Piattaforme**: testato solo Chromium 161 su Linux. Edge, Brave e Windows usano le stesse API Chromium MV3 ma non sono stati eseguiti qui.
- **Altre pagine web**: su siti diversi da ChatGPT il content script viene iniettato solo dopo l'apertura del popup sulla scheda, quindi non è persistente tra una navigazione e l'altra; l'iniezione può essere bloccata dal browser su pagine riservate (es. `chrome://`, Chrome Web Store).

---

## Privacy e permessi

| Permesso / host | Perché è necessario |
| --- | --- |
| `storage` | Salvare le quattro impostazioni in `chrome.storage.local`. |
| `activeTab` | Permesso storico per la scheda attiva; con `<all_urls>` la cattura schermo funziona anche senza aprire il popup. |
| `clipboardWrite` | Scrivere PNG `image/png` negli appunti tramite Clipboard API. |
| `scripting` | Iniettare `content.js` su richiesta del popup in una pagina `http/https` diversa da ChatGPT. |
| `host_permissions: <all_urls>` | Consentire `chrome.tabs.captureVisibleTab` senza popup e il recupero nel service worker delle immagini selezionate anche su CDN cross-origin. Il content script automatico e il rilevamento restano limitati a `https://chatgpt.com/*`. |

- **Nessuna telemetria**, nessun analytics, nessun invio di dati a server dell'estensione.
- **Nessuna sincronizzazione cloud** delle impostazioni (`storage.local`, non `storage.sync`).
- **Nessun codice remoto**: tutti gli script sono inclusi nel pacchetto; la CSP MV3 non consente script inline o remoti.
- **Iniezione automatica solo su ChatGPT**: il content script è dichiarato per `https://chatgpt.com/*` e `https://chat.openai.com/*`; il service worker lo reinietta nei tab ChatGPT già aperti dopo installazione/aggiornamento/avvio. Fuori da ChatGPT viene eseguito solo dopo l'apertura del popup sulla scheda attiva.
- **Richieste di rete**: `fetch` locali alla pagina per incorporare font/immagini SVG e per analizzare/esportare la sorgente dell'`<img>` selezionata; se la pagina blocca il fetch cross-origin, il service worker recupera solo l'URL dell'immagine/SVG senza credenziali cross-origin. Il probe legge content-type e un frammento iniziale per capire se l'endpoint è SVG. Non vengono caricati script o CSS esterni.
- `web_accessible_resources`, `externally_connectable`, permessi opzionali e `optional_host_permissions` non sono presenti nel manifest di produzione.

---

## Architettura

```
src/
├── manifest.json              Manifest MV3 di produzione
├── background.ts              Service worker: captureVisibleTab, fetch immagini CDN, default storage
├── shared/
│   ├── types.ts               Tipi comuni (Settings, CandidateKind, Box, Rgba)
│   ├── settings.ts            Normalizzazione, load/save su storage.local
│   ├── messages.ts            Messaggi runtime tipizzati
│   ├── geometry.ts            Ritaglio screenshot, scala output, validazione, scrollbar
│   ├── color.ts               Parsing/composizione colori
│   └── heuristics.ts          Soglie, token decorativi/grafici, Mermaid, iframe, filename
├── content/
│   ├── index.ts               Controller: observer, reconcile, hover/focus, SPA, azioni
│   ├── dom.ts                 Traversal profondo, shadow root, rect composti, colori CSS
│   ├── detection.ts           Rilevamento SVG/Canvas/HTML/Immagini/Iframe/Mermaid, raggruppamento DOM e selezione del wrapper
│   ├── resample.ts            Ricampionamento Lanczos-3 delle catture (1:1 senza perdite)
│   ├── svg-export.ts          Serializzazione SVG autonoma e rasterizzazione PNG
│   ├── capture-core.ts        Messaggi captureVisibleTab, pausa animazioni, note ingrandimento
│   ├── resource-fetch.ts      Fetch pagina/service worker, data URL, probe SVG dinamico
│   ├── image-export.ts        Export diretto <img> raster dal file sorgente (object-fit)
│   ├── capture.ts             Cattura visibile, verifica viewport, ritaglio, PNG
│   ├── stitched-capture.ts    Cattura a riquadri oltre la viewport (stitching, overlay fissi/dinamici)
│   ├── canvas-export.ts       Export nativo canvas
│   ├── exporter.ts            Orchestrazione, fallback, clipboard, download, nomi file
│   ├── overlay.ts             Host Shadow DOM, toolbar, barre azioni persistenti sotto i grafici, toast, HUD
│   ├── styles.ts              CSS isolato dell'overlay
│   ├── manual.ts              Selezione manuale elemento/area e classificazione pick
│   ├── errors.ts              ExportError e messaggi leggibili
│   └── types.ts               RawCandidate / CandidateRecord
├── popup/
│   ├── popup.html, popup.css, popup.ts
├── icons/                     PNG 16/32/48/128 generati da src/assets/icon.svg
└── assets/icon.svg
```

**Build**: `scripts/build.mjs` usa l'API di Vite per tre build separate — popup (`popup.html` + asset con hash), service worker ES module (`background.js`), content script IIFE (`content.js`) — poi copia `manifest.json` e le icone in `dist/`. Il CSS dell'overlay è una stringa iniettata in uno Shadow DOM aperto; il CSS del popup è un asset locale.

**Flusso di un export**: rilevamento automatico → barra azioni persistente sotto ogni grafico; click su un pulsante (barra persistente o toolbar) → `overlay.setBusy` → `exporter.executeExport`. Per SVG/immagini con sorgente SVG (inline, `<img>`, `<object>`, endpoint): serializzazione/preparazione vettoriale e rasterizzazione PNG o download SVG, **senza screenshot**. Per `<img>` raster: `image-export.ts` recupera il file sorgente (pagina o service worker) e lo ridisegna a `CSS × scala`. Per canvas: export nativo. Solo per HTML/CSS, iframe, canvas contaminati o area manuale: `captureVisibleElementToPng`. Se l'elemento sta nella viewport: scroll/verifica → `overlay.setHiddenForCapture(true)` (`display:none`) → due `requestAnimationFrame` → messaggio `CGE_CAPTURE_VISIBLE` → service worker `chrome.tabs.captureVisibleTab` → ritaglio con mapping bitmap/viewport → PNG. Se l'elemento supera la viewport o il frame: `stitched-capture.ts` nasconde overlay e elementi fissi/sticky estranei, allinea e cattura i riquadri, li compone sul canvas e ripristina tutto nel `finally`. → toast.

### Milestone

| Milestone | Contenuto | Commit Git |
| --- | --- | --- |
| **M0** | Analisi, architettura, repository, strumenti | `M0: analisi, architettura e setup del repository` |
| **M1** | Rilevamento euristico, DOM profondo, Shadow DOM, iframe | `M1: rilevamento visualizzazioni e heuristics` |
| **M2** | Export SVG/PNG, canvas, cattura, service worker, fallback | `M2: esportazione SVG, PNG, canvas e cattura visibile` |
| **M3** | Overlay Shadow DOM, toolbar, popup, selezione manuale, controller | `M3: toolbar, popup impostazioni e selezione manuale` |
| **M4** | Test unitari, E2E Playwright, fixture, verifica file/appunti | `M4: test unitari ed E2E con fixture e verifica export` |
| **M5** | Icone, build, ZIP, README, risultati e limitazioni | `M5: packaging, README e risultati finali` |
| **M6** | Cattura a riquadri per elementi oltre la viewport, iframe alti e overlay fissi (v1.1.0) | `M6: cattura a riquadri oltre la viewport (v1.1.0)` |
| **M7** | Preferenza wrapper completo, selezione manuale fedele, overlay dinamici (v1.2.0) | `M7: wrapper completo e overlay dinamici (v1.2.0)` |
| **M8** | Hover con `pointermove`, fallback fuori dai messaggi assistant, indizi iframe artifact/preview (v1.3.0) | `M8: rilevamento automatico più robusto (v1.3.0)` |
| **M9** | Ricampionamento Lanczos-3, nota ingrandimento, iframe generici in assistant, contatore nel popup (v1.4.0) | `M9: qualità catture e rilevamento (v1.4.0)` |
| **M10** | Audit completo e correzioni: smooth scroll, wrapper annidati, tabindex SVG, race busy, iframe manuale, popup serializzato, observer (v1.5.0) | `M10: audit e correzioni (v1.5.0)` |
| **M11** | Roadmap audit applicata: selettore area, iniezione su ogni pagina web, clipping antenati, pausa animazioni, hardening SVG, opacity, stato live (v2.0.0) | `M11: applicazione completa audit (v2.0.0)` |
| **M12** | Solo `<img>` per le immagini generate, export diretto immagini, toolbar sotto il grafico, catture senza popup con host `<all_urls>` (v2.1.0) | `M12: export diretto immagini e toolbar sotto (v2.1.0)` |
| **M13** | Estrazione vettoriale dal DOM senza screenshot: SVG ovunque, wrapper solo come alternativa, SVG da `<img>`/`<object>`/endpoint con probe dinamico (v2.2.0) | `M13: estrazione vettoriale dal DOM (v2.2.0)` |
| **M14** | Barre azioni persistenti sotto ogni grafico senza hover/popup, auto-iniezione nei tab ChatGPT aperti, scansione immagini in portal/lightbox, immagini `aria-hidden`/`role=presentation` con alt (v2.3.0) | `M14: attivazione automatica e pulsanti sempre visibili (v2.3.0)` |

---

## Audit, correzioni 1.5.0, roadmap 2.0.0 e fix 2.1.0

L'audit completo (bug trovati/risolti, problemi aperti, priorità e roadmap) è in [`docs/AUDIT.md`](docs/AUDIT.md). La 1.5.0 aveva corretto 8 bug. La **2.0.0** applica anche le modifiche della roadmap:

- selettore dell'area nella toolbar (Solo grafico / Card / Contenitore esterno);
- iniezione su richiesta del content script su qualsiasi pagina `http/https` tramite `activeTab` + `scripting`;
- clipping degli antenati con `overflow` nascosto/scrollabile nella verifica di visibilità;
- pausa temporanea di animazioni/transizioni e caret durante le catture (constructable stylesheet);
- sanitizzazione SVG rafforzata (URL esterni nei CSS, form/meta/input, animazioni SMIL su href, `<use>` esterni) e fallback a cattura per risorse non incorporabili;
- opacity cumulativa degli antenati, protezione da collisioni sull'id dell'overlay, stato live del popup, risposta d'errore se la selezione manuale parte durante un export, heartbeat ombreggiato.

Modifiche della **2.3.2**:

- un’unica barra per il wrapper di un grafico composto, anche se le colonne sono SVG distinti;
- copia e download PNG della scheda completa, selezione manuale fedele al riquadro evidenziato;
- opzione «Solo grafico» per il pannello interno o, se unico, il vettoriale originale.

Modifiche della **2.3.1**:

- rilevamento dei turni `data-turn`, dei portal anche con più grafici e delle conversazioni condivise senza composer;
- nuova scansione al caricamento delle immagini, dopo animazioni e ridimensionamenti e nei frame accessibili; ripristino dell’overlay rimosso dalla pagina;
- pulsanti compatti per miniature affiancate, supporto per immagini senza `alt` e link inline, conservazione dell’azione SVG dopo la riattivazione;
- richieste per immagini e identificazione SVG con credenziali solo verso la stessa origine.

Modifiche della **2.3.0**:

- barra azioni persistente sotto ogni grafico/immagine rilevata (Copia PNG, Scarica PNG, Scarica SVG) visibile senza hover e senza aprire il popup; la toolbar completa resta su hover/focus;
- auto-iniezione del content script nei tab ChatGPT già aperti (installazione, aggiornamento, avvio, service worker, tab completa) e match anche `chat.openai.com`;
- scansione delle immagini in portal/lightbox fuori dai messaggi assistant (esclusi gli upload dentro il messaggio user);
- immagini contenuto con `aria-hidden` o `role=presentation` accettate se grandi e non decorative; il filtro su `alt` mancante resta per le icone.

Modifiche della **2.2.0**:

- il candidato predefinito è sempre l'elemento grafico reale: nessun wrapper HTML assorbe più SVG/immagini/canvas/HTML; i wrapper restano «Card»/«Contenitore esterno» nel selettore area;
- SVG inline rilevati anche dentro `<button>`/`<a>` e con `aria-hidden` se visibili sopra soglia; selezione manuale che risolve il contenitore nell'SVG interno;
- estrazione SVG da `<img src="...svg">`, `data:image/svg+xml`, `<object>`/`<embed>` e endpoint senza estensione (probe dinamico content-type/prime righe);
- PNG/SVG dei vettoriali senza fallback screenshot; immagini raster solo export diretto della sorgente (nessun fallback screenshot).

Modifiche della **2.1.0**:

- le immagini raster sono il candidato predefinito (anche dentro `<button>`/`<a>` o card con classi da grafico): si esporta solo l'elemento `<img>`, non la cornice/pulsanti/overlay di ChatGPT; il wrapper resta nel selettore area;
- export diretto delle immagini dal file sorgente (pagina o service worker per CDN cross-origin), con `object-fit`, scala, trasparenza opzionale e fallback alla cattura;
- toolbar posizionata sotto il grafico/immagine (sopra solo se non c'è spazio);
- `host_permissions: <all_urls>` per far funzionare `captureVisibleTab` senza aprire il popup a ogni scheda/ricarica; il content script automatico resta solo su `chatgpt.com`.

Restano aperti i limiti descritti in [`docs/AUDIT.md`](docs/AUDIT.md): overlay con `pointer-events:none`, qualità nativa delle catture a DPR 1, ricampionamento in worker, copertura live ChatGPT/Edge/Brave/Windows.

Dettagli della 1.5.0:

- cattura a riquadri su contenitori con `scroll-behavior: smooth` (ora `scrollTo({behavior:'instant'})`);
- wrapper annidati: non viene più assorbito il contenitore esterno con prosa fuori dalla card;
- rimozione del `tabindex="0"` dell'estensione dall'SVG esportato;
- guardia `busy` durante l'export (hover/focus non possono cambiare bersaglio o azzerare lo stato occupato);
- aggiornamento listener della selezione manuale quando un iframe viene sostituito con un altro;
- serializzazione delle scritture nel popup (niente impostazioni perse con cambi rapidi);
- gestione del focus tastiera dentro iframe same-origin;
- rimozione degli observer di Shadow Root scollegate (memoria).

---

## Test

### Comandi

```bash
npm run typecheck      # TypeScript strict (noEmit)
npm run test:unit      # Vitest (43 test)
npm run test:e2e       # Playwright Chromium (55 pass + 1 skip live)
npm test               # unit + E2E
npm run test:chatgpt   # test live opzionale su ChatGPT reale
npm run release        # build + ZIP riproducibile in release/
```

La prima esecuzione E2E richiede il browser Playwright:

```bash
npx playwright install chromium
```

`tests/global-setup.ts` ricompila `dist/`, copia l'estensione in `/tmp/opencode/cge-test-extension` e crea una **variante solo per i test** estendendo i match del content script a `http://127.0.0.1/*`; permessi e `host_permissions` restano quelli di produzione. Il manifest di produzione (incluso `<all_urls>` e i match solo su ChatGPT) è verificato separatamente in `production-permission.spec.ts` e nei test unitari.

Il server delle fixture (`tests/fixtures/server.mjs`) espone `http://127.0.0.1:4173` (pagine principali) e `http://127.0.0.1:4174` (iframe e immagini cross-origin senza header CORS).

### Risultati effettivi (23 dicembre 2026)

Ambiente: Linux, Node.js 24.21.0, TypeScript 7.1.2, Vite 8.4.5, Vitest 5.1.2, Playwright 1.66.1, Chromium 161.0.8219.4 (Chrome for Testing, headless).

| Suite | Esito | Dettaglio |
| --- | --- | --- |
| TypeScript `tsc --noEmit` | **PASS** | 0 errori (anche con `--noUnusedLocals --noUnusedParameters`). |
| Unit test Vitest | **43 / 43 PASS** | 7 file: geometria, colori, euristiche, impostazioni/messaggi/URL refs, manifest, ricampionamento Lanczos-3, data URL risorse. |
| E2E Playwright | **55 PASS, 1 SKIP** | 56 test totali; l'unico skip è il test live ChatGPT opzionale non attivato. |
| Caricamento ZIP estratto | **PASS** | Estensione caricata da cartella estratta: manifest, service worker e popup verificati. |

Dettaglio E2E (tutti eseguiti realmente su Chromium, nessun PASS dichiarato senza esecuzione):

| File | Test | Esito |
| --- | --- | --- |
| `chatgpt-buttons.spec.ts` | 7 test con manifest di produzione e pagine ChatGPT simulate offline: download PNG/SVG senza hover, ripristino overlay, immagine tardiva, riattivazione, miniature affiancate, link inline e descrizioni, scheda con due SVG e figure indipendenti durante lo streaming. |
| `auto-detection.spec.ts` | Fallback fuori dai messaggi assistant: anteprima Canvas rilevata, immagine caricata dall'utente ignorata; `pointermove` senza `pointerenter` con puntatore già dentro il wrapper dinamico, senza toolbar duplicate; iframe generico «Contenuto incorporato» dentro una risposta assistant rilevato e catturato. | **3 PASS** |
| `svg.spec.ts` | 9 test: rilevamento/selezione contenitori; PNG 1x/2x/4x (480×270, 960×540, 1920×1080) con pixel rossi/blu, sfondo e pixel scuri; clipboard; SVG autonomo con riferimenti interni, sfondo opzionale, rasterizzazione Sharp e assenza di `tabindex`; tema scuro; Mermaid; font `@font-face` + immagine incorporati; sanitizzazione (URL esterni, @import, form/input/button, animazioni href, `<use>` esterni); tastiera. | **9 PASS** |
| `canvas.spec.ts` | Export nativo 1x/2x/4x con pixel verificati, trasparenza alpha 0, clipboard; canvas contaminato cross-origin → fallback `captureVisibleTab` + clipboard. | **2 PASS** |
| `capture.spec.ts` | Grafico HTML: toolbar posizionata dentro il grafico ma assente dal PNG, colori, legenda in basso, nota di ingrandimento a DPR 1, clipboard, nota trasparenza; immagine raster con esclusione avatar/logo/icona e immagine utente; iframe same-origin → SVG vettoriale interno + PNG; iframe cross-origin → nota "Solo area visibile", nessun SVG, PNG con pixel verificati; elemento tagliato da antenato `overflow:hidden` → errore leggibile e nessun download. | **5 PASS** |
| `image-generation.spec.ts` | Immagine generata dentro `<button>`/card con classe da grafico: unico candidato `<img>`, toolbar sotto l'immagine, export diretto 960×540 senza overlay/card, selettore area disponibile; immagine su CDN cross-origin senza CORS recuperata dal service worker. | **2 PASS** |
| `vector-extraction.spec.ts` | Con `captureVisibleTab` reso fallace nel service worker: barra azioni persistente visibile sotto il grafico senza hover e download SVG diretto; SVG inline dentro button/wrapper Recharts esportato in PNG vettoriale e SVG senza card/overlay; `<img src=".svg">`, `<object>` SVG e `<img>` con endpoint senza estensione promosso dinamicamente a vettoriale. Nessuno screenshot. | **3 PASS** |
| `dynamic.spec.ts` | Streaming simulato (rilevamento mentre `data-streaming="true"`, un solo candidato/toolbar); Shadow DOM creato in ritardo; SPA con `pushState`, pulizia e nuovo rilevamento; elemento fuori viewport catturato integralmente ed elemento 1200×900 in viewport 900×700 → PNG 2400×1800 (griglia 2×2) con pixel verificati. | **4 PASS** |
| `tall-capture.spec.ts` | Elemento 560×1300 in contenitore scrollabile con `scroll-behavior: smooth`, header e composer fissi + overlay `position:absolute` → PNG 1120×2600, 13 bande colorate verificate, giunzione continua, overlay nascosto dinamicamente e tutti gli elementi ripristinati; grafico 400×900 dentro iframe same-origin 480×300 → PNG 800×1800 con 4 riquadri e scroll interno; iframe cross-origin 500×1100 → PNG 1000×2200 con nota "Solo area visibile". | **3 PASS** |
| `wrapped.spec.ts` | Copia e download della scheda come PNG, SVG nativo tramite selettore area, grafici indipendenti, wrapper annidati con testo esterno, selezione manuale fedele. |
| `manual.spec.ts` | Elemento non riconosciuto con pick box, export PNG, clipboard, Esc; SVG 120×70 sotto soglia → SVG+PNG; area con drag, box e dimensioni, export PNG con pixel e annullamento su scroll; HUD Annulla/Esc e avvio ripetuto senza duplicati. | **4 PASS** |
| `popup.spec.ts` | Layout 352×600 senza scrollbar, salvataggio impostazioni, reazione della toolbar, download SVG trasparente; pulsante manuale con stato scheda; iniezione al volo del content script su `localhost` (pagina non ChatGPT) con 1 grafico rilevato; tema scuro. | **4 PASS** |
| `production-permission.spec.ts` | Manifest di produzione: permessi API esatti, `host_permissions: <all_urls>` e content script solo `chatgpt.com`; download PNG HTML al primo avvio senza aprire il popup; immagine, SVG, canvas nativi e canvas contaminato con fallback tutti funzionanti. | **2 PASS** |
| `zoom-dpr.spec.ts` | DPR 2 con scala 2 e 4; zoom reale del browser 125% e 150% tramite `chrome.tabs.setZoom`; DPR 1.5 + zoom 125% (1.875). Per ogni caso PNG 800×480 con quattro quadranti verificati vicino ai bordi e all'interno, alpha 255. | **3 PASS** |
| `live-chatgpt.spec.ts` | Test opzionale su ChatGPT reale con sessione autorizzata. | **SKIP** |

**Cosa viene verificato davvero nei file e negli appunti**

- I PNG scaricati vengono letti con `sharp`, controllate dimensioni, canali alpha e campionati pixel in punti noti (barre, sfondi, quadranti, immagini incorporate, legenda).
- Gli SVG scaricati vengono letti come testo (namespace, `width`/`height`/`viewBox`, stili calcolati, assenza di script/gestori evento, URL `#id`, assenza di URL esterni non incorporati) e **rasterizzati con Sharp** per verificare che siano file validi e conservino colori e proporzioni.
- La clipboard viene letta dalla pagina con `navigator.clipboard.read()` (permesso `clipboard-read` concesso da Playwright) e il blob `image/png` viene analizzato con `sharp`; la scrittura avviene tramite l'estensione senza concedere `clipboard-write` alla pagina, verificando il permesso `clipboardWrite` e il gesto utente.
- L'assenza di clipping è verificata con dimensioni esatte, pixel ai bordi/angoli, legenda in basso, titolo in alto, e confronti su zoom/DPR frazionari.
- Il test del grafico HTML in viewport bassa verifica che la toolbar si sovrapponga al grafico prima del click e che **non compaia** nel PNG catturato.
- I test `zoom-dpr` usano uno zoom reale del browser (`chrome.tabs.setZoom`), non una semplice emulazione CSS.
- La scelta della viewport di mappatura in presenza di scrollbar classiche è coperta da test unitari dedicati (`chooseViewportMapping`); il Chromium headless usato negli E2E non presenta scrollbar con larghezza di layout, quindi quel caso non è riprodotto end-to-end.

### Test live ChatGPT

```bash
CGE_LIVE_CHATGPT=1 CGE_LIVE_PROFILE=/tmp/cge-live-profile npm run test:chatgpt
```

- Il profilo indicato deve essere un profilo Chromium/Chrome for Testing **dedicato**, in cui l'utente ha effettuato l'accesso manualmente a ChatGPT e ha aperto una conversazione contenente un grafico (chiudere il browser prima del test; oppure `CGE_LIVE_COPY_PROFILE=1` per lavorare su una copia).
- `CGE_LIVE_HEADLESS=1` è opzionale (sconsigliato); `CGE_LIVE_URL` permette di aprire una conversazione specifica.
- Il test non effettua login, non risolve challenge e non aggira restrizioni: se non trova risposte dell'assistente o candidati, termina con **SKIP** e motivo esplicito. Se trova un grafico, verifica toolbar, download PNG, dimensioni con `sharp`, toast e assenza di toolbar duplicate.

**Esito in questo ambiente: SKIP.** Non era disponibile una sessione autorizzata né un profilo dedicato. Un tentativo senza autenticazione su `https://chatgpt.com/` in headless ha mostrato la pagina di verifica anti-bot ("Ci siamo quasi…"): il content script si è comunque inizializzato (`#cge-root` con Shadow DOM, nessun errore JavaScript) ma non c'erano messaggi dell'assistente né grafici. Non viene quindi dichiarato alcun PASS per la pagina reale di ChatGPT.

---

## Pacchetto finale

- **Cartella pronta**: [`dist/`](dist/) — 11 file, 182,4 KiB (versione 2.3.2).
- **ZIP**: [`release/chatgpt-graph-exporter-2.3.2.zip`](release/chatgpt-graph-exporter-2.3.2.zip) — 81,8 KiB, 11 file, manifest alla radice.
- **SHA-256** (ZIP riproducibile, `mtime` fisso): `5037b2ed0fdff03f5468ce55a20d7e7750e5c4de1b224b91fd2e3c1e6b019a16` (anche in `release/chatgpt-graph-exporter-2.3.2.zip.sha256`).

Contenuto: `manifest.json`, `background.js`, `content.js`, `popup.html`, `assets/popup-*.js`, `assets/style-*.css`, `assets/icon48-*.png`, `icons/icon16.png`, `icons/icon32.png`, `icons/icon48.png`, `icons/icon128.png`.

Lo ZIP è stato estratto e caricato come estensione non pacchettizzata in Chromium: service worker, manifest e popup risultano validi. Per l'installazione seguire la sezione [Installazione](#installazione).

## Licenza

MIT — vedi [`LICENSE`](LICENSE).
