// chartSvg.js — draws the custom report charts as hand-made SVG (no chart library): bar, stacked bar, line, donut (≤ 6 slices)
// and the Flow diagram (stage boxes with value and % of the first stage). Each returns a `div.chart` holding a legend in text,
// the SVG (hidden from screen readers) and a hidden <table class="sr-only"> of the same numbers. Values are written on the chart
// whenever they fit, series differ by pattern / marker shape as well as colour (never colour alone), colours come from the
// --chart-1 … --chart-6 CSS variables. Charts are drawn at their real pixel width (pass `width`, or use mountChart to follow the
// box), so text stays 11–12px on phones.
// Depends on: src/lib/customReports/chartMath.js. Used by: src/browser/reports/blocks.js (custom report blocks).

import { barGeometry, lineGeometry, donutGeometry, flowGeometry, othersBucket, categoryText, fullNumber, toNumber } from '../lib/customReports/chartMath.js';

const NS = 'http://www.w3.org/2000/svg';
let uid = 0;

const svgEl = (tag, attrs = {}, ...kids) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined && v !== false) e.setAttribute(k, String(v));
  for (const k of kids) if (k !== null && k !== undefined) e.append(typeof k === 'string' ? document.createTextNode(k) : k);
  return e;
};
const htmlEl = (tag, cls, ...kids) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids) if (k !== null && k !== undefined) e.append(typeof k === 'string' ? document.createTextNode(k) : k);
  return e;
};
const tip = (text) => svgEl('title', {}, text);

/** default drawing width: the phone width on small screens */
const defaultWidth = () => (globalThis.matchMedia?.('(max-width: 600px)').matches ? 340 : 640);
const series = (i) => `s${i % 6}`;

/** fill patterns per series (0 solid, 1 stripes, 2 dots, 3 lines, 4 cross, 5 vertical) so bars differ without colour */
function patternDefs(id, count) {
  const defs = svgEl('defs');
  const marks = [
    null,
    (p) => p.append(svgEl('path', { d: 'M-1 1l2-2M0 6l6-6M5 7l2-2', class: 'pat' })),
    (p) => p.append(svgEl('circle', { cx: 3, cy: 3, r: 1.1, class: 'pat-dot' })),
    (p) => p.append(svgEl('path', { d: 'M0 3h6', class: 'pat' })),
    (p) => p.append(svgEl('path', { d: 'M0 0l6 6M6 0l-6 6', class: 'pat' })),
    (p) => p.append(svgEl('path', { d: 'M3 0v6', class: 'pat' })),
  ];
  for (let i = 1; i < Math.min(count, 6); i++) {
    const p = svgEl('pattern', { id: `${id}-p${i}`, patternUnits: 'userSpaceOnUse', width: 6, height: 6 }, svgEl('rect', { width: 6, height: 6, class: `fill ${series(i)}` }));
    marks[i](p);
    defs.append(p);
  }
  return defs;
}
// inline style, so it wins over the .fill.sN colour rule in styles.css
const fillOf = (id, i) => (i % 6 === 0 ? null : `fill: url(#${id}-p${i % 6})`);

/** marker shapes per series for lines (circle, square, triangle, diamond, cross-square, ring) */
function marker(i, x, y, cls) {
  const s = 4;
  switch (i % 6) {
    case 1: return svgEl('rect', { x: x - s, y: y - s, width: 2 * s, height: 2 * s, class: cls });
    case 2: return svgEl('path', { d: `M${x} ${y - s - 1}L${x + s + 1} ${y + s}H${x - s - 1}Z`, class: cls });
    case 3: return svgEl('path', { d: `M${x} ${y - s - 1}L${x + s + 1} ${y}L${x} ${y + s + 1}L${x - s - 1} ${y}Z`, class: cls });
    case 4: return svgEl('rect', { x: x - s, y: y - s, width: 2 * s, height: 2 * s, class: `${cls} hollow`, transform: `rotate(45 ${x} ${y})` });
    case 5: return svgEl('circle', { cx: x, cy: y, r: s, class: `${cls} hollow` });
    default: return svgEl('circle', { cx: x, cy: y, r: s, class: cls });
  }
}
const dash = (i) => [null, '6 3', '2 3', '8 3 2 3', '1 2', '10 4'][i % 6];

/** legend in text: one entry per series with its swatch (pattern or marker) */
function legend(model, id, kind) {
  if (model.series.length < 2 && kind !== 'donut') return null;
  const ul = htmlEl('ul', 'chart-legend');
  model.series.forEach((s, i) => {
    const sw = svgEl('svg', { width: 18, height: 12, viewBox: '0 0 18 12', 'aria-hidden': 'true', class: 'sw' });
    if (kind === 'line') {
      sw.append(svgEl('path', { d: 'M1 6H17', class: `line ${series(i)}`, 'stroke-dasharray': dash(i) }), marker(i, 9, 6, `dot ${series(i)}`));
    } else {
      sw.append(svgEl('rect', { x: 1, y: 1, width: 16, height: 10, rx: 2, class: `fill ${series(i)}`, style: fillOf(id, i) }));
    }
    ul.append(htmlEl('li', null, sw, s.label ?? s.key));
  });
  return ul;
}

/** the hidden table: categories down, series across (the same numbers as the chart) */
function dataTable(caption, head, rows) {
  const t = htmlEl('table', 'sr-only');
  t.append(htmlEl('caption', null, caption));
  const thead = htmlEl('thead'), tr = htmlEl('tr');
  head.forEach((h) => { const th = htmlEl('th', null, h); th.setAttribute('scope', 'col'); tr.append(th); });
  thead.append(tr); t.append(thead);
  const tbody = htmlEl('tbody');
  for (const r of rows) {
    const row = htmlEl('tr');
    r.forEach((c, i) => { const cell = htmlEl(i === 0 ? 'th' : 'td', null, c); if (i === 0) cell.setAttribute('scope', 'row'); row.append(cell); });
    tbody.append(row);
  }
  t.append(tbody);
  return t;
}
const modelTable = (model, title) => dataTable(title, [model.xLabel ?? '', ...model.series.map((s) => s.label ?? s.key)],
  model.categories.map((c, i) => [categoryText(c), ...model.series.map((s) => fullNumber(s.values[i], s.fmt ?? model.fmt) || '(blank)')]));

function wrapper(kind, title, ...parts) {
  const div = htmlEl('div', `chart chart-${kind}`);
  div.setAttribute('role', 'figure');
  div.setAttribute('aria-label', title);
  for (const p of parts) if (p) div.append(p);
  return div;
}
const note = (text) => (text ? htmlEl('p', 'chart-note', text) : null);
const othersNote = (m) => (m.others ? `Others = ${m.hidden ? `${m.hidden} smaller ${m.hidden === 1 ? 'category' : 'categories'}` : 'the smaller categories'} added together.` : '');
const emptyChart = (kind, title, text = 'No data to show.') => wrapper(kind, title, note(text));

/** axes: grid lines with tick values on the left, category names under the plot */
function axes(svg, g) {
  const grid = svgEl('g', { class: 'grid' });
  for (const t of g.ticks) {
    grid.append(svgEl('line', { x1: g.plot.x, x2: g.plot.x + g.plot.w, y1: t.y, y2: t.y, class: t.value === 0 ? 'zero' : null }));
    grid.append(svgEl('text', { x: g.plot.x - 6, y: t.y + 4, class: 'tick', 'text-anchor': 'end' }, t.text));
  }
  const xs = svgEl('g', { class: 'xlabels' });
  for (const l of g.xLabels) {
    if (!l.show) continue;
    const t = l.slant
      ? svgEl('text', { x: l.x, y: l.y, 'text-anchor': 'end', transform: `rotate(-40 ${l.x} ${l.y - 4})` }, l.text)
      : svgEl('text', { x: l.x, y: l.y, 'text-anchor': 'middle' }, l.text);
    if (l.text !== l.full) t.append(tip(l.full));
    xs.append(t);
  }
  svg.append(grid, xs);
}
const frameSvg = (g, id, count) => {
  const svg = svgEl('svg', { viewBox: `0 0 ${g.width} ${g.height}`, width: g.width, height: g.height, 'aria-hidden': 'true', focusable: 'false', preserveAspectRatio: 'xMinYMin meet' });
  svg.append(patternDefs(id, count));
  return svg;
};

/**
 * Bar chart (side by side) or stacked bar chart from a runChart model.
 * @param model {categories, series:[{key,label,values}], others?, unit?, xLabel?}
 * @param opts {stacked?, title?, width?, height?}
 */
export function barChart(model, { stacked = false, title = 'Bar chart', width = defaultWidth(), height } = {}) {
  const kind = stacked ? 'stack' : 'bar';
  const g = barGeometry(model, { width, height: height ?? (width < 480 ? 260 : 300), stacked });
  if (g.empty) return emptyChart(kind, title);
  const m = g.model, id = `ch${++uid}`;
  const svg = frameSvg(g, id, m.series.length);
  axes(svg, g);
  const bars = svgEl('g', { class: 'bars' });
  const labels = svgEl('g', { class: 'values' });
  for (const b of g.bars) {
    const s = m.series[b.series];
    bars.append(svgEl('rect', { x: b.x, y: b.y, width: b.w, height: Math.max(0, b.h), rx: Math.min(2, b.w / 4), class: `fill ${series(b.series)}`, style: fillOf(id, b.series) },
      tip(`${categoryText(m.categories[b.cat])} · ${s.label ?? s.key}: ${b.text || '(blank)'}`)));
    if (b.label) labels.append(svgEl('text', { x: b.label.x, y: b.label.y, 'text-anchor': 'middle', class: b.label.inside ? 'inside' : null }, b.label.text));
  }
  for (const t of g.totals) labels.append(svgEl('text', { x: t.x, y: t.y, 'text-anchor': 'middle', class: 'total' }, t.text));
  svg.append(bars, labels);
  return wrapper(kind, title, legend(m, id, 'bar'), svg, note(othersNote(m)), modelTable(m, title));
}

/** line chart from a runChart model; blank values break the line */
export function lineChart(model, { title = 'Line chart', width = defaultWidth(), height } = {}) {
  const g = lineGeometry(model, { width, height: height ?? (width < 480 ? 260 : 300) });
  if (g.empty) return emptyChart('line', title);
  const m = g.model, id = `ch${++uid}`;
  const svg = frameSvg(g, id, 0);
  axes(svg, g);
  const lines = svgEl('g', { class: 'lines' });
  const labels = svgEl('g', { class: 'values' });
  for (const l of g.lines) {
    const s = m.series[l.series];
    for (const seg of l.segments) lines.append(svgEl('path', { d: seg.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(''), class: `line ${series(l.series)}`, 'stroke-dasharray': dash(l.series) }));
    for (const p of l.points) {
      const mk = marker(l.series, p.x, p.y, `dot ${series(l.series)}`);
      mk.append(tip(`${categoryText(m.categories[p.cat])} · ${s.label ?? s.key}: ${p.text}`));
      lines.append(mk);
      if (p.label) labels.append(svgEl('text', { x: p.label.x, y: p.label.y, 'text-anchor': 'middle' }, p.label.text));
    }
  }
  svg.append(lines, labels);
  return wrapper('line', title, legend(m, id, 'line'), svg, note(othersNote(m)), modelTable(m, title));
}

/** donut of the first series (≤ 6 slices); with more slices or negative values it shows a note suggesting a bar chart */
export function donutChart(model, { title = 'Donut chart', width = defaultWidth() } = {}) {
  const g = donutGeometry(model, { width: Math.min(width, 260) });
  if (!g.ok) {
    const div = emptyChart('pie', title, g.reason);
    if (g.suggest) div.dataset.suggest = g.suggest;
    return div;
  }
  const s = model.series[0];
  const id = `ch${++uid}`;
  const svg = svgEl('svg', { viewBox: `0 0 ${g.width} ${g.height}`, width: g.width, height: g.height, 'aria-hidden': 'true', focusable: 'false' });
  svg.append(patternDefs(id, g.slices.length));
  const ring = svgEl('g', { class: 'slices' });
  for (const sl of g.slices) {
    if (!sl.path) continue;
    ring.append(svgEl('path', { d: sl.path, class: `fill ${series(sl.cat)}`, style: fillOf(id, sl.cat) }, tip(`${sl.label}: ${sl.valueText} (${sl.pctText})`)));
  }
  const tags = svgEl('g', { class: 'values' });
  for (const sl of g.slices) if (sl.tag) tags.append(svgEl('text', { x: sl.tag.x, y: sl.tag.y, 'text-anchor': 'middle', class: 'on-fill' }, sl.tag.text));
  tags.append(svgEl('text', { x: g.cx, y: g.cy + 2, 'text-anchor': 'middle', class: 'donut-total' }, g.totalText));
  tags.append(svgEl('text', { x: g.cx, y: g.cy + 18, 'text-anchor': 'middle', class: 'tick' }, 'Total'));
  svg.append(ring, tags);
  // the legend is the key: name, value and share in words, in slice order (clockwise from 12 o'clock)
  const ul = htmlEl('ul', 'chart-legend donut-key');
  for (const sl of g.slices) {
    const sw = svgEl('svg', { width: 18, height: 12, viewBox: '0 0 18 12', 'aria-hidden': 'true', class: 'sw' }, svgEl('rect', { x: 1, y: 1, width: 16, height: 10, rx: 2, class: `fill ${series(sl.cat)}`, style: fillOf(id, sl.cat) }));
    ul.append(htmlEl('li', null, sw, htmlEl('span', 'k-label', sl.label), htmlEl('b', 'k-value', sl.valueText || '–'), htmlEl('span', 'k-pct', sl.pctText)));
  }
  const body = htmlEl('div', 'donut-body', svg, ul);
  const table = dataTable(title, [model.xLabel ?? '', s.label ?? s.key, 'Share'], g.slices.map((sl) => [sl.label, sl.valueText || '(blank)', sl.pctText]));
  return wrapper('pie', title, body, table);
}

/** Flow diagram from a runFlow model: stage boxes left to right (one under the other on phones) */
export function flowDiagram(stages, { title = 'Flow', width = defaultWidth(), fmt } = {}) {
  const g = flowGeometry(stages, { width, fmt });
  if (g.empty) return emptyChart('flow', title);
  const id = `ch${++uid}`;
  const svg = svgEl('svg', { viewBox: `0 0 ${g.width} ${g.height}`, width: g.width, height: g.height, 'aria-hidden': 'true', focusable: 'false' });
  svg.append(svgEl('defs', {}, svgEl('marker', { id: `${id}-arrow`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, svgEl('path', { d: 'M0 0L10 5L0 10Z', class: 'arrow-head' }))));
  for (const a of g.arrows) svg.append(svgEl('line', { x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2, class: 'arrow', 'marker-end': `url(#${id}-arrow)` }));
  g.boxes.forEach((b, i) => {
    const box = svgEl('g', { class: 'stage' });
    box.append(svgEl('rect', { x: b.x, y: b.y, width: b.w, height: b.h, rx: 10, class: 'stage-box' }, tip(`${b.fullLabel}: ${b.valueText}${b.pctText ? ` (${b.pctText})` : ''}`)));
    box.append(svgEl('text', { x: b.x + 10, y: b.y + 20, class: 'stage-label' }, `${i + 1}. ${b.label}`));
    box.append(svgEl('text', { x: b.x + 10, y: b.y + (b.h > 80 ? 46 : 42), class: 'stage-value' }, b.valueText));
    if (b.pctText) box.append(svgEl('text', { x: b.x + 10, y: b.y + (b.h > 80 ? 64 : 56), class: 'tick' }, b.pctText));
    box.append(svgEl('rect', { x: b.fill.x, y: b.fill.y + (b.h > 80 ? 0 : 6), width: b.fill.full, height: b.fill.h, rx: 3, class: 'stage-track' }));
    if (b.fill.w > 0) box.append(svgEl('rect', { x: b.fill.x, y: b.fill.y + (b.h > 80 ? 0 : 6), width: b.fill.w, height: b.fill.h, rx: 3, class: `fill ${series(0)}` }));
    svg.append(box);
  });
  const table = dataTable(title, ['Stage', 'Value', '% of first'], g.boxes.map((b) => [b.fullLabel, b.valueText, b.pctText]));
  return wrapper('flow', title, svg, table);
}

/** draws a chart by block kind: bar | stack | line | pie | flow */
export function chartFor(kind, model, opts = {}) {
  if (kind === 'stack') return barChart(model, { ...opts, stacked: true });
  if (kind === 'line') return lineChart(model, opts);
  if (kind === 'pie') return donutChart(model, opts);
  if (kind === 'flow') return flowDiagram(model, opts);
  return barChart(model, opts);
}

/**
 * Puts a chart in `box` at the box's own width and redraws it when the box changes width (phone turned, block resized).
 * @param draw (width) => element, e.g. (w) => barChart(model, { width: w })  @returns a function that stops following
 */
export function mountChart(box, draw) {
  let last = 0;
  const paint = () => {
    const w = Math.max(240, Math.floor(box.clientWidth || defaultWidth()));
    if (Math.abs(w - last) < 8) return;
    last = w;
    box.replaceChildren(draw(w));
  };
  paint();
  if (typeof ResizeObserver !== 'function') return () => {};
  let t = 0;
  const ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(paint, 120); });
  ro.observe(box);
  return () => ro.disconnect();
}

export { othersBucket, toNumber };
