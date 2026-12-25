import { collectAccessibleFrameDocuments, collectOpenShadowRoots, getVisibleComposedRect, intersectBoxes, isElement } from './dom';
import { boxFromEdges } from '../shared/geometry';
import type { Box, Settings } from '../shared/types';
import { normalizeSettings, loadSettings } from '../shared/settings';
import { EXTENSION_VERSION, isRuntimeRequest, type RuntimeResponse } from '../shared/messages';
import { detectCandidates } from './detection';
import { ExportError, readableError } from './errors';
import { executeExport, type ExportOutcome } from './exporter';
import { probeSvgUrl } from './resource-fetch';
import { ManualSelection, type ManualPick } from './manual';
import { Overlay, type ToolbarAction, type ToolbarReason } from './overlay';
import { getCurrentScopeIndex, getEffectiveCandidate, getScopeChoices, type CandidateRecord, type RawCandidate } from './types';

const OBSERVER_ATTRIBUTE_FILTER = [
  'class',
  'style',
  'hidden',
  'aria-hidden',
  'width',
  'height',
  'src',
  'srcset',
  'sizes',
  'data',
  'type',
  'alt',
  'aria-label',
  'data-message-author-role',
  'data-turn',
  'href',
  'xlink:href',
  'viewBox',
  'title',
  'role',
  'id',
  'open',
  'data-chart',
  'data-cge-chart',
  'data-testid',
];

const HEARTBEAT_MS = 900;
const DEBOUNCE_MS = 160;
const MAX_WAIT_MS = 700;

export class GraphExporterController {
  private readonly overlay: Overlay;
  private readonly manual: ManualSelection;
  private settings: Settings;
  private readonly autoRecords = new Map<Element, CandidateRecord>();
  private manualRecord: CandidateRecord | null = null;
  private keyCounter = 0;
  private hoveredRecord: CandidateRecord | null = null;
  private keyboardRecord: CandidateRecord | null = null;
  private toolbarPointerInside = false;
  private toolbarFocusInside = false;
  private hideTimer: number | null = null;
  private scanTimer: number | null = null;
  private scanMaxTimer: number | null = null;
  private positionRaf: number | null = null;
  private inlineUpdateRaf: number | null = null;
  private heartbeatTimer: number | null = null;
  private heartbeatCount = 0;
  private readonly observers = new Map<Node, MutationObserver>();
  private readonly suppressedFocus = new WeakSet<Element>();
  private readonly probedImageSrc = new WeakMap<CandidateRecord, string>();
  private lastUrl = location.href;
  private destroyed = false;

  constructor(settings: Settings) {
    this.settings = settings;
    this.overlay = new Overlay(document, settings, {
      onAction: (action) => {
        void this.handleAction(action);
      },
      onInlineAction: (record, action) => {
        void this.handleAction(action, record);
      },
      onManualModeSelect: (mode) => this.manual.setMode(mode),
      onManualCancel: () => this.cancelManualSelection(),
      onToolbarDismiss: () => this.handleToolbarDismiss(),
      onScopeCycle: () => this.cycleScope(),
    });
    this.manual = new ManualSelection(this.overlay, {
      onPick: (pick) => {
        this.manual.stop();
        this.createManualRecordFromPick(pick);
      },
      onPickArea: (area) => {
        this.manual.stop();
        this.createManualAreaRecord(area);
      },
      onCancel: () => this.cancelManualSelection(),
    });
    this.bindOverlayEvents();
    this.bindPageEvents();
    this.bindExtensionEvents();
  }

  start(): void {
    this.lastUrl = location.href;
    this.heartbeatTimer = window.setInterval(() => this.heartbeat(), HEARTBEAT_MS);
    if (this.settings.autoDetect) this.runScan();
  }

  destroy(): void {
    this.destroyed = true;
    this.cancelHideTimer();
    this.cancelScheduledScan();
    this.stopPositionLoop();
    if (this.inlineUpdateRaf !== null) cancelAnimationFrame(this.inlineUpdateRaf);
    this.inlineUpdateRaf = null;
    if (this.heartbeatTimer !== null) window.clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
    for (const root of this.observers.keys()) this.unobserveRoot(root);
    this.manual.stop();
    for (const record of this.autoRecords.values()) this.removeAutoRecord(record);
    this.autoRecords.clear();
    this.overlay.destroy();
  }

  // -------------------------------------------------------------------------
  // Estensione: messaggi e impostazioni
  // -------------------------------------------------------------------------

  private bindExtensionEvents(): void {
    chrome.storage.onChanged.addListener(this.onStorageChanged);
    chrome.runtime.onMessage.addListener(this.onRuntimeMessage);
  }

  private readonly onStorageChanged = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ): void => {
    if (this.destroyed || areaName !== 'local') return;
    const merged: Record<string, unknown> = { ...this.settings };
    for (const [key, change] of Object.entries(changes)) merged[key] = change.newValue;
    this.applySettings(normalizeSettings(merged));
  };

  private readonly onRuntimeMessage = (
    message: unknown,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: RuntimeResponse) => void,
  ): boolean => {
    if (this.destroyed || sender.id !== chrome.runtime.id) return false;
    if (!isRuntimeRequest(message)) return false;
    if (message.type === 'CGE_PING') {
      sendResponse({ ok: true, version: EXTENSION_VERSION });
      return false;
    }
    if (message.type === 'CGE_START_MANUAL') {
      const started = this.startManualSelection();
      if (started) sendResponse({ ok: true, version: EXTENSION_VERSION });
      else sendResponse({ ok: false, error: 'Esportazione in corso: attendi e riprova.', version: EXTENSION_VERSION } as RuntimeResponse);
      return false;
    }
    if (message.type === 'CGE_GET_STATUS') {
      sendResponse({
        ok: true,
        version: EXTENSION_VERSION,
        status: {
          autoDetect: this.settings.autoDetect,
          candidateCount: this.autoRecords.size + (this.manualRecord ? 1 : 0),
          manualActive: this.manual.isActive(),
        },
      });
      return false;
    }
    return false;
  };

  private applySettings(next: Settings): void {
    const previous = this.settings;
    this.settings = next;
    this.overlay.updateSettings(next);
    if (previous.autoDetect !== next.autoDetect) {
      if (next.autoDetect) {
        this.runScan();
      } else {
        this.disableAutoDetection();
      }
    } else if (next.autoDetect) {
      this.syncInlineBars();
    }
  }

  private disableAutoDetection(): void {
    this.cancelScheduledScan();
    for (const root of this.observers.keys()) this.unobserveRoot(root);
    for (const record of this.autoRecords.values()) this.removeAutoRecord(record);
    this.autoRecords.clear();
    const active = this.overlay.getActiveRecord();
    if (active && active.source === 'auto' && !this.overlay.isBusy()) {
      this.hideActiveToolbar(true);
    }
  }

  // -------------------------------------------------------------------------
  // Rilevamento dinamico
  // -------------------------------------------------------------------------

  // load/error non propagano per bubbling e non attraversano gli shadow
  // root. Osserva anche i documenti dei frame finché restano accessibili.
  private syncObservedRoots(): boolean {
    const roots = new Set<Node>();
    for (const doc of [document, ...collectAccessibleFrameDocuments(document)]) {
      roots.add(doc);
      for (const shadow of collectOpenShadowRoots(doc)) roots.add(shadow);
    }
    for (const root of this.observers.keys()) {
      if (!roots.has(root)) this.unobserveRoot(root);
    }
    let added = false;
    for (const root of roots) {
      if (this.observers.has(root)) continue;
      const observer = new MutationObserver(this.onMutation);
      observer.observe(root, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: OBSERVER_ATTRIBUTE_FILTER,
      });
      root.addEventListener('load', this.onMediaChange, true);
      root.addEventListener('error', this.onMediaChange, true);
      root.addEventListener('transitionend', this.onReveal, true);
      root.addEventListener('animationend', this.onReveal, true);
      this.observers.set(root, observer);
      added = true;
    }
    return added;
  }

  private unobserveRoot(root: Node): void {
    this.observers.get(root)?.disconnect();
    this.observers.delete(root);
    root.removeEventListener('load', this.onMediaChange, true);
    root.removeEventListener('error', this.onMediaChange, true);
    root.removeEventListener('transitionend', this.onReveal, true);
    root.removeEventListener('animationend', this.onReveal, true);
  }

  private readonly onMediaChange = (event: Event): void => {
    if (isElement(event.target) && event.target.matches('img, iframe, object, embed')) this.scheduleScan();
  };

  private readonly onReveal = (event: Event): void => {
    const target = event.target;
    if (!isElement(target)) return;
    const media = 'img, svg, canvas, iframe, object, embed';
    if (target.matches(media) || target.querySelector(media)) this.scheduleScan();
  };

  private readonly onMutation = (): void => {
    if (this.destroyed) return;
    if (this.settings.autoDetect) this.scheduleScan();
    this.scheduleInlineUpdate();
    if (this.manual.isActive()) this.manual.refreshFrames();
  };

  private scheduleScan(delay = DEBOUNCE_MS, maxWait = MAX_WAIT_MS): void {
    if (this.destroyed || !this.settings.autoDetect) return;
    if (delay <= 0) {
      this.cancelScheduledScan();
      this.runScan();
      return;
    }
    if (this.scanTimer !== null) window.clearTimeout(this.scanTimer);
    this.scanTimer = window.setTimeout(() => {
      this.scanTimer = null;
      if (this.scanMaxTimer !== null) {
        window.clearTimeout(this.scanMaxTimer);
        this.scanMaxTimer = null;
      }
      this.runScan();
    }, delay);
    if (this.scanMaxTimer === null) {
      this.scanMaxTimer = window.setTimeout(() => {
        this.scanMaxTimer = null;
        if (this.scanTimer !== null) {
          window.clearTimeout(this.scanTimer);
          this.scanTimer = null;
        }
        this.runScan();
      }, maxWait);
    }
  }

  private cancelScheduledScan(): void {
    if (this.scanTimer !== null) window.clearTimeout(this.scanTimer);
    if (this.scanMaxTimer !== null) window.clearTimeout(this.scanMaxTimer);
    this.scanTimer = null;
    this.scanMaxTimer = null;
  }

  private heartbeat(): void {
    if (this.destroyed) return;
    if (!chrome.runtime?.id) {
      this.destroy();
      return;
    }
    this.heartbeatCount += 1;
    if (location.href !== this.lastUrl) this.handleUrlChange();
    this.overlay.ensureMounted();
    // La ricerca di shadow root tardive (attachShadow non genera mutazioni)
    // percorre tutto il DOM: la eseguiamo ogni due battiti per ridurre il costo
    // a pagina inattiva, mantenendo un tempo di rilevamento di ~1,8 s.
    if (this.settings.autoDetect && this.heartbeatCount % 2 === 0) {
      if (this.syncObservedRoots()) this.scheduleScan(60);
    }
    if (this.manual.isActive()) this.manual.refreshFrames();
    if (this.autoRecords.size > 0) this.scheduleInlineUpdate();
  }

  private handleUrlChange(): void {
    this.lastUrl = location.href;
    if (this.manual.isActive()) this.cancelManualSelection();
    if (this.manualRecord) this.dismissManualRecord();
    if (!this.overlay.isBusy()) this.hideActiveToolbar(true);
    this.hoveredRecord = null;
    this.keyboardRecord = null;
    if (this.settings.autoDetect) {
      this.cancelScheduledScan();
      this.runScan();
    }
  }

  private runScan(): void {
    if (this.destroyed || !this.settings.autoDetect) return;
    this.syncObservedRoots();

    let detected: RawCandidate[];
    try {
      detected = detectCandidates(document);
    } catch (error) {
      console.warn('[ChatGPT Graph Exporter] Rilevamento non riuscito:', error);
      return;
    }

    const next = new Map<Element, RawCandidate>();
    for (const raw of detected) {
      if (!next.has(raw.element)) next.set(raw.element, raw);
    }

    for (const [element, record] of [...this.autoRecords]) {
      if (!next.has(element)) {
        this.autoRecords.delete(element);
        this.removeAutoRecord(record);
      }
    }

    for (const [element, raw] of next) {
      const existing = this.autoRecords.get(element);
      if (existing) {
        let changed = false;
        const currentSrc =
          element.localName.toLowerCase() === 'img'
            ? ((element as HTMLImageElement).currentSrc || element.getAttribute('src') || '').trim()
            : '';
        const keepVectorUpgrade =
          existing.vector &&
          !!existing.vectorUrl &&
          raw.kind === 'image' &&
          !raw.vectorUrl &&
          existing.vectorUrl === currentSrc;
        if (!keepVectorUpgrade) {
          if (existing.kind !== raw.kind) {
            existing.kind = raw.kind;
            changed = true;
          }
          if (existing.vector !== raw.vector) {
            existing.vector = raw.vector;
            changed = true;
          }
          if (existing.vectorElement !== raw.vectorElement) {
            existing.vectorElement = raw.vectorElement;
            changed = true;
          }
          if (existing.vectorUrl !== raw.vectorUrl) {
            existing.vectorUrl = raw.vectorUrl;
            changed = true;
          }
          if (existing.limitation !== raw.limitation || existing.limitationDetail !== raw.limitationDetail) {
            existing.limitation = raw.limitation;
            existing.limitationDetail = raw.limitationDetail;
            changed = true;
          }
        }
        const nextLabel =
          keepVectorUpgrade && raw.label === 'Immagine' && existing.label === 'Grafico SVG'
            ? existing.label
            : raw.label;
        if (existing.label !== nextLabel) {
          existing.label = nextLabel;
          changed = true;
        }
        if (existing.variant !== raw.variant) {
          existing.variant = raw.variant;
          changed = true;
        }
        const scopeSignature = (value: RawCandidate | CandidateRecord): string =>
          `${value.scopeRole ?? ''}:${(value.scopeOptions ?? [])
            .map((option) => `${option.role}:${option.kind}:${option.label}:${option.vectorUrl ?? ''}`)
            .join('|')}`;
        if (scopeSignature(existing) !== scopeSignature(raw) ||
            existing.scopeOptions?.some((option, i) => option.element !== raw.scopeOptions?.[i]?.element)) {
          existing.scopeRole = raw.scopeRole;
          existing.scopeOptions = raw.scopeOptions;
          existing.scopeIndex = 0;
          changed = true;
        }
        if (changed) {
          element.setAttribute('data-cge-candidate', existing.kind);
          if (this.overlay.getActiveRecord() === existing) {
            this.overlay.updateSettings(this.settings);
            this.syncToolbarPosition();
          }
        }
        continue;
      }
      const record: CandidateRecord = {
        key: `cge-${++this.keyCounter}`,
        element,
        document: element.ownerDocument,
        kind: raw.kind,
        vector: raw.vector,
        label: raw.label,
        source: 'auto',
        pinned: false,
      };
      if (raw.vectorElement) record.vectorElement = raw.vectorElement;
      if (raw.vectorUrl) record.vectorUrl = raw.vectorUrl;
      if (raw.variant) record.variant = raw.variant;
      if (raw.limitation) record.limitation = raw.limitation;
      if (raw.limitationDetail) record.limitationDetail = raw.limitationDetail;
      if (raw.scopeRole) record.scopeRole = raw.scopeRole;
      if (raw.scopeOptions && raw.scopeOptions.length > 0) {
        record.scopeOptions = raw.scopeOptions;
        record.scopeIndex = 0;
      }
      this.autoRecords.set(element, record);
      this.addFocusAffordance(element, record);
      this.bindCandidate(record);
    }
    for (const record of this.autoRecords.values()) {
      if (record.kind === 'image') this.maybeUpgradeImage(record);
    }
    this.syncInlineBars();
  }

  private syncInlineBars(): void {
    if (this.destroyed) return;
    if (!this.settings.autoDetect) {
      this.overlay.clearInlineBars();
      return;
    }
    this.overlay.syncInlineBars([...this.autoRecords.values()], this.settings);
    this.updateInlineBarPositions();
  }

  private scheduleInlineUpdate(): void {
    if (this.destroyed || this.inlineUpdateRaf !== null) return;
    this.inlineUpdateRaf = requestAnimationFrame(() => {
      this.inlineUpdateRaf = null;
      this.updateInlineBarPositions();
    });
  }

  private updateInlineBarPositions(): void {
    if (this.destroyed || !this.settings.autoDetect) return;
    for (const record of this.autoRecords.values()) {
      const rect = this.getRecordVisibleRect(record);
      this.overlay.positionInlineBar(record, rect);
    }
  }

  /**
   * Analisi dinamica della sorgente: un <img> può puntare a un endpoint senza
   * estensione .svg che restituisce image/svg+xml (o a un blob SVG). In tal
   * caso il candidato viene promosso a vettoriale e il PNG/SVG vengono
   * generati dall'SVG, senza screenshot.
   */
  private maybeUpgradeImage(record: CandidateRecord): void {
    const element = record.element;
    if (!element || record.kind !== 'image' || record.vector) return;
    if (element.localName.toLowerCase() !== 'img') return;
    const image = element as HTMLImageElement;
    const src = (image.currentSrc || image.getAttribute('src') || '').trim();
    if (!src) return;
    if (this.probedImageSrc.get(record) === src) return;
    this.probedImageSrc.set(record, src);
    void probeSvgUrl(src, record.document).then((isSvg) => {
      if (this.destroyed || !isSvg) return;
      if (!element.isConnected) return;
      const tracked = this.autoRecords.get(element) === record || this.manualRecord === record;
      if (!tracked) return;
      if (record.kind !== 'image' || record.vector) return;
      const currentSrc = (image.currentSrc || image.getAttribute('src') || '').trim();
      if (currentSrc !== src) return;
      record.kind = 'svg';
      record.vector = true;
      record.vectorUrl = src;
      record.limitation = undefined;
      record.limitationDetail = undefined;
      if (!record.label || record.label === 'Immagine') record.label = 'Grafico SVG';
      try {
        element.setAttribute('data-cge-candidate', 'svg');
      } catch {
        // ignora
      }
      this.overlay.updateSettings(this.settings);
      if (this.overlay.getActiveRecord() === record) this.syncToolbarPosition();
      this.syncInlineBars();
    });
  }

  private addFocusAffordance(element: Element, record: CandidateRecord): void {
    try {
      if (!element.hasAttribute('tabindex')) {
        element.setAttribute('tabindex', '0');
        record.addedTabindex = true;
      }
      element.setAttribute('data-cge-candidate', record.kind);
    } catch {
      // elementi senza attributi scrivibili (rari)
    }
  }

  private cleanupRecordDom(record: CandidateRecord): void {
    const element = record.element;
    if (!element) return;
    try {
      if (record.addedTabindex) {
        element.removeAttribute('tabindex');
        record.addedTabindex = false;
      }
      element.removeAttribute('data-cge-candidate');
    } catch {
      // ignora
    }
  }

  private removeAutoRecord(record: CandidateRecord): void {
    record.abort?.abort();
    record.abort = undefined;
    this.overlay.removeInlineBar(record);
    this.cleanupRecordDom(record);
    if (this.hoveredRecord === record) this.hoveredRecord = null;
    if (this.keyboardRecord === record) this.keyboardRecord = null;
    if (this.overlay.getActiveRecord() === record && !this.overlay.isBusy()) {
      this.hideActiveToolbar(true);
    }
  }

  // -------------------------------------------------------------------------
  // Hover / focus / tastiera sui candidati
  // -------------------------------------------------------------------------

  private bindCandidate(record: CandidateRecord): void {
    const element = record.element;
    if (!element) return;
    const controller = new AbortController();
    record.abort = controller;
    const options: AddEventListenerOptions = { signal: controller.signal };
    element.addEventListener(
      'pointerenter',
      (event) => {
        const pointer = event as PointerEvent;
        if (pointer.pointerType === 'touch') return;
        this.handleCandidateEnter(record);
      },
      options,
    );
    // pointermove (oltre a pointerenter) garantisce che la toolbar compaia
    // anche se il puntatore è già dentro il candidato quando viene creata la
    // registrazione (streaming, nuova scansione, wrapper grandi) o si sposta
    // da un figlio all'altro dello stesso wrapper.
    element.addEventListener(
      'pointermove',
      (event) => {
        const pointer = event as PointerEvent;
        if (pointer.pointerType === 'touch') return;
        this.handleCandidateEnter(record);
      },
      options,
    );
    element.addEventListener('pointerleave', () => this.handleCandidateLeave(record), options);
    element.addEventListener(
      'focusin',
      (event) => {
        if (event.target === element) this.handleCandidateFocus(record);
      },
      options,
    );
    element.addEventListener(
      'focusout',
      (event) => {
        if (event.target === element) this.handleCandidateBlur(record, event as FocusEvent);
      },
      options,
    );
    element.addEventListener('keydown', (event) => this.handleCandidateKeydown(record, event as KeyboardEvent), options);
  }

  private isRecordUsable(record: CandidateRecord): boolean {
    const effective = getEffectiveCandidate(record);
    if (effective.areaRect) return true;
    return !!effective.element && effective.element.isConnected;
  }

  private handleCandidateEnter(record: CandidateRecord): void {
    if (this.overlay.isBusy()) return;
    if (this.manual.isActive() || this.manualRecord) return;
    if (this.toolbarFocusInside) return;
    if (!this.isRecordUsable(record)) return;
    this.cancelHideTimer();
    this.hoveredRecord = record;
    if (this.overlay.isToolbarVisible() && this.overlay.getActiveRecord() === record) return;
    this.showRecord(record, 'hover');
  }

  private handleCandidateLeave(record: CandidateRecord): void {
    if (this.hoveredRecord === record) this.hoveredRecord = null;
    if (this.manual.isActive() || this.manualRecord || this.toolbarFocusInside) return;
    this.scheduleHideIfNotInteracted();
  }

  private handleCandidateFocus(record: CandidateRecord): void {
    if (this.overlay.isBusy()) return;
    if (this.manual.isActive() || this.manualRecord) return;
    const element = record.element;
    if (!element) return;
    if (this.suppressedFocus.has(element)) {
      this.suppressedFocus.delete(element);
      return;
    }
    if (!this.isRecordUsable(record)) return;
    this.cancelHideTimer();
    this.keyboardRecord = record;
    this.showRecord(record, 'keyboard');
  }

  private handleCandidateBlur(record: CandidateRecord, event: FocusEvent): void {
    if (this.keyboardRecord === record) this.keyboardRecord = null;
    const related = event.relatedTarget as Node | null;
    if (related && this.overlay.host.contains(related)) return;
    if (this.manualRecord) return;
    this.scheduleHideIfNotInteracted();
  }

  private handleCandidateKeydown(record: CandidateRecord, event: KeyboardEvent): void {
    if (event.target !== record.element) return;
    if (this.manual.isActive() || this.manualRecord) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Tab' && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      this.showRecord(record, 'keyboard');
      this.overlay.focusFirstAction();
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      this.showRecord(record, 'keyboard');
      this.overlay.focusDefaultAction();
    }
  }

  private showRecord(record: CandidateRecord, reason: ToolbarReason): void {
    if (!this.isRecordUsable(record)) return;
    const rect = this.getRecordVisibleRect(record);
    if (!rect) return;
    this.overlay.showToolbar(record, reason, this.settings);
    this.overlay.positionToolbar(rect);
    if (reason !== 'hover' || record.pinned) this.overlay.showFocusBox(rect);
    else this.overlay.hideFocusBox();
    this.startPositionLoop();
    this.scheduleInlineUpdate();
  }

  private getRecordVisibleRect(record: CandidateRecord): Box | null {
    const effective = getEffectiveCandidate(record);
    if (effective.areaRect) {
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      return intersectBoxes(effective.areaRect, boxFromEdges(0, 0, viewportWidth, viewportHeight));
    }
    if (!effective.element || !effective.element.isConnected) return null;
    return getVisibleComposedRect(effective.element);
  }

  private syncToolbarPosition(): void {
    const record = this.overlay.getActiveRecord();
    if (!record || !this.overlay.isToolbarVisible()) return;
    const rect = this.getRecordVisibleRect(record);
    if (!rect) return;
    this.overlay.positionToolbar(rect);
    if (this.overlay.getActiveReason() !== 'hover' || record.pinned) this.overlay.showFocusBox(rect);
    else this.overlay.hideFocusBox();
  }

  private startPositionLoop(): void {
    if (this.positionRaf !== null) return;
    this.positionRaf = requestAnimationFrame(this.positionLoop);
  }

  private stopPositionLoop(): void {
    if (this.positionRaf !== null) cancelAnimationFrame(this.positionRaf);
    this.positionRaf = null;
  }

  private readonly positionLoop = (): void => {
    this.positionRaf = null;
    if (this.destroyed) return;
    const record = this.overlay.getActiveRecord();
    if (!record || !this.overlay.isToolbarVisible()) return;
    const rect = this.getRecordVisibleRect(record);
    if (!rect) {
      if (!this.overlay.isBusy()) {
        if (record === this.manualRecord) {
          this.dismissManualRecord();
          return;
        }
        this.hideActiveToolbar(true);
        return;
      }
    } else {
      this.overlay.positionToolbar(rect);
      if (this.overlay.getActiveReason() !== 'hover' || record.pinned) this.overlay.showFocusBox(rect);
      else this.overlay.hideFocusBox();
    }
    this.positionRaf = requestAnimationFrame(this.positionLoop);
  };

  private scheduleHideIfNotInteracted(delay = 180): void {
    this.cancelHideTimer();
    this.hideTimer = window.setTimeout(() => {
      this.hideTimer = null;
      this.evaluateHide();
    }, delay);
  }

  private cancelHideTimer(): void {
    if (this.hideTimer !== null) window.clearTimeout(this.hideTimer);
    this.hideTimer = null;
  }

  private evaluateHide(): void {
    if (this.destroyed) return;
    if (this.manual.isActive() || this.manualRecord) return;
    if (this.overlay.isBusy()) {
      this.scheduleHideIfNotInteracted(250);
      return;
    }
    if (this.toolbarPointerInside || this.toolbarFocusInside) return;
    const hovered = this.hoveredRecord;
    if (hovered && this.isRecordUsable(hovered)) {
      if (this.overlay.getActiveRecord() !== hovered) this.showRecord(hovered, 'hover');
      return;
    }
    const keyboard = this.keyboardRecord;
    if (keyboard && this.isRecordUsable(keyboard)) {
      const active = this.deepActiveElement();
      const insideToolbar = active ? this.overlay.toolbar.contains(active) : false;
      if (active === keyboard.element || insideToolbar) {
        if (this.overlay.getActiveRecord() !== keyboard) this.showRecord(keyboard, 'keyboard');
        return;
      }
      this.keyboardRecord = null;
    }
    this.hideActiveToolbar(true);
  }

  private hideActiveToolbar(force = false): void {
    if (!force && this.overlay.isBusy()) return;
    const active = this.overlay.shadow.activeElement;
    if (active && this.overlay.toolbar.contains(active)) {
      try {
        (active as HTMLElement).blur();
      } catch {
        // ignora
      }
    }
    this.overlay.hideToolbarForced();
    this.stopPositionLoop();
    this.hoveredRecord = null;
    this.keyboardRecord = null;
    this.toolbarPointerInside = false;
    this.toolbarFocusInside = false;
    this.cancelHideTimer();
    this.scheduleInlineUpdate();
  }

  private deepActiveElement(): Element | null {
    let active: Element | null = document.activeElement;
    let guard = 0;
    while (active && guard < 20) {
      guard += 1;
      const shadowInner = active.shadowRoot?.activeElement ?? null;
      if (shadowInner) {
        active = shadowInner;
        continue;
      }
      if (active.localName.toLowerCase() === 'iframe') {
        try {
          const inner = (active as HTMLIFrameElement).contentDocument?.activeElement ?? null;
          if (inner && inner !== active) {
            active = inner;
            continue;
          }
        } catch {
          // iframe cross-origin
        }
      }
      break;
    }
    return active;
  }

  // -------------------------------------------------------------------------
  // Eventi overlay e pagina
  // -------------------------------------------------------------------------

  private bindOverlayEvents(): void {
    this.overlay.toolbar.addEventListener('pointerenter', () => {
      this.toolbarPointerInside = true;
      this.cancelHideTimer();
    });
    this.overlay.toolbar.addEventListener('pointerleave', () => {
      this.toolbarPointerInside = false;
      this.scheduleHideIfNotInteracted();
    });
    this.overlay.toolbar.addEventListener('focusin', () => {
      this.toolbarFocusInside = true;
      this.cancelHideTimer();
    });
    this.overlay.toolbar.addEventListener('focusout', () => {
      window.setTimeout(() => {
        if (this.destroyed) return;
        const active = this.overlay.shadow.activeElement;
        this.toolbarFocusInside = !!active && this.overlay.toolbar.contains(active);
        if (!this.toolbarFocusInside) this.scheduleHideIfNotInteracted();
      }, 0);
    });
  }

  private bindPageEvents(): void {
    window.addEventListener('keydown', this.onGlobalKeydown, true);
    document.addEventListener('pointerdown', this.onGlobalPointerDown, true);
    window.addEventListener('scroll', this.onViewportScroll, true);
    window.addEventListener('resize', this.onViewportResize, { passive: true });
    window.addEventListener('popstate', this.onHistoryChange);
    window.addEventListener('hashchange', this.onHistoryChange);
  }

  private readonly onHistoryChange = (): void => {
    if (this.destroyed) return;
    // pushState non emette eventi nel mondo isolato: l'heartbeat controlla
    // anche l'URL; popstate/hashchange anticipano il controllo.
    this.handleUrlChange();
  };

  private readonly onGlobalKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    if (this.manual.isActive()) return; // gestito da ManualSelection
    if (this.overlay.isBusy()) return;
    if (this.manualRecord) {
      event.preventDefault();
      event.stopPropagation();
      this.dismissManualRecord();
      return;
    }
    if (this.overlay.isToolbarVisible() && this.overlay.getActiveRecord()) {
      event.preventDefault();
      event.stopPropagation();
      this.handleToolbarDismiss();
    }
  };

  private readonly onGlobalPointerDown = (event: PointerEvent): void => {
    if (!this.manualRecord || this.manual.isActive()) return;
    if (this.overlay.isInOverlay(event)) return;
    this.dismissManualRecord();
  };

  private readonly onViewportScroll = (): void => {
    this.scheduleInlineUpdate();
    if (!this.manualRecord?.areaRect) return;
    this.overlay.toast('Selezione area annullata dopo lo scorrimento della pagina.', 'info');
    this.dismissManualRecord();
  };

  private readonly onViewportResize = (): void => {
    this.scheduleScan();
    this.scheduleInlineUpdate();
    if (!this.manualRecord?.areaRect) return;
    this.overlay.toast('Selezione area annullata dopo il ridimensionamento della finestra.', 'info');
    this.dismissManualRecord();
  };

  // -------------------------------------------------------------------------
  // Selezione manuale
  // -------------------------------------------------------------------------

  startManualSelection(): boolean {
    if (this.destroyed) return false;
    if (this.overlay.isBusy()) {
      this.overlay.toast('Attendi il completamento dell’esportazione in corso.', 'info');
      return false;
    }
    this.cancelHideTimer();
    if (this.manualRecord) this.dismissManualRecord();
    this.hideActiveToolbar(true);
    this.hoveredRecord = null;
    this.keyboardRecord = null;
    this.manual.start('element');
    return true;
  }

  private cancelManualSelection(): void {
    if (this.manual.isActive()) this.manual.stop();
  }

  private manualLabel(pick: ManualPick): string {
    const element = pick.element;
    const aria = element.getAttribute('aria-label')?.trim();
    if (aria) return aria;
    const tag = element.localName.toLowerCase();
    if (tag === 'img') {
      const alt = element.getAttribute('alt')?.trim();
      if (alt) return alt;
    }
    if (tag === 'iframe') {
      const title = element.getAttribute('title')?.trim();
      if (title) return title;
    }
    if (pick.kind === 'svg') {
      for (const child of Array.from(element.children)) {
        if (child.localName.toLowerCase() === 'title') {
          const text = child.textContent?.trim();
          if (text) return text;
        }
      }
      return 'Grafico SVG';
    }
    if (pick.kind === 'canvas') return 'Grafico Canvas';
    if (pick.kind === 'image') return 'Immagine';
    if (pick.kind === 'iframe') return 'Visualizzazione in iframe';
    return 'Elemento selezionato';
  }

  private createManualRecordFromPick(pick: ManualPick): void {
    const record: CandidateRecord = {
      key: `cge-manual-${++this.keyCounter}`,
      element: pick.element,
      document: pick.element.ownerDocument,
      kind: pick.kind,
      vector: pick.vector,
      label: this.manualLabel(pick),
      source: 'manual',
      pinned: true,
    };
    if (pick.vectorUrl) record.vectorUrl = pick.vectorUrl;
    if (pick.limitation) record.limitation = pick.limitation;
    if (pick.limitationDetail) record.limitationDetail = pick.limitationDetail;
    this.activateManualRecord(record);
  }

  private createManualAreaRecord(area: Box): void {
    const record: CandidateRecord = {
      key: `cge-manual-${++this.keyCounter}`,
      element: null,
      document,
      kind: 'area',
      vector: false,
      label: 'Area selezionata',
      source: 'manual',
      pinned: true,
      limitation: 'capture-only',
      areaRect: { ...area },
    };
    this.activateManualRecord(record);
  }

  private activateManualRecord(record: CandidateRecord): void {
    this.manualRecord = record;
    this.cancelHideTimer();
    const rect = this.getRecordVisibleRect(record);
    if (!rect) {
      this.manualRecord = null;
      this.overlay.toast('Errore: l’elemento selezionato non è più visibile nella pagina.', 'error');
      return;
    }
    this.overlay.showToolbar(record, 'manual', this.settings);
    this.overlay.positionToolbar(rect);
    this.overlay.showFocusBox(rect);
    this.startPositionLoop();
    this.maybeUpgradeImage(record);
  }

  private dismissManualRecord(): void {
    const record = this.manualRecord;
    if (!record) return;
    this.manualRecord = null;
    if (this.overlay.getActiveRecord() === record) this.hideActiveToolbar(true);
  }

  private handleToolbarDismiss(): void {
    if (this.overlay.isBusy()) return;
    if (this.manualRecord) {
      this.dismissManualRecord();
      return;
    }
    const record = this.overlay.getActiveRecord();
    const reason = this.overlay.getActiveReason();
    const shouldRefocus = this.toolbarFocusInside || reason === 'keyboard';
    this.hideActiveToolbar(true);
    const target = record?.element;
    if (shouldRefocus && target && target.isConnected) {
      const active = this.deepActiveElement();
      if (active !== target) {
        this.suppressedFocus.add(target);
        try {
          (target as HTMLElement | SVGElement).focus({ preventScroll: true });
        } catch {
          this.suppressedFocus.delete(target);
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Azioni di esportazione
  // -------------------------------------------------------------------------

  private cycleScope(): void {
    const record = this.overlay.getActiveRecord();
    if (!record || this.overlay.isBusy() || this.manual.isActive() || this.manualRecord) return;
    const choices = getScopeChoices(record);
    if (choices.length <= 1) return;
    const nextIndex = (getCurrentScopeIndex(record) + 1) % choices.length;
    record.scopeIndex = nextIndex;
    this.overlay.updateSettings(this.settings);
    this.syncToolbarPosition();
    const choice = choices[nextIndex]!;
    this.overlay.toast(
      `Area selezionata: ${choice.roleLabel}${choice.label ? ` — ${choice.label}` : ''}.`,
      'info',
      2600,
    );
  }

  private async handleAction(action: ToolbarAction, recordOverride?: CandidateRecord): Promise<void> {
    const record = recordOverride ?? this.overlay.getActiveRecord();
    if (!record || this.overlay.isBusy()) return;
    const effective = getEffectiveCandidate(record);
    if (action === 'download-svg' && !effective.vector) return;

    this.cancelHideTimer();
    this.overlay.setBusy(true, action);
    try {
      const outcome: ExportOutcome = await executeExport(effective, action, this.settings, this.overlay, new Date());
      this.announceSuccess(outcome, action);
      if (outcome.notice) this.overlay.toast(outcome.notice, 'info', 7000);
    } catch (error) {
      const message = error instanceof ExportError ? error.message : readableError(error, 'Esportazione non riuscita.');
      this.overlay.toast(`Errore: ${message}`, 'error');
      if (!(error instanceof ExportError)) {
        console.warn('[ChatGPT Graph Exporter] Export non riuscito:', error);
      }
    } finally {
      this.overlay.setHiddenForCapture(false);
      this.overlay.setBusy(false);
      const active = this.overlay.getActiveRecord();
      if (!active) {
        this.stopPositionLoop();
      } else if (active.source === 'auto' && !this.settings.autoDetect) {
        this.hideActiveToolbar(true);
      } else if (this.isRecordUsable(active)) {
        this.syncToolbarPosition();
      } else {
        if (this.manualRecord === active) this.manualRecord = null;
        this.hideActiveToolbar(true);
      }
      this.scheduleInlineUpdate();
      this.scheduleHideIfNotInteracted(240);
    }
  }

  private announceSuccess(outcome: ExportOutcome, action: ToolbarAction): void {
    if (action === 'copy-png') {
      this.overlay.toast(
        `PNG copiato negli appunti (${this.settings.scale}x, ${outcome.width}×${outcome.height} px).`,
        'success',
      );
      return;
    }
    if (outcome.format === 'svg') {
      this.overlay.toast(
        `SVG scaricato: ${outcome.filename} (${Math.round(outcome.width)}×${Math.round(outcome.height)} px CSS).`,
        'success',
      );
      return;
    }
    this.overlay.toast(
      `PNG scaricato: ${outcome.filename} (${outcome.width}×${outcome.height} px, ${this.settings.scale}x).`,
      'success',
    );
  }
}

async function boot(): Promise<void> {
  const guard = globalThis as typeof globalThis & { __cgeController?: GraphExporterController };
  if (guard.__cgeController) return;
  const existingRoot = document.getElementById('cge-root');
  if (existingRoot && existingRoot.hasAttribute('data-cge-root')) {
    // Un'istanza precedente (es. estensione ricaricata) ha lasciato l'host.
    existingRoot.remove();
  }
  const settings = await loadSettings();
  // Manifest e service worker possono avviare boot in parallelo.
  if (guard.__cgeController) return;
  const controller = new GraphExporterController(settings);
  guard.__cgeController = controller;
  controller.start();
}

if (typeof chrome !== 'undefined' && chrome.runtime?.id) {
  void boot();
}
