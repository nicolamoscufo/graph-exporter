import type { Box, CandidateKind } from '../shared/types';

export type LimitationCode = 'cross-origin' | 'capture-only';

export interface RawCandidate {
  element: Element;
  kind: CandidateKind;
  /** true solo per SVG realmente vettoriali. */
  vector: boolean;
  label: string;
  variant?: 'mermaid';
  limitation?: LimitationCode;
  limitationDetail?: string;
}

export interface CandidateRecord {
  key: string;
  element: Element | null;
  document: Document;
  kind: CandidateKind;
  vector: boolean;
  label: string;
  variant?: 'mermaid';
  source: 'auto' | 'manual';
  /** Selezione manuale fissata: rimane finché non viene annullata. */
  pinned: boolean;
  limitation?: LimitationCode;
  limitationDetail?: string;
  /** Solo per selezioni manuali ad area: coordinate viewport del documento top. */
  areaRect?: Box;
  /** Listener della toolbar per questo candidato. */
  abort?: AbortController;
  /** Tabindex aggiunto dall'estensione e da rimuovere alla pulizia. */
  addedTabindex?: boolean;
}
