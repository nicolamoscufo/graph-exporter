import { boxFromPoints, clampBoxToViewport } from '../shared/geometry';
import type { Box, CandidateKind } from '../shared/types';
import {
  collectAccessibleFrameDocuments,
  deepWalk,
  getVisibleComposedRect,
  isElement,
  isOverlayElement,
} from './dom';
import type { ManualMode, Overlay } from './overlay';
import type { LimitationCode } from './types';

export interface ManualPick {
  element: Element;
  kind: CandidateKind;
  vector: boolean;
  limitation?: LimitationCode;
  limitationDetail?: string;
}

export interface ManualCallbacks {
  onPick: (pick: ManualPick) => void;
  onPickArea: (area: Box) => void;
  onCancel: () => void;
}

const CROSS_ORIGIN_DETAIL =
  'Iframe cross-origin: è possibile esportare solo l’area visibile tramite cattura schermo.';

function isSvgTag(element: Element): boolean {
  return element.localName.toLowerCase() === 'svg';
}

/** Se il puntatore è dentro un SVG, seleziona l'intero SVG (non la singola forma). */
function resolveHoverTarget(raw: Element): Element {
  if (isSvgTag(raw)) return raw;
  try {
    const svg = raw.closest('svg');
    if (svg) return svg;
  } catch {
    // ignora
  }
  return raw;
}

function isIframeAccessible(iframe: HTMLIFrameElement): Document | null {
  try {
    const doc = iframe.contentDocument;
    if (doc && doc.documentElement) return doc;
  } catch {
    // cross-origin
  }
  return null;
}

function pickIframe(iframe: HTMLIFrameElement): ManualPick {
  const inner = isIframeAccessible(iframe);
  if (inner) {
    return { element: iframe, kind: 'iframe', vector: false, limitation: 'capture-only' };
  }
  return {
    element: iframe,
    kind: 'iframe',
    vector: false,
    limitation: 'cross-origin',
    limitationDetail: CROSS_ORIGIN_DETAIL,
  };
}

/**
 * Classifica l'elemento scelto manualmente. Se è un contenitore con una sola
 * visualizzazione dominante (SVG, canvas, immagine o iframe) usa quella;
 * altrimenti esporta l'elemento intero tramite cattura schermo.
 */
export function classifyManualPick(target: Element): ManualPick {
  const tag = target.localName.toLowerCase();
  if (isSvgTag(target)) return { element: target, kind: 'svg', vector: true };
  if (tag === 'canvas') return { element: target, kind: 'canvas', vector: false };
  if (tag === 'img') {
    return { element: target, kind: 'image', vector: false, limitation: 'capture-only' };
  }
  if (tag === 'iframe') return pickIframe(target as HTMLIFrameElement);

  const targetRect = target.getBoundingClientRect();
  if (!(targetRect.width > 0) || !(targetRect.height > 0)) {
    return { element: target, kind: 'html', vector: false, limitation: 'capture-only' };
  }
  const targetArea = targetRect.width * targetRect.height;
  const dominant: Array<{ element: Element; ratio: number }> = [];

  deepWalk(target, (element) => {
    if (element === target) return;
    const childTag = element.localName.toLowerCase();
    if (childTag !== 'svg' && childTag !== 'canvas' && childTag !== 'img' && childTag !== 'iframe') return;
    // Un SVG annidato dentro un altro SVG non è una visualizzazione a sé.
    if (childTag === 'svg' && element.parentElement?.closest('svg')) return;
    const rect = element.getBoundingClientRect();
    if (!(rect.width > 0) || !(rect.height > 0)) return;
    const ratio = (rect.width * rect.height) / targetArea;
    if (ratio >= 0.55) dominant.push({ element, ratio });
  });

  if (dominant.length === 1) {
    const only = dominant[0]!.element;
    const onlyTag = only.localName.toLowerCase();
    if (isSvgTag(only)) return { element: only, kind: 'svg', vector: true };
    if (onlyTag === 'canvas') return { element: only, kind: 'canvas', vector: false };
    if (onlyTag === 'img') return { element: only, kind: 'image', vector: false, limitation: 'capture-only' };
    if (onlyTag === 'iframe') return pickIframe(only as HTMLIFrameElement);
  }
  return { element: target, kind: 'html', vector: false, limitation: 'capture-only' };
}

function isHudEvent(event: Event): boolean {
  return event.composedPath().some((node) => isElement(node) && node.classList.contains('cge-manual-hud'));
}

function eventTargetElement(event: Event): Element | null {
  const target = event.target;
  if (isElement(target)) return target;
  if (target && typeof target === 'object' && 'parentElement' in target) {
    const parent = (target as unknown as Node).parentElement;
    if (parent) return parent;
  }
  return null;
}

export class ManualSelection {
  private readonly overlay: Overlay;
  private readonly callbacks: ManualCallbacks;
  private active = false;
  private mode: ManualMode = 'element';
  private elementAbort: AbortController | null = null;
  private globalAbort: AbortController | null = null;
  private layerAbort: AbortController | null = null;
  private frameDocs: Document[] = [];
  private hoveredElement: Element | null = null;
  private dragging = false;
  private dragPointerId: number | null = null;
  private dragStart = { x: 0, y: 0 };

  constructor(overlay: Overlay, callbacks: ManualCallbacks) {
    this.overlay = overlay;
    this.callbacks = callbacks;
  }

  isActive(): boolean {
    return this.active;
  }

  start(mode: ManualMode = 'element'): void {
    if (!this.active) {
      this.active = true;
      this.globalAbort = new AbortController();
      this.bindGlobal(this.globalAbort.signal);
    }
    this.setMode(mode, true);
  }

  stop(): void {
    if (!this.active) {
      this.overlay.hideManualLayer();
      return;
    }
    this.active = false;
    this.dragging = false;
    this.dragPointerId = null;
    this.hoveredElement = null;
    this.cleanupElementListeners();
    this.globalAbort?.abort();
    this.globalAbort = null;
    this.cleanupLayerListeners();
    this.overlay.hideManualLayer();
  }

  setMode(mode: ManualMode, force = false): void {
    if (!this.active) return;
    if (!force && mode === this.mode) return;
    this.mode = mode;
    this.dragging = false;
    this.dragPointerId = null;
    this.overlay.showManualLayer(mode);
    this.cleanupElementListeners();
    this.cleanupLayerListeners();
    if (mode === 'element') {
      this.bindElementListeners();
    } else {
      this.bindLayerListeners();
    }
  }

  private readonly onEscapeKey = (event: Event): void => {
    if (!this.active) return;
    const keyboard = event as KeyboardEvent;
    if (keyboard.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.callbacks.onCancel();
    }
  };

  private bindGlobal(signal: AbortSignal): void {
    const topWin = window;
    topWin.addEventListener('keydown', this.onEscapeKey, { capture: true, signal });
    const onViewportChange = (): void => {
      this.hoveredElement = null;
      this.overlay.setPickBox(null);
      if (this.dragging) {
        this.dragging = false;
        this.dragPointerId = null;
        this.overlay.setAreaBox(null);
      }
    };
    topWin.addEventListener('resize', onViewportChange, { signal });
    topWin.addEventListener('scroll', onViewportChange, { capture: true, signal });
    for (const frameDoc of this.frameDocs) {
      const frameWin = frameDoc.defaultView;
      frameWin?.addEventListener('scroll', onViewportChange, { capture: true, signal });
    }
  }

  private bindElementListeners(): void {
    this.cleanupElementListeners();
    const controller = new AbortController();
    this.elementAbort = controller;
    const docs = [document, ...collectAccessibleFrameDocuments(document)];
    this.frameDocs = docs.slice(1);
    // Collega i documenti accessibili presenti al momento dell'attivazione.
    for (const doc of docs) {
      const win = doc.defaultView;
      if (!win) continue;
      const options: AddEventListenerOptions = { capture: true, signal: controller.signal };
      win.addEventListener('pointermove', this.onPointerMove, options);
      win.addEventListener('pointerdown', this.onPointerDown, options);
      win.addEventListener('click', this.onClick, options);
      if (doc !== document) win.addEventListener('keydown', this.onEscapeKey, options);
    }
    // Ascolta anche lo scroll dei frame per invalidare l'evidenziazione.
    for (const frameDoc of this.frameDocs) {
      frameDoc.defaultView?.addEventListener(
        'scroll',
        () => {
          this.hoveredElement = null;
          this.overlay.setPickBox(null);
        },
        { capture: true, signal: controller.signal },
      );
    }
  }

  private cleanupElementListeners(): void {
    this.elementAbort?.abort();
    this.elementAbort = null;
    this.overlay.setPickBox(null);
    this.hoveredElement = null;
  }

  private readonly onPointerMove = (event: Event): void => {
    if (!this.active || this.mode !== 'element') return;
    if (this.overlay.isInOverlay(event)) return;
    const raw = eventTargetElement(event);
    if (!raw || isOverlayElement(raw)) return;
    const resolved = resolveHoverTarget(raw);
    if (resolved !== this.hoveredElement) {
      this.hoveredElement = resolved;
      const rect = getVisibleComposedRect(resolved);
      this.overlay.setPickBox(rect);
    }
  };

  private readonly onPointerDown = (event: Event): void => {
    if (!this.active || this.mode !== 'element') return;
    if (this.overlay.isInOverlay(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
  };

  private readonly onClick = (event: Event): void => {
    if (!this.active || this.mode !== 'element') return;
    if (this.overlay.isInOverlay(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    const raw = eventTargetElement(event);
    if (!raw || isOverlayElement(raw)) return;
    const resolved = resolveHoverTarget(raw);
    const pick = classifyManualPick(resolved);
    this.overlay.setPickBox(null);
    this.callbacks.onPick(pick);
  };

  private cleanupLayerListeners(): void {
    this.layerAbort?.abort();
    this.layerAbort = null;
    this.dragging = false;
    this.dragPointerId = null;
    this.overlay.setAreaBox(null);
  }

  private bindLayerListeners(): void {
    this.cleanupLayerListeners();
    const controller = new AbortController();
    this.layerAbort = controller;
    const layer = this.overlay.manualLayer;
    const signal = controller.signal;
    layer.addEventListener('pointerdown', this.onLayerPointerDown, { signal });
    layer.addEventListener('pointermove', this.onLayerPointerMove, { signal });
    layer.addEventListener('pointerup', this.onLayerPointerUp, { signal });
    layer.addEventListener('pointercancel', this.onLayerPointerCancel, { signal });
  }

  private readonly onLayerPointerDown = (event: Event): void => {
    if (!this.active || this.mode !== 'area' || this.dragging) return;
    if (isHudEvent(event)) return;
    const pointer = event as PointerEvent;
    if (pointer.button !== 0 || eventTargetElement(event) === this.overlay.manualHud) return;
    event.preventDefault();
    event.stopPropagation();
    this.dragging = true;
    this.dragPointerId = pointer.pointerId;
    this.dragStart = { x: pointer.clientX, y: pointer.clientY };
    try {
      this.overlay.manualLayer.setPointerCapture(pointer.pointerId);
    } catch {
      // pointer capture non disponibile
    }
    this.overlay.setAreaBox(null);
  };

  private readonly onLayerPointerMove = (event: Event): void => {
    if (!this.dragging) return;
    const pointer = event as PointerEvent;
    if (this.dragPointerId !== null && pointer.pointerId !== this.dragPointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const box = clampBoxToViewport(
      boxFromPoints(this.dragStart.x, this.dragStart.y, pointer.clientX, pointer.clientY),
      window.innerWidth,
      window.innerHeight,
    );
    this.overlay.setAreaBox(box);
  };

  private readonly onLayerPointerUp = (event: Event): void => {
    if (!this.dragging) return;
    const pointer = event as PointerEvent;
    if (this.dragPointerId !== null && pointer.pointerId !== this.dragPointerId) return;
    event.preventDefault();
    event.stopPropagation();
    this.releaseCapture(pointer.pointerId);
    this.dragging = false;
    this.dragPointerId = null;
    const box = clampBoxToViewport(
      boxFromPoints(this.dragStart.x, this.dragStart.y, pointer.clientX, pointer.clientY),
      window.innerWidth,
      window.innerHeight,
    );
    if (box.width >= 8 && box.height >= 8) {
      this.overlay.setAreaBox(null);
      this.callbacks.onPickArea(box);
    } else {
      this.overlay.setAreaBox(null);
    }
  };

  private readonly onLayerPointerCancel = (): void => {
    if (!this.dragging) return;
    if (this.dragPointerId !== null) this.releaseCapture(this.dragPointerId);
    this.dragging = false;
    this.dragPointerId = null;
    this.overlay.setAreaBox(null);
  };

  private releaseCapture(pointerId: number): void {
    try {
      if (this.overlay.manualLayer.hasPointerCapture(pointerId)) {
        this.overlay.manualLayer.releasePointerCapture(pointerId);
      }
    } catch {
      // ignora
    }
  }

  /** Rilegge i frame accessibili (utile se il DOM cambia durante la selezione). */
  refreshFrames(): void {
    if (!this.active) return;
    const docs = collectAccessibleFrameDocuments(document);
    if (docs.length === this.frameDocs.length) return;
    if (this.mode === 'element') this.bindElementListeners();
  }

}
