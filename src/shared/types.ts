export type ExportScale = 1 | 2 | 4;

export type DefaultFormat = 'png' | 'svg';

export interface Settings {
  /** Fattore di scala per i PNG: 1x, 2x o 4x. */
  scale: ExportScale;
  /** Azione di download evidenziata nella toolbar. */
  defaultFormat: DefaultFormat;
  /** Se possibile, non aggiungere lo sfondo della pagina a SVG/PNG. */
  transparentBackground: boolean;
  /** Rilevamento automatico delle visualizzazioni. */
  autoDetect: boolean;
}

export type CandidateKind = 'svg' | 'canvas' | 'html' | 'iframe' | 'image' | 'area';

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}
