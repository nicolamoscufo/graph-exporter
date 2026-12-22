import type { CandidateKind, DefaultFormat } from './types';

export interface SizeRule {
  minWidth: number;
  minHeight: number;
  minArea: number;
  wideWidth: number;
  wideHeight: number;
  wideArea: number;
}

/**
 * Soglie per distinguere grafici da icone, loghi, avatar e piccoli SVG
 * decorativi. Sono volutamente prudenti: ciò che resta sotto soglia può
 * sempre essere esportato con la selezione manuale.
 */
export const SIZE_RULES: Record<Exclude<CandidateKind, 'area'>, SizeRule> = {
  svg: { minWidth: 160, minHeight: 80, minArea: 12_800, wideWidth: 280, wideHeight: 60, wideArea: 16_800 },
  canvas: { minWidth: 160, minHeight: 80, minArea: 12_800, wideWidth: 280, wideHeight: 60, wideArea: 16_800 },
  html: { minWidth: 160, minHeight: 80, minArea: 12_800, wideWidth: 280, wideHeight: 60, wideArea: 16_800 },
  image: { minWidth: 120, minHeight: 80, minArea: 9_600, wideWidth: 240, wideHeight: 60, wideArea: 14_400 },
  iframe: { minWidth: 200, minHeight: 120, minArea: 24_000, wideWidth: 300, wideHeight: 80, wideArea: 24_000 },
};

export function hasSubstantialSize(
  width: number,
  height: number,
  kind: Exclude<CandidateKind, 'area'> = 'svg',
): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return false;
  const rule = SIZE_RULES[kind];
  const area = width * height;
  return (
    (width >= rule.minWidth && height >= rule.minHeight && area >= rule.minArea) ||
    (width >= rule.wideWidth && height >= rule.wideHeight && area >= rule.wideArea)
  );
}

const DECORATIVE_TOKENS = new Set([
  'icon',
  'icons',
  'icona',
  'icone',
  'logo',
  'logos',
  'avatar',
  'avatars',
  'emoji',
  'emojis',
  'badge',
  'badges',
  'spinner',
  'loader',
  'loading',
  'caret',
  'chevron',
  'close',
  'dismiss',
  'check',
  'tick',
  'copy',
  'edit',
  'pencil',
  'menu',
  'ellipsis',
  'more',
  'send',
  'mic',
  'microphone',
  'voice',
  'favicon',
  'brand',
  'sprite',
  'glyph',
  'glyphs',
]);

/** Tokenizza classi/id in stile BEM, kebab-case e camelCase. */
export function tokenizeName(value: string | null | undefined): string[] {
  if (!value) return [];
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function isDecorativeName(value: string | null | undefined): boolean {
  return tokenizeName(value).some((token) => DECORATIVE_TOKENS.has(token));
}

/**
 * Token decorativi per etichette leggibili (aria-label, alt, title, name):
 * sottoinsieme ristretto, perché parole come "more", "check", "copy" o "edit"
 * sono frequenti nei titoli dei grafici e non indicano un'icona.
 */
const DECORATIVE_LABEL_TOKENS = new Set([
  'icon',
  'icons',
  'icona',
  'icone',
  'logo',
  'logos',
  'avatar',
  'avatars',
  'emoji',
  'emojis',
  'brand',
  'favicon',
]);

export function isDecorativeLabel(value: string | null | undefined): boolean {
  return tokenizeName(value).some((token) => DECORATIVE_LABEL_TOKENS.has(token));
}

const CHART_TOKENS = new Set([
  'chart',
  'charts',
  'chartjs',
  'canvasjs',
  'recharts',
  'plot',
  'plots',
  'plotly',
  'highcharts',
  'highchart',
  'echarts',
  'apexcharts',
  'vega',
  'observable',
  'observablehq',
  'd3',
  'visualization',
  'visualisation',
  'visualizations',
  'visualisations',
  'dataviz',
  'diagram',
  'diagrams',
  'mermaid',
  'heatmap',
  'heatmaps',
  'treemap',
  'treemaps',
  'sankey',
  'sparkline',
  'infographic',
  'infographics',
  'gantt',
  'cytoscape',
  'dagre',
  'graph',
  'graphs',
  // Termini italiani usati in titoli, etichette e contenitori ChatGPT.
  'grafico',
  'grafici',
  'diagramma',
  'diagrammi',
  'visualizzazione',
  'visualizzazioni',
  'infografica',
  'infografiche',
]);

const IFRAME_CHART_TOKENS = new Set([
  ...CHART_TOKENS,
  // Anteprime/artifact interattivi (es. pannelli HTML di ChatGPT).
  'artifact',
  'artifacts',
  'preview',
  'anteprima',
  'widget',
  'tableau',
  'powerbi',
  'datawrapper',
  'looker',
  'superset',
  'metabase',
  'quickchart',
  'embedchart',
]);

/** Un nome (classe, id, data-testid, ...) suggerisce un contenitore di grafico? */
export function isChartHint(value: string | null | undefined): boolean {
  return tokenizeName(value).some((token) => CHART_TOKENS.has(token));
}

export interface IframeHintInput {
  title?: string | null;
  ariaLabel?: string | null;
  name?: string | null;
  className?: string | null;
  id?: string | null;
  src?: string | null;
  dataTestId?: string | null;
  dataChart?: string | null;
}

/** Un iframe è probabilmente una visualizzazione? */
export function isChartLikeIframe(info: IframeHintInput): boolean {
  if (info.dataChart !== null && info.dataChart !== undefined && info.dataChart !== 'false') return true;
  const candidates: Array<string | null | undefined> = [
    info.title,
    info.ariaLabel,
    info.name,
    info.id,
    info.dataTestId,
    info.className,
    // Il src viene tokenizzato: "https://host/chart/embed" produce "chart".
    info.src,
  ];
  return candidates.some((value) => tokenizeName(value).some((token) => IFRAME_CHART_TOKENS.has(token)));
}

/** Valori di aria-roledescription usati dai vari tipi di diagramma Mermaid. */
const MERMAID_ROLE_TOKENS = new Set([
  'flowchart',
  'sequence',
  'class',
  'state',
  'er',
  'gantt',
  'journey',
  'gitgraph',
  'mindmap',
  'timeline',
  'quadrantchart',
  'requirementdiagram',
  'c4context',
  'c4',
  'sankey',
  'xychart',
  'pie',
  'block',
  'packet',
  'kanban',
  'architecture',
  'radar',
  'treemap',
]);

/** Nomi di classe/id specifici di Mermaid (senza token generici come "chart"). */
const MERMAID_NAME_TOKENS = new Set([
  'flowchart',
  'sequencediagram',
  'classdiagram',
  'statediagram',
  'erdiagram',
  'gitgraph',
  'mindmap',
  'xychart',
  'quadrantchart',
  'requirementdiagram',
  'c4context',
]);

export interface MermaidHintInput {
  id?: string | null;
  className?: string | null;
  roleDescription?: string | null;
  insideMermaidContainer?: boolean;
}

/** Riconosce un SVG generato da Mermaid (flowchart, sequence, gantt, ...). */
export function isMermaidSvg(info: MermaidHintInput): boolean {
  if (info.insideMermaidContainer) return true;
  const idClass = `${info.id ?? ''} ${info.className ?? ''}`;
  if (idClass.toLowerCase().includes('mermaid')) return true;
  if (tokenizeName(idClass).some((token) => MERMAID_NAME_TOKENS.has(token))) return true;
  return tokenizeName(info.roleDescription).some((token) => MERMAID_ROLE_TOKENS.has(token));
}

/** Crea una porzione di nome file sicura e leggibile. */
export function slugifyLabel(label: string | null | undefined, maxLength = 32): string {
  if (!label) return '';
  const base = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!base) return '';
  const cut = base.slice(0, maxLength);
  return cut.replace(/-+$/g, '');
}

export function timestampForFilename(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

export function buildExportFilename(options: {
  format: DefaultFormat;
  date?: Date;
  label?: string | null;
}): string {
  const parts = ['chatgpt-graph'];
  const slug = slugifyLabel(options.label);
  if (slug) parts.push(slug);
  parts.push(timestampForFilename(options.date ?? new Date()));
  return `${parts.join('-')}.${options.format}`;
}
