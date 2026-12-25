import {
  hasSubstantialSize,
  isChartHint,
  isChartLikeIframe,
  isDecorativeLabel,
  isDecorativeName,
  isMermaidSvg,
  tokenizeName,
} from '../shared/heuristics';
import {
  closestComposed,
  composedContains,
  composedParentElement,
  deepQueryAll,
  deepWalk,
  isAriaHidden,
  isElementHidden,
  isOverlayElement,
} from './dom';
import type { RawCandidate, ScopeAlternative } from './types';

/** Controlli, navigazione e aree non informative: mai candidati automatici. */
const CONTROL_CONTEXT =
  'button, [role="button"], [role="menu"], [role="menuitem"], [role="toolbar"], [role="navigation"], nav, header, footer, [role="banner"], [role="contentinfo"], [role="search"], form, select, [contenteditable="true"]';

/** Il testo di codice non è una visualizzazione renderizzata. */
const CODE_CONTEXT = 'code, [contenteditable="true"]';

const NON_CONTAINER_TAGS = new Set([
  'svg',
  'canvas',
  'img',
  'iframe',
  'script',
  'style',
  'link',
  'meta',
  'br',
  'hr',
  'input',
  'textarea',
  'select',
  'option',
  'button',
  'a',
  'title',
  'desc',
  'defs',
]);

const HTML_HINT_ATTRIBUTES = [
  'class',
  'id',
  'data-testid',
  'data-chart',
  'data-chart-type',
  'data-visualization',
  'aria-roledescription',
  'aria-label',
  'role',
];

const MAX_IFRAME_DEPTH = 2;
const ASSISTANT_CONTEXT = '[data-message-author-role="assistant"], [data-turn="assistant"]';
const USER_CONTEXT = '[data-message-author-role="user"], [data-turn="user"]';
const PAGE_CHROME = 'nav, header, footer, [role="navigation"], [role="toolbar"], [data-testid*="sidebar"], #sidebar';
const VISUAL_TAGS = new Set(['img', 'svg', 'canvas', 'object', 'embed', 'iframe']);

export interface DetectOptions {
  /** Permette di disattivare il rilevamento delle immagini raster. */
  includeImages?: boolean;
}

interface DetectionContext {
  raw: RawCandidate[];
  seen: Set<Element>;
  includeImages: boolean;
}

export function detectCandidates(doc: Document = document, options: DetectOptions = {}): RawCandidate[] {
  const context: DetectionContext = {
    raw: [],
    seen: new Set<Element>(),
    includeImages: options.includeImages ?? true,
  };
  const topRoots = doc === document ? determineScanRoots(doc) : [doc.documentElement];
  collectFromDocument(context, doc, topRoots, 0);

  // I portal e le anteprime possono coesistere con grafici dentro i messaggi.
  // Non estendere il rilevamento dei wrapper HTML al resto della pagina.
  if (topRoots.length && !topRoots.includes(doc.documentElement)) {
    deepWalk(doc.documentElement, (element) => {
      if (context.seen.has(element) || !VISUAL_TAGS.has(element.localName.toLowerCase())) return;
      if (tokenizeName(element.getAttribute('class')).includes('sidebar')) return;
      context.seen.add(element);
      const candidate = classifyElement(context, element, doc.documentElement, 0);
      if (candidate) context.raw.push(candidate);
    });
  }

  return selectVisualCandidates(context.raw);
}

const MESSAGE_BOUNDARY = `${ASSISTANT_CONTEXT}, ${USER_CONTEXT}, [data-message-id], [data-testid^="conversation-turn"], main, article, body, html, .markdown, .prose`;
const FIGURE = 'figure, [role="figure"], [role="img"], [data-chart], [data-visualization], [data-diagram]';
const HEADING = 'h1,h2,h3,h4,h5,h6,figcaption,[role="heading"]';

// I nomi delle classi di ChatGPT cambiano. Risaliamo dai nodi disegnati al
// pannello che li presenta insieme, senza attraversare i confini del turno.
function panelAncestors(element: Element): Element[] {
  const result: Element[] = [];
  for (let node = composedParentElement(element); node; node = composedParentElement(node)) {
    if (node.matches(MESSAGE_BOUNDARY)) break;
    if (node.matches('div, section, aside, fieldset, figure, [role="group"], [role="img"]')) result.push(node);
  }
  return result;
}

function hasPanelFrame(element: Element): boolean {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  if (!style || style.display === 'contents') return false;
  return parseFloat(style.borderTopWidth) > 0 || style.boxShadow !== 'none' ||
    (style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent');
}

function panelCandidate(element: Element, parts: RawCandidate[], known?: RawCandidate): RawCandidate | null {
  if (!isGenerallyEligible(element) || element.matches(CONTROL_CONTEXT)) return null;
  const semantic = element.matches(FIGURE);
  const framed = hasPanelFrame(element);
  const heading = element.querySelector(HEADING);
  const multiple = parts.length > 1;
  if (!semantic && !framed && !known && !heading && !multiple) return null;
  const rect = element.getBoundingClientRect();
  if (!hasSubstantialSize(rect.width, rect.height, 'html')) return null;
  // Non unire testo della risposta, gallerie o immagini apribili con la
  // relativa interfaccia di ChatGPT. Un figcaption appartiene alla figura.
  if (element.querySelector('article, pre, blockquote, [data-message-author-role], [data-turn], [role="list"], [aria-roledescription="carousel"]')) return null;
  const branches = new Set<Element>();
  for (const part of parts) {
    if (part.variant === 'mermaid' || (!multiple && closestComposed(part.element, 'button, [role="button"]', element))) return null;
    let branch = part.element;
    for (let parent = composedParentElement(branch); parent && parent !== element; parent = composedParentElement(branch)) {
      branch = parent;
    }
    branches.add(branch);
  }
  const siblings = Array.from(element.children).filter((child) => !branches.has(child));
  const labels = siblings.filter((child) => !child.matches('script,style,button,[role="toolbar"]') &&
    child.textContent?.trim() && !isElementHidden(child));
  const prose = labels.filter((child) => child.matches('p,ul,ol,table'));
  if (!semantic && prose.length && (!framed || prose.length > 1 || prose[0]!.textContent!.length > 180)) return null;
  if (!semantic && !known && !heading) {
    // Non aggregare immagini vicine solo per la presenza di un flex/grid.
    if (multiple && !framed && !labels.length) return null;
    if (!multiple && (!framed || labels.length === prose.length)) return null;
  }
  const label = accessibleLabel(element) || heading?.textContent?.trim() || labels[0]?.textContent?.trim();
  return {
    element, kind: 'html', vector: false, limitation: 'capture-only', scopeRole: 'wrapper',
    label: label?.slice(0, 100) || known?.label || 'Grafico',
  };
}

/** Una sola barra per pannello. Un insieme di schede indipendenti non è un grafico. */
function selectVisualCandidates(raw: RawCandidate[]): RawCandidate[] {
  const byElement = new Map(raw.map((candidate) => [candidate.element, candidate]));
  const leaves = raw.filter((candidate) => candidate.kind !== 'html' ||
    !raw.some((other) => composedContains(candidate.element, other.element)));
  const ancestors = new Map<RawCandidate, Element[]>();
  const members = new Map<Element, RawCandidate[]>();
  for (const leaf of leaves) {
    const chain = panelAncestors(leaf.element);
    ancestors.set(leaf, chain);
    for (const node of chain) {
      const parts = members.get(node) ?? [];
      parts.push(leaf);
      members.set(node, parts);
    }
  }
  const panels = new Map<Element, RawCandidate>();
  for (const [node, parts] of members) {
    if (parts.some((part) => part.kind === 'html' || part.kind === 'iframe')) continue;
    const panel = panelCandidate(node, parts, byElement.get(node));
    if (panel) panels.set(node, panel);
  }
  // Una figura o card autonoma non deve essere riassorbita dalla griglia,
  // nemmeno se lo streaming aggiunge un secondo SVG solo a una delle card.
  for (const node of panels.keys()) {
    if (!node.matches(FIGURE) && !(hasPanelFrame(node) && node.querySelector(HEADING))) continue;
    const parts = members.get(node)!;
    for (const outer of ancestors.get(parts[0]!)!) {
      if (members.get(outer)!.length > parts.length) panels.delete(outer);
    }
  }
  const selected: RawCandidate[] = [];
  const used = new Set<Element>();
  for (const leaf of leaves) {
    const chain = ancestors.get(leaf)!;
    const choices = chain.map((node) => panels.get(node)).filter((item) => item !== undefined);
    const chosen = choices.at(-1) ?? leaf;
    if (used.has(chosen.element)) continue;
    used.add(chosen.element);
    const options: ScopeAlternative[] = [];
    if (chosen !== leaf && members.get(chosen.element)!.length === 1) {
      options.push({ ...leaf, role: 'graphic' });
    } else if (chosen !== leaf && choices.length > 1) {
      const inner = choices.slice(0, -1).reverse().find((item) =>
        members.get(item.element)!.length === members.get(chosen.element)!.length && hasPanelFrame(item.element));
      if (inner) options.push({ ...inner, role: 'graphic' });
    }
    for (const node of chain) {
      const outer = byElement.get(node);
      if (outer?.kind !== 'html' || !composedContains(node, chosen.element)) continue;
      options.push({ ...outer, role: chosen === leaf && !options.length && leaf.kind !== 'html' ? 'wrapper' : 'container' });
    }
    selected.push({ ...chosen, scopeRole: chosen.kind === 'html' ? 'wrapper' : 'graphic', scopeOptions: options });
  }
  return selected;
}

/**
 * Prima le risposte; se manca il markup dei turni, riconosce anche le
 * conversazioni in sola lettura senza composer. Esclude la landing pubblica.
 * Su altri host (fixture, test) si analizza il documento.
 */
function getAssistantRoots(doc: Document): Element[] {
  return deepQueryAll(doc, ASSISTANT_CONTEXT).filter(
    (element) => !isOverlayElement(element),
  );
}

export function determineScanRoots(doc: Document): Element[] {
  const assistants = getAssistantRoots(doc);
  if (assistants.length > 0) return assistants;
  const isConversation = /\/(?:c|share)\/[^/]+/.test(doc.location?.pathname ?? '');
  if (isChatGptHost(doc.location?.hostname ?? '') && !hasComposer(doc) && !isConversation) return [];
  return doc.documentElement ? [doc.documentElement] : [];
}

function isChatGptHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'chatgpt.com' || host.endsWith('.chatgpt.com') || host === 'chat.openai.com';
}

function hasComposer(doc: Document): boolean {
  return !!doc.querySelector(
    '#prompt-textarea, form[data-type="unified-composer"], [contenteditable="true"][data-lexical-editor="true"], main [contenteditable="true"], main textarea',
  );
}

function collectFromDocument(
  context: DetectionContext,
  doc: Document,
  scanRoots: Element[],
  depth: number,
): RawCandidate[] {
  const collected: RawCandidate[] = [];
  for (const scanRoot of scanRoots) {
    deepWalk(scanRoot, (element) => {
      if (context.seen.has(element)) return;
      if (isOverlayElement(element)) return;
      if (element.ownerDocument !== doc) return;
      context.seen.add(element);
      const candidate = classifyElement(context, element, scanRoot, depth);
      if (candidate) {
        context.raw.push(candidate);
        collected.push(candidate);
      }
    });
  }
  return collected;
}

function hasAncestorMatching(element: Element, selector: string, stopAt: Element): Element | null {
  let current = composedParentElement(element);
  while (current) {
    if (current.matches(selector)) return current;
    if (current === stopAt) return null;
    current = composedParentElement(current);
  }
  return null;
}

// Le miniature in griglie e i grafici verticali possono essere più stretti
// della soglia generica. Mantieni la soglia prudente fuori dalle risposte.
function hasContentSize(element: Element, rect: DOMRect, kind: 'svg' | 'image'): boolean {
  return hasSubstantialSize(rect.width, rect.height, kind) ||
    (((rect.width >= 80 && rect.height >= 80) || (rect.width >= 180 && rect.height >= 48)) &&
      !!closestComposed(element, ASSISTANT_CONTEXT));
}

function classifyElement(
  context: DetectionContext,
  element: Element,
  scanRoot: Element,
  depth: number,
): RawCandidate | null {
  const tag = element.localName.toLowerCase();

  if (VISUAL_TAGS.has(tag)) {
    if (closestComposed(element, USER_CONTEXT)) return null;
    if (depth === 0 && scanRoot === element.ownerDocument.documentElement && closestComposed(element, PAGE_CHROME)) return null;
  }

  if (tag === 'svg') {
    if (hasAncestorMatching(element, 'svg', scanRoot)) return null;
    // L'SVG del grafico può essere dentro un <button>/<a> (anteprima
    // cliccabile di ChatGPT o wrapper di librerie): non va escluso come un
    // controllo. Anche aria-hidden viene ignorato perché molte librerie lo
    // impostano su SVG visibili; le soglie e il filtro decorativo escludono
    // comunque icone e SVG nascosti (display/visibility/opacity).
    if (!element.isConnected || isElementHidden(element)) return null;
    if (closestComposed(element, CODE_CONTEXT, scanRoot)) return null;
    if (hasDecorativeContext(element, scanRoot)) return null;
    const rect = element.getBoundingClientRect();
    if (!hasContentSize(element, rect, 'svg')) return null;
    const insideMermaidContainer =
      hasAncestorMatching(element, '.mermaid, [data-processed="true"], [data-mermaid]', scanRoot) !== null ||
      tokenizeName(element.getAttribute('class')).includes('mermaid') ||
      tokenizeName(element.id).includes('mermaid');
    const mermaid = isMermaidSvg({
      id: element.id,
      className: element.getAttribute('class'),
      roleDescription: element.getAttribute('aria-roledescription'),
      insideMermaidContainer,
    });
    return {
      element,
      kind: 'svg',
      vector: true,
      label: accessibleLabel(element) || (mermaid ? 'Diagramma Mermaid' : 'Grafico SVG'),
      ...(mermaid ? { variant: 'mermaid' as const } : {}),
    };
  }

  if (tag === 'canvas') {
    if (!isGenerallyEligible(element)) return null;
    if (closestComposed(element, CODE_CONTEXT, scanRoot)) return null;
    if (closestComposed(element, CONTROL_CONTEXT, scanRoot)) return null;
    if (hasDecorativeContext(element, scanRoot)) return null;
    const canvas = element as HTMLCanvasElement;
    if (!(canvas.width > 0) || !(canvas.height > 0)) return null;
    const rect = element.getBoundingClientRect();
    if (!hasSubstantialSize(rect.width, rect.height, 'canvas')) return null;
    return {
      element,
      kind: 'canvas',
      vector: false,
      label: accessibleLabel(element) || 'Grafico Canvas',
    };
  }

  if (tag === 'img') {
    if (!context.includeImages) return null;
    // Le immagini contenuto possono essere marcate aria-hidden o
    // role=presentation da wrapper React: decide la dimensione + il filtro
    // decorativo (icone/avatar/loghi restano esclusi).
    if (!element.isConnected || isElementHidden(element)) return null;
    if (closestComposed(element, CODE_CONTEXT, scanRoot)) return null;
    if (hasDecorativeContext(element, scanRoot, true)) return null;
    const image = element as HTMLImageElement;
    if (image.complete && image.naturalWidth === 0 && image.naturalHeight === 0) return null;
    const rect = element.getBoundingClientRect();
    if (!hasContentSize(element, rect, 'image')) return null;
    const vectorUrl = svgSourceUrl(image.currentSrc || image.getAttribute('src') || '', image.ownerDocument.baseURI);
    if (vectorUrl) {
      return {
        element,
        kind: 'svg',
        vector: true,
        vectorUrl,
        label: accessibleLabel(element) || 'Grafico SVG',
      };
    }
    return {
      element,
      kind: 'image',
      vector: false,
      label: accessibleLabel(element) || 'Immagine',
    };
  }

  if (tag === 'object' || tag === 'embed') {
    if (!isGenerallyEligible(element)) return null;
    if (closestComposed(element, CODE_CONTEXT, scanRoot)) return null;
    if (hasDecorativeContext(element, scanRoot)) return null;
    const rawSrc =
      tag === 'object'
        ? (element.getAttribute('data') ?? element.getAttribute('src') ?? '')
        : (element.getAttribute('src') ?? '');
    const type = (element.getAttribute('type') ?? '').toLowerCase();
    const vectorUrl = svgSourceUrl(rawSrc, element.ownerDocument.baseURI, type.includes('svg'));
    if (!vectorUrl) return null;
    const rect = element.getBoundingClientRect();
    if (!hasContentSize(element, rect, 'svg')) return null;
    return {
      element,
      kind: 'svg',
      vector: true,
      vectorUrl,
      label: accessibleLabel(element) || 'Grafico SVG',
    };
  }

  if (tag === 'iframe') {
    if (!isGenerallyEligible(element)) return null;
    if (closestComposed(element, CODE_CONTEXT, scanRoot)) return null;
    if (closestComposed(element, CONTROL_CONTEXT, scanRoot)) return null;
    if (hasDecorativeContext(element, scanRoot)) return null;
    const rect = element.getBoundingClientRect();
    if (!hasSubstantialSize(rect.width, rect.height, 'iframe')) return null;
    return classifyIframe(context, element as HTMLIFrameElement, depth);
  }

  // Contenitori HTML / CSS / custom element.
  if (NON_CONTAINER_TAGS.has(tag) || element.namespaceURI === 'http://www.w3.org/2000/svg') return null;
  let hinted = false;
  for (const attribute of HTML_HINT_ATTRIBUTES) {
    if (isChartHint(element.getAttribute(attribute))) {
      hinted = true;
      break;
    }
  }
  if (!hinted) return null;
  if (element.childElementCount === 0) return null;
  if (closestComposed(element, USER_CONTEXT)) return null;
  if (!isGenerallyEligible(element)) return null;
  if (closestComposed(element, CODE_CONTEXT, scanRoot)) return null;
  if (closestComposed(element, CONTROL_CONTEXT, scanRoot)) return null;
  if (hasDecorativeContext(element, scanRoot)) return null;
  const rect = element.getBoundingClientRect();
  if (!hasSubstantialSize(rect.width, rect.height, 'html')) return null;
  return {
    element,
    kind: 'html',
    vector: false,
    label: accessibleLabel(element) || 'Visualizzazione HTML',
    limitation: 'capture-only',
  };
}

function classifyIframe(
  context: DetectionContext,
  iframe: HTMLIFrameElement,
  depth: number,
): RawCandidate | null {
  const hint = isChartLikeIframe({
    title: iframe.getAttribute('title'),
    ariaLabel: iframe.getAttribute('aria-label'),
    name: iframe.getAttribute('name'),
    className: iframe.getAttribute('class'),
    id: iframe.id,
    src: iframe.getAttribute('src'),
    dataTestId: iframe.getAttribute('data-testid'),
    dataChart: iframe.getAttribute('data-cge-chart') ?? iframe.getAttribute('data-chart'),
  });
  const label = iframe.getAttribute('title') || iframe.getAttribute('aria-label') || 'Visualizzazione in iframe';
  // Un iframe dentro una risposta dell'assistente è quasi sempre un contenuto
  // incorporato/visualizzazione (artifact HTML, widget, canvas): viene
  // considerato candidato anche senza titolo o classe parlanti.
  const insideAssistant = closestComposed(iframe, ASSISTANT_CONTEXT) !== null;

  let innerDoc: Document | null = null;
  try {
    innerDoc = iframe.contentDocument;
  } catch {
    innerDoc = null;
  }

  if (innerDoc) {
    let innerCandidates: RawCandidate[] = [];
    if (depth < MAX_IFRAME_DEPTH && innerDoc.documentElement) {
      innerCandidates = collectFromDocument(context, innerDoc, [innerDoc.documentElement], depth + 1);
    }
    // Il documento interno ha già prodotto i suoi candidati. Non aggiungere
    // una seconda barra al frame; se si svuota verrà rivalutato al prossimo scan.
    if (innerCandidates.length > 0) return null;
    if (hint || insideAssistant) {
      return {
        element: iframe,
        kind: 'iframe',
        vector: false,
        label: label || 'Visualizzazione in iframe',
        limitation: 'capture-only',
      };
    }
    return null;
  }

  // Cross-origin: il documento non è accessibile. È un candidato se il
  // contenitore si presenta come grafico/anteprima oppure se si trova in una
  // risposta dell'assistente; l'export sarà una cattura visibile.
  if (!hint && !insideAssistant) return null;
  return {
    element: iframe,
    kind: 'iframe',
    vector: false,
    label,
    limitation: 'cross-origin',
    limitationDetail:
      'Iframe cross-origin: esportazione solo tramite cattura dell’area visibile; SVG non disponibile.',
  };
}

function isGenerallyEligible(element: Element): boolean {
  if (!element.isConnected) return false;
  if (isElementHidden(element)) return false;
  if (isAriaHidden(element)) return false;
  return true;
}

function accessibleLabel(element: Element): string {
  const aria = element.getAttribute('aria-label');
  if (aria && aria.trim()) return aria.trim();
  if (element.localName.toLowerCase() === 'img') {
    const alt = element.getAttribute('alt');
    if (alt && alt.trim()) return alt.trim();
  }
  if (element.localName.toLowerCase() === 'svg') {
    for (const child of Array.from(element.children)) {
      if (child.localName.toLowerCase() === 'title') {
        const text = child.textContent?.trim();
        if (text) return text;
      }
    }
    let ancestor = composedParentElement(element);
    let depth = 0;
    while (ancestor && depth < 3) {
      const ancestorLabel = ancestor.getAttribute('aria-label')?.trim();
      if (ancestorLabel && !isDecorativeLabel(ancestorLabel)) return ancestorLabel;
      ancestor = composedParentElement(ancestor);
      depth += 1;
    }
  }
  return '';
}

/** Riconosce una sorgente immagine che contiene un SVG (data URL, .svg, ?format=svg). */
export function svgSourceUrl(raw: string, baseURI: string, forceSvgType = false): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^data:image\/svg\+xml/i.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed, baseURI);
    if (!['http:', 'https:', 'blob:', 'file:'].includes(url.protocol)) return null;
    const path = url.pathname.toLowerCase();
    if (forceSvgType || path.endsWith('.svg')) return url.href;
    if (/svg/i.test(url.searchParams.get('format') ?? '')) return url.href;
    if (/svg/i.test(url.searchParams.get('type') ?? '')) return url.href;
    if (/image\/svg\+xml/i.test(url.searchParams.get('mime') ?? '')) return url.href;
  } catch {
    return null;
  }
  return null;
}

function hasDecorativeContext(element: Element, scanRoot: Element, includeImageSrc = false): boolean {
  const inReply = VISUAL_TAGS.has(element.localName) && !!closestComposed(element, ASSISTANT_CONTEXT);
  let current: Element | null = element;
  let depth = 0;
  while (current && depth <= 4) {
    for (const attribute of ['class', 'id', 'data-testid', 'data-icon']) {
      if (isDecorativeName(current.getAttribute(attribute))) return true;
    }
    for (const attribute of ['aria-label', 'alt', 'title', 'name']) {
      const label = current.getAttribute(attribute);
      // Una descrizione come «Generated image: logo for a bakery» non è
      // un'etichetta UI. Classi, identificatori e nomi brevi restano filtrati.
      if (isDecorativeLabel(label) && (!inReply || tokenizeName(label).length <= 2)) return true;
    }
    if (includeImageSrc && depth === 0) {
      const src = current.getAttribute('src');
      if (src) {
        try {
          const url = new URL(src, current.ownerDocument.baseURI);
          if (/^https?:$/.test(url.protocol) && isDecorativeName(url.pathname)) return true;
        } catch {
          // src non valido: ignora
        }
      }
    }
    if (current === scanRoot) break;
    current = composedParentElement(current);
    depth += 1;
  }
  return false;
}
