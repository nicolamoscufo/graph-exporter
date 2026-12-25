import { rgbaToCss } from '../shared/color';
import { targetPixelSize, validateOutputSize } from '../shared/geometry';
import type { Rgba } from '../shared/types';
import { resolveEffectiveBackground } from './dom';
import { ExportError } from './errors';

export const SVG_NS = 'http://www.w3.org/2000/svg';
export const XLINK_NS = 'http://www.w3.org/1999/xlink';
const XMLNS_NS = 'http://www.w3.org/2000/xmlns/';

const MAX_FONT_BYTES = 2_000_000;
const MAX_TOTAL_FONT_BYTES = 5_000_000;
const MAX_FONT_RULES = 10;
const MAX_IMAGE_BYTES = 6_000_000;
const MAX_TOTAL_IMAGE_BYTES = 12_000_000;

const SVG_STYLE_PROPERTIES = [
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-opacity',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'stroke-dashoffset',
  'opacity',
  'display',
  'visibility',
  'color',
  'paint-order',
  'vector-effect',
  'shape-rendering',
  'color-interpolation',
  'color-interpolation-filters',
  'image-rendering',
  'marker-start',
  'marker-mid',
  'marker-end',
  'clip-path',
  'clip-rule',
  'mask',
  'mask-type',
  'filter',
  'mix-blend-mode',
  'isolation',
  'stop-color',
  'stop-opacity',
  'flood-color',
  'flood-opacity',
  'lighting-color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variant',
  'font-stretch',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-anchor',
  'dominant-baseline',
  'alignment-baseline',
  'baseline-shift',
  'text-decoration-line',
  'text-decoration-color',
  'text-decoration-style',
  'text-decoration-thickness',
  'text-transform',
  'white-space',
  'direction',
  'writing-mode',
  'unicode-bidi',
  'font-kerning',
  'font-feature-settings',
  'font-variation-settings',
  'text-rendering',
  'transform',
  'transform-origin',
  'transform-box',
];

const HTML_STYLE_PROPERTIES = [
  'display',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'width',
  'height',
  'min-width',
  'max-width',
  'min-height',
  'max-height',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'box-sizing',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-style',
  'border-right-style',
  'border-bottom-style',
  'border-left-style',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'background-color',
  'background-image',
  'background-clip',
  'background-origin',
  'background-position',
  'background-size',
  'background-repeat',
  'color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variant',
  'font-stretch',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-align',
  'text-decoration-line',
  'text-decoration-color',
  'text-decoration-style',
  'text-transform',
  'white-space',
  'vertical-align',
  'direction',
  'writing-mode',
  'overflow',
  'opacity',
  'visibility',
  'z-index',
  'mix-blend-mode',
  'transform',
  'transform-origin',
  'transform-box',
  'text-shadow',
  'border-collapse',
  'border-spacing',
  'flex-direction',
  'flex-wrap',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'justify-content',
  'align-items',
  'align-self',
  'align-content',
  'order',
  'gap',
  'row-gap',
  'column-gap',
  'grid-template-columns',
  'grid-template-rows',
  'grid-auto-flow',
  'grid-column-start',
  'grid-column-end',
  'grid-row-start',
  'grid-row-end',
  'list-style-type',
  'object-fit',
  'object-position',
  'clip-path',
  'filter',
];

const GEOMETRY_PROPERTIES: Record<string, string[]> = {
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  line: ['x1', 'y1', 'x2', 'y2'],
  image: ['x', 'y', 'width', 'height'],
  use: ['x', 'y', 'width', 'height'],
  foreignobject: ['x', 'y', 'width', 'height'],
};

const URL_REFERENCE_PROPERTIES = new Set([
  'fill',
  'stroke',
  'clip-path',
  'mask',
  'filter',
  'marker-start',
  'marker-mid',
  'marker-end',
  'cursor',
  'background-image',
]);

const URL_REFERENCE_ATTRIBUTES = new Set([
  'fill',
  'stroke',
  'clip-path',
  'mask',
  'filter',
  'marker-start',
  'marker-mid',
  'marker-end',
  'href',
  'xlink:href',
]);

export interface SerializeSvgOptions {
  transparentBackground: boolean;
  embedResources?: boolean;
  backgroundColor?: Rgba;
}

export interface PreparedSvg {
  text: string;
  width: number;
  height: number;
  viewBox: string;
  /** Sfondo iniettato nel file; null se trasparente o non richiesto. */
  backgroundColor: Rgba | null;
  warnings: string[];
  hasUnresolvedResources: boolean;
}

export interface RasterizedPng {
  blob: Blob;
  width: number;
  height: number;
  /** Nota facoltativa (es. cattura ingrandita oltre la risoluzione nativa). */
  notice?: string;
}

interface ParsedViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

function round(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function parseViewBox(value: string | null): ParsedViewBox | null {
  if (!value) return null;
  const parts = value.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return null;
  const [x, y, width, height] = parts as [number, number, number, number];
  if (width <= 0 || height <= 0) return null;
  return { x, y, width, height };
}

function viewBoxToString(viewBox: ParsedViewBox): string {
  return `${round(viewBox.x)} ${round(viewBox.y)} ${round(viewBox.width)} ${round(viewBox.height)}`;
}

function docBaseWithoutHash(doc: Document): string[] {
  const bases = new Set<string>();
  for (const raw of [doc.URL, doc.baseURI]) {
    if (!raw) continue;
    try {
      const url = new URL(raw);
      url.hash = '';
      bases.add(url.href);
    } catch {
      // ignora URL non validi
    }
  }
  return [...bases];
}

function resolveInternalReference(target: string, doc: Document): string | null {
  const trimmed = target.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('#')) return trimmed;
  if (/^(data|blob|javascript|mailto|tel):/i.test(trimmed)) return null;
  try {
    const resolved = new URL(trimmed, doc.baseURI);
    if (!resolved.hash) return null;
    resolved.hash = '';
    if (docBaseWithoutHash(doc).includes(resolved.href)) return `#${new URL(trimmed, doc.baseURI).hash.slice(1)}`;
  } catch {
    // URL relativo o non valido
  }
  return null;
}

/** Riscrive i url(#id) assoluti del documento come riferimenti interni. */
export function normalizeCssUrlRefs(value: string, doc: Document): string {
  return value.replace(/url\(\s*(['"]?)([^)]*?)\1\s*\)/gi, (match, quote: string, rawTarget: string) => {
    const target = rawTarget.trim();
    if (!target || target.startsWith('data:')) return match;
    if (target.startsWith('#')) return `url(${target})`;
    const internal = resolveInternalReference(target, doc);
    // I riferimenti interni vengono serializzati senza virgolette: restano
    // leggibili nell'attributo style. (CSSOM può poi aggiungerle di nuovo.)
    if (internal) return `url(${internal})`;
    void quote;
    return match;
  });
}

function normalizeAttributeReference(value: string, doc: Document): string {
  const target = value.trim();
  if (!target || /^data:/i.test(target)) return value;
  if (target.startsWith('#')) return target;
  const internal = resolveInternalReference(target, doc);
  return internal ?? value;
}

function stripAtImports(css: string): string {
  return css.replace(/@import\s+[^;]+;?/gi, '');
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Conversione in data URL non riuscita.'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Lettura del file non riuscita.'));
    reader.readAsDataURL(blob);
  });
}

function splitFontFamilies(value: string): string[] {
  const families: string[] = [];
  let current = '';
  let quote: string | null = null;
  for (const char of value) {
    if (quote) {
      if (char === quote) quote = null;
      else current += char;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
    } else if (char === ',') {
      if (current.trim()) families.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  if (current.trim()) families.push(current.trim());
  return families;
}

interface StyleReader {
  getPropertyValue(property: string): string;
}

interface FontFaceLike {
  family: string;
  style: StyleReader;
  cssText: string;
}

function collectStyleSheets(doc: Document, svg: Element): CSSStyleSheet[] {
  const sheets: CSSStyleSheet[] = [];
  const addSheet = (sheet: CSSStyleSheet | null | undefined): void => {
    if (sheet) sheets.push(sheet);
  };
  try {
    for (const sheet of Array.from(doc.styleSheets)) addSheet(sheet);
  } catch {
    // nessun foglio accessibile
  }
  const collectShadowSheets = (root: Document | ShadowRoot): void => {
    try {
      if (root !== doc) {
        for (const sheet of Array.from(root.styleSheets)) addSheet(sheet);
      }
    } catch {
      // ignora
    }
    for (const element of root.querySelectorAll('*')) {
      const shadow = (element as Element).shadowRoot;
      if (shadow) collectShadowSheets(shadow);
      if (element.localName.toLowerCase() === 'style') {
        try {
          addSheet((element as HTMLStyleElement).sheet);
        } catch {
          // ignora
        }
      }
    }
  };
  const ownerRoot = svg.getRootNode();
  if ('host' in ownerRoot) {
    const root = ownerRoot as ShadowRoot;
    try {
      for (const sheet of Array.from(root.styleSheets)) addSheet(sheet);
    } catch {
      // ignora
    }
    collectShadowSheets(root);
  } else {
    for (const element of doc.querySelectorAll('*')) {
      const shadow = element.shadowRoot;
      if (shadow) collectShadowSheets(shadow);
    }
    for (const element of Array.from(svg.querySelectorAll('style'))) {
      try {
        addSheet((element as HTMLStyleElement).sheet);
      } catch {
        // ignora
      }
    }
  }
  return [...new Set(sheets)];
}

function collectFontFaceRulesFromSheet(sheet: CSSStyleSheet, out: FontFaceLike[], depth = 0): void {
  if (depth > 6) return;
  let rules: CSSRuleList;
  try {
    rules = sheet.cssRules;
  } catch {
    return;
  }
  for (const rule of Array.from(rules)) {
    const type = rule.type;
    if (type === 5 /* CSSRule.FONT_FACE_RULE */) {
      const fontRule = rule as CSSFontFaceRule;
      const familyRaw = fontRule.style.getPropertyValue('font-family').trim();
      const family = familyRaw.replace(/^['"]|['"]$/g, '').trim();
      if (family) out.push({ family, style: fontRule.style, cssText: fontRule.cssText });
    } else {
      const grouping = rule as CSSGroupingRule;
      if ('cssRules' in rule && grouping.cssRules) {
        const pseudoSheet = { cssRules: grouping.cssRules } as CSSStyleSheet;
        collectFontFaceRulesFromSheet(pseudoSheet, out, depth + 1);
      }
    }
  }
}

function inferMimeFromUrl(url: string): string {
  const clean = url.split(/[?#]/)[0]?.toLowerCase() ?? '';
  if (clean.endsWith('.woff2')) return 'font/woff2';
  if (clean.endsWith('.woff')) return 'font/woff';
  if (clean.endsWith('.ttf')) return 'font/ttf';
  if (clean.endsWith('.otf')) return 'font/otf';
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.svg')) return 'image/svg+xml';
  return 'application/octet-stream';
}

function withDataUrlMime(dataUrl: string, fallbackMime: string): string {
  if (!dataUrl.startsWith('data:;') && !dataUrl.startsWith('data:application/octet-stream;')) return dataUrl;
  return dataUrl.replace(/^data:[^;,]*/, `data:${fallbackMime}`);
}

async function fetchAsDataUrl(url: string, doc: Document, maxBytes: number): Promise<string | null> {
  try {
    const resolved = new URL(url, doc.baseURI);
    if (resolved.protocol === 'data:') return url;
    if (!/^https?:$/.test(resolved.protocol) && resolved.protocol !== 'blob:') return null;
    const sameOrigin = resolved.origin === new URL(doc.URL).origin;
    const response = await fetch(resolved.href, {
      mode: 'cors',
      credentials: sameOrigin ? 'same-origin' : 'omit',
    });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (blob.size > maxBytes) return null;
    const fallbackMime = blob.type && blob.type !== 'application/octet-stream' ? blob.type : inferMimeFromUrl(resolved.href);
    const dataUrl = await blobToDataUrl(blob);
    return withDataUrlMime(dataUrl, fallbackMime);
  } catch {
    return null;
  }
}

function buildEmbeddedFontRule(style: StyleReader, dataUrl: string): string {
  const descriptors = [
    'font-family',
    'font-style',
    'font-weight',
    'font-stretch',
    'font-display',
    'unicode-range',
    'font-feature-settings',
    'font-variation-settings',
    'size-adjust',
    'ascent-override',
    'descent-override',
    'line-gap-override',
  ];
  let rule = '@font-face{';
  for (const descriptor of descriptors) {
    const value = style.getPropertyValue(descriptor);
    if (value) rule += `${descriptor}:${value};`;
  }
  rule += `src:url("${dataUrl}");}`;
  return rule;
}

async function embedFonts(
  originalSvg: SVGSVGElement,
  doc: Document,
): Promise<{ css: string; embedded: number }> {
  const used = new Set<string>();
  const candidates = [originalSvg, ...Array.from(originalSvg.querySelectorAll('*'))];
  for (const element of candidates) {
    const tag = element.localName.toLowerCase();
    const isSvg = element.namespaceURI === SVG_NS;
    const isText = tag === 'text' || tag === 'tspan' || tag === 'textpath';
    const isHtml = !isSvg;
    if (!isText && !isHtml) continue;
    if (tag === 'script' || tag === 'style') continue;
    const win = element.ownerDocument.defaultView;
    const computed = win?.getComputedStyle(element);
    if (!computed) continue;
    for (const family of splitFontFamilies(computed.fontFamily)) {
      if (family) used.add(family.toLowerCase());
      // Le famiglie generiche non corrispondono a regole @font-face.
    }
  }
  if (used.size === 0) return { css: '', embedded: 0 };

  const rules: FontFaceLike[] = [];
  for (const sheet of collectStyleSheets(doc, originalSvg)) {
    collectFontFaceRulesFromSheet(sheet, rules);
  }
  const matching = rules.filter((rule) => used.has(rule.family.toLowerCase()));
  if (matching.length === 0) return { css: '', embedded: 0 };

  const cssRules: string[] = [];
  let totalBytes = 0;
  let embedded = 0;
  for (const rule of matching) {
    if (embedded >= MAX_FONT_RULES) break;
    const src = rule.style.getPropertyValue('src');
    if (!src) continue;
    const urlMatches = [...src.matchAll(/url\(\s*(['"]?)([^)]*?)\1\s*\)/gi)];
    for (const match of urlMatches) {
      const rawUrl = (match[2] ?? '').trim();
      if (!rawUrl) continue;
      const remaining = Math.min(MAX_FONT_BYTES, MAX_TOTAL_FONT_BYTES - totalBytes);
      if (remaining <= 0) break;
      let dataUrl: string | null = null;
      if (rawUrl.startsWith('data:')) {
        // Anche i data URL inline già presenti sono soggetti ai limiti.
        if (Math.floor((rawUrl.length * 3) / 4) > remaining) continue;
        dataUrl = rawUrl;
      } else {
        dataUrl = await fetchAsDataUrl(rawUrl, doc, remaining);
      }
      if (!dataUrl) continue;
      const estimatedBytes = Math.floor((dataUrl.length * 3) / 4);
      if (estimatedBytes > remaining) continue;
      totalBytes += estimatedBytes;
      cssRules.push(buildEmbeddedFontRule(rule.style, dataUrl));
      embedded += 1;
      break;
    }
    if (totalBytes >= MAX_TOTAL_FONT_BYTES) break;
  }
  return { css: cssRules.join('\n'), embedded };
}

async function inlineSvgImages(
  clone: SVGSVGElement,
  doc: Document,
  warnings: string[],
): Promise<boolean> {
  let totalBytes = 0;
  let unresolved = false;
  const images = Array.from(clone.querySelectorAll('image, feImage'));
  for (const image of images) {
    const href = image.getAttribute('href');
    const xlink = image.getAttributeNS(XLINK_NS, 'href') ?? image.getAttribute('xlink:href');
    const raw = href ?? xlink;
    if (!raw) continue;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('#')) continue;
    const internal = resolveInternalReference(trimmed, doc);
    if (internal) {
      setImageHref(image, internal, href !== null, xlink !== null);
      continue;
    }
    const remaining = Math.min(MAX_IMAGE_BYTES, MAX_TOTAL_IMAGE_BYTES - totalBytes);
    if (remaining <= 0) {
      unresolved = true;
      continue;
    }
    const dataUrl = await fetchAsDataUrl(trimmed, doc, remaining);
    if (!dataUrl) {
      unresolved = true;
      if (!warnings.some((warning) => warning.includes('immagini'))) {
        warnings.push('Alcune immagini interne all’SVG non sono accessibili e non sono state incorporate.');
      }
      continue;
    }
    totalBytes += Math.floor((dataUrl.length * 3) / 4);
    setImageHref(image, dataUrl, href !== null, xlink !== null);
  }

  // I riferimenti <use> esterni (es. sprite.svg#icon) non sono incorporabili
  // in modo affidabile in un SVG autonomo: meglio segnalarli come irrisolti
  // così il PNG ricade sulla cattura visibile.
  for (const use of Array.from(clone.querySelectorAll('use'))) {
    const href = use.getAttribute('href');
    const xlink = use.getAttributeNS(XLINK_NS, 'href') ?? use.getAttribute('xlink:href');
    const raw = (href ?? xlink ?? '').trim();
    if (!raw || raw.startsWith('#') || raw.startsWith('data:')) continue;
    const internal = resolveInternalReference(raw, doc);
    if (internal) {
      setImageHref(use, internal, href !== null, xlink !== null);
      continue;
    }
    unresolved = true;
    if (!warnings.some((warning) => warning.includes('<use>'))) {
      warnings.push('Alcuni riferimenti <use> esterni all’SVG non sono stati incorporati.');
    }
  }
  return unresolved;
}

/** Imposta href (SVG2) o xlink:href senza duplicare l'attributo. */
function setImageHref(image: Element, value: string, hasHref: boolean, hasXlink: boolean): void {
  if (hasHref || !hasXlink) {
    image.setAttribute('href', value);
    if (hasXlink) {
      image.removeAttributeNS(XLINK_NS, 'href');
      if (image.hasAttribute('xlink:href')) image.removeAttribute('xlink:href');
    }
  } else {
    image.setAttributeNS(XLINK_NS, 'xlink:href', value);
  }
}

function applyComputedStyles(originalSvg: SVGSVGElement, clone: SVGSVGElement): void {
  const originalElements = [originalSvg, ...Array.from(originalSvg.querySelectorAll('*'))];
  const cloneElements = [clone, ...Array.from(clone.querySelectorAll('*'))];
  for (let index = 0; index < originalElements.length; index += 1) {
    const original = originalElements[index];
    const target = cloneElements[index];
    if (!original || !target) continue;
    const tag = target.localName.toLowerCase();
    if (tag === 'script' || tag === 'style') continue;
    const win = original.ownerDocument.defaultView;
    if (!win) continue;
    const computed = win.getComputedStyle(original);
    const isSvgNamespace = original.namespaceURI === SVG_NS;
    const properties = isSvgNamespace
      ? [...SVG_STYLE_PROPERTIES, ...(GEOMETRY_PROPERTIES[tag] ?? [])]
      : HTML_STYLE_PROPERTIES;
    for (const property of properties) {
      let value = computed.getPropertyValue(property);
      if (!value) continue;
      if (URL_REFERENCE_PROPERTIES.has(property)) {
        value = normalizeCssUrlRefs(value, original.ownerDocument);
      }
      try {
        (target as SVGElement | HTMLElement).style.setProperty(property, value);
      } catch {
        // proprietà non supportata su questo elemento
      }
    }
  }
}

/** Rileva <use> con riferimenti esterni (non incorporabili in modo affidabile). */
function hasExternalUseReferences(svg: SVGSVGElement, doc: Document): boolean {
  for (const use of Array.from(svg.querySelectorAll('use'))) {
    const raw = (
      use.getAttribute('href') ??
      use.getAttributeNS(XLINK_NS, 'href') ??
      use.getAttribute('xlink:href') ??
      ''
    ).trim();
    if (!raw || raw.startsWith('#') || raw.startsWith('data:')) continue;
    if (resolveInternalReference(raw, doc)) continue;
    return true;
  }
  return false;
}

/** Sostituisce con `none` ogni url(...) esterno in un foglio CSS. */
function stripExternalCssUrls(css: string): string {
  return css.replace(/url\(\s*(['"]?)([^)]*?)\1\s*\)/gi, (match, _quote: string, rawTarget: string) => {
    const target = rawTarget.trim();
    if (!target || target.startsWith('#') || target.startsWith('data:')) return match;
    return 'none';
  });
}

function sanitizeClone(clone: SVGSVGElement, doc: Document): void {
  // Elementi attivi o in grado di caricare risorse esterne anche dentro
  // <foreignObject>: rimossi completamente.
  const unsafeSelector =
    'script, iframe, object, embed, meta, base, form, input, button, textarea, select, link, audio, video';
  for (const unsafe of Array.from(clone.querySelectorAll(unsafeSelector))) unsafe.remove();

  // Animazioni SMIL che potrebbero modificare href o gestori di eventi.
  for (const animation of Array.from(clone.querySelectorAll('set, animate, animateTransform, animateMotion'))) {
    const attributeName = (animation.getAttribute('attributeName') ?? '').trim().toLowerCase();
    if (attributeName === 'href' || attributeName === 'xlink:href' || attributeName.startsWith('on')) {
      animation.remove();
    }
  }

  for (const element of [clone, ...Array.from(clone.querySelectorAll('*'))]) {
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name;
      const lower = name.toLowerCase();
      if (lower.startsWith('on')) {
        element.removeAttribute(attribute.name);
        continue;
      }
      if (lower === 'href' || lower === 'xlink:href') {
        const value = attribute.value.trim();
        if (/^(javascript|vbscript):/i.test(value)) {
          element.removeAttribute(attribute.name);
          continue;
        }
        // Sui link <a> non consentiamo data: (possibile HTML/script incorporato).
        if (element.localName.toLowerCase() === 'a' && /^data:/i.test(value)) {
          element.removeAttribute(attribute.name);
          continue;
        }
        // <use> esterni: rimossi per evitare richieste di rete nel file esportato.
        if (element.localName.toLowerCase() === 'use') {
          const internal = resolveInternalReference(value, doc);
          if (!value.startsWith('#') && !internal) {
            element.removeAttribute(attribute.name);
            continue;
          }
        }
      }
      if (URL_REFERENCE_ATTRIBUTES.has(lower)) {
        const normalized = normalizeAttributeReference(attribute.value, doc);
        if (normalized !== attribute.value) {
          if (attribute.namespaceURI) element.setAttributeNS(attribute.namespaceURI, attribute.name, normalized);
          else element.setAttribute(attribute.name, normalized);
        }
      }
    }
  }
  for (const style of Array.from(clone.querySelectorAll('style'))) {
    const css = style.textContent ?? '';
    const cleaned = stripExternalCssUrls(stripAtImports(normalizeCssUrlRefs(css, doc)));
    if (cleaned !== css) style.textContent = cleaned;
  }
}

/**
 * Crea una copia autonoma dell'SVG: stili calcolati inline, riferimenti
 * interni normalizzati, font e immagini incorporati quando accessibili.
 */
export async function serializeSvgElement(
  svg: SVGSVGElement,
  options: SerializeSvgOptions,
): Promise<PreparedSvg> {
  const doc = svg.ownerDocument;
  const rect = svg.getBoundingClientRect();
  let width = rect.width;
  let height = rect.height;
  const parsedOriginalViewBox = parseViewBox(svg.getAttribute('viewBox'));
  if (!(width > 0 && height > 0)) {
    if (parsedOriginalViewBox) {
      width = parsedOriginalViewBox.width;
      height = parsedOriginalViewBox.height;
    } else {
      const attrWidth = Number.parseFloat(svg.getAttribute('width') ?? '');
      const attrHeight = Number.parseFloat(svg.getAttribute('height') ?? '');
      width = Number.isFinite(attrWidth) && attrWidth > 0 ? attrWidth : 0;
      height = Number.isFinite(attrHeight) && attrHeight > 0 ? attrHeight : 0;
    }
  }
  if (!(width > 0) || !(height > 0)) {
    throw new ExportError('SVG_EMPTY', 'L’SVG non ha dimensioni visibili e non può essere esportato.');
  }
  width = round(width);
  height = round(height);

  const viewBox = parsedOriginalViewBox ?? { x: 0, y: 0, width, height };

  const clone = svg.cloneNode(true) as SVGSVGElement;
  applyComputedStyles(svg, clone);
  sanitizeClone(clone, doc);
  // Rimuove gli attributi aggiunti dall'estensione per l'interazione.
  clone.removeAttribute('data-cge-candidate');
  // Il tabindex aggiunto dall'estensione (o comunque non necessario in un
  // file statico) non deve finire nell'SVG esportato.
  clone.removeAttribute('tabindex');
  clone.removeAttribute('data-cge-tabindex');

  // Dimensioni esplicite e coerenti con il layout.
  clone.setAttribute('xmlns', SVG_NS);
  if (!clone.hasAttribute('xmlns:xlink')) {
    clone.setAttributeNS(XMLNS_NS, 'xmlns:xlink', XLINK_NS);
  }
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  clone.setAttribute('viewBox', viewBoxToString(viewBox));
  clone.style.setProperty('width', `${width}px`);
  clone.style.setProperty('height', `${height}px`);

  const warnings: string[] = [];
  const externalUse = hasExternalUseReferences(svg, doc);
  if (externalUse) warnings.push('Alcuni riferimenti <use> esterni all’SVG non sono stati incorporati.');
  let hasUnresolvedResources = externalUse;

  if (options.embedResources !== false) {
    const [fontResult, unresolvedImages] = await Promise.all([
      embedFonts(svg, doc).catch(() => ({ css: '', embedded: 0 })),
      inlineSvgImages(clone, doc, warnings).catch(() => true),
    ]);
    hasUnresolvedResources = externalUse || unresolvedImages;
    if (fontResult.css) {
      const styleElement = doc.createElementNS(SVG_NS, 'style');
      styleElement.setAttribute('type', 'text/css');
      styleElement.setAttribute('data-cge-fonts', 'true');
      styleElement.textContent = fontResult.css;
      clone.insertBefore(styleElement, clone.firstChild);
    }
  }

  let backgroundColor: Rgba | null = null;
  if (!options.transparentBackground) {
    backgroundColor = options.backgroundColor ?? resolveEffectiveBackground(svg);
    const backgroundElement = doc.createElementNS(SVG_NS, 'rect');
    backgroundElement.setAttribute('data-cge-background', 'true');
    backgroundElement.setAttribute('x', String(round(viewBox.x)));
    backgroundElement.setAttribute('y', String(round(viewBox.y)));
    backgroundElement.setAttribute('width', String(round(viewBox.width)));
    backgroundElement.setAttribute('height', String(round(viewBox.height)));
    backgroundElement.setAttribute('fill', rgbaToCss(backgroundColor));
    clone.insertBefore(backgroundElement, clone.firstChild);
  }

  const xml = new XMLSerializer().serializeToString(clone);
  const text = `<?xml version="1.0" encoding="UTF-8"?>\n${xml}`;
  return {
    text,
    width,
    height,
    viewBox: viewBoxToString(viewBox),
    backgroundColor,
    warnings,
    hasUnresolvedResources,
  };
}

export interface StandaloneSvgOptions {
  /** Dimensioni CSS di fallback (es. rect dell'elemento <img>/<object>). */
  width?: number;
  height?: number;
  transparentBackground: boolean;
  backgroundColor?: Rgba;
  baseDocument?: Document;
  widthPolicy?: 'element' | 'intrinsic';
}

function parseSvgLength(value: string | null): number {
  if (!value) return 0;
  const match = /^\s*([0-9]*\.?[0-9]+)\s*(px)?\s*$/i.exec(value);
  if (!match) return 0;
  const parsed = Number.parseFloat(match[1] ?? '');
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * Prepara un SVG autonomo a partire da markup XML (es. <img src="...svg"> o
 * <object data="...svg">): sanitizza, incorpora immagini, imposta dimensioni e
 * sfondo. Non passa mai dalla cattura schermo.
 */
export async function prepareStandaloneSvg(
  markup: string,
  options: StandaloneSvgOptions,
): Promise<PreparedSvg> {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(markup, 'image/svg+xml');
  if (parsed.getElementsByTagName('parsererror').length > 0) {
    throw new ExportError('SVG_EMPTY', 'Il file SVG non è un XML valido.');
  }
  const root = parsed.documentElement as unknown as SVGSVGElement | null;
  if (!root || root.localName.toLowerCase() !== 'svg') {
    throw new ExportError('SVG_EMPTY', 'Il file non contiene un elemento SVG valido.');
  }
  const baseDocument = options.baseDocument ?? document;
  sanitizeClone(root, baseDocument);
  root.removeAttribute('data-cge-candidate');
  root.removeAttribute('tabindex');
  root.removeAttribute('data-cge-tabindex');

  const parsedViewBox = parseViewBox(root.getAttribute('viewBox'));
  const attrWidth = parseSvgLength(root.getAttribute('width'));
  const attrHeight = parseSvgLength(root.getAttribute('height'));
  const preferredWidth = options.widthPolicy === 'intrinsic' ? 0 : (options.width ?? 0);
  const preferredHeight = options.widthPolicy === 'intrinsic' ? 0 : (options.height ?? 0);
  let width = preferredWidth > 0 ? preferredWidth : attrWidth || parsedViewBox?.width || options.width || 0;
  let height = preferredHeight > 0 ? preferredHeight : attrHeight || parsedViewBox?.height || options.height || 0;
  if (!(width > 0) || !(height > 0)) {
    throw new ExportError('SVG_EMPTY', 'L’SVG non ha dimensioni esplicite o un viewBox utilizzabile.');
  }
  width = round(width);
  height = round(height);
  const viewBox = parsedViewBox ?? {
    x: 0,
    y: 0,
    width: attrWidth > 0 ? attrWidth : width,
    height: attrHeight > 0 ? attrHeight : height,
  };

  root.setAttributeNS(XMLNS_NS, 'xmlns', SVG_NS);
  if (!root.hasAttribute('xmlns:xlink') && !root.hasAttributeNS(XMLNS_NS, 'xlink')) {
    root.setAttributeNS(XMLNS_NS, 'xmlns:xlink', XLINK_NS);
  }
  root.setAttribute('width', String(width));
  root.setAttribute('height', String(height));
  root.setAttribute('viewBox', viewBoxToString(viewBox));
  root.style.setProperty('width', `${width}px`);
  root.style.setProperty('height', `${height}px`);

  const warnings: string[] = [];
  const externalUse = hasExternalUseReferences(root, baseDocument);
  if (externalUse) warnings.push('Alcuni riferimenti <use> esterni all’SVG non sono stati incorporati.');
  let hasUnresolvedResources = externalUse;
  try {
    hasUnresolvedResources = (await inlineSvgImages(root, baseDocument, warnings)) || externalUse;
  } catch {
    hasUnresolvedResources = true;
  }

  let backgroundColor: Rgba | null = null;
  if (!options.transparentBackground) {
    backgroundColor = options.backgroundColor ?? { r: 255, g: 255, b: 255, a: 1 };
    const backgroundElement = parsed.createElementNS(SVG_NS, 'rect');
    backgroundElement.setAttribute('data-cge-background', 'true');
    backgroundElement.setAttribute('x', String(round(viewBox.x)));
    backgroundElement.setAttribute('y', String(round(viewBox.y)));
    backgroundElement.setAttribute('width', String(round(viewBox.width)));
    backgroundElement.setAttribute('height', String(round(viewBox.height)));
    backgroundElement.setAttribute('fill', rgbaToCss(backgroundColor));
    root.insertBefore(backgroundElement, root.firstChild);
  }

  const xml = new XMLSerializer().serializeToString(root);
  const text = `<?xml version="1.0" encoding="UTF-8"?>\n${xml}`;
  return {
    text,
    width,
    height,
    viewBox: viewBoxToString(viewBox),
    backgroundColor,
    warnings,
    hasUnresolvedResources,
  };
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new ExportError('SVG_RASTER', 'Il browser non è riuscito a generare il PNG.'));
      }, 'image/png');
    } catch (error) {
      reject(error);
    }
  });
}

function loadSvgImage(prepared: PreparedSvg): Promise<{ image: HTMLImageElement; revoke: () => void }> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([prepared.text], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.decoding = 'async';
    let settled = false;
    const cleanup = (): void => URL.revokeObjectURL(url);
    image.onload = () => {
      if (settled) return;
      settled = true;
      resolve({ image, revoke: cleanup });
    };
    image.onerror = () => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      reject(
        new ExportError(
          'SVG_RASTER',
          'Non è stato possibile rasterizzare l’SVG (risorse non supportate o bloccate dalla pagina).',
        ),
      );
    };
    image.src = url;
  });
}

/** Rasterizza l'SVG preparato alla scala richiesta, preservando lo sfondo scelto. */
export async function rasterizePreparedSvg(
  prepared: PreparedSvg,
  scale: number,
  targetDocument: Document = document,
): Promise<RasterizedPng> {
  const target = targetPixelSize(prepared.width, prepared.height, scale);
  const sizeError = validateOutputSize(target.width, target.height);
  if (sizeError) throw new ExportError('TOO_LARGE', sizeError);

  const loaded = await loadSvgImage(prepared);
  try {
    const canvas = targetDocument.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const context = canvas.getContext('2d');
    if (!context) throw new ExportError('SVG_RASTER', 'Canvas 2D non disponibile per generare il PNG.');
    if (prepared.backgroundColor) {
      context.fillStyle = rgbaToCss(prepared.backgroundColor);
      context.fillRect(0, 0, target.width, target.height);
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    let blob: Blob;
    try {
      context.drawImage(loaded.image, 0, 0, target.width, target.height);
      blob = await canvasToPngBlob(canvas);
    } catch (error) {
      if (error instanceof ExportError) throw error;
      throw new ExportError(
        'SVG_RASTER',
        'Il PNG dell’SVG non può essere generato (contenuto non esportabile tramite canvas).',
      );
    }
    return { blob, width: target.width, height: target.height };
  } finally {
    loaded.revoke();
  }
}
