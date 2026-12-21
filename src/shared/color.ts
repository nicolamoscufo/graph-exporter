import type { Rgba } from './types';

const clampChannel = (value: number): number => Math.min(255, Math.max(0, Math.round(value)));

export function rgbaToCss(color: Rgba): string {
  const r = clampChannel(color.r);
  const g = clampChannel(color.g);
  const b = clampChannel(color.b);
  const a = Math.min(1, Math.max(0, Number(color.a.toFixed(4))));
  return a >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function rgbaToHex(color: Rgba): string {
  const hex = (value: number): string => clampChannel(value).toString(16).padStart(2, '0');
  return `#${hex(color.r)}${hex(color.g)}${hex(color.b)}`;
}

function parseAlpha(raw: string | undefined): number {
  if (raw === undefined) return 1;
  const trimmed = raw.trim();
  if (trimmed.endsWith('%')) {
    const value = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value / 100)) : 1;
  }
  const value = Number.parseFloat(trimmed);
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
}

function parseRgbComponent(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.endsWith('%')) {
    const value = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(value) ? (value / 100) * 255 : null;
  }
  const value = Number.parseFloat(trimmed);
  return Number.isFinite(value) ? value : null;
}

/**
 * Parser dei formati più comuni restituiti da getComputedStyle
 * (rgb/rgba, hex, transparent). Nel content script i colori CSS Color 4
 * vengono convertiti in sRGB tramite un canvas 1×1.
 */
export function parseCssColor(input: string | null | undefined): Rgba | null {
  if (!input) return null;
  const value = input.trim().toLowerCase();
  if (!value) return null;
  if (value === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };

  if (value.startsWith('#')) {
    const hex = value.slice(1);
    if (!/^[0-9a-f]+$/.test(hex)) return null;
    if (hex.length === 3 || hex.length === 4) {
      const r = Number.parseInt(hex[0]! + hex[0]!, 16);
      const g = Number.parseInt(hex[1]! + hex[1]!, 16);
      const b = Number.parseInt(hex[2]! + hex[2]!, 16);
      const a = hex.length === 4 ? Number.parseInt(hex[3]! + hex[3]!, 16) / 255 : 1;
      return { r, g, b, a };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16);
      const g = Number.parseInt(hex.slice(2, 4), 16);
      const b = Number.parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1;
      return { r, g, b, a };
    }
    return null;
  }

  const match = /^rgba?\((.*)\)$/.exec(value);
  if (!match) return null;
  const body = match[1] ?? '';
  const [colorPart, alphaPart] = body.includes('/') ? body.split('/') : [body, undefined];
  let components: string[];
  if (colorPart!.includes(',')) {
    components = colorPart!.split(',').map((part) => part.trim());
    if (components.length === 4 && alphaPart === undefined) {
      return buildColor(components);
    }
  } else {
    components = colorPart!.trim().split(/\s+/);
  }
  if (components.length !== 3) return null;
  const r = parseRgbComponent(components[0]!);
  const g = parseRgbComponent(components[1]!);
  const b = parseRgbComponent(components[2]!);
  if (r === null || g === null || b === null) return null;
  return { r: clampChannel(r), g: clampChannel(g), b: clampChannel(b), a: parseAlpha(alphaPart) };
}

function buildColor(parts: string[]): Rgba | null {
  const r = parseRgbComponent(parts[0]!);
  const g = parseRgbComponent(parts[1]!);
  const b = parseRgbComponent(parts[2]!);
  if (r === null || g === null || b === null) return null;
  return { r: clampChannel(r), g: clampChannel(g), b: clampChannel(b), a: parseAlpha(parts[3]) };
}

/** Composita `top` sopra `bottom` (alpha blending in sRGB). */
export function compositeColor(top: Rgba, bottom: Rgba): Rgba {
  const topA = Math.min(1, Math.max(0, top.a));
  const bottomA = Math.min(1, Math.max(0, bottom.a));
  const outA = topA + bottomA * (1 - topA);
  if (outA <= 0) return { r: 0, g: 0, b: 0, a: 0 };
  const mix = (t: number, b: number): number => (t * topA + b * bottomA * (1 - topA)) / outA;
  return {
    r: clampChannel(mix(top.r, bottom.r)),
    g: clampChannel(mix(top.g, bottom.g)),
    b: clampChannel(mix(top.b, bottom.b)),
    a: Number(outA.toFixed(4)),
  };
}

/** Composita una lista di livelli dal più vicino (indice 0) al più lontano. */
export function flattenBackgroundLayers(layers: Rgba[], fallback: Rgba): Rgba {
  let acc: Rgba = { r: 0, g: 0, b: 0, a: 0 };
  for (let index = layers.length - 1; index >= 0; index -= 1) {
    acc = compositeColor(layers[index]!, acc);
  }
  if (acc.a < 1) acc = compositeColor(acc, fallback);
  return { ...acc, a: 1 };
}
