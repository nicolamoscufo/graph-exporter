import type { Box, CandidateKind } from '../shared/types';

export type LimitationCode = 'cross-origin' | 'capture-only';

export type ScopeRole = 'graphic' | 'wrapper' | 'container';

export const SCOPE_ROLE_LABELS: Record<ScopeRole, string> = {
  graphic: 'Solo grafico',
  wrapper: 'Card',
  container: 'Contenitore esterno',
};

/** Alternativa di area esportabile per lo stesso candidato (Solo grafico / Contenitore esterno). */
export interface ScopeAlternative {
  element: Element;
  kind: CandidateKind;
  vector: boolean;
  vectorElement?: Element;
  vectorUrl?: string;
  label: string;
  variant?: 'mermaid';
  limitation?: LimitationCode;
  limitationDetail?: string;
  role: ScopeRole;
}

export interface RawCandidate {
  element: Element;
  kind: CandidateKind;
  /** true se è disponibile un SVG realmente vettoriale (anche interno a un wrapper HTML). */
  vector: boolean;
  /** SVG vettoriale da usare per "Scarica SVG" quando element è un wrapper HTML composito. */
  vectorElement?: Element;
  /** URL o data URL di una sorgente SVG (es. <img src="...svg"> o <object data="...svg">). */
  vectorUrl?: string;
  label: string;
  variant?: 'mermaid';
  limitation?: LimitationCode;
  limitationDetail?: string;
  scopeRole?: ScopeRole;
  scopeOptions?: ScopeAlternative[];
}

export interface CandidateRecord {
  key: string;
  element: Element | null;
  document: Document;
  kind: CandidateKind;
  vector: boolean;
  /** SVG interno da serializzare per "Scarica SVG" (wrapper composito). */
  vectorElement?: Element;
  /** Sorgente SVG remota/data URL (immagine o oggetto vettoriale). */
  vectorUrl?: string;
  label: string;
  variant?: 'mermaid';
  source: 'auto' | 'manual';
  /** Selezione manuale fissata: rimane finché non viene annullata. */
  pinned: boolean;
  limitation?: LimitationCode;
  limitationDetail?: string;
  scopeRole?: ScopeRole;
  scopeOptions?: ScopeAlternative[];
  /** 0 = candidato predefinito; 1..N = alternativa in scopeOptions. */
  scopeIndex?: number;
  /** Solo per selezioni manuali ad area: coordinate viewport del documento top. */
  areaRect?: Box;
  /** Listener della toolbar per questo candidato. */
  abort?: AbortController;
  /** Tabindex aggiunto dall'estensione e da rimuovere alla pulizia. */
  addedTabindex?: boolean;
}

export interface ScopeChoice {
  index: number;
  role: ScopeRole;
  roleLabel: string;
  label: string;
}

/** Elenco delle aree selezionabili per un candidato, con l'attuale in posizione 0. */
export function getScopeChoices(record: CandidateRecord): ScopeChoice[] {
  const baseRole: ScopeRole = record.scopeRole ?? 'graphic';
  const choices: ScopeChoice[] = [
    { index: 0, role: baseRole, roleLabel: SCOPE_ROLE_LABELS[baseRole], label: record.label },
  ];
  const options = record.scopeOptions ?? [];
  for (let index = 0; index < options.length; index += 1) {
    const option = options[index]!;
    choices.push({
      index: index + 1,
      role: option.role,
      roleLabel: SCOPE_ROLE_LABELS[option.role],
      label: option.label,
    });
  }
  return choices;
}

export function getCurrentScopeIndex(record: CandidateRecord): number {
  const total = 1 + (record.scopeOptions?.length ?? 0);
  const index = record.scopeIndex ?? 0;
  if (index <= 0 || index >= total) return 0;
  return index;
}

/** Restituisce il record effettivo da esportare in base all'area scelta nella toolbar. */
export function getEffectiveCandidate(record: CandidateRecord): CandidateRecord {
  const index = getCurrentScopeIndex(record);
  if (index === 0) return record;
  const option = record.scopeOptions![index - 1]!;
  return {
    ...record,
    element: option.element,
    kind: option.kind,
    vector: option.vector,
    vectorElement: option.vectorElement,
    vectorUrl: option.vectorUrl,
    label: option.label,
    variant: option.variant,
    limitation: option.limitation,
    limitationDetail: option.limitationDetail,
  };
}
