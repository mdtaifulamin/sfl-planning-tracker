// Tests of src/browser/chartSvg.js with a tiny stand-in DOM: every chart is a div.chart with an SVG hidden from screen readers and a
// hidden table of the same numbers; values are written on the chart; series differ by pattern / marker, not colour alone.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';

class Node {
  constructor(tag, ns = null) { this.tagName = tag; this.ns = ns; this.attrs = {}; this.children = []; this.dataset = {}; this.className = ''; }
  setAttribute(k, v) { if (k === 'class') this.className = v; else this.attrs[k] = v; }
  getAttribute(k) { return k === 'class' ? this.className : this.attrs[k]; }
  append(...kids) { for (const k of kids) this.children.push(typeof k === 'string' ? new Text(k) : k); }
  replaceChildren(...kids) { this.children = []; this.append(...kids); }
  get textContent() { return this.children.map((c) => c.textContent).join(''); }
  all(pred, out = []) { for (const c of this.children) { if (c instanceof Node) { if (pred(c)) out.push(c); c.all(pred, out); } } return out; }
  byTag(t) { return this.all((n) => n.tagName === t); }
  hasClass(c) { return this.className.split(/\s+/).includes(c); }
}
class Text { constructor(t) { this.textContent = t; } }

before(() => {
  globalThis.document = {
    createElement: (t) => new Node(t),
    createElementNS: (ns, t) => new Node(t, ns),
    createTextNode: (t) => new Text(t),
  };
});

const DIV0 = Object.freeze({ toString: () => '–' });
const model = (cats, ...series) => ({ categories: cats, series: series.map((values, i) => ({ key: `k${i}`, label: ['Order qty', 'Cut', 'Sewn'][i], values })), others: false, xLabel: 'Ship week' });
const load = () => import('../src/browser/chartSvg.js');

function checkShell(div, kind) {
  assert.equal(div.tagName, 'div');
  assert.ok(div.hasClass('chart') && div.hasClass(`chart-${kind}`));
  assert.equal(div.getAttribute('role'), 'figure');
  const svg = div.byTag('svg').find((s) => !s.hasClass('sw'));
  assert.equal(svg.getAttribute('aria-hidden'), 'true');
  const table = div.byTag('table')[0];
  assert.ok(table.hasClass('sr-only'), 'a hidden table carries the numbers');
  return { svg, table };
}
const rowsOf = (table) => table.byTag('tbody')[0].byTag('tr').map((tr) => tr.children.map((c) => c.textContent));

test('bar chart: bars, written values, legend in text, hidden table equals the model', async () => {
  const { barChart } = await load();
  const div = barChart(model(['2026-12-07', '2026-12-14'], [1200, 800], [600, DIV0]), { width: 640, title: 'Cut vs order' });
  const { svg, table } = checkShell(div, 'bar');
  assert.equal(svg.getAttribute('width'), '640');
  assert.equal(svg.byTag('rect').filter((r) => r.hasClass('fill') && !r.attrs.width?.startsWith?.('6')).length >= 3, true);
  const values = svg.all((n) => n.tagName === 'g' && n.hasClass('values'))[0].byTag('text').map((t) => t.textContent);
  assert.deepEqual(values, ['1,200', '600', '800']);
  assert.deepEqual(rowsOf(table), [['7-Dec-26', '1,200', '600'], ['14-Dec-26', '800', '–']]);
  const legend = div.all((n) => n.hasClass('chart-legend'))[0];
  assert.equal(legend.textContent, 'Order qtyCut');
  const patterned = svg.byTag('rect').filter((r) => r.attrs.style?.includes('url(#'));
  assert.ok(patterned.length >= 1, 'the second series has a pattern, not only another colour');
  assert.ok(svg.byTag('title').some((t) => t.textContent === '7-Dec-26 · Order qty: 1,200'), 'each bar names itself on hover');
});

test('stacked bar chart writes totals; line chart has markers and a broken line for blanks', async () => {
  const { barChart, lineChart } = await load();
  const st = barChart(model(['A', 'B'], [100, 50], [300, 50]), { stacked: true, width: 640 });
  checkShell(st, 'stack');
  assert.deepEqual(st.all((n) => n.hasClass('total')).map((t) => t.textContent), ['400', '100']);
  const ln = lineChart(model(['A', 'B', 'C'], [1, null, 3], [2, 2, 2]), { width: 640 });
  const { svg } = checkShell(ln, 'line');
  assert.equal(svg.all((n) => n.hasClass('line')).length, 3, 'series 1 in two pieces + series 2');
  assert.ok(svg.all((n) => n.hasClass('dot') && n.tagName === 'rect').length >= 3, 'series 2 uses square markers');
  assert.ok(svg.all((n) => n.hasClass('line') && n.attrs['stroke-dasharray']).length >= 1, 'series 2 is dashed');
});

test('donut: ≤ 6 slices with value and share in text; 7 slices suggest a bar chart', async () => {
  const { donutChart } = await load();
  const div = donutChart(model(['UK', 'DE'], [75, 25]), { title: 'By country' });
  const { table } = checkShell(div, 'pie');
  assert.deepEqual(rowsOf(table), [['UK', '75', '75.0%'], ['DE', '25', '25.0%']]);
  assert.match(div.all((n) => n.hasClass('donut-key'))[0].textContent, /UK75 ?75\.0%/);
  const seven = donutChart(model(['a', 'b', 'c', 'd', 'e', 'f', 'g'], [1, 1, 1, 1, 1, 1, 1]));
  assert.equal(seven.dataset.suggest, 'bar');
  assert.match(seven.textContent, /at most 6/);
});

test('flow diagram: one box per stage with value and % of first; table of the same', async () => {
  const { flowDiagram } = await load();
  const div = flowDiagram([{ key: 'qty', label: 'Order qty', value: 1000, pctOfFirst: 1 }, { key: 'cut', label: 'Cut', value: 800, pctOfFirst: 0.8 }], { width: 640 });
  const { svg, table } = checkShell(div, 'flow');
  assert.equal(svg.all((n) => n.hasClass('stage-box')).length, 2);
  assert.equal(svg.all((n) => n.hasClass('arrow')).length, 1);
  assert.deepEqual(svg.all((n) => n.hasClass('stage-value')).map((t) => t.textContent), ['1,000', '800']);
  assert.deepEqual(rowsOf(table), [['Order qty', '1,000', '100% (first stage)'], ['Cut', '800', '80% of first']]);
});

test('empty models and chartFor by kind', async () => {
  const { barChart, chartFor } = await load();
  assert.match(barChart({ categories: [], series: [] }).textContent, /No data/);
  assert.ok(chartFor('stack', model(['A'], [1])).hasClass('chart-stack'));
  assert.ok(chartFor('pie', model(['A'], [1])).hasClass('chart-pie'));
  assert.ok(chartFor('line', model(['A'], [1])).hasClass('chart-line'));
  assert.ok(chartFor('flow', [{ key: 'a', label: 'A', value: 1, pctOfFirst: 1 }]).hasClass('chart-flow'));
});
