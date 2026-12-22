import {
  boxFromEdges,
  boxFromRect,
  iframeContentOffset,
  VIEWPORT_TOLERANCE,
} from '../shared/geometry';
import { flattenBackgroundLayers, rgbaToCss } from '../shared/color';
import type { Box, Rgba } from '../shared/types';

export const OVERLAY_ID = 'cge-root';

const ELEMENT_NODE = 1;
const DOCUMENT_NODE = 9;
const DOCUMENT_FRAGMENT_NODE = 11;

export function isElement(node: unknown): node is Element {
  return !!node && typeof node === 'object' && 'nodeType' in node && (node as Node).nodeType === ELEMENT_NODE;
}

export function isDocument(node: Node | null | undefined): node is Document {
  return !!node && node.nodeType === DOCUMENT_NODE;
}

export function isShadowRoot(node: Node | null | undefined): node is ShadowRoot {
  return !!node && node.nodeType === DOCUMENT_FRAGMENT_NODE && 'host' in node;
}

export function isOverlayHost(el: Element): boolean {
  return el.id === OVERLAY_ID && el.hasAttribute('data-cge-root');
}

export function isOverlayElement(el: Element): boolean {
  const root = el.getRootNode();
  if (isElement(root)) return isOverlayHost(root);
  if (isShadowRoot(root)) return isOverlayHost(root.host);
  return isOverlayHost(el);
}

/**
 * Attraversa tutti gli elementi, incluendo gli open shadow root.
 * L'overlay dell'estensione e il suo Shadow DOM vengono ignorati.
 */
export function deepWalk(root: Document | ShadowRoot | Element, visit: (element: Element) => void): void {
  if (isElement(root)) {
    if (isOverlayHost(root)) return;
    visit(root);
  }
  const all = root.querySelectorAll('*');
  for (const element of all) {
    if (isOverlayHost(element)) continue;
    visit(element);
    const shadow = element.shadowRoot;
    if (shadow) deepWalk(shadow, visit);
  }
}

export function deepQueryAll(root: Document | ShadowRoot | Element, selector: string): Element[] {
  const found: Element[] = [];
  deepWalk(root, (element) => {
    if (element.matches(selector)) found.push(element);
  });
  return found;
}

/** Documenti di iframe same-origin accessibili, ricorsivamente (max 2 livelli). */
export function collectAccessibleFrameDocuments(doc: Document, out: Document[] = [], depth = 0): Document[] {
  if (depth > 2 || !doc.documentElement) return out;
  const iframes: HTMLIFrameElement[] = [];
  deepWalk(doc.documentElement, (element) => {
    if (element.localName.toLowerCase() === 'iframe') iframes.push(element as HTMLIFrameElement);
  });
  for (const iframe of iframes) {
    let inner: Document | null = null;
    try {
      inner = iframe.contentDocument;
    } catch {
      inner = null;
    }
    if (!inner?.documentElement) continue;
    out.push(inner);
    collectAccessibleFrameDocuments(inner, out, depth + 1);
  }
  return out;
}

/** Tutti gli open shadow root di un documento e degli iframe same-origin. */
export function collectOpenShadowRootsDeep(doc: Document): ShadowRoot[] {
  const roots: ShadowRoot[] = [];
  for (const targetDoc of [doc, ...collectAccessibleFrameDocuments(doc)]) {
    if (targetDoc.documentElement) collectOpenShadowRoots(targetDoc.documentElement, roots);
  }
  return roots;
}

export function collectOpenShadowRoots(root: Document | ShadowRoot | Element, out: ShadowRoot[] = []): ShadowRoot[] {
  if (isElement(root)) {
    if (isOverlayHost(root)) return out;
    if (root.shadowRoot) {
      out.push(root.shadowRoot);
      collectOpenShadowRoots(root.shadowRoot, out);
    }
  }
  for (const element of root.querySelectorAll('*')) {
    if (isOverlayHost(element)) continue;
    if (element.shadowRoot) {
      out.push(element.shadowRoot);
      collectOpenShadowRoots(element.shadowRoot, out);
    }
  }
  return out;
}

export function composedParentElement(element: Element): Element | null {
  if (element.parentElement) return element.parentElement;
  const parent = element.parentNode;
  if (isShadowRoot(parent)) return parent.host;
  return null;
}

export function closestComposed(element: Element, selector: string, stopAt?: Element | null): Element | null {
  let current: Element | null = element;
  while (current) {
    if (current.matches(selector)) return current;
    if (stopAt && current === stopAt) return null;
    current = composedParentElement(current);
  }
  return null;
}

/** "A contiene B" anche attraverso Shadow DOM aperti e iframe same-origin. */
export function composedContains(ancestor: Element, descendant: Element): boolean {
  if (ancestor === descendant) return false;
  let node: Node | null = descendant;
  let guard = 0;
  while (node && guard < 500) {
    guard += 1;
    if (node === ancestor) return true;
    if (isShadowRoot(node)) {
      node = node.host;
    } else if (isDocument(node)) {
      try {
        const frameElement: Element | null = node.defaultView ? node.defaultView.frameElement : null;
        node = frameElement;
      } catch {
        node = null;
      }
    } else {
      node = node.parentNode;
    }
  }
  return false;
}

export function localRect(element: Element): Box {
  return boxFromRect(element.getBoundingClientRect());
}

/** Rettangolo in coordinate viewport del documento top, attraverso iframe same-origin. */
export function getComposedRect(element: Element): Box {
  const rect = localRect(element);
  const doc = element.ownerDocument;
  if (doc === document) return rect;
  const win = doc.defaultView;
  if (!win) return rect;
  let frame: Element | null = null;
  try {
    frame = win.frameElement;
  } catch {
    frame = null;
  }
  if (!frame) return rect;
  const parentRect = getComposedRect(frame);
  const frameWin = frame.ownerDocument.defaultView;
  if (!frameWin) return rect;
  const style = frameWin.getComputedStyle(frame);
  const offset = iframeContentOffset(style);
  return {
    left: parentRect.left + offset.x + rect.left,
    top: parentRect.top + offset.y + rect.top,
    right: parentRect.left + offset.x + rect.right,
    bottom: parentRect.top + offset.y + rect.bottom,
    width: rect.width,
    height: rect.height,
  };
}

export function intersectBoxes(a: Box, b: Box): Box | null {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(a.right, b.right);
  const bottom = Math.min(a.bottom, b.bottom);
  if (right <= left || bottom <= top) return null;
  return boxFromEdges(left, top, right, bottom);
}

/**
 * Ritaglia un rettangolo (coordinate top) con i padding box degli antenati
 * che hanno overflow nascosto/scrollabile, così un elemento tagliato da un
 * contenitore `overflow:hidden` non viene considerato completamente visibile.
 */
function clipByOverflowAncestors(element: Element, initial: Box): Box | null {
  let rect: Box | null = initial;
  const clipWith = (start: Element | null): boolean => {
    let current = start;
    let guard = 0;
    while (current && rect && guard < 200) {
      guard += 1;
      const doc = current.ownerDocument;
      const win = doc.defaultView;
      if (win && current !== doc.documentElement && current !== doc.body) {
        const style = win.getComputedStyle(current);
        if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
          const composed = getComposedRect(current);
          const clip = boxFromEdges(
            composed.left + current.clientLeft,
            composed.top + current.clientTop,
            composed.left + current.clientLeft + current.clientWidth,
            composed.top + current.clientTop + current.clientHeight,
          );
          rect = intersectBoxes(rect, clip);
          if (!rect) return false;
        }
      }
      current = composedParentElement(current);
    }
    return rect !== null;
  };

  if (!clipWith(composedParentElement(element))) return null;

  // Antenati con overflow negli eventuali frame genitori.
  let doc = element.ownerDocument;
  let frameGuard = 0;
  while (doc !== document && frameGuard < 10) {
    frameGuard += 1;
    let frame: Element | null = null;
    try {
      frame = doc.defaultView?.frameElement ?? null;
    } catch {
      frame = null;
    }
    if (!frame) break;
    if (!clipWith(composedParentElement(frame))) return null;
    doc = frame.ownerDocument;
  }
  return rect;
}

/**
 * Porzione visibile del rettangolo dell'elemento, ritagliata da viewport,
 * antenati con overflow e viewport degli iframe same-origin attraversati.
 */
export function getVisibleComposedRect(element: Element): Box | null {
  let rect = getComposedRect(element);
  const topWin = document.defaultView;
  if (!topWin) return null;
  rect = intersectBoxes(rect, boxFromEdges(0, 0, topWin.innerWidth, topWin.innerHeight))!;
  if (!rect) return null;
  const clippedByAncestors = clipByOverflowAncestors(element, rect);
  if (!clippedByAncestors) return null;
  rect = clippedByAncestors;

  const doc = element.ownerDocument;
  if (doc === document) return rect;
  let win: Window | null = doc.defaultView;
  let guard = 0;
  while (win && guard < 10) {
    guard += 1;
    let frame: Element | null = null;
    try {
      frame = win.frameElement;
    } catch {
      frame = null;
    }
    if (!frame) break;
    const frameRect = getComposedRect(frame);
    const frameWin = frame.ownerDocument.defaultView;
    if (!frameWin) break;
    const offset = iframeContentOffset(frameWin.getComputedStyle(frame));
    const clip = boxFromRect({
      left: frameRect.left + offset.x,
      top: frameRect.top + offset.y,
      width: win.innerWidth,
      height: win.innerHeight,
    });
    const clipped = intersectBoxes(rect, clip);
    if (!clipped) return null;
    rect = clipped;
    win = frameWin;
    if (frameWin === topWin) break;
  }
  return rect;
}

export function getWindowStyle(element: Element): CSSStyleDeclaration | null {
  const win = element.ownerDocument.defaultView;
  return win ? win.getComputedStyle(element) : null;
}

export function isElementHidden(element: Element): boolean {
  const style = getWindowStyle(element);
  if (!style) return true;
  if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return true;
  // L'opacity non è ereditata: va moltiplicata lungo gli antenati compositi.
  let cumulativeOpacity = 1;
  let current: Element | null = element;
  let guard = 0;
  while (current && guard < 100) {
    guard += 1;
    const currentStyle = getWindowStyle(current);
    if (currentStyle) {
      const opacity = Number.parseFloat(currentStyle.opacity);
      if (Number.isFinite(opacity)) cumulativeOpacity *= Math.max(0, opacity);
    }
    if (cumulativeOpacity <= 0.01) return true;
    current = composedParentElement(current);
  }
  const rect = element.getBoundingClientRect();
  return rect.width <= 0 || rect.height <= 0;
}

export function isAriaHidden(element: Element): boolean {
  let current: Element | null = element;
  while (current) {
    if (current.getAttribute('aria-hidden') === 'true') return true;
    current = composedParentElement(current);
  }
  return false;
}

export interface VisibilityCheck {
  fullyVisible: boolean;
  raw: Box;
  visible: Box | null;
}

export function checkComposedVisibility(element: Element): VisibilityCheck {
  const raw = getComposedRect(element);
  const visible = getVisibleComposedRect(element);
  const topWin = document.defaultView;
  if (!visible || !topWin) return { fullyVisible: false, raw, visible: null };
  const tolerance = VIEWPORT_TOLERANCE;
  const fullyVisible =
    raw.width > 0 &&
    raw.height > 0 &&
    raw.left >= -tolerance &&
    raw.top >= -tolerance &&
    raw.right <= topWin.innerWidth + tolerance &&
    raw.bottom <= topWin.innerHeight + tolerance &&
    visible.left <= raw.left + tolerance &&
    visible.top <= raw.top + tolerance &&
    visible.right >= raw.right - tolerance &&
    visible.bottom >= raw.bottom - tolerance;
  return { fullyVisible, raw, visible };
}

/** Porta l'elemento al centro della viewport (anche attraverso iframe same-origin). */
export function scrollIntoViewInstant(element: Element): void {
  try {
    element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  } catch {
    element.scrollIntoView();
  }
}

export function nextAnimationFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

export async function waitFrames(count = 2): Promise<void> {
  for (let index = 0; index < count; index += 1) await nextAnimationFrame();
}

// ---------------------------------------------------------------------------
// Colori calcolati
// ---------------------------------------------------------------------------

const colorContexts = new WeakMap<Document, CanvasRenderingContext2D>();

function getColorContext(doc: Document): CanvasRenderingContext2D | null {
  const cached = colorContexts.get(doc);
  if (cached) return cached;
  const canvas = doc.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  colorContexts.set(doc, context);
  return context;
}

/** Converte qualsiasi colore CSS (rgb, oklch, color(), ...) in sRGB tramite canvas. */
export function computedColorToRgba(color: string, doc: Document): Rgba {
  if (!color || color === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  const context = getColorContext(doc);
  if (!context) return { r: 0, g: 0, b: 0, a: 0 };
  context.clearRect(0, 0, 1, 1);
  context.fillStyle = 'rgba(0, 0, 0, 0)';
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const data = context.getImageData(0, 0, 1, 1).data;
  return {
    r: data[0] ?? 0,
    g: data[1] ?? 0,
    b: data[2] ?? 0,
    a: Number(((data[3] ?? 0) / 255).toFixed(4)),
  };
}

function backgroundParent(element: Element): Element | null {
  if (element.parentElement) return element.parentElement;
  const parent = element.parentNode;
  if (isShadowRoot(parent)) return parent.host;
  if (isDocument(parent)) {
    try {
      return parent.defaultView?.frameElement ?? null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Colore di sfondo effettivo dietro un elemento: compone i background-color
 * degli antenati (attraversando shadow host e iframe same-origin) e, se
 * necessario, il fondo canvas predefinito (bianco o scuro in base a
 * color-scheme). Non interpreta gradienti o immagini di sfondo.
 */
export function resolveEffectiveBackground(element: Element): Rgba {
  const layers: Rgba[] = [];
  let current: Element | null = element;
  let guard = 0;
  while (current && guard < 300) {
    guard += 1;
    const doc = current.ownerDocument;
    if (doc !== document && !doc.defaultView) break;
    const style = getWindowStyle(current);
    if (style) {
      const layer = computedColorToRgba(style.backgroundColor, doc);
      if (layer.a > 0) layers.push(layer);
    }
    current = backgroundParent(current);
  }
  const root = document.documentElement;
  const rootStyle = root ? getComputedStyle(root) : null;
  const colorScheme = (rootStyle?.colorScheme ?? '').toLowerCase();
  const prefersDark = document.defaultView?.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  let dark: boolean;
  if (colorScheme.includes('dark') && colorScheme.includes('light')) dark = prefersDark;
  else if (colorScheme.includes('dark')) dark = true;
  else if (colorScheme.includes('light')) dark = false;
  else dark = prefersDark;
  const fallback: Rgba = dark ? { r: 18, g: 18, b: 18, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
  return flattenBackgroundLayers(layers, fallback);
}

export function effectiveBackgroundCss(element: Element): string {
  return rgbaToCss(resolveEffectiveBackground(element));
}
