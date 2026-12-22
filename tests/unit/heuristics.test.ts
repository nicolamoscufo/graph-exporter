import { describe, expect, it } from 'vitest';
import {
  buildExportFilename,
  hasSubstantialSize,
  isChartHint,
  isChartLikeIframe,
  isDecorativeLabel,
  isDecorativeName,
  isMermaidSvg,
  SIZE_RULES,
  slugifyLabel,
  timestampForFilename,
  tokenizeName,
} from '../../src/shared/heuristics';

describe('soglie dimensionali', () => {
  it('esclude icone, avatar, loghi e piccoli SVG decorativi', () => {
    for (const [width, height] of [
      [24, 24],
      [48, 48],
      [64, 64],
      [120, 40],
      [150, 44],
      [150, 70],
      [159, 200],
      [200, 79],
      [260, 56],
      [300, 56],
    ] as Array<[number, number]>) {
      expect(hasSubstantialSize(width, height, 'svg'), `${width}×${height}`).toBe(false);
    }
  });

  it('accetta grafici e strisce larghe oltre soglia', () => {
    expect(hasSubstantialSize(160, 80, 'svg')).toBe(true);
    expect(hasSubstantialSize(480, 270, 'svg')).toBe(true);
    expect(hasSubstantialSize(300, 60, 'svg')).toBe(true);
    expect(hasSubstantialSize(280, 80, 'canvas')).toBe(true);
    expect(hasSubstantialSize(160, 80, 'html')).toBe(true);
    expect(hasSubstantialSize(280, 120, 'iframe')).toBe(true);
    expect(hasSubstantialSize(200, 119, 'iframe')).toBe(false);
    expect(hasSubstantialSize(100, 100, 'image')).toBe(false);
    expect(hasSubstantialSize(120, 100, 'image')).toBe(true);
    expect(hasSubstantialSize(240, 60, 'image')).toBe(true);
    expect(hasSubstantialSize(Number.NaN, 100, 'svg')).toBe(false);
    expect(SIZE_RULES.svg.minWidth).toBe(160);
  });
});

describe('euristiche su nomi e attributi', () => {
  it('tokenizza kebab-case, snake_case, BEM e camelCase', () => {
    expect(tokenizeName('user-avatar__closeIcon active')).toEqual(['user', 'avatar', 'close', 'icon', 'active']);
    expect(tokenizeName(null)).toEqual([]);
  });

  it('riconosce nomi decorativi senza falsi positivi', () => {
    for (const value of ['icon', 'closeIcon', 'recharts-icon', 'user-avatar', 'company-logo', 'Icona', 'emoji-smile', 'btn_spinner']) {
      expect(isDecorativeName(value), value).toBe(true);
    }
    for (const value of ['sales-chart', 'recharts-surface', 'checkout-summary', 'mermaid']) {
      expect(isDecorativeName(value), value).toBe(false);
    }
    // Un nome che contiene un token decorativo viene escluso prudentemente.
    expect(isDecorativeName('logo-cloud-chart')).toBe(true);
    expect(isDecorativeName('avatar-chart')).toBe(true);
    // Le etichette leggibili usano un sottoinsieme ristretto di token.
    expect(isDecorativeLabel('More sales 2026')).toBe(false);
    expect(isDecorativeLabel('Check composition')).toBe(false);
    expect(isDecorativeLabel('Avatar utente')).toBe(true);
    expect(isDecorativeLabel('Logo aziendale')).toBe(true);
    expect(isDecorativeLabel('Icona')).toBe(true);
  });

  it('riconosce indizi di contenitori di grafici', () => {
    for (const value of [
      'chart-container',
      'chart-wrapper',
      'recharts-wrapper',
      'js-plotly-plot',
      'highcharts-container',
      'vega-embed',
      'apexcharts-canvas',
      'my-echarts',
      'data visualization',
      'sales-chart',
      'mermaid',
      'sankey-diagram',
      'treemap',
      'graph-container',
    ]) {
      expect(isChartHint(value), value).toBe(true);
    }
    for (const value of ['paragraph', 'card-body', 'message-content', 'icon-button', 'button', 'checkout', '']) {
      expect(isChartHint(value), value).toBe(false);
    }
  });

  it('classifica iframe come visualizzazione solo con indizi pertinenti', () => {
    expect(isChartLikeIframe({ title: 'Grafico interattivo cross-origin' })).toBe(true);
    expect(isChartLikeIframe({ src: 'https://example.org/embed/chart/42' })).toBe(true);
    expect(isChartLikeIframe({ dataChart: 'true' })).toBe(true);
    expect(isChartLikeIframe({ className: 'chart-frame' })).toBe(true);
    expect(isChartLikeIframe({ title: 'Artifact preview' })).toBe(true);
    expect(isChartLikeIframe({ title: 'Anteprima interattiva' })).toBe(true);
    expect(isChartLikeIframe({ title: 'Sales dashboard', src: 'https://datawrapper.dwcdn.net/abc' })).toBe(true);
    expect(isChartLikeIframe({ title: 'Video player', src: 'https://video.example/embed/1' })).toBe(false);
    expect(isChartLikeIframe({ title: 'Advertisement', className: 'ad-slot' })).toBe(false);
    expect(isChartLikeIframe({ dataChart: 'false', title: 'Video' })).toBe(false);
  });

  it('riconosce SVG Mermaid da id, classe, ruolo o contenitore', () => {
    expect(isMermaidSvg({ id: 'mermaid-1' })).toBe(true);
    expect(isMermaidSvg({ className: 'flowchart' })).toBe(true);
    expect(isMermaidSvg({ roleDescription: 'flowchart-v2' })).toBe(true);
    expect(isMermaidSvg({ roleDescription: 'sequence' })).toBe(true);
    expect(isMermaidSvg({ roleDescription: 'gantt' })).toBe(true);
    expect(isMermaidSvg({ insideMermaidContainer: true })).toBe(true);
    expect(isMermaidSvg({ id: 'sales-chart', className: 'recharts-surface', roleDescription: 'img' })).toBe(false);
    expect(isMermaidSvg({ id: 'radar-chart' })).toBe(false);
    expect(isMermaidSvg({ id: 'gantt-chart' })).toBe(false);
    expect(isMermaidSvg({ id: 'my-gantt', roleDescription: 'gantt' })).toBe(true);
  });
});

describe('nomi file', () => {
  it('genera slug sicuri, senza accenti e di lunghezza limitata', () => {
    expect(slugifyLabel('Andamento vendite 2026')).toBe('andamento-vendite-2026');
    expect(slugifyLabel('  Perché è così?  ')).toBe('perche-e-cosi');
    expect(slugifyLabel('***')).toBe('');
    expect(slugifyLabel(null)).toBe('');
    expect(slugifyLabel('abcdefghijklmnopqrstuvwxyz0123456789')).toBe('abcdefghijklmnopqrstuvwxyz012345');
    expect(slugifyLabel('abcdefghijklmnopqrstuvwxyz0123456789')).toHaveLength(32);
  });

  it('usa timestamp locale stabile e formato corretto', () => {
    const date = new Date(2026, 11, 21, 9, 5, 7);
    expect(timestampForFilename(date)).toBe('20261221-090507');
    expect(buildExportFilename({ format: 'png', date, label: 'Andamento vendite 2026' })).toBe(
      'chatgpt-graph-andamento-vendite-2026-20261221-090507.png',
    );
    expect(buildExportFilename({ format: 'svg', date })).toBe('chatgpt-graph-20261221-090507.svg');
    expect(buildExportFilename({ format: 'png', date, label: '***' })).toBe('chatgpt-graph-20261221-090507.png');
  });
});
