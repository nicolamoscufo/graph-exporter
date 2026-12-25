/** Stili completamente isolati nello Shadow DOM dell'overlay. */
export const OVERLAY_STYLES = /* css */ `
:host {
  all: initial;
  color-scheme: light dark;
}
*, *::before, *::after {
  box-sizing: border-box;
}
[hidden] {
  display: none !important;
}
button {
  font: inherit;
  color: inherit;
  background: none;
  border: 0;
  margin: 0;
  padding: 0;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.cge-layer {
  --cge-accent: #60a5fa;
  --cge-accent-strong: #3b82f6;
  --cge-surface: rgba(17, 24, 39, 0.96);
  --cge-surface-border: rgba(255, 255, 255, 0.14);
  --cge-text: #f9fafb;
  --cge-text-muted: #cbd5e1;
  --cge-font: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  font-family: var(--cge-font);
  font-size: 12px;
  line-height: 1.35;
  color: var(--cge-text);
  text-align: left;
  direction: ltr;
  -webkit-font-smoothing: antialiased;
}
.cge-layer button:focus-visible {
  outline: 2px solid #93c5fd;
  outline-offset: 1px;
}

/* ---------- Toolbar ---------- */
.cge-toolbar {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 6;
  display: flex;
  align-items: center;
  gap: 3px;
  max-width: calc(100vw - 16px);
  padding: 4px;
  border-radius: 12px;
  border: 1px solid var(--cge-surface-border);
  background: var(--cge-surface);
  color: var(--cge-text);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.30), 0 1px 0 rgba(255, 255, 255, 0.08) inset;
  -webkit-backdrop-filter: blur(10px) saturate(1.2);
  backdrop-filter: blur(10px) saturate(1.2);
  pointer-events: auto;
  white-space: nowrap;
  user-select: none;
  visibility: hidden;
  opacity: 0;
  transform: translateY(3px);
  transition: opacity 0.14s ease, transform 0.14s ease, visibility 0s linear 0.14s;
}
.cge-toolbar[data-visible="true"] {
  visibility: visible;
  opacity: 1;
  transform: translateY(0);
  transition: opacity 0.14s ease, transform 0.14s ease, visibility 0s linear 0s;
}
.cge-toolbar button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 8px;
  border-radius: 8px;
  color: var(--cge-text);
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.005em;
  white-space: nowrap;
  transition: background-color 0.12s ease, color 0.12s ease, opacity 0.12s ease;
}
.cge-toolbar button.cge-btn-secondary {
  color: #e5e7eb;
  background: transparent;
}
.cge-toolbar button.cge-btn-secondary:hover {
  background: rgba(255, 255, 255, 0.13);
  color: #ffffff;
}
.cge-toolbar button.cge-btn-primary {
  background: #f9fafb;
  color: #111827;
  font-weight: 600;
}
.cge-toolbar button.cge-btn-primary:hover {
  background: #ffffff;
}
.cge-toolbar .cge-btn-icon {
  display: inline-flex;
  width: 14px;
  height: 14px;
  flex: 0 0 14px;
  align-items: center;
  justify-content: center;
}
.cge-toolbar .cge-btn-icon svg {
  width: 14px;
  height: 14px;
  display: block;
}
.cge-toolbar .cge-btn-label {
  display: inline-block;
}
.cge-toolbar .cge-limit {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 24px;
  margin: 0 2px 0 1px;
  padding: 0 6px 0 4px;
  border-radius: 7px;
  background: rgba(251, 191, 36, 0.13);
  color: #fde68a;
  font-size: 10.5px;
  font-weight: 550;
  cursor: help;
}
.cge-toolbar .cge-limit-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  flex: 0 0 15px;
  border-radius: 999px;
  border: 1.5px solid currentColor;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
}
.cge-toolbar .cge-limit-text {
  white-space: nowrap;
}
@media (max-width: 640px) {
  .cge-toolbar .cge-limit {
    padding: 0 3px;
  }
  .cge-toolbar .cge-limit-text {
    display: none;
  }
}
.cge-layer .cge-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.cge-toolbar[aria-busy="true"] button {
  pointer-events: none;
  opacity: 0.55;
}
.cge-toolbar[aria-busy="true"] button.is-busy {
  opacity: 1;
}
.cge-toolbar button.is-busy::after {
  content: "";
  width: 10px;
  height: 10px;
  flex: 0 0 10px;
  border-radius: 50%;
  border: 2px solid currentColor;
  border-right-color: transparent;
  animation: cge-spin 0.7s linear infinite;
}
@keyframes cge-spin {
  to { transform: rotate(360deg); }
}
@media (max-width: 620px) {
  .cge-toolbar {
    flex-wrap: wrap;
    justify-content: flex-end;
    row-gap: 3px;
  }
}
@media (max-width: 380px) {
  .cge-toolbar button {
    padding: 0 7px;
    font-size: 11.5px;
  }
  .cge-toolbar .cge-btn-icon {
    display: none;
  }
}

/* ---------- Barre azioni persistenti sotto i grafici ---------- */
.cge-inline-layer {
  position: fixed;
  inset: 0;
  z-index: 4;
  pointer-events: none;
}
.cge-inline-layer[data-busy="true"] .cge-inline-bar {
  pointer-events: none;
  opacity: 0.6;
}
.cge-inline-bar {
  position: fixed;
  display: none;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 10px;
  border: 1px solid var(--cge-surface-border);
  background: rgba(17, 24, 39, 0.93);
  color: var(--cge-text);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28), 0 1px 0 rgba(255, 255, 255, 0.08) inset;
  -webkit-backdrop-filter: blur(10px) saturate(1.2);
  backdrop-filter: blur(10px) saturate(1.2);
  pointer-events: auto;
  white-space: nowrap;
  user-select: none;
  font-family: var(--cge-font);
  font-size: 11.5px;
  line-height: 1.2;
}
.cge-inline-bar button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 26px;
  padding: 0 7px;
  border-radius: 7px;
  color: #e5e7eb;
  font: inherit;
  font-weight: 500;
  cursor: pointer;
  background: transparent;
  border: 0;
  white-space: nowrap;
  transition: background-color 0.12s ease, color 0.12s ease;
}
.cge-inline-bar button:hover {
  background: rgba(255, 255, 255, 0.13);
  color: #ffffff;
}
.cge-inline-bar button.cge-btn-primary {
  background: #f9fafb;
  color: #111827;
  font-weight: 600;
}
.cge-inline-bar button.cge-btn-primary:hover {
  background: #ffffff;
}
.cge-inline-bar .cge-btn-icon {
  display: inline-flex;
  width: 13px;
  height: 13px;
  flex: 0 0 13px;
  align-items: center;
  justify-content: center;
}
.cge-inline-bar .cge-btn-icon svg {
  width: 13px;
  height: 13px;
  display: block;
}
.cge-inline-bar.cge-compact .cge-btn-label {
  display: none;
}
.cge-inline-bar.cge-compact button {
  padding: 0 4px;
}
.cge-inline-bar button:focus-visible {
  outline: 2px solid #93c5fd;
  outline-offset: 1px;
}
@media (max-width: 420px) {
  .cge-inline-bar .cge-btn-label {
    display: none;
  }
  .cge-inline-bar button {
    padding: 0 6px;
  }
}

/* ---------- Riquadri evidenziazione ---------- */
.cge-focus-box {
  position: fixed;
  z-index: 2;
  pointer-events: none;
  border: 2px solid rgba(96, 165, 250, 0.95);
  border-radius: 7px;
  box-shadow: 0 0 0 3px rgba(96, 165, 250, 0.18), 0 0 0 1px rgba(15, 23, 42, 0.35);
}
.cge-pick-box {
  position: absolute;
  z-index: 3;
  pointer-events: none;
  border: 2px solid var(--cge-accent);
  border-radius: 4px;
  background: rgba(96, 165, 250, 0.13);
  box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.45), 0 0 0 9999px rgba(15, 23, 42, 0.04);
}
.cge-area-box {
  position: absolute;
  z-index: 3;
  pointer-events: none;
  border: 2px solid var(--cge-accent);
  background: rgba(96, 165, 250, 0.16);
  box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.55);
  border-radius: 2px;
}
.cge-area-size {
  position: absolute;
  right: -1px;
  bottom: -25px;
  padding: 2px 6px;
  border-radius: 6px;
  background: rgba(17, 24, 39, 0.94);
  color: #f9fafb;
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.25);
}

/* ---------- Selezione manuale ---------- */
.cge-manual {
  position: fixed;
  inset: 0;
  z-index: 5;
  pointer-events: none;
  font-family: var(--cge-font);
}
.cge-manual[data-mode="area"] {
  pointer-events: auto;
  cursor: crosshair;
}
.cge-manual-hud {
  position: absolute;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px 8px;
  width: max-content;
  max-width: calc(100vw - 20px);
  padding: 6px 7px 6px 11px;
  border-radius: 14px;
  border: 1px solid var(--cge-surface-border);
  background: var(--cge-surface);
  color: var(--cge-text);
  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.34), 0 1px 0 rgba(255, 255, 255, 0.08) inset;
  -webkit-backdrop-filter: blur(10px) saturate(1.2);
  backdrop-filter: blur(10px) saturate(1.2);
  pointer-events: auto;
  cursor: default;
  user-select: none;
}
.cge-hud-badge {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  background: rgba(96, 165, 250, 0.18);
  color: #bfdbfe;
  font-size: 11px;
  font-weight: 650;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  white-space: nowrap;
}
.cge-hud-help {
  color: var(--cge-text-muted);
  font-size: 12px;
  white-space: nowrap;
}
@media (max-width: 700px) {
  .cge-hud-help {
    white-space: normal;
    text-align: center;
    flex: 1 1 100%;
    order: 5;
  }
}
.cge-hud-modes {
  display: inline-flex;
  padding: 2px;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.08);
}
.cge-hud-modes button {
  height: 24px;
  padding: 0 9px;
  border-radius: 7px;
  color: #e5e7eb;
  font-size: 11.5px;
  font-weight: 550;
}
.cge-hud-modes button:hover {
  background: rgba(255, 255, 255, 0.10);
}
.cge-hud-modes button[aria-pressed="true"] {
  background: #f9fafb;
  color: #111827;
  font-weight: 650;
}
.cge-hud-cancel {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 8px;
  border-radius: 8px;
  color: #fecaca;
  font-size: 11.5px;
  font-weight: 550;
}
.cge-hud-cancel:hover {
  background: rgba(248, 113, 113, 0.16);
  color: #fee2e2;
}
.cge-hud-cancel kbd {
  display: inline-flex;
  align-items: center;
  height: 17px;
  padding: 0 4px;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.07);
  color: #e5e7eb;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10px;
  line-height: 1;
}

/* ---------- Toast ---------- */
.cge-toasts {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 8;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  max-width: min(380px, calc(100vw - 24px));
  pointer-events: none;
}
.cge-toast {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  max-width: 100%;
  padding: 9px 9px 9px 12px;
  border-radius: 11px;
  border: 1px solid var(--cge-surface-border);
  border-left: 3px solid var(--cge-accent);
  background: var(--cge-surface);
  color: var(--cge-text);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.30);
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.4;
  pointer-events: auto;
  animation: cge-toast-in 0.18s ease-out;
}
.cge-toast--success { border-left-color: #34d399; }
.cge-toast--error { border-left-color: #f87171; }
.cge-toast--info { border-left-color: #60a5fa; }
.cge-toast-text {
  overflow-wrap: anywhere;
}
.cge-toast-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  flex: 0 0 20px;
  border-radius: 6px;
  color: #cbd5e1;
  font-size: 16px;
  line-height: 1;
}
.cge-toast-close:hover {
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
}
@keyframes cge-toast-in {
  from { opacity: 0; transform: translateY(6px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@media (prefers-reduced-motion: reduce) {
  .cge-toolbar,
  .cge-toolbar[data-visible="true"],
  .cge-toolbar button,
  .cge-toast {
    transition: none !important;
    animation: none !important;
  }
  .cge-toolbar button.is-busy::after {
    animation-duration: 1.6s;
  }
}
`;
