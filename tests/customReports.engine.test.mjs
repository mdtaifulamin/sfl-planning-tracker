// customReports.engine.test.mjs — the report engine: calculated columns, filters, sort, group totals, charts, KPI, flow, drill, formats.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIV0 } from '../src/lib/formula.js';
import { toKeys, toLabels, formulaKeys } from '../src/lib/customReports/formulaText.js';
import { applyCalc, filterRows, sortRows, aggregate, runTable, runChart, runKpi, runFlow, drillRows, MIXED } from '../src/lib/customReports/engine.js';
import { formatValue } from '../src/lib/customReports/format.js';
import { buildShipmentRows } from '../src/lib/views.js';
import { weekOf } from '../src/lib/shipmentWeeks.js';
import { so3525 } from './so3525.mjs';

const COLS = [
  { key: 'soNo', label: 'SO', type: 'T' },
  { key: 'country', label: 'Country', type: 'T' },
  { key: 'poNo', label: 'PO', type: 'T' },
  { key: 'itemNo', label: 'Item', type: 'T' },
  { key: 'ihod', label: 'App IHOD', type: 'D' },
  { key: 'shipWeek', label: 'Ship week', type: 'D' },
  { key: 'qty', label: 'Order qty', type: 'N', unit: 'pcs' },
  { key: 'cut', label: 'Cut', type: 'N', unit: 'pcs', allocated: true },
  { key: 'sew', label: 'Sewn', type: 'N', unit: 'pcs', allocated: true },
  { key: 'price', label: 'Price', type: 'N', aggs: ['avg', 'min', 'max'] },
];
const ROWS = [
  { soNo: '1', country: 'UK', poNo: 'P1', itemNo: '10', ihod: '2026-12-15', shipWeek: '2026-12-14', qty: 100, cut: 50, sew: 10, price: 10 },
  { soNo: '1', country: 'UK', poNo: 'P1', itemNo: '20', ihod: '2026-12-16', shipWeek: '2026-12-14', qty: 200, cut: 0, sew: null, price: 20 },
  { soNo: '1', country: 'USA', poNo: 'P2', itemNo: '10', ihod: '2026-12-22', shipWeek: '2026-12-21', qty: 300, cut: 300, sew: 300, price: 30 },
  { soNo: '2', country: 'USA', poNo: 'P3', itemNo: '10', ihod: '2026-12-23', shipWeek: '2026-12-21', qty: 0, cut: null, sew: null, price: null },
  { soNo: '2', country: '', poNo: 'P3', itemNo: '20', ihod: null, shipWeek: null, qty: 400, cut: 100, sew: 0, price: 60 },
];
const OPTS = { today: '2026-12-13', weekStart: 1 };
const subs = (m, level) => m.body.filter((b) => b.kind === 'sub' && b.level === level);
const grand = (m) => m.body.find((b) => b.kind === 'grand');
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

test('golden SO 30003525: 6 aggregates at 2 group levels; every subtotal matches a hand count; grand total = Σ groups', async () => {
  const { order } = await so3525();
  const rows = buildShipmentRows(order).map((r) => ({ ...r, shipWeek: weekOf(r.ihod, 1) }));
  assert.ok(rows.length > 10);
  const block = { kind: 'table', group: ['shipWeek', 'country'], grandTotal: true,
    columns: ['shipWeek', 'country', 'poNo', 'itemNo', 'ihod', 'qty', 'cut', 'sew', 'price'].map((key) => ({ key })),
    agg: { qty: 'sum', cut: 'sum', sew: 'max', price: 'avg', poNo: 'countDistinct', itemNo: 'count', ihod: 'min' } };
  const m = runTable(block, rows, COLS, OPTS);
  assert.equal(m.rowCount, rows.length); assert.equal(m.preview, false); assert.deepEqual(m.warnings, []);
  const expect = (rs) => {
    const num = (k) => rs.map((r) => r[k]).filter((v) => v !== null && v !== undefined);
    const prices = num('price');
    return { qty: num('qty').reduce((t, v) => t + v, 0), cut: num('cut').reduce((t, v) => t + v, 0), sew: num('sew').length ? Math.max(...num('sew')) : null,
      price: prices.length ? prices.reduce((t, v) => t + v, 0) / prices.length : null, poNo: new Set(num('poNo')).size, itemNo: num('itemNo').length,
      ihod: num('ihod').sort()[0] ?? null };
  };
  const check = (entry, rs) => {
    const e = expect(rs);
    for (const k of Object.keys(e)) if (typeof e[k] === 'number' && k !== 'poNo' && k !== 'itemNo') close(entry.values[k], e[k]); else assert.equal(entry.values[k], e[k], k);
    assert.equal(entry.count, rs.length);
  };
  const id = (v) => (v === null || v === undefined || v === '' ? '' : String(v));
  for (const s of subs(m, 1)) check(s, rows.filter((r) => id(r.shipWeek) === s.groupPath[0]));
  for (const s of subs(m, 2)) check(s, rows.filter((r) => id(r.shipWeek) === s.groupPath[0] && id(r.country) === s.groupPath[1]));
  check(grand(m), rows);
  const g = grand(m);
  for (const k of ['qty', 'cut']) close(subs(m, 1).reduce((t, s) => t + s.values[k], 0), g.values[k]);
  assert.equal(subs(m, 1).reduce((t, s) => t + s.count, 0), g.count);
  assert.equal(subs(m, 1).reduce((t, s) => t + s.values.itemNo, 0), g.values.itemNo);
  // every level-2 group sits inside its level-1 group and the inner sums add up to the outer
  for (const s1 of subs(m, 1)) close(subs(m, 2).filter((s) => s.groupPath[0] === s1.groupPath[0]).reduce((t, s) => t + s.values.qty, 0), s1.values.qty);
  assert.equal(m.body.filter((b) => b.kind === 'row').length, rows.length);
  assert.equal(grand(m).values.qty, rows.reduce((t, r) => t + r.qty, 0));
  assert.match(subs(m, 1)[0].label, /^Total \d{2} [A-Z][a-z]{2} \d{4}$/);
  // order: weeks ascending, a sub row closes each group, grand last
  const weeks = subs(m, 1).map((s) => s.groupPath[0]).filter(Boolean);
  assert.deepEqual(weeks, [...weeks].sort());
  assert.equal(m.body.at(-1).kind, 'grand');
});

test('avg comes from the raw rows, not from the group averages', () => {
  const m = runTable({ group: ['country'], agg: { price: 'avg' }, grandTotal: true, columns: [{ key: 'country' }, { key: 'price' }] }, ROWS, COLS, OPTS);
  assert.equal(subs(m, 1).find((s) => s.groupPath[0] === 'UK').values.price, 15);
  assert.equal(subs(m, 1).find((s) => s.groupPath[0] === 'USA').values.price, 30); // null price skipped
  assert.equal(grand(m).values.price, 30); // (10+20+30+60)/4, not the mean of 15, 30, 60
  assert.equal(aggregate(ROWS, COLS[9], 'avg'), 30);
});

test('count-once keys: a colour quantity repeated on each fabric row is counted once per group', () => {
  const once = (r) => `${r.poNo}|${r.itemNo}|${r.colour}`;
  const cols = [
    { key: 'poNo', label: 'PO', type: 'T' }, { key: 'itemNo', label: 'Item', type: 'T' }, { key: 'colour', label: 'Colour', type: 'T' },
    { key: 'material', label: 'Material', type: 'T' }, { key: 'unit', label: 'Unit', type: 'T' },
    { key: 'colorQty', label: 'Colour qty', type: 'N', unit: 'pcs', onceKey: once },
    { key: 'fabricQty', label: 'Fabric need', type: 'N', unit: null },
  ];
  const rows = [
    { poNo: 'P1', itemNo: '10', colour: '001', material: 'M1', unit: 'kg', colorQty: 500, fabricQty: 100 },
    { poNo: 'P1', itemNo: '10', colour: '001', material: 'M2', unit: 'kg', colorQty: 500, fabricQty: 20 },
    { poNo: 'P1', itemNo: '10', colour: '002', material: 'M1', unit: 'kg', colorQty: 300, fabricQty: 60 },
    { poNo: 'P1', itemNo: '20', colour: '001', material: 'M1', unit: 'kg', colorQty: 200, fabricQty: 40 },
  ];
  assert.equal(aggregate(rows, cols[5], 'sum'), 1000);
  assert.equal(aggregate(rows, cols[5], 'count'), 3);
  assert.equal(aggregate(rows, cols[6], 'sum'), 220);
  const m = runTable({ group: ['colour'], grandTotal: true, columns: [{ key: 'colour' }, { key: 'colorQty' }, { key: 'fabricQty' }] }, rows, cols, OPTS);
  assert.equal(subs(m, 1).find((s) => s.groupPath[0] === '001').values.colorQty, 700);
  assert.equal(grand(m).values.colorQty, 1000);
  // a calc column made only from a count-once measure is counted once too
  const c = applyCalc(rows, cols, [{ id: 'c1', label: 'Double', formula: '[k:colorQty]*2' }]);
  assert.equal(aggregate(c.rows, c.columns.find((x) => x.key === 'c1'), 'sum'), 2000);
});

test('count-once split by a group: the column totals are flagged onceSplit with a note, as group totals overlap (review I1)', () => {
  const cols = [
    { key: 'styleName', label: 'Style', type: 'T' }, { key: 'colour', label: 'Colour', type: 'T' }, { key: 'material', label: 'Material', type: 'T' },
    { key: 'unit', label: 'Unit', type: 'T' },
    { key: 'orderQty', label: 'Order qty', type: 'N', unit: 'pcs', onceKey: (r) => `${r.styleName}|${r.colour}`, onceLabel: 'style/colour' },
    { key: 'required', label: 'Required', type: 'N', unit: null },
  ];
  const rows = [
    { styleName: 'S', colour: '001', material: 'M1', unit: 'kg', orderQty: 500, required: 100 },
    { styleName: 'S', colour: '001', material: 'M2', unit: 'kg', orderQty: 500, required: 20 },
    { styleName: 'S', colour: '002', material: 'M1', unit: 'kg', orderQty: 300, required: 60 },
  ];
  const byMaterial = runTable({ group: ['material'], grandTotal: true, columns: [{ key: 'material' }, { key: 'orderQty' }, { key: 'required' }] }, rows, cols, OPTS);
  assert.deepEqual(subs(byMaterial, 1).map((x) => x.values.orderQty), [800, 500]);
  assert.equal(grand(byMaterial).values.orderQty, 800, 'the grand total still counts each style/colour once');
  const oq = byMaterial.columns.find((c) => c.key === 'orderQty');
  assert.equal(oq.onceSplit, true);
  assert.equal(byMaterial.columns.find((c) => c.key === 'required').onceSplit, undefined, 'a plain measure is never flagged');
  for (const b of byMaterial.body.filter((x) => x.kind !== 'row')) assert.equal(b.onceSplit?.orderQty, true, b.label);
  assert.ok(byMaterial.notes.some((n) => n === 'Order qty: counted once per style/colour, so groups overlap (the group totals add up to more than the grand total)'), byMaterial.notes);
  // grouped by colour, no style/colour is split: no flag, no note, and grand = Σ groups
  const byColour = runTable({ group: ['colour'], grandTotal: true, columns: [{ key: 'colour' }, { key: 'orderQty' }] }, rows, cols, OPTS);
  assert.equal(byColour.columns.find((c) => c.key === 'orderQty').onceSplit, undefined);
  assert.deepEqual(byColour.notes, []);
  assert.equal(subs(byColour, 1).reduce((t, x) => t + x.values.orderQty, 0), grand(byColour).values.orderQty);
});

test('countDistinct counts different values, ignoring blanks', () => {
  assert.equal(aggregate(ROWS, COLS[2], 'countDistinct'), 3);
  assert.equal(aggregate(ROWS, COLS[1], 'countDistinct'), 2); // '' is blank
  assert.equal(aggregate(ROWS, COLS[1], 'count'), 4);
  const m = runTable({ group: ['soNo'], agg: { poNo: 'countDistinct' }, grandTotal: true, columns: [{ key: 'soNo' }, { key: 'poNo' }] }, ROWS, COLS, OPTS);
  assert.deepEqual(subs(m, 1).map((s) => s.values.poNo), [2, 1]);
  assert.equal(grand(m).values.poNo, 3);
});

test('mixed units: a Sum across kg and m says "mixed units"; within one unit it adds up', () => {
  const cols = [{ key: 'material', label: 'Material', type: 'T' }, { key: 'unit', label: 'Unit', type: 'T' }, { key: 'balance', label: 'Balance', type: 'N', unit: null }];
  const rows = [{ material: 'A', unit: 'kg', balance: 5 }, { material: 'A', unit: 'kg', balance: 7 }, { material: 'B', unit: 'm', balance: 3 }, { material: 'C', unit: null, balance: 1 }];
  assert.equal(aggregate(rows, cols[2], 'sum'), MIXED);
  assert.deepEqual(aggregate(rows, cols[2], 'sum'), { mixed: true });
  assert.equal(aggregate(rows, cols[2], 'count'), 4);
  assert.equal(aggregate(rows.slice(0, 2), cols[2], 'sum'), 12);
  const m = runTable({ group: ['material'], grandTotal: true, columns: [{ key: 'material' }, { key: 'balance' }] }, rows, cols, OPTS);
  assert.deepEqual(subs(m, 1).map((s) => s.values.balance), [12, 3, 1]);
  assert.deepEqual(grand(m).values.balance, { mixed: true });
  assert.equal(formatValue(grand(m).values.balance, 'dec2'), 'mixed units');
  assert.ok(m.warnings.some((w) => /Balance.*mixed units/.test(w)));
  // a measure with a fixed unit never trips the guard
  assert.equal(aggregate(rows, { key: 'balance', type: 'N', unit: 'pcs' }, 'sum'), 16);
  assert.equal(aggregate(rows, { key: 'balance', type: 'N' }, 'sum'), 16); // no unit given at all: no check
  assert.equal(aggregate(rows, { key: 'balance', type: 'N', unit: 'row' }, 'sum'), MIXED); // 'row' is the same as null
});

test('DIV0: shown "–", skipped by every total and counted in div0Rows', () => {
  const block = { columns: [{ key: 'poNo' }, { key: 'qty' }, { key: 'cut' }], calc: [{ id: 'c1', label: 'Cut %', formula: 'DIVIDE([k:cut],[k:qty])', fmt: 'pct' }], grandTotal: true, group: ['soNo'] };
  const m = runTable(block, ROWS, COLS, OPTS);
  const r = m.body.filter((b) => b.kind === 'row');
  assert.equal(r.find((x) => x.values.poNo === 'P3' && x.values.qty === 0).values.c1, DIV0);
  assert.equal(formatValue(DIV0, 'pct'), '–');
  assert.equal(m.div0Rows, 1);
  assert.equal(m.columns.find((c) => c.key === 'c1').fmt, 'pct');
  // a ratio totals as Σ cut / Σ qty, not as the sum of row ratios
  close(grand(m).values.c1, 450 / 1000);
  close(subs(m, 1)[0].values.c1, 350 / 600);
  // the same column summed (explicit agg) skips the DIV0 row
  const s = runTable({ ...block, agg: { c1: 'sum' } }, ROWS, COLS, OPTS);
  close(grand(s).values.c1, 0.5 + 0 + 1 + 0.25);
  assert.equal(aggregate([{ x: DIV0 }, { x: 4 }], { key: 'x', type: 'N' }, 'avg'), 4);
  assert.equal(aggregate([{ x: DIV0 }, { x: 4 }], { key: 'x', type: 'N' }, 'count'), 1);
  assert.equal(aggregate([{ x: DIV0 }], { key: 'x', type: 'N' }, 'sum'), null);
  // a ratio of a group whose order qty totals 0 is itself DIV0
  const z = runTable({ ...block, group: ['poNo'], filters: [{ key: 'poNo', op: '=', value: 'P3' }, { key: 'qty', op: '=', value: 0 }] }, ROWS, COLS, OPTS);
  assert.equal(grand(z).values.c1, DIV0);
});

test('a formula with a division over a column that cannot be summed (Price: Avg/Min/Max) adds up its row values (review C2)', () => {
  const rows = [{ poNo: 'A', qty: 100, price: 10 }, { poNo: 'B', qty: 500, price: 2 }];
  const block = { columns: [{ key: 'poNo' }, { key: 'qty' }], calc: [{ id: 'c1', label: 'Value / dz', formula: '[k:qty]*[k:price]/12' }], grandTotal: true };
  const m = runTable(block, rows, COLS, OPTS);
  close(grand(m).values.c1, 1000 / 12 + 1000 / 12);   // 166.67, not Σqty × Avg price / 12 = 300
  assert.equal(m.columns.find((c) => c.key === 'c1').agg, 'sum');
  // every column summable: still the formula over the totals
  const r = runTable({ ...block, calc: [{ id: 'c1', label: 'Sewn per cut', formula: '[k:sew]/[k:cut]' }] }, ROWS, COLS, OPTS);
  assert.equal(r.columns.find((c) => c.key === 'c1').agg, 'ratio');
});

test('a ratio total leaves out the rows divided by zero on both sides, as the footer says (review I4)', () => {
  const rows = [{ poNo: 'A', qty: 0, cut: 5 }, { poNo: 'B', qty: 100, cut: 50 }];
  const m = runTable({ columns: [{ key: 'poNo' }, { key: 'qty' }, { key: 'cut' }], calc: [{ id: 'c1', label: 'Cut %', formula: 'DIVIDE([k:cut],[k:qty])', fmt: 'pct' }], grandTotal: true }, rows, COLS, OPTS);
  assert.equal(m.div0Rows, 1);
  close(grand(m).values.c1, 0.5);   // 50 / 100, not 55 / 100
  assert.equal(grand(m).values.cut, 55, 'the plain Cut column still counts every row');
  const k = runKpi({ kind: 'kpi', calc: [{ id: 'c1', label: 'Cut %', formula: 'DIVIDE([k:cut],[k:qty])' }], kpi: { measure: 'c1' } }, rows, COLS, OPTS);
  close(k.value, 0.5);
});

test('blank and 0 differ: blank is skipped by count/avg/min/max and shown empty, 0 is a number shown "0"', () => {
  const cut = COLS[7];
  assert.equal(aggregate(ROWS, cut, 'count'), 4);
  assert.equal(aggregate(ROWS, cut, 'min'), 0);
  assert.equal(aggregate(ROWS, cut, 'avg'), 450 / 4);
  assert.equal(aggregate([{ cut: null }, { cut: '' }], cut, 'sum'), null);
  assert.equal(formatValue(null, 'int'), ''); assert.equal(formatValue(0, 'int'), '0'); assert.equal(formatValue(-0.2, 'int'), '0');
  assert.equal(filterRows(ROWS, COLS, [{ key: 'cut', op: 'blank' }]).length, 1);
  assert.equal(filterRows(ROWS, COLS, [{ key: 'cut', op: 'notblank' }]).length, 4);
  assert.equal(filterRows(ROWS, COLS, [{ key: 'country', op: 'blank' }]).length, 1); // '' counts as blank
  assert.equal(filterRows(ROWS, COLS, [{ key: 'cut', op: '=', value: 0 }]).length, 1);
});

test('filters: in = <> < > between blank notblank contains withinDays', () => {
  const f = (filters, opts = OPTS) => filterRows(ROWS, COLS, filters, opts).map((r) => `${r.poNo}/${r.itemNo}`);
  assert.deepEqual(f([{ key: 'country', op: 'in', value: ['usa'] }]), ['P2/10', 'P3/10']);
  assert.deepEqual(f([{ key: 'country', op: 'in', value: ['UK', null] }]), ['P1/10', 'P1/20', 'P3/20']);
  assert.deepEqual(f([{ key: 'country', op: 'in', value: ['(Blanks)'] }]), ['P3/20']);
  assert.equal(f([{ key: 'country', op: 'in', value: [] }]).length, 5); // nothing ticked yet = no filter
  assert.deepEqual(f([{ key: 'poNo', op: '=', value: 'p1' }]), ['P1/10', 'P1/20']);
  assert.deepEqual(f([{ key: 'poNo', op: '<>', value: 'P1' }]), ['P2/10', 'P3/10', 'P3/20']);
  assert.deepEqual(f([{ key: 'qty', op: '>', value: '200' }]), ['P2/10', 'P3/20']);
  assert.deepEqual(f([{ key: 'qty', op: '<', value: 100 }]), ['P3/10']);
  assert.deepEqual(f([{ key: 'qty', op: 'between', value: [100, 300] }]), ['P1/10', 'P1/20', 'P2/10']);
  assert.deepEqual(f([{ key: 'ihod', op: 'between', value: ['2026-12-16', '2026-12-22'] }]), ['P1/20', 'P2/10']);
  assert.deepEqual(f([{ key: 'ihod', op: 'between', value: ['2026-12-22', null] }]), ['P2/10', 'P3/10']);
  assert.deepEqual(f([{ key: 'ihod', op: '<', value: '2026-12-16' }]), ['P1/10']); // blank date never passes < or >
  assert.deepEqual(f([{ key: 'country', op: 'contains', value: 'S' }]), ['P2/10', 'P3/10']);
  assert.deepEqual(f([{ key: 'ihod', op: 'withinDays', value: 3 }]), ['P1/10', 'P1/20']);
  assert.deepEqual(f([{ key: 'ihod', op: 'withinDays', value: 3 }], { today: '2026-12-20' }), ['P2/10', 'P3/10']);
  assert.deepEqual(f([{ key: 'shipWeek', op: 'withinDays', value: [-6, 7] }], { today: '2026-12-20' }), ['P1/10', 'P1/20', 'P2/10', 'P3/10']); // this (14 Dec) + next week (21 Dec)
  assert.deepEqual(f([{ key: 'shipWeek', op: 'withinDays', value: [-6, 7] }], { today: '2026-12-13' }), ['P1/10', 'P1/20']); // Sunday 13 Dec: this week opened 7 Dec, next is 14 Dec
  assert.deepEqual(f([{ key: 'ihod', op: 'withinDays', value: -5 }], { today: '2026-12-20' }), ['P1/10', 'P1/20']); // the last 5 days
  assert.deepEqual(f([{ key: 'soNo', op: '=', value: '1' }, { key: 'qty', op: '>', value: 150 }]), ['P1/20', 'P2/10']); // filters combine with AND
  // a filter on a column that no longer exists is skipped and reported, not a crash
  const warnings = [];
  assert.equal(filterRows(ROWS, COLS, [{ key: 'gone', op: '=', value: 1 }], { ...OPTS, warnings }).length, 5);
  assert.match(warnings[0], /Column missing: gone – pick a replacement/);
  // a calc column can be filtered
  const m = runTable({ columns: [{ key: 'poNo' }], calc: [{ id: 'c1', label: 'Open', formula: '[k:qty]-[k:cut]' }], filters: [{ key: 'c1', op: '>', value: 150 }] }, ROWS, COLS, OPTS);
  assert.deepEqual(m.body.map((b) => b.values.poNo), ['P1', 'P3']);
});

test('sort: several keys, blanks last in either direction', () => {
  const s = sortRows(ROWS, [{ key: 'country', dir: 'desc' }, { key: 'qty', dir: 'asc' }], COLS).map((r) => `${r.country}/${r.qty}`);
  assert.deepEqual(s, ['USA/0', 'USA/300', 'UK/100', 'UK/200', '/400']);
  assert.deepEqual(sortRows(ROWS, [{ key: 'ihod', dir: 'asc' }], COLS).map((r) => r.ihod).at(-1), null);
  assert.deepEqual(sortRows(ROWS, [{ key: 'ihod', dir: 'desc' }], COLS).map((r) => r.ihod), ['2026-12-23', '2026-12-22', '2026-12-16', '2026-12-15', null]);
  const m = runTable({ group: ['country'], sort: [{ key: 'country', dir: 'desc' }], columns: [{ key: 'country' }, { key: 'qty' }] }, ROWS, COLS, OPTS);
  assert.deepEqual(subs(m, 1).map((s) => s.label), ['Total USA', 'Total UK', 'Total (blank)']);
});

test('calculated columns chain in any order; a loop is an error naming the loop', () => {
  const calc = [
    { id: 'c2', label: 'Open %', formula: 'DIVIDE([k:c1],[k:qty])', fmt: 'pct' },
    { id: 'c1', label: 'Open qty', formula: '[k:qty]-[k:cut]' },
    { id: 'c3', label: 'Label', formula: '[k:poNo]&"-"&[k:itemNo]' },
    { id: 'c4', label: 'Week', formula: 'WEEK([k:ihod])' },
  ];
  const { rows, columns } = applyCalc(ROWS, COLS, calc, OPTS);
  assert.equal(rows[0].c1, 50); assert.equal(rows[0].c2, 0.5); assert.equal(rows[0].c3, 'P1-10'); assert.equal(rows[2].c4, '2026-12-21');
  assert.equal(rows[3].c2, DIV0); assert.equal(rows[3].c1, null);
  assert.deepEqual(columns.slice(-4).map((c) => [c.key, c.type]), [['c2', 'N'], ['c1', 'N'], ['c3', 'T'], ['c4', 'D']]);
  assert.equal(ROWS[0].c1, undefined); // the data set rows are not changed
  const loop = [{ id: 'a', label: 'A', formula: '[k:b]+1' }, { id: 'b', label: 'B', formula: '[k:a]*2' }];
  assert.throws(() => applyCalc(ROWS, COLS, loop, OPTS), /Calculated columns refer to each other: A → B → A/);
  assert.throws(() => applyCalc(ROWS, COLS, [{ id: 'a', label: 'A', formula: '[k:a]+1' }], OPTS), /refer to each other: A → A/);
  // in a report the loop becomes a warning; the rest still works
  const m = runTable({ columns: [{ key: 'poNo' }, { key: 'qty' }], calc: [...loop, { id: 'c9', label: 'Twice', formula: '[k:qty]*2' }] }, ROWS, COLS, OPTS);
  assert.ok(m.warnings.some((w) => /refer to each other/.test(w)));
  assert.equal(m.body[0].values.c9, 200);
});

test('did you mean: unknown column names suggest the closest label', () => {
  assert.throws(() => toKeys('DIVIDE([Cutt],[Order qty])', COLS), /^Error: Unknown column \[Cutt\] – did you mean \[Cut\]\?$/);
  assert.throws(() => toKeys('[order qnty]*2', COLS), /did you mean \[Order qty\]\?/);
  assert.equal(toKeys('DIVIDE([Cut], [order qty]) & "[not a column]"', COLS), 'DIVIDE([k:cut], [k:qty]) & "[not a column]"');
  assert.equal(toLabels('DIVIDE([k:cut],[k:qty])+[k:gone]', COLS), 'DIVIDE([Cut],[Order qty])+[k:gone]');
  assert.deepEqual(formulaKeys('DIVIDE([k:cut],[k:qty])+[k:cut]'), ['cut', 'qty']);
  assert.throws(() => applyCalc(ROWS, COLS, [{ id: 'c1', label: 'X', formula: '[Ordr qty]*2' }], OPTS), /Unknown column \[Ordr qty\] – did you mean \[Order qty\]\?/);
  assert.throws(() => applyCalc(ROWS, COLS, [{ id: 'c1', label: 'X', formula: '[k:qyt]*2' }], OPTS), /Unknown column \[qyt\] – did you mean \[Order qty\]\?/);
  const m = runTable({ columns: [{ key: 'qty' }], calc: [{ id: 'c1', label: 'X', formula: '[k:qyt]*2' }] }, ROWS, COLS, OPTS);
  assert.ok(m.warnings.some((w) => /did you mean \[Order qty\]/.test(w)));
});

test('over 20,000 rows: preview of the first 500 rows, totals hidden; up to 20,000 everything is worked out', () => {
  const big = (n) => Array.from({ length: n }, (_, i) => ({ soNo: String(i % 7), country: ['UK', 'USA', 'DE'][i % 3], poNo: `P${i % 101}`, itemNo: '10', ihod: '2026-12-15', shipWeek: '2026-12-14', qty: 1, cut: i % 2, sew: 0, price: 1 }));
  const block = { group: ['country', 'soNo'], grandTotal: true, columns: [{ key: 'country' }, { key: 'qty' }], calc: [{ id: 'c1', label: 'r', formula: 'DIVIDE([k:cut],[k:qty])' }] };
  const t0 = Date.now();
  const p = runTable(block, big(20001), COLS, OPTS);
  assert.equal(p.preview, true); assert.equal(p.truncated, true); assert.equal(p.rowCount, 20001);
  assert.equal(p.body.length, 500); assert.ok(p.body.every((b) => b.kind === 'row'));
  const full = runTable(block, big(20000), COLS, OPTS);
  assert.ok(Date.now() - t0 < 2000, `took ${Date.now() - t0} ms`);
  assert.equal(full.preview, false); assert.equal(grand(full).values.qty, 20000);
  assert.equal(subs(full, 1).reduce((t, s) => t + s.values.qty, 0), 20000);
});

test('chart: more than 12 categories → the top 11 + "Others"; Others is worked out from its rows', () => {
  const rows = Array.from({ length: 15 }, (_, i) => ({ country: `C${String(i).padStart(2, '0')}`, qty: (i + 1) * 10, cut: i, shipWeek: null }));
  const c = runChart({ kind: 'bar', chart: { x: 'country', series: ['qty', 'cut'] } }, rows, COLS, OPTS);
  assert.equal(c.categories.length, 12); assert.equal(c.others, true); assert.equal(c.categories.at(-1), 'Others');
  assert.deepEqual(c.categories.slice(0, 3), ['C14', 'C13', 'C12']);
  assert.equal(c.series[0].values.at(-1), 10 + 20 + 30 + 40);
  assert.equal(c.series[0].values.reduce((t, v) => t + v, 0), rows.reduce((t, r) => t + r.qty, 0));
  assert.equal(c.series[1].label, 'Cut'); assert.equal(c.unit, 'pcs');
  assert.equal(drillRows({ kind: 'bar', chart: { x: 'country', series: ['qty'] } }, rows, COLS, ['__others__'], OPTS).length, 4);
  const few = runChart({ kind: 'bar', chart: { x: 'shipWeek', series: ['qty'] } }, ROWS, COLS, OPTS);
  assert.deepEqual(few.categories, ['2026-12-14', '2026-12-21', '(blank)']); // dates stay in date order
  assert.deepEqual(few.series[0].values, [300, 300, 400]); assert.equal(few.others, false);
  const avg = runChart({ kind: 'line', chart: { x: 'country', series: ['price'] }, agg: { price: 'avg' } }, ROWS, COLS, OPTS);
  assert.equal(avg.series[0].values[avg.categories.indexOf('UK')], 15);
});

test('KPI: one figure with its row count, label and format', () => {
  assert.deepEqual(runKpi({ kind: 'kpi', kpi: { measure: 'qty', agg: 'sum' }, filters: [{ key: 'soNo', op: '=', value: '1' }] }, ROWS, COLS, OPTS), { label: 'Order qty', value: 600, fmt: 'int', count: 3, warnings: [] });
  assert.equal(runKpi({ kpi: { measure: 'poNo', agg: 'countDistinct' } }, ROWS, COLS, OPTS).value, 3);
  const r = runKpi({ kpi: { measure: 'c1' }, calc: [{ id: 'c1', label: 'Cut %', formula: 'DIVIDE([k:cut],[k:qty])', fmt: 'pct' }] }, ROWS, COLS, OPTS);
  assert.equal(r.value, 0.45); assert.equal(r.fmt, 'pct'); assert.equal(formatValue(r.value, r.fmt), '45%');
  const z = runKpi({ kpi: { measure: 'c1' }, calc: [{ id: 'c1', label: 'Cut %', formula: 'DIVIDE([k:cut],[k:qty])' }], filters: [{ key: 'qty', op: '=', value: 0 }] }, ROWS, COLS, OPTS);
  assert.equal(formatValue(z.value, 'pct'), '–');
  assert.match(runKpi({ kpi: { measure: 'gone' } }, ROWS, COLS, OPTS).label, /Column missing: gone/);
});

test('flow: stage values with % of the first stage', () => {
  const f = runFlow({ kind: 'flow', flow: { stages: ['qty', 'cut', 'sew'] } }, ROWS, COLS, OPTS);
  assert.deepEqual(f.map((s) => [s.key, s.label, s.value]), [['qty', 'Order qty', 1000], ['cut', 'Cut', 450], ['sew', 'Sewn', 310]]);
  assert.deepEqual(f.map((s) => s.pctOfFirst), [1, 0.45, 0.31]);
  const z = runFlow({ flow: { stages: ['qty', 'cut'] }, filters: [{ key: 'qty', op: '=', value: 0 }] }, ROWS, COLS, OPTS);
  assert.equal(z[0].value, 0); assert.equal(z[1].pctOfFirst, DIV0);
});

test('drill: the rows behind a group total are exactly the rows that made it', () => {
  const block = { group: ['shipWeek', 'country'], columns: [{ key: 'qty' }], grandTotal: true };
  const m = runTable(block, ROWS, COLS, OPTS);
  for (const s of m.body.filter((b) => b.kind !== 'row')) {
    const rs = drillRows(block, ROWS, COLS, s.groupPath ?? [], OPTS);
    assert.equal(rs.length, s.count); assert.equal(rs.reduce((t, r) => t + r.qty, 0), s.values.qty);
  }
  assert.equal(drillRows({ kind: 'kpi', kpi: { measure: 'qty' }, filters: [{ key: 'soNo', op: '=', value: '2' }] }, ROWS, COLS, [], OPTS).length, 2);
});

test('missing columns in a block are reported, never a crash', () => {
  const m = runTable({ columns: [{ key: 'qty' }, { key: 'gone', label: 'Old col' }], group: ['nope'], sort: [{ key: 'zzz' }], agg: { qty: 'sum' }, grandTotal: true }, ROWS, COLS, OPTS);
  assert.deepEqual(m.columns.map((c) => c.key), ['qty']);
  assert.ok(m.warnings.includes('Column missing: Old col – pick a replacement'));
  assert.ok(m.warnings.includes('Column missing: nope – pick a replacement'));
  assert.equal(grand(m).values.qty, 1000);
  const c = runChart({ chart: { x: 'gone', series: ['qty'] } }, ROWS, COLS, OPTS);
  assert.deepEqual(c.categories, []); assert.ok(c.warnings.length);
  // an aggregate a column does not allow falls back to its first allowed one
  const p = runTable({ columns: [{ key: 'price' }], agg: { price: 'sum' }, grandTotal: true }, ROWS, COLS, OPTS);
  assert.equal(grand(p).values.price, 30); assert.ok(p.warnings.some((w) => /Price/.test(w)));
});

test('model columns carry label overrides, formats and units; no grouping gives plain rows at level 0', () => {
  const m = runTable({ columns: [{ key: 'qty', label: 'Qty', fmt: 'dec1', width: 90 }, { key: 'ihod' }, { key: 'poNo' }, { key: 'price' }] }, ROWS, COLS, OPTS);
  assert.deepEqual(m.columns.map((c) => [c.key, c.label, c.type, c.fmt]), [['qty', 'Qty', 'N', 'dec1'], ['ihod', 'App IHOD', 'D', 'date'], ['poNo', 'PO', 'T', 'text'], ['price', 'Price', 'N', 'int']]);
  assert.equal(m.columns[0].unit, 'pcs'); assert.equal(m.columns[0].width, 90);
  assert.ok(m.body.every((b) => b.kind === 'row' && b.level === 0)); assert.equal(m.body.length, 5); assert.equal(m.rowCount, 5);
  assert.equal(runTable({ columns: [{ key: 'v' }] }, [{ v: 1.5 }], [{ key: 'v', label: 'V', type: 'N' }]).columns[0].fmt, 'dec2');
});

test('formats: int dec1 dec2 pct date text; DIV0 "–", blank empty, mixed units', () => {
  assert.equal(formatValue(1284.4, 'int'), '1,284'); assert.equal(formatValue(1284.45, 'dec1'), '1,284.5'); assert.equal(formatValue(3, 'dec2'), '3.00');
  assert.equal(formatValue(0.955, 'pct'), '95.5%'); assert.equal(formatValue(1, 'pct'), '100%'); assert.equal(formatValue('2026-12-05', 'date'), '05 Dec 2026');
  assert.equal(formatValue('abc', 'text'), 'abc'); assert.equal(formatValue(12, 'text'), '12'); assert.equal(formatValue('abc', 'int'), 'abc');
  assert.equal(formatValue(DIV0, 'int'), '–'); assert.equal(formatValue(null, 'pct'), ''); assert.equal(formatValue(undefined), ''); assert.equal(formatValue({ mixed: true }, 'int'), 'mixed units');
  assert.equal(formatValue(-1234.5, 'int'), '-1,235'); assert.equal(formatValue('2026-02-30x', 'date'), '2026-02-30x');
});

test('the same "today" gives the same answer in any time zone: nothing reads the clock when opts.today is given', () => {
  const block = { filters: [{ key: 'ihod', op: 'withinDays', value: 3 }], calc: [{ id: 'd', label: 'Days', formula: 'DAYS([k:ihod],TODAY())' }], columns: [{ key: 'd' }] };
  const m = runTable(block, ROWS, COLS, { today: '2026-12-13' });
  assert.deepEqual(m.body.map((b) => b.values.d), [2, 3]);
});
