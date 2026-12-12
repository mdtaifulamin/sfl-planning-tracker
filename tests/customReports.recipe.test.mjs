// customReports.recipe.test.mjs — report recipes: new blocks, migration of old / partial recipes, missing-column problems, starter templates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RECIPE_V, newRecipe, newBlock, migrateRecipe, checkRecipe, templates, BLOCK_KINDS } from '../src/lib/customReports/recipe.js';
import { runTable, runChart, runKpi, runFlow } from '../src/lib/customReports/engine.js';

// The data sets' column keys from spec §3. When src/lib/customReports/datasets.js is present (merged branch) the real sets are used instead.
const T = (k) => ({ key: k, label: k, type: 'T', unit: null }), D = (k) => ({ key: k, label: k, type: 'D', unit: null });
const N = (k, unit = 'pcs') => ({ key: k, label: k, type: 'N', unit });
const SPEC = {
  orderLines: [...'soNo season styleNo styleName poNo itemNo country colorCode colorDesc status'.split(' ').map(T), D('ihod'), D('shipWeek'),
    ...'price qty cut printIn printOut embIn embOut sew cutBalance sewBalance cutPct'.split(' ').map((k) => N(k))],
  fabricBooking: [...'soNo styleName colour role material description unit'.split(' ').map(T),
    ...'orderQty required excessShare leftoverShare totalReq received balance sapCons bookingCons consDiffPct'.split(' ').map((k) => N(k, null)), D('expected')],
  fabricByLine: [...'soNo styleName poNo itemNo colour material description unit role'.split(' ').map(T), N('colorQty'), N('cutQty'),
    ...'fabricQty received balance'.split(' ').map((k) => N(k, null)), D('ihod'), D('expected'), D('shipWeek')],
  fabricReceived: [D('date'), ...'soNo style material description colour unit batch movement'.split(' ').map(T), N('qty', null)],
  shipmentLines: [...'soNo styleName poNo itemNo seq destination trShoNo buyerRemarks risk shipMonth'.split(' ').map(T), N('orderQty'),
    ...'actualIhod proposedIhod exfactoryDate shipWeek'.split(' ').map(D)],
  progress: [...'soNo styleName colour'.split(' ').map(T), D('day'), ...'cut printIn printOut embIn embOut sewInput'.split(' ').map((k) => N(k))],
  shipped: [D('shipDate'), D('shipWeek'), ...'poNo soNo fileStyle'.split(' ').map(T), ...'shipped excess short'.split(' ').map((k) => N(k))],
};
let DATASETS = Object.fromEntries(Object.entries(SPEC).map(([key, columns]) => [key, { key, label: key, ready: true, columns }]));
try { DATASETS = (await import('../src/lib/customReports/datasets.js')).DATASETS; } catch { /* not merged yet: spec keys */ }

test('a new recipe and new blocks carry every field', () => {
  assert.deepEqual(newRecipe(), { v: RECIPE_V, blocks: [] });
  for (const kind of BLOCK_KINDS) {
    const b = newBlock(kind, 'orderLines');
    assert.equal(b.kind, kind); assert.ok(b.id);
    for (const f of ['size', 'dataset', 'datasetV', 'params', 'columns', 'calc', 'filters', 'sort', 'group', 'agg', 'grandTotal', 'chart', 'kpi', 'flow', 'text']) assert.ok(f in b, `${kind}.${f}`);
  }
  assert.equal(newBlock('kpi').size, 'S'); assert.equal(newBlock('table').size, 'L'); assert.equal(newBlock('bar').size, 'M'); assert.equal(newBlock('note', 'x').dataset, null);
  assert.notEqual(newBlock().id, newBlock().id); assert.equal(newBlock('weird').kind, 'table');
});

test('migrateRecipe: old, partial or text recipes come back complete at the current version, the input untouched', () => {
  const old = { blocks: [{ id: 'b1', kind: 'table', dataset: 'orderLines', columns: ['qty', { key: 'cut', label: 'Cut pcs' }], group: ['country'], sort: ['ihod'] }, null, 'junk'] };
  const frozen = JSON.stringify(old);
  const m = migrateRecipe(old);
  assert.equal(JSON.stringify(old), frozen);
  assert.equal(m.v, RECIPE_V); assert.equal(m.blocks.length, 1);
  const b = m.blocks[0];
  assert.deepEqual(b.columns, [{ key: 'qty' }, { key: 'cut', label: 'Cut pcs' }]);
  assert.deepEqual(b.sort, [{ key: 'ihod', dir: 'asc' }]);
  assert.equal(b.datasetV, 1); assert.deepEqual(b.calc, []); assert.deepEqual(b.filters, []); assert.deepEqual(b.agg, {}); assert.equal(b.grandTotal, true);
  assert.deepEqual(migrateRecipe(JSON.stringify(old)), m);
  assert.deepEqual(migrateRecipe('not json'), newRecipe()); assert.deepEqual(migrateRecipe(null), newRecipe());
  assert.deepEqual(migrateRecipe(m), m); // running it twice changes nothing
  assert.equal(migrateRecipe({ v: 9, blocks: [] }).v, 9); // a newer recipe is kept, and checkRecipe says so
  assert.match(checkRecipe({ v: 9, blocks: [] }, DATASETS)[0].message, /newer version/);
});

test('migrateRecipe renames column keys when a data set version renames them (columns, formulas, filters, groups, charts, KPI, flow)', () => {
  const renames = { orderLines: { 2: { qty: 'orderQty' }, 3: { orderQty: 'pcs', cut: 'cutQty' } } };
  const r = { v: 1, blocks: [{ id: 'b1', kind: 'table', dataset: 'orderLines', datasetV: 1, columns: [{ key: 'qty', label: 'Order qty' }],
    calc: [{ id: 'c1', label: 'Cut %', formula: 'DIVIDE([k:cut],[k:qty])' }], filters: [{ key: 'qty', op: '>', value: 0 }], sort: [{ key: 'qty', dir: 'desc' }],
    group: ['qty'], agg: { qty: 'sum' }, chart: { x: 'country', series: ['qty', 'cut'] }, kpi: { measure: 'qty' }, flow: { stages: ['qty', 'cut'] } },
  { id: 'b2', kind: 'table', dataset: 'orderLines', datasetV: 3, columns: [{ key: 'qty' }] }] };
  const [b, done] = migrateRecipe(r, renames).blocks;
  assert.equal(b.datasetV, 3);
  assert.deepEqual(b.columns, [{ key: 'pcs', label: 'Order qty' }]);
  assert.equal(b.calc[0].formula, 'DIVIDE([k:cutQty],[k:pcs])');
  assert.equal(b.filters[0].key, 'pcs'); assert.equal(b.sort[0].key, 'pcs'); assert.deepEqual(b.group, ['pcs']); assert.deepEqual(b.agg, { pcs: 'sum' });
  assert.deepEqual(b.chart.series, ['pcs', 'cutQty']); assert.equal(b.kpi.measure, 'pcs'); assert.deepEqual(b.flow.stages, ['pcs', 'cutQty']);
  assert.deepEqual(done.columns, [{ key: 'qty' }]); // already at version 3: left alone
});

test('checkRecipe: a missing column says "Column missing: X – pick a replacement" (by its saved label), never a crash', () => {
  const r = migrateRecipe({ v: 1, blocks: [
    { id: 'b1', kind: 'table', dataset: 'orderLines', columns: [{ key: 'qty' }, { key: 'oldCol', label: 'Old qty' }], filters: [{ key: 'gone', op: '=', value: 1 }],
      calc: [{ id: 'c1', label: 'Ratio', formula: 'DIVIDE([k:cut],[k:vanished])' }, { id: 'c2', label: 'Bad', formula: '1+' }], group: ['country', 'shipWeek', 'poNo'] },
    { id: 'b2', kind: 'kpi', dataset: 'orderLines', kpi: { measure: 'zzz' } },
    { id: 'b3', kind: 'table', dataset: 'noSuchSet' },
    { id: 'b4', kind: 'flow', dataset: 'fabricByLine', flow: { stages: ['colorQty', 'fabricQty'] } },
    { id: 'b5', kind: 'note', text: 'hello' },
    { id: 'b6', kind: 'bar', dataset: 'orderLines', chart: { x: null, series: [] } },
  ] });
  const p = checkRecipe(r, DATASETS);
  const msgs = (id) => p.filter((x) => x.blockId === id).map((x) => x.message);
  assert.ok(msgs('b1').includes('Column missing: Old qty – pick a replacement'));
  assert.ok(msgs('b1').includes('Column missing: gone – pick a replacement'));
  assert.ok(msgs('b1').includes('Column missing: vanished – pick a replacement'));
  assert.ok(msgs('b1').some((m) => /^Bad: The formula is unfinished/.test(m)));
  assert.ok(msgs('b1').includes('Only 2 group levels can be used'));
  assert.equal(p.find((x) => x.message === 'Column missing: Old qty – pick a replacement').key, 'oldCol');
  assert.deepEqual(msgs('b2'), ['Column missing: zzz – pick a replacement']);
  assert.match(msgs('b3')[0], /Data set missing: noSuchSet/);
  assert.deepEqual(msgs('b4'), ['Flow stages must all be in the same unit']);
  assert.deepEqual(msgs('b5'), []);
  assert.equal(msgs('b6').length, 2);
  assert.deepEqual(checkRecipe(null, DATASETS).length, 1);
});

test('the 6 starter templates: valid against the data sets, and they run on empty data without a warning', () => {
  const list = templates();
  assert.deepEqual(list.map((t) => t.title), ['Fabric short by ship week', 'Cut vs order', 'Open qty by country × ship week', 'Shipment risk this/next week', 'Weekly KPI', 'Print/Emb out vs in']);
  const tabs = ['today', 'orders', 'preproduction', 'received', 'store', 'shipments', 'forecast', 'shipped', 'daily'];
  for (const t of list) {
    assert.equal(t.v, RECIPE_V); assert.ok(tabs.includes(t.tab), t.tab); assert.ok(t.title.length <= 40);
    assert.deepEqual(migrateRecipe(t), t, `${t.title} is already in the current shape`);
    assert.deepEqual(checkRecipe(t, DATASETS), [], t.title);
    for (const b of t.blocks) {
      const cols = DATASETS[b.dataset].columns;
      const run = b.kind === 'table' ? runTable : b.kind === 'kpi' ? runKpi : b.kind === 'flow' ? () => ({ warnings: [] }) : runChart;
      assert.deepEqual(run(b, [], cols, { today: '2026-12-13' }).warnings, [], `${t.title} ${b.id}`);
      if (b.kind === 'flow') assert.equal(runFlow(b, [], cols, { today: '2026-12-13' }).length, b.flow.stages.length);
    }
  }
  assert.notEqual(templates()[0], templates()[0]); // fresh copies
  const cut = list.find((t) => t.templateId === 'cut-vs-order').blocks[0];
  assert.equal(cut.calc[0].formula, 'DIVIDE([k:cut],[k:qty])');
});

test('the "Open qty by country × ship week" template: week subtotals add up to the grand total', () => {
  const b = templates().find((t) => t.templateId === 'open-qty-country-week').blocks[0];
  const rows = [['2026-12-14', 'UK', 100], ['2026-12-14', 'USA', 50], ['2026-12-21', 'UK', 25], [null, 'DE', 5]]
    .map(([shipWeek, country, qty], i) => ({ shipWeek, country, qty, poNo: `P${i}`, sew: 0, sewBalance: qty }));
  const m = runTable(b, rows, DATASETS.orderLines.columns, { today: '2026-12-13' });
  const weeks = m.body.filter((x) => x.kind === 'sub' && x.level === 1);
  assert.deepEqual(weeks.map((w) => w.values.qty), [150, 25, 5]);
  assert.equal(m.body.at(-1).values.qty, 180);
});
