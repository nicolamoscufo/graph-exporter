import {
  hasSubstantialSize,
  isChartHint,
  isChartLikeIframe,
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
import type { RawCandidate } from './types';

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
}

export function detectCandidates(doc: Document = document, options: DetectOptions = {}): RawCandidate[] {
  const context: DetectionContext = {
    raw: [],
    seen: new Set<Element>(),
    includeImages: options.includeImages ?? true,
  };
  const topRoots = doc === document ? determineScanRoots(doc) : doc.documentElement ? [doc.documentElement] : [];
  collectFromDocument(context, doc, topRoots, 0);

  // Se un contenitore contiene già un candidato più specifico (SVG, canvas,
  // immagine, iframe o contenitore più interno), vince il discendente.
  return context.raw.filter(
    (candidate) =>
      !context.raw.some(
        (other) => other !== candidate && composedContains(candidate.element, other.element),
      ),
  );
}

/**
 * Su ChatGPT si analizzano solo i messaggi dell'assistente. Se i contenitori
 * non sono ancora presenti (DOM cambiato) si usa il documento, ma solo quando
 * esiste un composer: nella landing page pubblica non si mostrano toolbar.
 * Su altri host (fixture, test) si analizza il documento.
 */
export function determineScanRoots(doc: Document): Element[] {
  const assistants = deepQueryAll(doc, '[data-message-author-role="assistant"]').filter(
    (element) => !isOverlayElement(element),
  );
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
      if (element.id === 'cge-root' || isOverlayElement(element)) return;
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
    if (!context.includeImages) return null;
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
      if (hint) {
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
    if (hint) {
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

  // Cross-origin: il documento non è accessibile. È un candidato solo se il
  // contenitore si presenta come grafico; l'export sarà una cattura visibile.
  if (!hint) return null;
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
    const attributes = ['class', 'id', 'aria-label', 'alt', 'title', 'data-testid', 'data-icon', 'name'];
    for (const attribute of attributes) {
      if (isDecorativeName(current.getAttribute(attribute))) return true;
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
