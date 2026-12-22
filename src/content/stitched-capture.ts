import {
  chooseViewportMapping,
  iframeContentOffset,
  mapRectToScreenshot,
  targetPixelSize,
  validateOutputSize,
  type ViewportMappingMetrics,
} from '../shared/geometry';
import type { Box } from '../shared/types';
import {
  buildUpscaleNotice,
  loadScreenshot,
  pauseAnimationsForCapture,
  requestVisibleCapture,
  type CaptureOverlayHooks,
} from './capture-core';
import {
  collectAccessibleFrameDocuments,
  composedContains,
  composedParentElement,
  deepWalk,
  getComposedRect,
  isOverlayElement,
  nextAnimationFrame,
  waitFrames,
} from './dom';
import { ExportError } from './errors';
import { resampleScreenshotCrop } from './resample';
import { canvasToPngBlob, type RasterizedPng } from './svg-export';

const TILE_OVERLAP = 4;
const SKIP_EDGE_CSS = 1;
const FRAME_SAFE_INSET = 4;
const COVERAGE_TOLERANCE = 1.25;
const MIN_VIEWPORT = 40;

interface ScrollStep {
  kind: 'element' | 'window';
  element?: Element;
  window?: Window;
  canX: boolean;
  canY: boolean;
}

interface TileRange {
  start: number;
  end: number;
}

interface HiddenOverlay {
  element: Element;
  opacity: string;
  opacityPriority: string;
  pointerEvents: string;
  pointerEventsPriority: string;
}

export interface StitchedCaptureOptions extends CaptureOverlayHooks {
  scale: number;
  targetDocument?: Document;
}

function isScrollableOverflow(value: string): boolean {
  return value === 'auto' || value === 'scroll' || value === 'overlay';
}

/**
 * Catena degli elementi scrollabili che possono muovere `element` nella
 * viewport top, dal più vicino al più lontano: contenitori interni, finestra
 * del documento, e — per elementi in iframe same-origin — anche le finestre e
 * i contenitori dei frame genitori.
 */
function collectScrollChain(element: Element): ScrollStep[] {
  const chain: ScrollStep[] = [];
  let current: Element | null = element;
  let guard = 0;
  while (current && guard < 20) {
    guard += 1;
    let parent = composedParentElement(current);
    while (parent) {
      const doc = parent.ownerDocument;
      const win = doc.defaultView;
      const isDocumentRoot = parent === doc.documentElement || parent === doc.body;
      if (!isDocumentRoot && win) {
        const style = win.getComputedStyle(parent);
        const canY = isScrollableOverflow(style.overflowY) && parent.scrollHeight > parent.clientHeight + 1;
        const canX = isScrollableOverflow(style.overflowX) && parent.scrollWidth > parent.clientWidth + 1;
        if (canY || canX) chain.push({ kind: 'element', element: parent, canX, canY });
      }
      parent = composedParentElement(parent);
    }

    const doc: Document = current.ownerDocument;
    const win: Window | null = doc.defaultView;
    if (win) {
      const root = doc.documentElement;
      const scroller = doc.scrollingElement ?? root;
      const viewportW = Math.min(win.innerWidth, root?.clientWidth || win.innerWidth);
      const viewportH = Math.min(win.innerHeight, root?.clientHeight || win.innerHeight);
      const canY = !!scroller && scroller.scrollHeight > viewportH + 1;
      const canX = !!scroller && scroller.scrollWidth > viewportW + 1;
      if (canX || canY) chain.push({ kind: 'window', window: win, canX, canY });
    }

    let frame: Element | null = null;
    try {
      frame = win?.frameElement ?? null;
    } catch {
      frame = null;
    }
    if (!frame) break;
    current = frame;
  }
  return chain;
}

function applyScroll(step: ScrollStep, deltaX: number, deltaY: number): void {
  if (step.kind === 'element' && step.element) {
    // scrollTo con behavior:'instant' ignora CSS scroll-behavior:smooth dei
    // contenitori (a differenza di scrollTop/scrollLeft +=), che altrimenti
    // farebbe fallire l'allineamento dei riquadri dopo un solo frame.
    const element = step.element;
    const left = step.canX ? element.scrollLeft + deltaX : element.scrollLeft;
    const top = step.canY ? element.scrollTop + deltaY : element.scrollTop;
    element.scrollTo({ left, top, behavior: 'instant' });
  } else if (step.window) {
    step.window.scrollBy({
      left: step.canX ? deltaX : 0,
      top: step.canY ? deltaY : 0,
      behavior: 'instant',
    });
  }
}

/**
 * Porta il punto (desiredLeft, desiredTop) dell'elemento nelle coordinate
 * viewport del documento top, agendo sugli scrollable della catena. Se un
 * contenitore è a fine corsa, il residuo viene assorbito dal successivo.
 */
async function scrollToward(
  element: Element,
  chain: ScrollStep[],
  desiredLeft: number,
  desiredTop: number,
): Promise<Box> {
  let rect = getComposedRect(element);
  for (let pass = 0; pass < 2; pass += 1) {
    let moved = false;
    for (const step of chain) {
      const shiftX = desiredLeft - rect.left;
      const shiftY = desiredTop - rect.top;
      const needX = step.canX && Math.abs(shiftX) > 0.4;
      const needY = step.canY && Math.abs(shiftY) > 0.4;
      if (!needX && !needY) continue;
      applyScroll(step, needX ? -shiftX : 0, needY ? -shiftY : 0);
      await nextAnimationFrame();
      const next = getComposedRect(element);
      if (Math.abs(next.left - rect.left) > 0.05 || Math.abs(next.top - rect.top) > 0.05) moved = true;
      rect = next;
    }
    if (!moved) break;
    if (Math.abs(desiredLeft - rect.left) <= 0.5 && Math.abs(desiredTop - rect.top) <= 0.5) break;
  }
  return rect;
}

/**
 * Origine della viewport del documento che contiene direttamente l'elemento,
 * espressa in coordinate viewport del documento top. Per un elemento nel
 * documento top è (0, 0); per un elemento in un iframe è l'angolo del contenuto
 * del frame (dentro bordo/padding).
 */
function getContainingFrameOrigin(element: Element): { left: number; top: number } {
  const doc = element.ownerDocument;
  if (doc === document) return { left: 0, top: 0 };
  const win: Window | null = doc.defaultView;
  if (!win) return { left: 0, top: 0 };
  let frame: Element | null = null;
  try {
    frame = win.frameElement;
  } catch {
    frame = null;
  }
  if (!frame) return { left: 0, top: 0 };
  const frameWin = frame.ownerDocument.defaultView;
  if (!frameWin) return { left: 0, top: 0 };
  const frameRect = getComposedRect(frame);
  const offset = iframeContentOffset(frameWin.getComputedStyle(frame));
  return { left: frameRect.left + offset.x, top: frameRect.top + offset.y };
}

/**
 * Allinea il punto iniziale del riquadro all'interno della viewport che
 * contiene l'elemento (documento top o iframe) e, solo se necessario, sposta
 * con gli scrollable esterni il frame per portarlo nella viewport top.
 */
async function alignTile(
  element: Element,
  innerChain: ScrollStep[],
  outerChain: ScrollStep[],
  col: TileRange,
  row: TileRange,
  layoutWidth: number,
  layoutHeight: number,
  frameInset: number,
): Promise<Box> {
  const origin = getContainingFrameOrigin(element);
  await scrollToward(element, innerChain, origin.left + frameInset - col.start, origin.top + frameInset - row.start);
  await nextAnimationFrame();
  let rect = getComposedRect(element);

  let desiredLeft = rect.left;
  let desiredTop = rect.top;
  const tileLeft = rect.left + col.start;
  const tileRight = rect.left + col.end;
  const tileTop = rect.top + row.start;
  const tileBottom = rect.top + row.end;
  if (tileLeft < 0) desiredLeft = -col.start;
  else if (tileRight > layoutWidth) desiredLeft = layoutWidth - col.end;
  if (tileTop < 0) desiredTop = -row.start;
  else if (tileBottom > layoutHeight) desiredTop = layoutHeight - row.end;

  if (outerChain.length > 0 && (Math.abs(desiredLeft - rect.left) > 0.4 || Math.abs(desiredTop - rect.top) > 0.4)) {
    rect = await scrollToward(element, outerChain, desiredLeft, desiredTop);
  }
  return rect;
}

/**
 * Elementi fissi o sticky estranei al target (header di ChatGPT, composer,
 * sidebar fisse, pulsanti flottanti): vengono resi trasparenti solo durante
 * la cattura a riquadri, così non coprono nessuna porzione dell'elemento.
 */
function collectOverlayElements(target: Element, doc: Document): Element[] {
  const overlays: Element[] = [];
  for (const currentDoc of [doc, ...collectAccessibleFrameDocuments(doc)]) {
    if (!currentDoc.documentElement) continue;
    deepWalk(currentDoc.documentElement, (element) => {
      if (element === target || element.contains(target) || target.contains(element)) return;
      if (isOverlayElement(element)) return;
      const win = element.ownerDocument.defaultView;
      const style = win?.getComputedStyle(element);
      if (!style) return;
      if (style.position !== 'fixed' && style.position !== 'sticky') return;
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return;
      if (Number.parseFloat(style.opacity) === 0) return;
      overlays.push(element);
    });
  }
  return overlays;
}

/**
 * Massima area rivelabile per un elemento: la viewport del documento top,
 * limitata dalla viewport degli eventuali iframe same-origin che lo contengono.
 */
export function getRevealableViewport(element: Element): { width: number; height: number } {
  const root = document.documentElement;
  let width = Math.min(window.innerWidth, root.clientWidth || window.innerWidth);
  let height = Math.min(window.innerHeight, root.clientHeight || window.innerHeight);
  let currentDoc: Document = element.ownerDocument;
  let guard = 0;
  while (currentDoc !== document && guard < 10) {
    guard += 1;
    const win: Window | null = currentDoc.defaultView;
    if (!win) break;
    const docRoot = currentDoc.documentElement;
    width = Math.min(width, win.innerWidth, docRoot?.clientWidth || win.innerWidth);
    height = Math.min(height, win.innerHeight, docRoot?.clientHeight || win.innerHeight);
    let frame: Element | null = null;
    try {
      frame = win.frameElement;
    } catch {
      frame = null;
    }
    if (!frame) break;
    currentDoc = frame.ownerDocument;
  }
  return { width, height };
}

function hideOverlays(overlays: Element[]): HiddenOverlay[] {
  const hidden: HiddenOverlay[] = [];
  for (const element of overlays) {
    const style = (element as HTMLElement).style;
    if (!style) continue;
    hidden.push({
      element,
      opacity: style.getPropertyValue('opacity'),
      opacityPriority: style.getPropertyPriority('opacity'),
      pointerEvents: style.getPropertyValue('pointer-events'),
      pointerEventsPriority: style.getPropertyPriority('pointer-events'),
    });
    style.setProperty('opacity', '0', 'important');
    style.setProperty('pointer-events', 'none', 'important');
  }
  return hidden;
}

function restoreOverlays(hidden: HiddenOverlay[]): void {
  for (const item of hidden) {
    const style = (item.element as HTMLElement).style;
    if (!style) continue;
    if (item.opacity) style.setProperty('opacity', item.opacity, item.opacityPriority);
    else style.removeProperty('opacity');
    if (item.pointerEvents) style.setProperty('pointer-events', item.pointerEvents, item.pointerEventsPriority);
    else style.removeProperty('pointer-events');
  }
}

/**
 * Controllo dinamico di occlusione: prova una griglia di punti del riquadro
 * con elementsFromPoint e individua gli elementi estranei al target che si
 * trovano sopra di esso (es. barra composer o pulsante flottante con
 * position absolute, oppure overlay non rilevati come fixed/sticky).
 * Restituisce l'antenato più esterno di ciascun ostacolo, da nascondere
 * temporaneamente.
 */
function findDynamicBlockers(
  target: Element,
  tileViewport: Box,
  alreadyHidden: Set<Element>,
): Element[] {
  const fractions = [0.04, 0.2, 0.36, 0.5, 0.64, 0.8, 0.96];
  const blockers = new Set<Element>();
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  for (const fy of fractions) {
    const y = tileViewport.top + tileViewport.height * fy;
    if (y < 0 || y >= viewportHeight) continue;
    for (const fx of fractions) {
      const x = tileViewport.left + tileViewport.width * fx;
      if (x < 0 || x >= viewportWidth) continue;
      const stack = document.elementsFromPoint(x, y);
      let candidateBlocker: Element | null = null;
      for (const node of stack) {
        if (isOverlayElement(node)) continue;
        if (node === target || target.contains(node) || composedContains(node, target)) break;
        if (alreadyHidden.has(node)) continue;
        if (node === document.documentElement || node === document.body) {
          candidateBlocker = null;
          break;
        }
        candidateBlocker = node;
      }
      if (candidateBlocker && !alreadyHidden.has(candidateBlocker)) blockers.add(candidateBlocker);
    }
  }
  return [...blockers];
}

interface PositionedOverlay {
  element: Element;
  rect: Box;
}

/**
 * Overlay con position:absolute e pointer-events:none (es. gradienti, barre
 * flottanti non interattive): elementsFromPoint li ignora. Li raccogliamo una
 * volta per cattura e, durante il sondaggio di ogni riquadro, abilitiamo
 * temporaneamente pointer-events:auto per farli emergere solo se sono SOPRA
 * al target; poi ripristiniamo lo stile.
 */
function collectPointerNoneOverlays(target: Element, doc: Document): PositionedOverlay[] {
  const overlays: PositionedOverlay[] = [];
  if (!doc.documentElement) return overlays;
  deepWalk(doc.documentElement, (element) => {
    if (element === target || element.contains(target) || target.contains(element)) return;
    if (isOverlayElement(element)) return;
    const win = element.ownerDocument.defaultView;
    const style = win?.getComputedStyle(element);
    if (!style || style.position !== 'absolute' || style.pointerEvents !== 'none') return;
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return;
    if (Number.parseFloat(style.opacity) === 0) return;
    const rect = getComposedRect(element);
    if (rect.width <= 0 || rect.height <= 0) return;
    overlays.push({ element, rect });
  });
  return overlays;
}

interface TemporarilyEnabled {
  element: Element;
  value: string;
  priority: string;
}

function enableNoneOverlaysForProbe(
  overlays: PositionedOverlay[],
  tileViewport: Box,
  hiddenSet: Set<Element>,
): TemporarilyEnabled[] {
  const enabled: TemporarilyEnabled[] = [];
  for (const overlay of overlays) {
    if (hiddenSet.has(overlay.element)) continue;
    const intersects =
      overlay.rect.left < tileViewport.right &&
      overlay.rect.right > tileViewport.left &&
      overlay.rect.top < tileViewport.bottom &&
      overlay.rect.bottom > tileViewport.top;
    if (!intersects) continue;
    const style = (overlay.element as HTMLElement).style;
    if (!style) continue;
    enabled.push({
      element: overlay.element,
      value: style.getPropertyValue('pointer-events'),
      priority: style.getPropertyPriority('pointer-events'),
    });
    style.setProperty('pointer-events', 'auto', 'important');
  }
  return enabled;
}

function restoreProbeStyles(enabled: TemporarilyEnabled[]): void {
  for (const item of enabled) {
    const style = (item.element as HTMLElement).style;
    if (!style) continue;
    if (item.value) style.setProperty('pointer-events', item.value, item.priority);
    else style.removeProperty('pointer-events');
  }
}

function buildTiles(total: number, tileSize: number, overlap: number): TileRange[] {
  if (total <= tileSize + 0.01) return [{ start: 0, end: total }];
  const stride = Math.max(1, tileSize - overlap);
  const tiles: TileRange[] = [];
  let guard = 0;
  for (let start = 0; start < total - 0.01 && guard < 400; start += stride) {
    guard += 1;
    const end = Math.min(total, start + tileSize);
    tiles.push({ start, end });
    if (end >= total - 0.01) break;
  }
  return tiles;
}

function coversTile(rect: Box, col: TileRange, row: TileRange, layoutWidth: number, layoutHeight: number): boolean {
  const left = rect.left + col.start;
  const top = rect.top + row.start;
  const right = rect.left + col.end;
  const bottom = rect.top + row.end;
  return (
    left >= -COVERAGE_TOLERANCE &&
    top >= -COVERAGE_TOLERANCE &&
    right <= layoutWidth + COVERAGE_TOLERANCE &&
    bottom <= layoutHeight + COVERAGE_TOLERANCE
  );
}

async function requestTileScreenshot(): Promise<string> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      return await requestVisibleCapture();
    } catch (error) {
      if (error instanceof ExportError && error.code === 'CAPTURE_RATE_LIMITED') {
        lastError = error;
        await new Promise((resolve) => setTimeout(resolve, 650 + attempt * 200));
        continue;
      }
      throw error;
    }
  }
  throw lastError instanceof ExportError
    ? lastError
    : new ExportError('CAPTURE_RATE_LIMITED', 'Troppe catture ravvicinate: attendi un istante e riprova.');
}

/**
 * Cattura un elemento più grande della viewport (in altezza, larghezza o
 * entrambe) combinando più screenshot in una griglia di riquadri con
 * sovrapposizione. Header/footer fissi o sticky estranei all'elemento vengono
 * nascosti temporaneamente; l'overlay dell'estensione resta nascosto per
 * tutta la cattura. Nessun file parziale: se un riquadro non è rivelabile
 * viene sollevato un errore leggibile.
 */
export async function captureStitchedElementToPng(
  element: Element,
  options: StitchedCaptureOptions,
): Promise<RasterizedPng> {
  if (!element.isConnected) {
    throw new ExportError('NO_ELEMENT', 'L’elemento non è più presente nella pagina.');
  }
  const root = document.documentElement;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const layoutWidth = Math.min(viewportWidth, root.clientWidth || viewportWidth);
  const layoutHeight = Math.min(viewportHeight, root.clientHeight || viewportHeight);
  if (layoutWidth < MIN_VIEWPORT || layoutHeight < MIN_VIEWPORT) {
    throw new ExportError('CAPTURE_TOO_LARGE', 'La viewport è troppo piccola per catturare l’elemento.');
  }

  const raw = getComposedRect(element);
  const width = raw.width;
  const height = raw.height;
  if (!(width > 0) || !(height > 0)) {
    throw new ExportError('NO_ELEMENT', 'L’elemento non ha dimensioni visibili.');
  }
  const target = targetPixelSize(width, height, options.scale);
  const sizeError = validateOutputSize(target.width, target.height);
  if (sizeError) throw new ExportError('TOO_LARGE', sizeError);

  const chain = collectScrollChain(element);
  const firstWindowIndex = chain.findIndex((step) => step.kind === 'window');
  const innerChain = firstWindowIndex >= 0 ? chain.slice(0, firstWindowIndex + 1) : chain;
  const outerChain = firstWindowIndex >= 0 ? chain.slice(firstWindowIndex + 1) : [];
  const overlays = collectOverlayElements(element, document);
  const pointerNoneOverlays = collectPointerNoneOverlays(element, document);
  const targetDocument = options.targetDocument ?? document;
  const canvas = targetDocument.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;
  const context = canvas.getContext('2d');
  if (!context) throw new ExportError('CAPTURE_FAILED', 'Canvas 2D non disponibile per elaborare la cattura.');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';

  const revealable = getRevealableViewport(element);
  // Per gli elementi dentro un iframe si lascia un piccolo margine interno dal
  // bordo del frame: evita di campionare l'antialiasing di bordo/angoli
  // arrotondati dell'iframe all'inizio dei riquadri.
  const frameInset = element.ownerDocument === document ? 0 : FRAME_SAFE_INSET;
  const tileWidth = Math.max(1, Math.min(layoutWidth, revealable.width - frameInset * 2));
  const tileHeight = Math.max(1, Math.min(layoutHeight, revealable.height - frameInset * 2));
  if (tileWidth < MIN_VIEWPORT || tileHeight < MIN_VIEWPORT) {
    throw new ExportError('CAPTURE_TOO_LARGE', 'La viewport o il contenitore iframe sono troppo piccoli per catturare l’elemento.');
  }
  const cols = buildTiles(width, tileWidth, TILE_OVERLAP);
  const rows = buildTiles(height, tileHeight, TILE_OVERLAP);

  options.hideOverlay();
  const resumeAnimations = pauseAnimationsForCapture();
  const hiddenOverlays = hideOverlays(overlays);
  const hiddenSet = new Set<Element>(hiddenOverlays.map((item) => item.element));
  let upscaleNotice: string | undefined;
  let upscaleChecked = false;
  try {
    await waitFrames(2);
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex]!;
      for (let colIndex = 0; colIndex < cols.length; colIndex += 1) {
        const col = cols[colIndex]!;
        let rect = await alignTile(element, innerChain, outerChain, col, row, layoutWidth, layoutHeight, frameInset);
        await waitFrames(2);
        rect = getComposedRect(element);
        if (!coversTile(rect, col, row, layoutWidth, layoutHeight)) {
          rect = await alignTile(element, innerChain, outerChain, col, row, layoutWidth, layoutHeight, frameInset);
          await waitFrames(2);
          rect = getComposedRect(element);
        }
        if (!coversTile(rect, col, row, layoutWidth, layoutHeight)) {
          throw new ExportError(
            'CAPTURE_TOO_LARGE',
            `Non è stato possibile catturare l’intera area (${Math.round(width)}×${Math.round(height)} px) senza tagli: l’elemento non può essere rivelato completamente nella viewport o nel contenitore in cui si trova. Riduci lo zoom, ingrandisci la finestra o seleziona un’area più piccola con la selezione manuale.`,
          );
        }

        // Nei riquadri successivi al primo si trascura il primo pixel CSS del
        // bordo (già coperto dalla sovrapposizione del riquadro precedente):
        // evita artefatti di antialiasing sulla giunzione, ad esempio sul bordo
        // dell'iframe o su un cambio di banda.
        const skipStartX = colIndex > 0 ? SKIP_EDGE_CSS : 0;
        const skipStartY = rowIndex > 0 ? SKIP_EDGE_CSS : 0;
        const localStartX = col.start + skipStartX;
        const localStartY = row.start + skipStartY;
        const tileViewport = {
          left: rect.left + localStartX,
          top: rect.top + localStartY,
          right: rect.left + col.end,
          bottom: rect.top + row.end,
          width: col.end - localStartX,
          height: row.end - localStartY,
        };

        // Nasconde eventuali ostacoli non rilevati staticamente (position
        // absolute, overlay di terze parti, ecc.) che coprono questo riquadro.
        for (let guard = 0; guard < 3; guard += 1) {
          const probeStyles = enableNoneOverlaysForProbe(pointerNoneOverlays, tileViewport, hiddenSet);
          let blockers: Element[];
          try {
            blockers = findDynamicBlockers(element, tileViewport, hiddenSet);
          } finally {
            restoreProbeStyles(probeStyles);
          }
          if (blockers.length === 0) break;
          for (const blocker of blockers) {
            if (hiddenSet.has(blocker)) continue;
            hiddenSet.add(blocker);
            hiddenOverlays.push(...hideOverlays([blocker]));
          }
          await waitFrames(2);
        }

        const dataUrl = await requestTileScreenshot();
        const image = await loadScreenshot(dataUrl);
        const mappingMetrics: ViewportMappingMetrics = {
          innerWidth: window.innerWidth,
          innerHeight: window.innerHeight,
          clientWidth: root.clientWidth,
          clientHeight: root.clientHeight,
          devicePixelRatio: window.devicePixelRatio || 1,
        };
        const mapped = chooseViewportMapping(image.naturalWidth, image.naturalHeight, mappingMetrics);
        const crop = mapRectToScreenshot(
          tileViewport,
          image.naturalWidth,
          image.naturalHeight,
          mapped.width,
          mapped.height,
        );
        if (crop.sw < 1 || crop.sh < 1) {
          throw new ExportError('CAPTURE_FAILED', 'Un riquadro della cattura è risultato vuoto.');
        }
        if (!upscaleChecked) {
          upscaleChecked = true;
          const pixelsPerCss = image.naturalWidth / Math.max(1, mapped.width);
          upscaleNotice = buildUpscaleNotice(
            Math.round(width * pixelsPerCss),
            Math.round(height * pixelsPerCss),
            target.width,
            target.height,
            options.scale,
          );
        }
        const destX0 = col.start <= 0.01 ? 0 : Math.round(col.start * options.scale);
        const destY0 = row.start <= 0.01 ? 0 : Math.round(row.start * options.scale);
        const destX1 = col.end >= width - 0.01 ? target.width : Math.round(col.end * options.scale);
        const destY1 = row.end >= height - 0.01 ? target.height : Math.round(row.end * options.scale);
        const drawX0 = destX0 + (colIndex > 0 ? Math.round(skipStartX * options.scale) : 0);
        const drawY0 = destY0 + (rowIndex > 0 ? Math.round(skipStartY * options.scale) : 0);
        if (destX1 <= drawX0 || destY1 <= drawY0) continue;
        let tilePixels: ImageData;
        try {
          tilePixels = resampleScreenshotCrop(
            image,
            crop,
            destX1 - drawX0,
            destY1 - drawY0,
            targetDocument,
          );
        } catch {
          throw new ExportError('CAPTURE_FAILED', 'Non è stato possibile ricampionare un riquadro della cattura.');
        }
        context.putImageData(tilePixels, drawX0, drawY0);
      }
    }
    let blob: Blob;
    try {
      blob = await canvasToPngBlob(canvas);
    } catch {
      throw new ExportError('CAPTURE_FAILED', 'Non è stato possibile convertire la cattura in PNG.');
    }
    return { blob, width: target.width, height: target.height, ...(upscaleNotice ? { notice: upscaleNotice } : {}) };
  } finally {
    restoreOverlays(hiddenOverlays);
    resumeAnimations();
    options.showOverlay();
  }
}
