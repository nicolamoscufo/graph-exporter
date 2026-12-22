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

export interface DetectOptions {
  /** Permette di disattivare il rilevamento delle immagini raster. */
  includeImages?: boolean;
}

interface DetectionContext {
  raw: RawCandidate[];
  seen: Set<Element>;
  includeImages: boolean;
  /** Nel fallback fuori dai messaggi assistant si ignorano le immagini sparse. */
  skipImages: boolean;
}

export function detectCandidates(doc: Document = document, options: DetectOptions = {}): RawCandidate[] {
  const context: DetectionContext = {
    raw: [],
    seen: new Set<Element>(),
    includeImages: options.includeImages ?? true,
    skipImages: false,
  };
  const isTopDocument = doc === document;
  const assistantRoots = isTopDocument ? getAssistantRoots(doc) : [];
  const scanningOnlyAssistants = assistantRoots.length > 0;
  const topRoots = isTopDocument
    ? scanningOnlyAssistants
      ? assistantRoots
      : determineScanRoots(doc)
    : doc.documentElement
      ? [doc.documentElement]
      : [];
  collectFromDocument(context, doc, topRoots, 0);

  // Se i messaggi dell'assistente non contengono nulla di esportabile, cerca
  // anche fuori da essi: anteprime Canvas/artifact, pannelli laterali o portal
  // collegati alla risposta. Le immagini raster sparse vengono ignorate in
  // questo fallback per non rilevare allegati dell'utente o elementi di UI.
  if (scanningOnlyAssistants && context.raw.length === 0 && doc.documentElement) {
    context.skipImages = true;
    collectFromDocument(context, doc, [doc.documentElement], 0);
  }

  return selectVisualCandidates(context.raw);
}

/** Attributi strutturali che indicano un vero contenitore di visualizzazione. */
const STRUCTURAL_HINT_ATTRIBUTES = [
  'class',
  'id',
  'data-testid',
  'data-chart',
  'data-chart-type',
  'data-visualization',
  'aria-roledescription',
];

function hasStructuralChartHint(element: Element): boolean {
  return STRUCTURAL_HINT_ATTRIBUTES.some((attribute) => isChartHint(element.getAttribute(attribute)));
}

function isMermaidWrapper(element: Element): boolean {
  try {
    return element.matches('.mermaid, [data-processed="true"], [data-mermaid]');
  } catch {
    return false;
  }
}

/**
 * Sceglie i candidati visibili all'utente partendo da tutti quelli grezzi.
 *
 * - Un wrapper HTML con indizio strutturale (es. `.chart-container`,
 *   `.recharts-wrapper`, `.js-plotly-plot`, `[data-visualization]`) che
 *   contiene una sola visualizzazione "core" viene preferito a quest'ultima:
 *   il PNG/copia cattura tutto il wrapper (titolo, etichette, legenda, bordi,
 *   sfondo, pulsanti), mentre l'eventuale SVG interno resta disponibile per
 *   "Scarica SVG". Se i wrapper sono annidati si sceglie il più esterno che
 *   non contenga prosa fuori dal wrapper interno (di solito la card del
 *   grafico), così non si includono paragrafi o elementi di pagina estranei.
 * - Se il wrapper contiene più visualizzazioni (es. una dashboard), non
 *   assorbe nulla: ogni grafico resta un candidato separato.
 * - I contenitori Mermaid continuano a preferire l'SVG vettoriale interno.
 * - I wrapper senza indizi strutturali (es. una semplice card con caption)
 *   non vengono inventati: resta il candidato più specifico.
 * - Un contenitore che contiene altri candidati (iframe, wrapper multi-grafico)
 *   viene scartato in favore dei suoi discendenti.
 */
function selectVisualCandidates(raw: RawCandidate[]): RawCandidate[] {
  const descendants = new Map<RawCandidate, RawCandidate[]>();
  for (const candidate of raw) {
    descendants.set(
      candidate,
      raw.filter((other) => other !== candidate && composedContains(candidate.element, other.element)),
    );
  }

  const isContainerWrapper = (candidate: RawCandidate): boolean =>
    candidate.kind === 'html' && (descendants.get(candidate)?.length ?? 0) > 0;

  const containsMermaid = (candidate: RawCandidate): boolean =>
    candidate.variant === 'mermaid' ||
    (descendants.get(candidate) ?? []).some((descendant) => descendant.variant === 'mermaid');

  const coreVisuals = (candidate: RawCandidate): RawCandidate[] =>
    (descendants.get(candidate) ?? []).filter((descendant) => !isContainerWrapper(descendant));

  const absorbing = new Set<RawCandidate>();
  for (const candidate of raw) {
    if (candidate.kind !== 'html') continue;
    if (!hasStructuralChartHint(candidate.element)) continue;
    if (isMermaidWrapper(candidate.element) || containsMermaid(candidate)) continue;
    if (coreVisuals(candidate).length === 1) absorbing.add(candidate);
  }

  // Tra wrapper annidati con un solo core si parte dal più esterno, ma se
  // questo contiene prosa (paragrafi, liste, tabelle, ...) FUORI dal wrapper
  // interno, si scende in quest'ultimo: evita di catturare testo o elementi
  // di pagina che stanno oltre la card del grafico, mantenendo invece titolo,
  // etichette e footer della card stessa.
  const directAbsorbingChildren = (wrapper: RawCandidate): RawCandidate[] =>
    [...absorbing].filter(
      (child) =>
        child !== wrapper &&
        composedContains(wrapper.element, child.element) &&
        ![...absorbing].some(
          (middle) =>
            middle !== wrapper &&
            middle !== child &&
            composedContains(wrapper.element, middle.element) &&
            composedContains(middle.element, child.element),
        ),
    );

  const PROSE_SELECTOR = 'p, article, blockquote, pre, ul, ol, dl, table';
  const hasProseOutsideChild = (wrapper: RawCandidate, child: RawCandidate): boolean => {
    for (const element of deepQueryAll(wrapper.element, PROSE_SELECTOR)) {
      if (element === wrapper.element) continue;
      if (composedContains(child.element, element)) continue;
      if (isElementHidden(element)) continue;
      if ((element.textContent ?? '').trim().length >= 12) return true;
    }
    return false;
  };

  const preferredAbsorbing = new Set<RawCandidate>();
  const frontier: RawCandidate[] = [...absorbing].filter(
    (candidate) =>
      ![...absorbing].some(
        (other) => other !== candidate && composedContains(other.element, candidate.element),
      ),
  );
  const visitedAbsorbing = new Set<RawCandidate>();
  while (frontier.length > 0) {
    const wrapper = frontier.shift()!;
    if (visitedAbsorbing.has(wrapper)) continue;
    visitedAbsorbing.add(wrapper);
    const children = directAbsorbingChildren(wrapper);
    if (children.length === 0) {
      preferredAbsorbing.add(wrapper);
    } else if (children.length === 1 && !hasProseOutsideChild(wrapper, children[0]!)) {
      preferredAbsorbing.add(wrapper);
    } else {
      frontier.push(...children);
    }
  }

  const insideAbsorbing = (candidate: RawCandidate): boolean =>
    [...preferredAbsorbing].some(
      (wrapper) => wrapper !== candidate && composedContains(wrapper.element, candidate.element),
    );

  const asContainerAlternative = (wrapper: RawCandidate): ScopeAlternative => ({
    element: wrapper.element,
    kind: 'html',
    vector: false,
    label: wrapper.label || 'Contenitore esterno',
    limitation: 'capture-only',
    role: 'container',
  });

  const asGraphicAlternative = (candidate: RawCandidate): ScopeAlternative => {
    const alternative: ScopeAlternative = {
      element: candidate.element,
      kind: candidate.kind,
      vector: candidate.vector,
      label: candidate.label,
      role: 'graphic',
    };
    if (candidate.vectorElement) alternative.vectorElement = candidate.vectorElement;
    if (candidate.variant) alternative.variant = candidate.variant;
    if (candidate.limitation) alternative.limitation = candidate.limitation;
    if (candidate.limitationDetail) alternative.limitationDetail = candidate.limitationDetail;
    return alternative;
  };

  const outerHtmlWrappers = (element: Element): RawCandidate[] => {
    const seen = new Set<Element>();
    const wrappers: RawCandidate[] = [];
    for (const other of raw) {
      if (other.kind !== 'html' || other.element === element) continue;
      if (!composedContains(other.element, element) || seen.has(other.element)) continue;
      seen.add(other.element);
      wrappers.push(other);
    }
    // Dal più vicino al più esterno: la toolbar mostra per prima l'alternativa
    // più aderente al candidato.
    wrappers.sort((a, b) => {
      const aContainsB = composedContains(a.element, b.element) ? 1 : 0;
      const bContainsA = composedContains(b.element, a.element) ? -1 : 0;
      return aContainsB + bContainsA;
    });
    return wrappers;
  };

  const selected: RawCandidate[] = [];
  for (const candidate of raw) {
    if (preferredAbsorbing.has(candidate)) {
      const core = coreVisuals(candidate)[0]!;
      const composite: RawCandidate = {
        element: candidate.element,
        kind: 'html',
        vector: false,
        label: candidate.label || core.label,
        limitation: 'capture-only',
        scopeRole: 'wrapper',
      };
      if (core.variant) composite.variant = core.variant;
      const vectorSource = core.kind === 'svg' ? (core.vectorElement ?? core.element) : undefined;
      if (core.vector && vectorSource) {
        composite.vector = true;
        composite.vectorElement = vectorSource;
      }
      const options: ScopeAlternative[] = [];
      if (core.element !== candidate.element) {
        options.push(asGraphicAlternative(core));
      }
      for (const wrapper of outerHtmlWrappers(candidate.element)) {
        options.push(asContainerAlternative(wrapper));
      }
      if (options.length > 0) composite.scopeOptions = options;
      selected.push(composite);
      continue;
    }
    if (absorbing.has(candidate)) continue;
    if (insideAbsorbing(candidate)) continue;
    if ((descendants.get(candidate)?.length ?? 0) > 0) continue;
    candidate.scopeRole = candidate.kind === 'html' ? 'wrapper' : 'graphic';
    const containerOptions = outerHtmlWrappers(candidate.element).map(asContainerAlternative);
    if (containerOptions.length > 0) candidate.scopeOptions = containerOptions;
    selected.push(candidate);
  }
  return selected;
}

/**
 * Su ChatGPT si analizzano solo i messaggi dell'assistente. Se i contenitori
 * non sono ancora presenti (DOM cambiato) si usa il documento, ma solo quando
 * esiste un composer: nella landing page pubblica non si mostrano toolbar.
 * Su altri host (fixture, test) si analizza il documento.
 */
function getAssistantRoots(doc: Document): Element[] {
  return deepQueryAll(doc, '[data-message-author-role="assistant"]').filter(
    (element) => !isOverlayElement(element),
  );
}

export function determineScanRoots(doc: Document): Element[] {
  const assistants = getAssistantRoots(doc);
  if (assistants.length > 0) return assistants;
  if (isChatGptHost(doc.location?.hostname ?? '') && !hasComposer(doc)) return [];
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

function classifyElement(
  context: DetectionContext,
  element: Element,
  scanRoot: Element,
  depth: number,
): RawCandidate | null {
  const tag = element.localName.toLowerCase();

  if (tag === 'svg') {
    if (hasAncestorMatching(element, 'svg', scanRoot)) return null;
    if (!isGenerallyEligible(element)) return null;
    if (closestComposed(element, CODE_CONTEXT, scanRoot)) return null;
    if (closestComposed(element, CONTROL_CONTEXT, scanRoot)) return null;
    if (hasDecorativeContext(element, scanRoot)) return null;
    const rect = element.getBoundingClientRect();
    if (!hasSubstantialSize(rect.width, rect.height, 'svg')) return null;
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
    if (!context.includeImages || context.skipImages) return null;
    if (!isGenerallyEligible(element)) return null;
    if (closestComposed(element, CODE_CONTEXT, scanRoot)) return null;
    if (closestComposed(element, CONTROL_CONTEXT, scanRoot)) return null;
    if (element.getAttribute('role') === 'presentation' || element.getAttribute('role') === 'none') return null;
    if (hasDecorativeContext(element, scanRoot, true)) return null;
    const image = element as HTMLImageElement;
    if (image.complete && image.naturalWidth === 0 && image.naturalHeight === 0) return null;
    const rect = element.getBoundingClientRect();
    if (!hasSubstantialSize(rect.width, rect.height, 'image')) return null;
    return {
      element,
      kind: 'image',
      vector: false,
      label: accessibleLabel(element) || 'Immagine',
      limitation: 'capture-only',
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
  if (!isGenerallyEligible(element)) return null;
  if (closestComposed(element, CODE_CONTEXT, scanRoot)) return null;
  if (closestComposed(element, CONTROL_CONTEXT, scanRoot)) return null;
  if (hasDecorativeContext(element, scanRoot)) return null;
  let hinted = false;
  for (const attribute of HTML_HINT_ATTRIBUTES) {
    if (isChartHint(element.getAttribute(attribute))) {
      hinted = true;
      break;
    }
  }
  if (!hinted) return null;
  if (element.childElementCount === 0) return null;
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
  const insideAssistant = closestComposed(iframe, '[data-message-author-role="assistant"]') !== null;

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
    if (innerCandidates.length > 0) {
      if (hint || insideAssistant) {
        // Verrà scartato dal filtro dei contenitori perché contiene candidati
        // più specifici; resta utile se i figli vengono rimossi.
        return {
          element: iframe,
          kind: 'iframe',
          vector: false,
          label,
          limitation: 'capture-only',
        };
      }
      return null;
    }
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
  }
  return '';
}

function hasDecorativeContext(element: Element, scanRoot: Element, includeImageSrc = false): boolean {
  let current: Element | null = element;
  let depth = 0;
  while (current && depth <= 4) {
    for (const attribute of ['class', 'id', 'data-testid', 'data-icon']) {
      if (isDecorativeName(current.getAttribute(attribute))) return true;
    }
    for (const attribute of ['aria-label', 'alt', 'title', 'name']) {
      if (isDecorativeLabel(current.getAttribute(attribute))) return true;
    }
    if (includeImageSrc && depth === 0) {
      const src = current.getAttribute('src');
      if (src) {
        try {
          const url = new URL(src, current.ownerDocument.baseURI);
          if (isDecorativeName(url.pathname)) return true;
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
