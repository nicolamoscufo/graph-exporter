import type { Box, CandidateKind } from '../shared/types';

export type LimitationCode = 'cross-origin' | 'capture-only';

export interface RawCandidate {
  element: Element;
  kind: CandidateKind;
  /** true se è disponibile un SVG realmente vettoriale (anche interno a un wrapper HTML). */
  vector: boolean;
  /** SVG vettoriale da usare per "Scarica SVG" quando element è un wrapper HTML composito. */
  vectorElement?: Element;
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
  /** SVG interno da serializzare per "Scarica SVG" (wrapper composito). */
  vectorElement?: Element;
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
