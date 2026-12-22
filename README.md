# ChatGPT Graph Exporter

Estensione **Chrome Manifest V3** che riconosce ed esporta i grafici, i diagrammi, le visualizzazioni interattive e le immagini presenti nelle risposte di ChatGPT su [`chatgpt.com`](https://chatgpt.com/).

Tutto viene elaborato **localmente nel browser**: nessuna telemetria, nessun server dell'estensione, nessun codice remoto. Le uniche richieste di rete sono quelle effettuate dalla pagina stesso per leggere risorse già presenti nella risposta (ad esempio un font o un'immagine interna a un SVG), quando accessibili.

![Toolbar sul grafico SVG di esempio](docs/screenshots/toolbar-svg.png)

| Popup · tema chiaro | Popup · tema scuro |
| --- | --- |
| ![Popup chiaro](docs/screenshots/popup-light.png) | ![Popup scuro](docs/screenshots/popup-dark.png) |

---

## Caratteristiche

- **Rilevamento automatico e dinamico** di SVG, Canvas, diagrammi Mermaid, grafici HTML/CSS, immagini raster e iframe same-origin o cross-origin con indizi da grafico.
- **Toolbar discreta** in Shadow DOM, visibile solo al passaggio del mouse o al focus da tastiera, con:
  - **Copia PNG** negli appunti (utile per Obsidian, Word e altri editor);
  - **Scarica PNG** a **1x / 2x / 4x**;
  - **Scarica SVG** solo quando la visualizzazione è realmente vettoriale (SVG, anche dentro iframe same-origin o Shadow DOM aperto).
- **Wrapper completo, non solo l'elemento più interno**: quando un contenitore grafico HTML (`.chart-wrapper`, `.chart-container`, `.recharts-wrapper`, `.js-plotly-plot`, `[data-visualization]`, …) racchiude un'unica visualizzazione, **Copia PNG / Scarica PNG** catturano tutto il contenitore (titolo, etichette, legenda, bordi, sfondo, pulsanti, footer). Se il wrapper contiene più grafici, restano candidati separati. Con wrapper annidati viene scelto il più esterno che non contiene prosa (paragrafi, liste, tabelle) fuori dal wrapper interno: non vengono inclusi testo o elementi di pagina estranei alla card. **Scarica SVG** esporta l'eventuale SVG vettoriale interno, con tooltip esplicito.
- **Selettore dell'area nella toolbar**: quando esistono più livelli (Solo grafico, Card, Contenitore esterno), un pulsante nella toolbar permette di passare dall'uno all'altro con un clic; pulsante di download, nome e anteprima si aggiornano di conseguenza.
- **Funziona anche su altre pagine web**: aprendo il popup su una qualsiasi pagina `http/https` (es. Google Images), il content script viene iniettato al volo tramite `activeTab` + `scripting`; rilevamento automatico e selezione manuale sono disponibili anche fuori da ChatGPT, senza `<all_urls>` nel manifest.
- **Rilevamento automatico robusto**: la toolbar compare anche se il puntatore è già dentro il wrapper quando la scansione termina o si sposta tra i suoi figli (`pointermove` oltre a `pointerenter`); se i messaggi dell'assistente non contengono visualizzazioni, viene cercata anche un'anteprima Canvas/artifact fuori dai messaggi (ignorando le immagini caricate dall'utente); qualsiasi iframe visibile dentro una risposta dell'assistente viene considerato contenuto esportabile anche senza titolo o classe parlanti; il popup mostra il numero di grafici rilevati sulla scheda attiva.
- **Preservazione dell'aspetto**: stili calcolati incorporati nell'SVG, colori, font, dimensioni, proporzioni, gradienti, clip-path, marker, tema chiaro/scuro e sfondo effettivo.
- **Risorse SVG autonome**: font `@font-face` e immagini interne vengono incorporati come data URL quando accessibili; script, gestori di eventi e riferimenti pericolosi vengono rimossi.
- **Cattura visibile ad alta precisione** per HTML, iframe, immagini e canvas non leggibili: `chrome.tabs.captureVisibleTab` dal service worker + ritaglio mappato su bitmap/viewport, con gestione di `devicePixelRatio`, zoom reale del browser (testato 125%, 150%), DPR frazionari (1.5, 1.875, 2) e scrollbar.
- **Ricampionamento di qualità**: i pixel delle catture vengono copiati 1:1 quando la dimensione coincide, altrimenti ricampionati con **Lanczos-3 separabile** (più nitido del ridimensionamento bilineare del canvas) sia in ingrandimento sia in riduzione, anche nei riquadri dello stitching. Se il PNG richiesto supera i pixel nativi dello schermo (es. DPR 1 con qualità 2x/4x), una nota leggibile lo segnala e suggerisce 1x o l'export SVG/nativo.
- **Cattura a riquadri con stitching** per elementi più grandi della viewport (in altezza, larghezza o entrambe), anche dentro iframe same-origin più piccoli del contenuto: header, composer, sidebar e altri elementi fissi/sticky estranei al grafico vengono nascosti solo durante la cattura e ripristinati subito dopo; le giunzioni tra i riquadri sono sovrapposte senza tagli né righe vuote. Un controllo dinamico con `elementsFromPoint` nasconde anche overlay non fissi (es. barre `position:absolute`) che coprono un riquadro.
- **Selezione manuale** di un elemento o di un'area rettangolare, con evidenziazione visiva e HUD dedicato, per grafici non riconosciuti automaticamente o sotto soglia.
- **Robustezza dinamica**: streaming, navigazione SPA (`pushState`), DOM sostituito, Shadow DOM aperti anche creati in ritardo, iframe same-origin, prevenzione di toolbar duplicate.
- **Errori leggibili** e fallback: nessun file parziale o tagliato; limitazioni segnalate (iframe cross-origin, contenitori che non permettono di rivelare tutto l'elemento, sfondo trasparente non disponibile nelle catture, output oltre i limiti di sicurezza).
- **Permessi minimi**: `storage`, `activeTab`, `clipboardWrite`, `scripting`; host solo `https://chatgpt.com/*`, nessun `<all_urls>`.
- **Popup impostazioni** in italiano, adattivo a tema chiaro/scuro, con layout entro i 600 px di altezza di Chrome.

---

## Installazione

### 1. Dal pacchetto ZIP (consigliato)

Il pacchetto pronto è:

```
release/chatgpt-graph-exporter-2.0.0.zip
```

1. Estrai lo ZIP in una cartella permanente (Chrome non installa direttamente uno ZIP non firmato: va estratto).
2. Apri `chrome://extensions` (su Edge `edge://extensions`, su Brave `brave://extensions`).
3. Attiva **Modalità sviluppatore**.
4. Clicca **Carica estensione non pacchettizzata** e seleziona la cartella appena estratta (deve contenere `manifest.json`).
5. Apri o ricarica `https://chatgpt.com/`.

In alternativa, la cartella [`dist/`](dist/) nel repository è già pronta per essere caricata con lo stesso procedimento.

> **Prima apertura del popup e permesso `activeTab`.** Chrome concede il permesso temporaneo `activeTab` quando l'utente apre il popup dell'estensione (clic sull'icona). Per SVG, canvas nativi e conversione SVG→PNG non serve; per le esportazioni tramite cattura schermo (grafici HTML, iframe, immagini, canvas contaminati) apri il popup una volta sulla scheda di ChatGPT. Se la cattura non è ancora autorizzata, l'estensione mostra un messaggio leggibile che spiega cosa fare, senza produrre file parziali. Dopo una ricarica completa della pagina ripeti l'apertura del popup.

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

### Toolbar al passaggio del mouse

Passa il mouse su un grafico riconosciuto: la toolbar compare sopra il grafico (o sotto / all'interno se lo spazio nella viewport non basta). I pulsanti sono:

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

- **Modalità Elemento**: passa il mouse sulla pagina, il riquadro blu evidenzia l'elemento sotto il puntatore; clicca per selezionarlo. Se il puntatore è dentro un SVG viene selezionato l'intero SVG. Se l'elemento scelto è un contenitore con una sola visualizzazione dominante (SVG, canvas, immagine o iframe) viene esportata quella; altrimenti l'elemento intero viene catturato. Il clic non attiva link o gestori della pagina.
- **Modalità Area**: clicca **Area** nell'HUD e trascina un rettangolo; l'esportazione sarà sempre una cattura PNG dell'area.
- `Esc`, **Annulla**, un clic fuori dalla toolbar o lo scorrimento con un'area selezionata annullano la selezione. Lo scorrimento con un elemento selezionato è consentito: la toolbar segue l'elemento.

La selezione manuale ignora le soglie automatiche: è il modo previsto per SVG piccoli, grafici con classi non riconosciute, canvas/iframe/immagini non rilevati.

### Impostazioni del popup

| Impostazione | Valori | Comportamento |
| --- | --- | --- |
| **Qualità PNG** | `1x`, `2x` (predefinito), `4x` | Dimensione output = pixel CSS dell'elemento × fattore, arrotondata. |
| **Formato predefinito** | `PNG` (predefinito), `SVG` | Evidenzia e ordina il download predefinito; SVG resta disponibile solo per i vettoriali. |
| **Sfondo trasparente** | spento (predefinito) / acceso | Quando supportato (SVG, canvas nativi): nessuno sfondo aggiunto. Per le catture schermo è ignorato con nota informativa. |
| **Rilevamento automatico** | acceso (predefinito) / spento | Se spento, rimuove candidati, toolbar, `tabindex` aggiunti e osserva solo la navigazione; la selezione manuale resta disponibile. |

Le impostazioni sono salvate in `chrome.storage.local` (nessuna sincronizzazione cloud) e applicate subito alle schede aperte. Sotto il pulsante di selezione manuale il popup mostra lo stato della scheda attiva: numero di grafici rilevati automaticamente, «nessun grafico rilevato automaticamente» oppure «Rilevamento automatico disattivato». In questo modo è immediato capire se il problema è il riconoscimento o l'hover.

---

## Rilevamento

Il content script analizza solo i messaggi dell'assistente (`[data-message-author-role="assistant"]`) quando presenti. Se i contenitori non ci sono (ad esempio DOM modificato) analizza il documento, ma su `chatgpt.com` solo in presenza di un composer: nella landing page pubblica non mostra toolbar. Sui domini delle fixture analizza il documento.

| Tipo | Come viene riconosciuto | Note / esclusioni |
| --- | --- | --- |
| **SVG** | `<svg>` radice visibile con dimensione ≥ 160×80 e area ≥ 12.800 px², oppure striscia ≥ 280×60 e area ≥ 16.800 px². | Esclusi SVG annidati, nascosti, `aria-hidden`, dentro controlli/navigazione/`code`, o con nomi/contesto decorativi (`icon`, `logo`, `avatar`, `emoji`, `spinner`, …). Mermaid riconosciuto tramite contenitore `.mermaid`/`[data-processed]`, id/classe `mermaid`, `aria-roledescription` o nomi specifici. |
| **Canvas** | `<canvas>` visibile ≥ 160×80 (stesse soglie SVG) con backing store non nullo. | Esclusi canvas piccoli/decorativi o in controlli. Export nativo dal buffer, fallback a cattura. |
| **Grafico HTML/CSS e wrapper** | Contenitore con indizi in `class`, `id`, `data-testid`, `data-chart`, `data-chart-type`, `data-visualization`, `aria-roledescription`, `aria-label` o `role` (token come `chart`, `recharts`, `plotly`, `highcharts`, `vega`, `observablehq`, `echarts`, `apexcharts`, `diagram`, `mermaid`, `heatmap`, `treemap`, `sankey`, `grafico`, `diagramma`, `visualizzazione`, …), almeno un figlio e dimensione ≥ 160×80. | Se il contenitore ha un indizio **strutturale** (`class`, `id`, `data-*`, `aria-roledescription`) e racchiude **una sola** visualizzazione core, viene selezionato il wrapper esterno: PNG e appunti includono tutto il contenuto HTML (titolo, etichette, legenda, sfondo, bordi, pulsanti). Se contiene più visualizzazioni core (dashboard) non assorbe nulla: ogni grafico resta separato. I contenitori Mermaid preferiscono l'SVG vettoriale interno. Un contenitore vuoto o un semplice testo con classe `chart` non viene rilevato. |
| **Immagini** | `<img>` visibile ≥ 120×80 e area ≥ 9.600 px², oppure ≥ 240×60 e area ≥ 14.400 px². | Esclusi avatar, loghi, icone, immagini `role="presentation|none"`, immagini dentro controlli o fuori dai messaggi dell'assistente (quando i contenitori assistant esistono). |
| **Iframe** | Accessibile same-origin: scansione ricorsiva del documento interno (max 2 livelli) e del suo Shadow DOM; il candidato è la visualizzazione interna. Dimensione ≥ 200×120. **Dentro una risposta dell'assistente** qualsiasi iframe visibile è candidato (anche con titolo generico come «Contenuto incorporato»); fuori dai messaggi dell'assistente servono indizi in titolo, `aria-label`, `name`, classe/id, `src` o `data-chart`/`data-cge-chart` (`chart`, `grafico`, `diagramma`, `visualization`, `artifact`, `preview`, `anteprima`, `widget`, …). | Iframe cross-origin: cattura dell'area visibile, nessun SVG, nota **Solo area visibile** nella toolbar. |
| **Shadow DOM** | Traversal ricorsivo degli open shadow root (`element.shadowRoot`) con observer dedicati; heartbeat ogni ~900 ms per cogliere `attachShadow` tardivi. | Gli shadow root chiusi non sono accessibili per definizione. |

**Wrapper composito**: quando un wrapper HTML assorbe un singolo SVG interno, il candidato risultante ha `element = wrapper`, `vector = true` e `vectorElement = SVG interno`. `Copia PNG` e `Scarica PNG` catturano il wrapper completo; `Scarica SVG` serializza l'SVG interno (il tooltip del pulsante indica «Scarica SVG del grafico interno (senza contenitore HTML)»). La selezione manuale non sostituisce mai l'elemento cliccato con un figlio: cliccando lo sfondo o il padding di un wrapper viene catturato il wrapper intero; cliccando direttamente l'SVG si ottiene l'export vettoriale.

**Dinamica**: `MutationObserver` con debounce 160 ms e max-wait 700 ms (streaming continuo), riconciliazione `Element → record`, heartbeat per URL e shadow root tardivi, eventi `popstate`/`hashchange`. Un solo host overlay e una sola toolbar vengono creati e riutilizzati; listener, `tabindex` e attributi aggiunti vengono rimossi quando il candidato sparisce.

**Ambito di scansione e fallback**: se esistono messaggi dell'assistente, la scansione parte da quelli. Se non contengono nulla di esportabile, un secondo passaggio analizza il resto del documento per rilevare anteprime Canvas/artifact o pannelli collegati alla risposta; in questo fallback le immagini raster sparse vengono ignorate per non intercettare allegati dell'utente o elementi di interfaccia. Su `chatgpt.com`, senza messaggi dell'assistente e senza composer (landing page), non viene eseguita alcuna scansione automatica.

**Hover**: ogni candidato ascolta sia `pointerenter` sia `pointermove`; la toolbar viene mostrata una sola volta e non viene ricreata a ogni movimento. In questo modo funziona anche con wrapper grandi, contenuti inseriti in streaming sotto il puntatore o dopo una nuova scansione.

---

## Strategia di esportazione

| Tipo | PNG | SVG | Trasparenza |
| --- | --- | --- | --- |
| **SVG** | Serializzazione → rasterizzazione su canvas (blob SVG → immagine). Se fallisce, fallback a cattura visibile. | Serializzazione vettoriale autonoma. | Supportata: con sfondo trasparente nessun rect viene iniettato; altrimenti viene aggiunto un rect con lo sfondo effettivo. |
| **Canvas** | Export nativo dal backing store ridisegnato a `CSS × scala`; se il canvas è contaminato (cross-origin) o la lettura fallisce → cattura visibile. | Non disponibile. | Supportata nell'export nativo (alpha preservato); non nella cattura. |
| **HTML/CSS e wrapper compositi** | Cattura visibile + ritaglio dell'intero wrapper; se supera la viewport, cattura a riquadri con stitching. | Solo se il wrapper contiene un SVG interno: viene esportato l'SVG interno (senza parti HTML del wrapper). | Non supportata per la cattura (lo screenshot è opaco); nota informativa. |
| **Iframe** | Cattura visibile del riquadro (o SVG/Canvas interno se same-origin e rilevato); se l'iframe (o il contenuto interno same-origin) supera la viewport, cattura a riquadri. | Solo se il candidato è l'SVG interno di un iframe same-origin. | Come sopra. |
| **Immagine raster** | Cattura visibile + ritaglio (WYSIWYG, bordi/ombra inclusi); stitching se più grande della viewport. | Non disponibile. | Non supportata; nota informativa. |
| **Area manuale** | Cattura visibile + ritaglio. | Non disponibile. | Non supportata; nota informativa. |

### SVG serializzato

- Clonazione dell'SVG e inline degli **stili calcolati** (fill, stroke, marker, clip-path, mask, filtri, tipografia, transform, geometria delle forme, …). Per il contenuto HTML dentro `<foreignObject>` viene copiato un sottoinsieme ampio di proprietà CSS.
- Riferimenti interni `url(#id)` normalizzati (anche se `getComputedStyle` li serializza come URL assoluti del documento); `xmlns` e `xmlns:xlink` presenti; `width`/`height` espliciti e `viewBox` preservato (o `0 0 larghezza altezza` se assente).
- **Font**: le regole `@font-face` utilizzate vengono cercate nei fogli di stile accessibili (documento, shadow root, `<style>` dell'SVG) e incorporate come data URL se il file è recuperabile (limiti: 2 MB per regola, 5 MB totali, max 10 regole). In caso contrario restano la famiglia e le metriche calcolate.
- **Immagini** `<image>`: sostituite con data URL se recuperabili (limiti: 6 MB ciascuna, 12 MB totali). Se una risorsa non è incorporabile, il PNG prova la cattura visibile; l'SVG scaricato mantiene l'URL assoluto e mostra una nota.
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

- **Permesso `activeTab` per la cattura**: con il manifest minimale, `captureVisibleTab` funziona solo dopo che l'utente ha aperto il popup sulla scheda (gesto utente). L'estensione non dichiara `<all_urls>`. Se la cattura non è autorizzata viene mostrato un errore leggibile e nessun file viene creato. SVG, canvas nativi e SVG→PNG funzionano senza questo passaggio.
- **Nessun SVG nativo per Canvas, immagini, HTML o iframe**: il pulsante Scarica SVG è nascosto. Non viene mai proposto un finto SVG.
- **Wrapper composito e Scarica SVG**: se un wrapper HTML contiene un SVG, `Scarica SVG` esporta solo l'SVG interno (stili calcolati, risorse incorporate) e non le parti HTML del wrapper (titolo, etichette, footer, sfondo del contenitore). Per avere tutto il wrapper usare PNG o Copia PNG. Il tooltip del pulsante e il README lo indicano esplicitamente.
- **Catture e risoluzione**: lo screenshot ha la risoluzione fisica dello schermo per l'area visibile. Se il fattore richiesto supera i pixel dello screenshot, il PNG viene ingrandito con Lanczos-3 (non vengono inventati dettagli) e una nota lo segnala. Per catture native usare 1x su schermi DPR 1 o 2x su schermi DPR 2. Canvas e SVG vengono ridisegnati alla risoluzione richiesta dal loro contenuto vettoriale/backing store.
- **Canvas nativo e decorazioni CSS**: l'export nativo usa il buffer del canvas; `border-radius`, `box-shadow`, filtri CSS o overlay HTML sopra il canvas non vengono inclusi (il fallback di cattura li includerebbe solo se il canvas fosse illeggibile). Un canvas con backing store inferiore a `CSS × scala` viene sovracampionato.
- **Immagini raster**: esportate tramite cattura visibile (qualità limitata dallo schermo), non dal file originale. Bordi arrotondati, ombre e filtri CSS sono inclusi nella cattura.
- **Fuori viewport ed elementi più grandi della viewport**: un elemento normale viene scrollato automaticamente; un elemento più grande della viewport viene catturato a riquadri con stitching (vedi sopra), compresi iframe cross-origin alti e contenuti interni di iframe same-origin più piccoli del grafico. Restano possibili errori leggibili, senza file parziali, se l'elemento non è rivelabile per intero (contenitore non scrollabile che lo taglia, frame troppo piccolo, elemento fisso non scorrevole) o se l'output supera i limiti di sicurezza del canvas (16.384 px per lato, 40 milioni di pixel). Le selezioni manuali ad area vengono annullate se la pagina scorre o cambia dimensione.
- **Iframe cross-origin**: il contenuto interno è opaco. Sono rilevati solo con indizi da grafico e sono esportabili solo tramite cattura dell'area visibile, con nota **Solo area visibile**. Il contenuto ritagliato dal iframe stesso non è recuperabile. Iframe same-origin sono attraversati ricorsivamente (max 2 livelli). Trasformazioni CSS degli iframe non sono gestite nella mappatura delle coordinate.
- **Font**: l'incorporamento dipende dall'accessibilità e dalle regole CORS delle risorse; font di sistema o non recuperabili restano come stack `font-family` calcolato. `@font-face` con molti subset/unicode-range può superare i limiti e non essere incorporato.
- **SVG complessi**: `<foreignObject>` con layout HTML complesso è supportato in modo best-effort; se la rasterizzazione fallisce, il PNG ricade sulla cattura visibile. La CSP della pagina può bloccare blob/immagini: in tal caso si usa il fallback. L'SVG esportato include molti stili inline (file più grandi ma autoconsistenti).
- **Sfondi**: per l'SVG viene replicato solo il colore di sfondo composito, non gradienti o immagini di sfondo della pagina. Le catture includono tutto ciò che è visibile.
- **Clipping da contenitori `overflow:hidden`**: la cattura a riquadri copre viewport, scrollable, frame e scrollbar; un elemento tagliato da un antenato con `overflow:hidden` non scrollabile non può essere rivelato oltre il ritaglio e produce un errore leggibile. Non è stato testato un caso di questo tipo.
- **Header/composer/overlay nascosti durante lo stitching**: per non catturarli vengono resi trasparenti solo durante l'esportazione e ripristinati sempre; l'utente può notare un breve sfarfallio della pagina. Elementi fissi/sticky che sono antenati o discendenti del bersaglio non vengono nascosti; un overlay con `pointer-events:none` non viene rilevato da `elementsFromPoint` e può comparire nella cattura.
- **Rilevamento euristico**: soglie e parole chiave possono mancare visualizzazioni con classi inedite o molto piccole, o rilevare contenitori con nomi simili a grafici. La selezione manuale è il fallback previsto. Il DOM di ChatGPT può cambiare: i test E2E usano fixture fedeli ma non garantiscono ogni futura versione dell'interfaccia.
- **ChatGPT reale**: non è stata disponibile una sessione autorizzata in questo ambiente. Il test live opzionale è incluso ma **saltato** (vedi [Test live](#test-live-chatgpt)). Su `chatgpt.com` senza sessione, in headless, è stata osservata una pagina di verifica ("Ci siamo quasi…"): il content script si è inizializzato (overlay presente, nessun errore JS) ma nessun grafico era verificabile. Nessun tentativo di aggirare la verifica o l'autenticazione.
- **Piattaforme**: testato solo Chromium 161 su Linux. Edge, Brave e Windows usano le stesse API Chromium MV3 ma non sono stati eseguiti qui.
- **Altre pagine web**: su siti diversi da ChatGPT il content script viene iniettato solo dopo l'apertura del popup sulla scheda (permesso `activeTab`), quindi non è persistente tra una navigazione e l'altra; l'iniezione può essere bloccata dal browser su pagine riservate (es. `chrome://`, Chrome Web Store).

---

## Privacy e permessi

| Permesso / host | Perché è necessario |
| --- | --- |
| `storage` | Salvare le quattro impostazioni in `chrome.storage.local`. |
| `activeTab` | Consentire `chrome.tabs.captureVisibleTab` sulla scheda attiva dopo l'apertura del popup, senza chiedere `<all_urls>`. |
| `clipboardWrite` | Scrivere PNG `image/png` negli appunti tramite Clipboard API. |
| `scripting` | Iniettare `content.js` su richiesta del popup in una pagina `http/https` diversa da ChatGPT (dopo il gesto utente che concede `activeTab`). |
| `host_permissions: https://chatgpt.com/*` | Iniettare automaticamente il content script su ChatGPT e leggere la scheda. |

- **Nessuna telemetria**, nessun analytics, nessun invio di dati a server dell'estensione.
- **Nessuna sincronizzazione cloud** delle impostazioni (`storage.local`, non `storage.sync`).
- **Nessun codice remoto**: tutti gli script sono inclusi nel pacchetto; la CSP MV3 non consente script inline o remoti.
- **Iniezione su richiesta**: fuori da ChatGPT il content script viene eseguito solo dopo l'apertura del popup sulla scheda attiva; non viene dichiarato alcun host aggiuntivo oltre a `chatgpt.com`.
- **Richieste di rete**: solo `fetch` locali alla pagina per incorporare font/immagini SVG (stessa origine con credenziali `same-origin`, cross-origin solo con CORS e senza credenziali). Non vengono caricati script o CSS esterni.
- `web_accessible_resources`, `externally_connectable`, permessi opzionali e `<all_urls>` non sono presenti nel manifest di produzione.

---

## Architettura

```
src/
├── manifest.json              Manifest MV3 di produzione
├── background.ts              Service worker: captureVisibleTab e default storage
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
│   ├── detection.ts           Rilevamento SVG/Canvas/HTML/Immagini/Iframe/Mermaid, wrapper compositi
│   ├── resample.ts            Ricampionamento Lanczos-3 delle catture (1:1 senza perdite)
│   ├── svg-export.ts          Serializzazione SVG autonoma e rasterizzazione PNG
│   ├── capture-core.ts        Messaggi captureVisibleTab, caricamento screenshot
│   ├── capture.ts             Cattura visibile, verifica viewport, ritaglio, PNG
│   ├── stitched-capture.ts    Cattura a riquadri oltre la viewport (stitching, overlay fissi/dinamici)
│   ├── capture-core.ts        Messaggi captureVisibleTab, pausa animazioni, note ingrandimento
│   ├── canvas-export.ts       Export nativo canvas
│   ├── exporter.ts            Orchestrazione, fallback, clipboard, download, nomi file
│   ├── overlay.ts             Host Shadow DOM, toolbar, toast, HUD, box evidenziazione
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

**Flusso di una cattura**: click utente → `overlay.setBusy` → `exporter.executeExport` → `captureVisibleElementToPng`. Se l'elemento sta nella viewport: scroll/verifica → `overlay.setHiddenForCapture(true)` (`display:none`) → due `requestAnimationFrame` → messaggio `CGE_CAPTURE_VISIBLE` → service worker `chrome.tabs.captureVisibleTab` → ritaglio con mapping bitmap/viewport → PNG. Se l'elemento supera la viewport o il frame: `stitched-capture.ts` nasconde overlay e elementi fissi/sticky estranei, allinea e cattura i riquadri, li compone sul canvas e ripristina tutto nel `finally`. → toast.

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

---

## Audit, correzioni 1.5.0 e roadmap applicata in 2.0.0

L'audit completo (bug trovati/risolti, problemi aperti, priorità e roadmap) è in [`docs/AUDIT.md`](docs/AUDIT.md). La 1.5.0 aveva corretto 8 bug. La **2.0.0** applica anche le modifiche della roadmap:

- selettore dell'area nella toolbar (Solo grafico / Card / Contenitore esterno);
- iniezione su richiesta del content script su qualsiasi pagina `http/https` tramite `activeTab` + `scripting`;
- clipping degli antenati con `overflow` nascosto/scrollabile nella verifica di visibilità;
- pausa temporanea di animazioni/transizioni e caret durante le catture (constructable stylesheet);
- sanitizzazione SVG rafforzata (URL esterni nei CSS, form/meta/input, animazioni SMIL su href, `<use>` esterni) e fallback a cattura per risorse non incorporabili;
- opacity cumulativa degli antenati, protezione da collisioni sull'id dell'overlay, stato live del popup, risposta d'errore se la selezione manuale parte durante un export, heartbeat ombreggiato.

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
npm run test:unit      # Vitest (42 test)
npm run test:e2e       # Playwright Chromium (43 pass + 1 skip live)
npm test               # unit + E2E
npm run test:chatgpt   # test live opzionale su ChatGPT reale
npm run release        # build + ZIP riproducibile in release/
```

La prima esecuzione E2E richiede il browser Playwright:

```bash
npx playwright install chromium
```

`tests/global-setup.ts` ricompila `dist/`, copia l'estensione in `/tmp/opencode/cge-test-extension` e crea una **variante solo per i test** con `host_permissions: ["<all_urls>"]` e content script su `http://127.0.0.1/*`: l'automazione headless non può cliccare l'icona del browser per ottenere `activeTab`, quindi la cattura viene abilitata solo lì. Il manifest di produzione non viene modificato; i suoi permessi e il comportamento senza `activeTab` sono verificati separatamente in `production-permission.spec.ts`.

Il server delle fixture (`tests/fixtures/server.mjs`) espone `http://127.0.0.1:4173` (pagine principali) e `http://127.0.0.1:4174` (iframe e immagini cross-origin senza header CORS).

### Risultati effettivi (22 dicembre 2026)

Ambiente: Linux, Node.js 24.21.0, TypeScript 7.1.2, Vite 8.4.5, Vitest 5.1.2, Playwright 1.66.1, Chromium 161.0.8219.4 (Chrome for Testing, headless).

| Suite | Esito | Dettaglio |
| --- | --- | --- |
| TypeScript `tsc --noEmit` | **PASS** | 0 errori (anche con `--noUnusedLocals --noUnusedParameters`). |
| Unit test Vitest | **42 / 42 PASS** | 6 file: geometria, colori, euristiche, impostazioni/messaggi/URL refs, manifest, ricampionamento Lanczos-3. |
| E2E Playwright | **43 PASS, 1 SKIP** | 44 test totali; l'unico skip è il test live ChatGPT opzionale non attivato. |
| Caricamento ZIP estratto | **PASS** | Estensione caricata da cartella estratta: manifest, service worker e popup verificati. |

Dettaglio E2E (tutti eseguiti realmente su Chromium, nessun PASS dichiarato senza esecuzione):

| File | Test | Esito |
| --- | --- | --- |
| `auto-detection.spec.ts` | Fallback fuori dai messaggi assistant: anteprima Canvas rilevata, immagine caricata dall'utente ignorata; `pointermove` senza `pointerenter` con puntatore già dentro il wrapper dinamico, senza toolbar duplicate; iframe generico «Contenuto incorporato» dentro una risposta assistant rilevato e catturato. | **3 PASS** |
| `svg.spec.ts` | 9 test: rilevamento/selezione contenitori; PNG 1x/2x/4x (480×270, 960×540, 1920×1080) con pixel rossi/blu, sfondo e pixel scuri; clipboard; SVG autonomo con riferimenti interni, sfondo opzionale, rasterizzazione Sharp e assenza di `tabindex`; tema scuro; Mermaid; font `@font-face` + immagine incorporati; sanitizzazione (URL esterni, @import, form/input/button, animazioni href, `<use>` esterni); tastiera. | **9 PASS** |
| `canvas.spec.ts` | Export nativo 1x/2x/4x con pixel verificati, trasparenza alpha 0, clipboard; canvas contaminato cross-origin → fallback `captureVisibleTab` + clipboard. | **2 PASS** |
| `capture.spec.ts` | Grafico HTML: toolbar posizionata dentro il grafico ma assente dal PNG, colori, legenda in basso, nota di ingrandimento a DPR 1, clipboard, nota trasparenza; immagine raster con esclusione avatar/logo/icona e immagine utente; iframe same-origin → SVG vettoriale interno + PNG; iframe cross-origin → nota "Solo area visibile", nessun SVG, PNG con pixel verificati; elemento tagliato da antenato `overflow:hidden` → errore leggibile e nessun download. | **5 PASS** |
| `dynamic.spec.ts` | Streaming simulato (rilevamento mentre `data-streaming="true"`, un solo candidato/toolbar); Shadow DOM creato in ritardo; SPA con `pushState`, pulizia e nuovo rilevamento; elemento fuori viewport catturato integralmente ed elemento 1200×900 in viewport 900×700 → PNG 2400×1800 (griglia 2×2) con pixel verificati. | **4 PASS** |
| `tall-capture.spec.ts` | Elemento 560×1300 in contenitore scrollabile con `scroll-behavior: smooth`, header e composer fissi + overlay `position:absolute` → PNG 1120×2600, 13 bande colorate verificate, giunzione continua, overlay nascosto dinamicamente e tutti gli elementi ripristinati; grafico 400×900 dentro iframe same-origin 480×300 → PNG 800×1800 con 4 riquadri e scroll interno; iframe cross-origin 500×1100 → PNG 1000×2200 con nota "Solo area visibile". | **3 PASS** |
| `wrapped.spec.ts` | Wrapper HTML con SVG interno: PNG e clipboard catturano tutto il wrapper, Scarica SVG esporta il solo SVG interno, selettore area Card ↔ Solo grafico con export 960×560; wrapper con due grafici → due candidati separati; wrapper annidati con prosa esterna → scelta la card interna e ciclo Card → Solo grafico → Contenitore esterno → Card; selezione manuale dello sfondo wrapper → wrapper intero. | **4 PASS** |
| `manual.spec.ts` | Elemento non riconosciuto con pick box, export PNG, clipboard, Esc; SVG 120×70 sotto soglia → SVG+PNG; area con drag, box e dimensioni, export PNG con pixel e annullamento su scroll; HUD Annulla/Esc e avvio ripetuto senza duplicati. | **4 PASS** |
| `popup.spec.ts` | Layout 352×600 senza scrollbar, salvataggio impostazioni, reazione della toolbar, download SVG trasparente; pulsante manuale con stato scheda; iniezione al volo del content script su `localhost` (pagina non ChatGPT) con 1 grafico rilevato; tema scuro. | **4 PASS** |
| `production-permission.spec.ts` | Manifest di produzione: permessi esatti e host solo chatgpt.com; cattura non autorizzata → errore leggibile, nessun file, overlay ripristinato; SVG e canvas nativi funzionano; canvas contaminato → errore combinato. | **2 PASS** |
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

- **Cartella pronta**: [`dist/`](dist/) — 11 file, 158,2 KiB (versione 2.0.0).
- **ZIP**: [`release/chatgpt-graph-exporter-2.0.0.zip`](release/chatgpt-graph-exporter-2.0.0.zip) — 75,3 KiB, 11 file, manifest alla radice.
- **SHA-256** (ZIP riproducibile, `mtime` fisso): `0af3deddbdf04ef83d8480e085704fbf06543a16d99d6fda0d1ef8833863f53e` (anche in `release/chatgpt-graph-exporter-2.0.0.zip.sha256`).

Contenuto: `manifest.json`, `background.js`, `content.js`, `popup.html`, `assets/popup-*.js`, `assets/style-*.css`, `assets/icon48-*.png`, `icons/icon16.png`, `icons/icon32.png`, `icons/icon48.png`, `icons/icon128.png`.

Lo ZIP è stato estratto e caricato come estensione non pacchettizzata in Chromium: service worker, manifest e popup risultano validi. Per l'installazione seguire la sezione [Installazione](#installazione).

## Licenza

MIT — vedi [`LICENSE`](LICENSE).
