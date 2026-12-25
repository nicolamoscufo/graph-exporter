import { clamp } from '../shared/geometry';
import type { Box, Settings } from '../shared/types';
import { OVERLAY_ID } from './dom';
import { OVERLAY_STYLES } from './styles';
import { getCurrentScopeIndex, getEffectiveCandidate, getScopeChoices, type CandidateRecord } from './types';

export type ToolbarAction = 'copy-png' | 'download-png' | 'download-svg';
export type ManualMode = 'element' | 'area';
export type ToastVariant = 'success' | 'error' | 'info';
export type ToolbarReason = 'hover' | 'keyboard' | 'manual';

export interface OverlayCallbacks {
  onAction: (action: ToolbarAction) => void;
  onInlineAction: (record: CandidateRecord, action: ToolbarAction) => void;
  onManualModeSelect: (mode: ManualMode) => void;
  onManualCancel: () => void;
  onToolbarDismiss: () => void;
  onScopeCycle: () => void;
}

const ICON_COPY = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.7"/><path d="M3.5 10.5h-1a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v1"/></svg>`;
const ICON_DOWNLOAD = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.2v7.3"/><path d="m5 6.8 3 3 3-3"/><path d="M2.7 11.1v1.4a1 1 0 0 0 1 1h8.6a1 1 0 0 0 1-1v-1.4"/></svg>`;
const ICON_SCOPE = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="2.5"/><rect x="5.2" y="5.2" width="5.6" height="5.6" rx="1.2"/></svg>`;

const TOOLBAR_HTML = `
  <div class="cge-focus-box" data-cge-focus-box hidden></div>
  <div class="cge-toolbar" role="toolbar" aria-label="Esporta visualizzazione" aria-hidden="true" aria-busy="false" data-cge-toolbar data-visible="false">
    <button type="button" data-cge-action="copy-png" class="cge-btn-secondary" title="Copia PNG negli appunti">
      <span class="cge-btn-icon">${ICON_COPY}</span><span class="cge-btn-label">Copia PNG</span>
    </button>
    <button type="button" data-cge-action="download-png" class="cge-btn-secondary" title="Scarica PNG">
      <span class="cge-btn-icon">${ICON_DOWNLOAD}</span><span class="cge-btn-label">Scarica PNG</span>
    </button>
    <button type="button" data-cge-action="download-svg" class="cge-btn-secondary" title="Scarica SVG" hidden>
      <span class="cge-btn-icon">${ICON_DOWNLOAD}</span><span class="cge-btn-label">Scarica SVG</span>
    </button>
    <button type="button" data-cge-action="scope" data-cge-scope class="cge-btn-secondary" title="Cambia area" hidden>
      <span class="cge-btn-icon">${ICON_SCOPE}</span><span class="cge-btn-label" data-cge-scope-label>Area</span>
    </button>
    <span class="cge-limit" data-cge-limit hidden>
      <span class="cge-limit-mark" aria-hidden="true">!</span>
      <span class="cge-limit-text" data-cge-limit-text></span>
    </span>
  </div>
  <div class="cge-manual" data-cge-manual data-mode="element" hidden>
    <div class="cge-pick-box" data-cge-pick-box hidden></div>
    <div class="cge-area-box" data-cge-area-box hidden>
      <span class="cge-area-size" data-cge-area-size></span>
    </div>
    <div class="cge-manual-hud" data-cge-manual-hud role="group" aria-label="Selezione manuale">
      <span class="cge-hud-badge">Selezione manuale</span>
      <span class="cge-hud-help" data-cge-hud-help>Passa il mouse e clicca un elemento da esportare.</span>
      <span class="cge-hud-modes" role="group" aria-label="Modalità di selezione">
        <button type="button" data-cge-mode="element" aria-pressed="true">Elemento</button>
        <button type="button" data-cge-mode="area" aria-pressed="false">Area</button>
      </span>
      <button type="button" class="cge-hud-cancel" data-cge-cancel>Annulla <kbd>Esc</kbd></button>
    </div>
  </div>
  <div class="cge-toasts" data-cge-toasts role="status" aria-live="polite" aria-relevant="additions"></div>
`;

function setImportantStyle(element: HTMLElement, property: string, value: string): void {
  element.style.setProperty(property, value, 'important');
}

export class Overlay {
  readonly host: HTMLDivElement;
  readonly shadow: ShadowRoot;
  readonly toolbar: HTMLDivElement;
  readonly buttons: Record<ToolbarAction, HTMLButtonElement>;
  readonly limitNote: HTMLSpanElement;
  readonly limitText: HTMLSpanElement;
  readonly scopeButton: HTMLButtonElement;
  readonly scopeButtonLabel: HTMLSpanElement;
  readonly focusBox: HTMLDivElement;
  readonly manualLayer: HTMLDivElement;
  readonly pickBox: HTMLDivElement;
  readonly areaBox: HTMLDivElement;
  readonly areaSize: HTMLSpanElement;
  readonly manualHud: HTMLDivElement;
  readonly hudHelp: HTMLSpanElement;
  readonly hudModeButtons: Record<ManualMode, HTMLButtonElement>;
  readonly hudCancel: HTMLButtonElement;
  readonly toastRegion: HTMLDivElement;
  readonly inlineLayer: HTMLDivElement;
  readonly callbacks: OverlayCallbacks;
  private readonly inlineBars = new Map<CandidateRecord, HTMLDivElement>();

  private readonly doc: Document;
  private activeRecord: CandidateRecord | null = null;
  private activeReason: ToolbarReason = 'hover';
  private visible = false;
  private busy = false;
  private currentSettings: Settings;
  private readonly toastTimers = new Map<HTMLElement, number>();
  private destroyed = false;

  constructor(doc: Document, settings: Settings, callbacks: OverlayCallbacks) {
    this.doc = doc;
    this.currentSettings = settings;
    this.callbacks = callbacks;

    const existing = doc.getElementById(OVERLAY_ID);
    if (existing && existing.hasAttribute('data-cge-root')) existing.remove();

    this.host = doc.createElement('div');
    this.host.id = OVERLAY_ID;
    this.host.setAttribute('data-cge-root', 'true');
    setImportantStyle(this.host, 'position', 'fixed');
    setImportantStyle(this.host, 'top', '0');
    setImportantStyle(this.host, 'left', '0');
    setImportantStyle(this.host, 'width', '0');
    setImportantStyle(this.host, 'height', '0');
    setImportantStyle(this.host, 'overflow', 'visible');
    setImportantStyle(this.host, 'margin', '0');
    setImportantStyle(this.host, 'padding', '0');
    setImportantStyle(this.host, 'border', '0');
    setImportantStyle(this.host, 'background', 'none');
    setImportantStyle(this.host, 'pointer-events', 'none');
    setImportantStyle(this.host, 'z-index', '2147483647');
    setImportantStyle(this.host, 'display', 'block');
    setImportantStyle(this.host, 'visibility', 'visible');
    setImportantStyle(this.host, 'opacity', '1');
    setImportantStyle(this.host, 'transform', 'none');
    setImportantStyle(this.host, 'filter', 'none');

    this.shadow = this.host.attachShadow({ mode: 'open' });
    // Constructable stylesheet: funziona anche su pagine con CSP severa sugli
    // stili inline; fallback a <style> se non supportato.
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(OVERLAY_STYLES);
      this.shadow.adoptedStyleSheets = [sheet];
    } catch {
      const style = doc.createElement('style');
      style.textContent = OVERLAY_STYLES;
      this.shadow.appendChild(style);
    }

    const layer = doc.createElement('div');
    layer.className = 'cge-layer';
    layer.innerHTML = TOOLBAR_HTML;
    this.shadow.appendChild(layer);

    this.toolbar = this.query<HTMLDivElement>('[data-cge-toolbar]');
    this.buttons = {
      'copy-png': this.query<HTMLButtonElement>('[data-cge-action="copy-png"]'),
      'download-png': this.query<HTMLButtonElement>('[data-cge-action="download-png"]'),
      'download-svg': this.query<HTMLButtonElement>('[data-cge-action="download-svg"]'),
    };
    this.limitNote = this.query<HTMLSpanElement>('[data-cge-limit]');
    this.limitText = this.query<HTMLSpanElement>('[data-cge-limit-text]');
    this.scopeButton = this.query<HTMLButtonElement>('[data-cge-scope]');
    this.scopeButtonLabel = this.query<HTMLSpanElement>('[data-cge-scope-label]');
    this.focusBox = this.query<HTMLDivElement>('[data-cge-focus-box]');
    this.manualLayer = this.query<HTMLDivElement>('[data-cge-manual]');
    this.pickBox = this.query<HTMLDivElement>('[data-cge-pick-box]');
    this.areaBox = this.query<HTMLDivElement>('[data-cge-area-box]');
    this.areaSize = this.query<HTMLSpanElement>('[data-cge-area-size]');
    this.manualHud = this.query<HTMLDivElement>('[data-cge-manual-hud]');
    this.hudHelp = this.query<HTMLSpanElement>('[data-cge-hud-help]');
    this.hudModeButtons = {
      element: this.query<HTMLButtonElement>('[data-cge-mode="element"]'),
      area: this.query<HTMLButtonElement>('[data-cge-mode="area"]'),
    };
    this.hudCancel = this.query<HTMLButtonElement>('[data-cge-cancel]');
    this.toastRegion = this.query<HTMLDivElement>('[data-cge-toasts]');
    this.inlineLayer = doc.createElement('div');
    this.inlineLayer.className = 'cge-inline-layer';
    this.inlineLayer.dataset.cgeInlineLayer = 'true';
    layer.appendChild(this.inlineLayer);

    this.bindEvents();
    this.ensureMounted();
    this.renderToolbar();
  }

  // L'idratazione della pagina può rimuovere l'host dopo il primo scan.
  ensureMounted(): void {
    if (!this.destroyed && !this.host.isConnected) this.doc.documentElement?.appendChild(this.host);
  }

  private query<T extends Element>(selector: string): T {
    const element = this.shadow.querySelector<T>(selector);
    if (!element) throw new Error(`Elemento overlay mancante: ${selector}`);
    return element;
  }

  private bindEvents(): void {
    for (const action of Object.keys(this.buttons) as ToolbarAction[]) {
      const button = this.buttons[action];
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (this.busy) return;
        this.callbacks.onAction(action);
      });
    }

    this.scopeButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (this.busy) return;
      this.callbacks.onScopeCycle();
    });

    for (const eventName of ['pointerdown', 'mousedown', 'click', 'dblclick'] as const) {
      this.toolbar.addEventListener(eventName, (event) => {
        event.stopPropagation();
      });
    }

    this.toolbar.addEventListener('keydown', (event) => {
      event.stopPropagation();
      const buttons = this.visibleActionButtons();
      const active = this.shadow.activeElement;
      const index = buttons.indexOf(active as HTMLButtonElement);
      if (event.key === 'Escape') {
        event.preventDefault();
        this.callbacks.onToolbarDismiss();
        return;
      }
      let nextIndex: number | null = null;
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        nextIndex = index < 0 ? 0 : (index + 1) % buttons.length;
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        nextIndex = index <= 0 ? buttons.length - 1 : index - 1;
      } else if (event.key === 'Home') {
        nextIndex = 0;
      } else if (event.key === 'End') {
        nextIndex = buttons.length - 1;
      }
      if (nextIndex !== null) {
        event.preventDefault();
        buttons[nextIndex]?.focus();
      }
    });

    this.manualHud.addEventListener('click', (event) => event.stopPropagation());
    this.manualHud.addEventListener('pointerdown', (event) => event.stopPropagation());
    this.manualHud.addEventListener('mousedown', (event) => event.stopPropagation());
    this.manualHud.addEventListener('keydown', (event) => event.stopPropagation());
    this.hudModeButtons.element.addEventListener('click', (event) => {
      event.preventDefault();
      this.callbacks.onManualModeSelect('element');
    });
    this.hudModeButtons.area.addEventListener('click', (event) => {
      event.preventDefault();
      this.callbacks.onManualModeSelect('area');
    });
    this.hudCancel.addEventListener('click', (event) => {
      event.preventDefault();
      this.callbacks.onManualCancel();
    });

    this.toastRegion.addEventListener('click', (event) => event.stopPropagation());
    this.toastRegion.addEventListener('pointerdown', (event) => event.stopPropagation());
  }

  visibleActionButtons(): HTMLButtonElement[] {
    return Array.from(this.toolbar.querySelectorAll<HTMLButtonElement>('button')).filter((button) => !button.hidden);
  }

  primaryAction(): ToolbarAction {
    const effective = this.activeRecord ? getEffectiveCandidate(this.activeRecord) : null;
    if (this.currentSettings.defaultFormat === 'svg' && effective?.vector) return 'download-svg';
    return 'download-png';
  }

  getActiveRecord(): CandidateRecord | null {
    return this.activeRecord;
  }

  getActiveReason(): ToolbarReason {
    return this.activeReason;
  }

  isToolbarVisible(): boolean {
    return this.visible;
  }

  isBusy(): boolean {
    return this.busy;
  }

  isInOverlay(event: Event): boolean {
    return event.composedPath().includes(this.host);
  }

  /** Mostra la toolbar per un record, già posizionata dal controller. */
  showToolbar(record: CandidateRecord, reason: ToolbarReason, settings?: Settings): void {
    if (settings) this.currentSettings = settings;
    this.restoreInlineBar(this.activeRecord);
    this.activeRecord = record;
    this.activeReason = reason;
    this.suppressInlineBar(record);
    this.renderToolbar();
    this.visible = true;
    this.toolbar.dataset.visible = 'true';
    this.toolbar.setAttribute('aria-hidden', 'false');
  }

  hideToolbar(): void {
    if (this.busy) return;
    this.restoreInlineBar(this.activeRecord);
    this.visible = false;
    this.activeRecord = null;
    this.activeReason = 'hover';
    this.toolbar.dataset.visible = 'false';
    this.toolbar.setAttribute('aria-hidden', 'true');
    this.hideFocusBox();
  }

  hideToolbarForced(): void {
    this.busy = false;
    this.toolbar.setAttribute('aria-busy', 'false');
    this.restoreInlineBar(this.activeRecord);
    this.visible = false;
    this.activeRecord = null;
    this.activeReason = 'hover';
    this.toolbar.dataset.visible = 'false';
    this.toolbar.setAttribute('aria-hidden', 'true');
    this.hideFocusBox();
  }

  updateSettings(settings: Settings): void {
    this.currentSettings = settings;
    this.renderToolbar();
    for (const [record, bar] of this.inlineBars) this.renderInlineBar(record, bar);
  }

  private renderToolbar(): void {
    const record = this.activeRecord;
    if (!record) return;
    const effective = getEffectiveCandidate(record);
    const scale = this.currentSettings.scale;
    const vector = effective.vector;

    this.buttons['download-svg'].hidden = !vector;
    const primary = this.primaryAction();
    const desiredOrder: ToolbarAction[] = vector
      ? ['copy-png', primary, primary === 'download-svg' ? 'download-png' : 'download-svg']
      : ['copy-png', 'download-png'];
    const currentOrder = Array.from(
      this.toolbar.querySelectorAll<HTMLButtonElement>('button[data-cge-action]:not([data-cge-scope])'),
    ).map((button) => button.dataset.cgeAction);
    if (currentOrder.join(',') !== desiredOrder.join(',')) {
      for (const action of desiredOrder) {
        this.toolbar.insertBefore(this.buttons[action], this.limitNote);
      }
    }
    // Il pulsante dell'area sta dopo i pulsanti di esportazione e prima della nota.
    this.toolbar.insertBefore(this.scopeButton, this.limitNote);

    for (const action of Object.keys(this.buttons) as ToolbarAction[]) {
      const button = this.buttons[action];
      const isPrimary = action === primary;
      button.classList.toggle('cge-btn-primary', isPrimary);
      button.classList.toggle('cge-btn-secondary', !isPrimary);
    }

    this.buttons['copy-png'].title = `Copia PNG ${scale}x negli appunti (immagine)`;
    this.buttons['download-png'].title = `Scarica PNG ${scale}x`;
    this.buttons['download-svg'].title =
      effective.kind === 'svg'
        ? 'Scarica SVG vettoriale (stili incorporati)'
        : 'Scarica SVG del grafico interno (senza contenitore HTML)';
    this.toolbar.setAttribute('aria-label', `Esporta ${effective.label || 'visualizzazione'}`);

    const choices = getScopeChoices(record);
    const showScope = choices.length > 1;
    this.scopeButton.hidden = !showScope;
    if (showScope) {
      const currentIndex = getCurrentScopeIndex(record);
      const currentChoice = choices[currentIndex]!;
      const nextChoice = choices[(currentIndex + 1) % choices.length]!;
      this.scopeButtonLabel.textContent = nextChoice.roleLabel;
      this.scopeButton.title = `Cambia area: ora ${currentChoice.roleLabel}${currentChoice.label ? ` (${currentChoice.label})` : ''} → ${nextChoice.roleLabel}${nextChoice.label ? ` (${nextChoice.label})` : ''}`;
      this.scopeButton.dataset.cgeScopeCurrent = currentChoice.role;
      this.scopeButton.dataset.cgeScopeNext = nextChoice.role;
      this.scopeButton.setAttribute(
        'aria-label',
        `Cambia area di esportazione. Ora: ${currentChoice.roleLabel}. Passa a: ${nextChoice.roleLabel}.`,
      );
    } else {
      delete this.scopeButton.dataset.cgeScopeCurrent;
      delete this.scopeButton.dataset.cgeScopeNext;
      this.scopeButton.removeAttribute('aria-label');
    }

    const showLimit = effective.limitation === 'cross-origin';
    this.limitNote.hidden = !showLimit;
    if (showLimit) {
      this.limitText.textContent = 'Solo area visibile';
      this.limitNote.title =
        effective.limitationDetail ??
        'Iframe cross-origin: è possibile esportare solo l’area visibile tramite cattura schermo.';
      this.limitNote.setAttribute(
        'aria-label',
        effective.limitationDetail ?? 'Limitazione: iframe cross-origin, solo area visibile.',
      );
    } else {
      this.limitNote.removeAttribute('title');
      this.limitNote.removeAttribute('aria-label');
    }
  }

  /** Posiziona la toolbar vicino all'ancora visibile, senza uscire dalla viewport. */
  positionToolbar(anchor: Box): void {
    if (!this.visible) return;
    const win = this.doc.defaultView ?? window;
    const viewportWidth = win.innerWidth;
    const viewportHeight = win.innerHeight;
    const margin = 8;
    const gap = 6;
    const width = this.toolbar.offsetWidth;
    const height = this.toolbar.offsetHeight;
    if (width <= 0 || height <= 0) return;

    const anchorRight = clamp(anchor.right, margin, Math.max(margin, viewportWidth - margin));
    const anchorTop = clamp(anchor.top, margin, Math.max(margin, viewportHeight - margin));
    const anchorBottom = clamp(anchor.bottom, margin, Math.max(margin, viewportHeight - margin));

    const maxLeft = Math.max(margin, viewportWidth - width - margin);
    const maxTop = Math.max(margin, viewportHeight - height - margin);
    const left = clamp(anchorRight - width, margin, maxLeft);

    // Preferisce i pulsanti subito sotto il grafico/immagine; usa lo spazio
    // sopra solo quando sotto non c'è posto nella viewport.
    const below = anchorBottom + gap;
    let top = below;
    let placement: 'below' | 'above' | 'inside' = 'below';
    if (below + height > viewportHeight - margin) {
      const above = anchorTop - height - gap;
      if (above >= margin) {
        top = above;
        placement = 'above';
      } else {
        top = clamp(anchorTop + gap, margin, maxTop);
        placement = 'inside';
      }
    }
    top = clamp(top, margin, maxTop);

    this.toolbar.dataset.placement = placement;
    this.toolbar.style.left = `${Math.round(left)}px`;
    this.toolbar.style.top = `${Math.round(top)}px`;
  }

  // -------------------------------------------------------------------------
  // Barre azioni persistenti sotto ogni grafico rilevato
  // -------------------------------------------------------------------------

  private suppressInlineBar(record: CandidateRecord | null): void {
    if (!record) return;
    const bar = this.inlineBars.get(record);
    if (bar) bar.style.display = 'none';
  }

  private restoreInlineBar(record: CandidateRecord | null): void {
    if (!record) return;
    const bar = this.inlineBars.get(record);
    if (!bar) return;
    if (bar.dataset.cgeInlineAnchor === 'true') bar.style.display = 'flex';
  }

  private createInlineBar(record: CandidateRecord): HTMLDivElement {
    const bar = this.doc.createElement('div');
    bar.className = 'cge-inline-bar';
    bar.dataset.cgeInlineBar = 'true';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Esporta visualizzazione');
    const definitions: Array<{ action: ToolbarAction; icon: string; label: string }> = [
      { action: 'copy-png', icon: ICON_COPY, label: 'Copia PNG' },
      { action: 'download-png', icon: ICON_DOWNLOAD, label: 'Scarica PNG' },
      { action: 'download-svg', icon: ICON_DOWNLOAD, label: 'Scarica SVG' },
    ];
    for (const definition of definitions) {
      const button = this.doc.createElement('button');
      button.type = 'button';
      button.dataset.cgeInlineAction = definition.action;
      button.title = definition.label;
      button.setAttribute('aria-label', definition.label);
      button.innerHTML = `<span class="cge-btn-icon">${definition.icon}</span><span class="cge-btn-label">${definition.label}</span>`;
      for (const eventName of ['pointerdown', 'mousedown', 'click', 'dblclick'] as const) {
        button.addEventListener(eventName, (event) => {
          event.stopPropagation();
        });
      }
      button.addEventListener('click', (event) => {
        event.preventDefault();
        if (this.busy) return;
        this.callbacks.onInlineAction(record, definition.action);
      });
      bar.appendChild(button);
    }
    bar.addEventListener('pointerdown', (event) => event.stopPropagation());
    bar.addEventListener('click', (event) => event.stopPropagation());
    return bar;
  }

  private renderInlineBar(record: CandidateRecord, bar: HTMLDivElement): void {
    const effective = getEffectiveCandidate(record);
    const vector = effective.vector;
    const scale = this.currentSettings.scale;
    const primary = this.primaryActionFor(effective);
    bar.setAttribute('aria-label', `Esporta ${effective.label || 'visualizzazione'}`);
    for (const action of ['copy-png', 'download-png', 'download-svg'] as ToolbarAction[]) {
      const button = bar.querySelector<HTMLButtonElement>(`[data-cge-inline-action="${action}"]`);
      if (!button) continue;
      if (action === 'download-svg') {
        button.hidden = !vector;
        button.title = effective.kind === 'svg'
          ? 'Scarica SVG vettoriale (stili incorporati)'
          : 'Scarica SVG del grafico interno';
      } else if (action === 'copy-png') {
        button.title = `Copia PNG ${scale}x negli appunti (immagine)`;
      } else {
        button.title = `Scarica PNG ${scale}x`;
      }
      button.classList.toggle('cge-btn-primary', action === primary);
      button.classList.toggle('cge-btn-secondary', action !== primary);
    }
  }

  private primaryActionFor(effective: CandidateRecord): ToolbarAction {
    if (this.currentSettings.defaultFormat === 'svg' && effective.vector) return 'download-svg';
    return 'download-png';
  }

  syncInlineBars(records: CandidateRecord[], settings?: Settings): void {
    if (settings) this.currentSettings = settings;
    const active = new Set(records);
    for (const [record, bar] of [...this.inlineBars]) {
      if (!active.has(record)) {
        bar.remove();
        this.inlineBars.delete(record);
      }
    }
    for (const record of records) {
      const effective = getEffectiveCandidate(record);
      const usable = effective.areaRect ? true : !!effective.element && effective.element.isConnected;
      if (!usable) {
        this.removeInlineBar(record);
        continue;
      }
      let bar = this.inlineBars.get(record);
      if (!bar) {
        bar = this.createInlineBar(record);
        this.inlineBars.set(record, bar);
        this.inlineLayer.appendChild(bar);
      }
      this.renderInlineBar(record, bar);
    }
  }

  removeInlineBar(record: CandidateRecord): void {
    const bar = this.inlineBars.get(record);
    if (!bar) return;
    bar.remove();
    this.inlineBars.delete(record);
  }

  clearInlineBars(): void {
    for (const bar of this.inlineBars.values()) bar.remove();
    this.inlineBars.clear();
  }

  /** Posiziona la barra azioni persistente sotto l'elemento (o sopra se manca spazio). */
  positionInlineBar(record: CandidateRecord, anchor: Box | null): void {
    const bar = this.inlineBars.get(record);
    if (!bar) return;
    if (!anchor || anchor.width <= 0 || anchor.height <= 0 || (this.activeRecord === record && this.visible)) {
      bar.dataset.cgeInlineAnchor = anchor ? 'true' : 'false';
      bar.style.display = 'none';
      return;
    }
    const win = this.doc.defaultView ?? window;
    const viewportWidth = win.innerWidth;
    const viewportHeight = win.innerHeight;
    const margin = 8;
    const gap = 6;
    bar.classList.toggle('cge-compact', anchor.width < (record.vector ? 330 : 225));
    bar.style.display = 'flex';
    bar.dataset.cgeInlineAnchor = 'true';
    const width = bar.offsetWidth;
    const height = bar.offsetHeight;
    if (width <= 0 || height <= 0) return;
    const left = clamp(anchor.right - width, margin, Math.max(margin, viewportWidth - width - margin));
    const below = anchor.bottom + gap;
    let top = below;
    let placement: 'below' | 'above' | 'inside' = 'below';
    if (below + height > viewportHeight - margin) {
      const above = anchor.top - height - gap;
      if (above >= margin) {
        top = above;
        placement = 'above';
      } else {
        top = clamp(anchor.bottom - height - margin, margin, Math.max(margin, viewportHeight - height - margin));
        placement = 'inside';
      }
    }
    top = clamp(top, margin, Math.max(margin, viewportHeight - height - margin));
    bar.dataset.placement = placement;
    bar.style.left = `${Math.round(left)}px`;
    bar.style.top = `${Math.round(top)}px`;
  }

  setBusy(busy: boolean, action?: ToolbarAction): void {
    this.busy = busy;
    this.inlineLayer.dataset.busy = busy ? 'true' : 'false';
    this.toolbar.setAttribute('aria-busy', busy ? 'true' : 'false');
    if (busy && action) this.toolbar.dataset.busyAction = action;
    else delete this.toolbar.dataset.busyAction;
    for (const key of Object.keys(this.buttons) as ToolbarAction[]) {
      const button = this.buttons[key];
      button.classList.toggle('is-busy', busy && key === action);
      if (busy) button.setAttribute('aria-disabled', 'true');
      else button.removeAttribute('aria-disabled');
    }
    if (busy) this.scopeButton.setAttribute('aria-disabled', 'true');
    else this.scopeButton.removeAttribute('aria-disabled');
  }

  focusDefaultAction(): void {
    const primary = this.buttons[this.primaryAction()];
    if (primary && !primary.hidden) primary.focus();
    else this.visibleActionButtons()[0]?.focus();
  }

  focusFirstAction(): void {
    this.visibleActionButtons()[0]?.focus();
  }

  showFocusBox(rect: Box | null): void {
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      this.hideFocusBox();
      return;
    }
    this.focusBox.hidden = false;
    this.focusBox.style.left = `${Math.round(rect.left)}px`;
    this.focusBox.style.top = `${Math.round(rect.top)}px`;
    this.focusBox.style.width = `${Math.round(rect.width)}px`;
    this.focusBox.style.height = `${Math.round(rect.height)}px`;
  }

  hideFocusBox(): void {
    this.focusBox.hidden = true;
  }

  /**
   * Nasconde l'intero host durante captureVisibleTab. Si usa display:none
   * perché i figli con position:fixed e visibility:visible non verrebbero
   * nascosti ereditando solo visibility:hidden dal host.
   */
  setHiddenForCapture(hidden: boolean): void {
    setImportantStyle(this.host, 'display', hidden ? 'none' : 'block');
    setImportantStyle(this.host, 'visibility', hidden ? 'hidden' : 'visible');
    setImportantStyle(this.host, 'pointer-events', 'none');
  }

  // -------------------------------------------------------------------------
  // Selezione manuale
  // -------------------------------------------------------------------------

  showManualLayer(mode: ManualMode): void {
    this.manualLayer.hidden = false;
    this.setManualMode(mode);
  }

  hideManualLayer(): void {
    this.manualLayer.hidden = true;
    this.pickBox.hidden = true;
    this.areaBox.hidden = true;
    this.manualLayer.dataset.mode = 'element';
  }

  setManualMode(mode: ManualMode): void {
    this.manualLayer.dataset.mode = mode;
    this.hudModeButtons.element.setAttribute('aria-pressed', mode === 'element' ? 'true' : 'false');
    this.hudModeButtons.area.setAttribute('aria-pressed', mode === 'area' ? 'true' : 'false');
    this.hudHelp.textContent =
      mode === 'area'
        ? 'Trascina per selezionare un’area rettangolare da esportare.'
        : 'Passa il mouse e clicca un elemento da esportare.';
    this.pickBox.hidden = true;
    this.areaBox.hidden = true;
  }

  setPickBox(rect: Box | null): void {
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      this.pickBox.hidden = true;
      return;
    }
    this.pickBox.hidden = false;
    this.pickBox.style.left = `${rect.left}px`;
    this.pickBox.style.top = `${rect.top}px`;
    this.pickBox.style.width = `${rect.width}px`;
    this.pickBox.style.height = `${rect.height}px`;
  }

  setAreaBox(rect: Box | null): void {
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      this.areaBox.hidden = true;
      return;
    }
    this.areaBox.hidden = false;
    this.areaBox.style.left = `${rect.left}px`;
    this.areaBox.style.top = `${rect.top}px`;
    this.areaBox.style.width = `${rect.width}px`;
    this.areaBox.style.height = `${rect.height}px`;
    this.areaSize.textContent = `${Math.round(rect.width)} × ${Math.round(rect.height)} px`;
  }

  // -------------------------------------------------------------------------
  // Toast
  // -------------------------------------------------------------------------

  toast(message: string, variant: ToastVariant = 'info', timeoutMs?: number): void {
    if (this.destroyed) return;
    const toast = this.doc.createElement('div');
    toast.className = `cge-toast cge-toast--${variant}`;
    toast.dataset.cgeToast = variant;
    const text = this.doc.createElement('span');
    text.className = 'cge-toast-text';
    text.textContent = message;
    const close = this.doc.createElement('button');
    close.type = 'button';
    close.className = 'cge-toast-close';
    close.setAttribute('aria-label', 'Chiudi notifica');
    close.textContent = '×';
    close.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.removeToast(toast);
    });
    toast.append(text, close);
    this.toastRegion.appendChild(toast);

    while (this.toastRegion.children.length > 3) {
      const first = this.toastRegion.firstElementChild as HTMLElement | null;
      if (!first) break;
      this.removeToast(first);
    }
    const duration = timeoutMs ?? (variant === 'error' ? 8000 : 4500);
    const timer = window.setTimeout(() => this.removeToast(toast), duration);
    this.toastTimers.set(toast, timer);
  }

  private removeToast(toast: HTMLElement): void {
    const timer = this.toastTimers.get(toast);
    if (timer !== undefined) window.clearTimeout(timer);
    this.toastTimers.delete(toast);
    toast.remove();
  }

  destroy(): void {
    this.destroyed = true;
    this.clearInlineBars();
    for (const timer of this.toastTimers.values()) window.clearTimeout(timer);
    this.toastTimers.clear();
    this.host.remove();
  }
}
