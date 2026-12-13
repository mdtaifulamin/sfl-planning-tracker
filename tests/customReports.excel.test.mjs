// Tests of src/lib/customReports/excel.js painted by src/browser/styledExcel.js and read back with ExcelJS: the table sheets equal the
// screen model cell by cell ('–' grey for DIV0, labels on subtotal rows, the screen's number formats), groups fold with outline levels,
// subtotals are bold, the header row is frozen, every sheet has the stamp and the footer; the Summary sheet has KPIs, chart data and flows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { buildWorkbook } from '../src/browser/styledExcel.js';
import { reportLayouts, tableLayout, filtersInWords, filterInWords, stampText, footerText, outlineOf, cellValue } from '../src/lib/customReports/excel.js';

const DIV0 = Object.freeze({ toString: () => '–' });   // the engine's sentinel (src/lib/formula.js)
const NOW = new Date(2026, 11, 13, 14, 20);           // local time, so the test is the same in every time zone
const AS_OF = new Date(2026, 11, 13, 9, 5);
const info = { userName: 'Rahim', now: NOW, asOf: AS_OF };

const columns = [
  { key: 'shipWeek', label: 'Ship week', type: 'D', fmt: 'date' },
  { key: 'country', label: 'Country', type: 'T', fmt: 'text' },
  { key: 'poNo', label: 'PO', type: 'T', fmt: 'text', agg: 'countDistinct' },
  { key: 'qty', label: 'Order qty', type: 'N', fmt: 'int', agg: 'sum' },
  { key: 'cutPct', label: 'Cut %', type: 'N', fmt: 'pct', agg: 'ratio' },
];
const row = (shipWeek, country, poNo, qty, cutPct) => ({ kind: 'row', level: 2, groupPath: [shipWeek, country], values: { shipWeek, country, poNo, qty, cutPct }, count: 1 });
const sub = (path, label, values, count) => ({ kind: 'sub', level: path.length, groupPath: path, label, values, count });
const tableModel = {
  columns,
  body: [
    row('2026-12-07', 'UK', 'P1', 1000, 0.5),
    row('2026-12-07', 'UK', 'P2', 500, DIV0),
    sub(['2026-12-07', 'UK'], 'Total UK', { shipWeek: null, country: null, poNo: 2, qty: 1500, cutPct: 0.5 }, 2),
    row('2026-12-07', 'PK', 'P3', 250, null),
    sub(['2026-12-07', 'PK'], 'Total PK', { poNo: 1, qty: 250, cutPct: null }, 1),
    sub(['2026-12-07'], 'Total 7-Dec-26', { poNo: 3, qty: 1750, cutPct: 0.5 }, 3),
    { kind: 'grand', level: 0, label: 'Grand total', values: { poNo: 3, qty: 1750, cutPct: 0.5 }, count: 3 },
  ],
  rowCount: 3, div0Rows: 1, truncated: false, preview: false, warnings: [],
};
const flatModel = {
  columns: [{ key: 'material', label: 'Material', type: 'T', fmt: 'text' }, { key: 'required', label: 'Required', type: 'N', fmt: 'dec2' }],
  body: [{ kind: 'row', level: 0, values: { material: 'M1', required: 12.5 } }, { kind: 'grand', level: 0, label: 'Total', values: { material: null, required: { mixed: true } } }],
  rowCount: 1, div0Rows: 0, truncated: false, preview: false, warnings: ['Sum across kg / pcs: mixed units'],
};
const report = {
  title: 'Open qty by country', tab: 'shipments',
  recipe: { v: 1, blocks: [
    { id: 'b1', kind: 'table', size: 'L', dataset: 'orderLines', filters: [{ key: 'country', op: 'in', value: ['UK', 'PK'] }, { key: 'shipWeek', op: 'between', value: ['2026-12-07', '2026-12-28'] }], group: ['shipWeek', 'country'], grandTotal: true },
    { id: 'k1', kind: 'kpi', size: 'S', title: 'Open qty' },
    { id: 'c1', kind: 'bar', size: 'M', chart: { x: 'country', series: ['qty', 'cut'] }, filters: [] },
    { id: 'n1', kind: 'note', text: 'hello' },
    { id: 'b2', kind: 'table', title: 'Fabric', filters: [] },
    { id: 'f1', kind: 'flow', flow: { stages: ['qty', 'cut'] } },
  ] },
};
const results = {
  b1: { model: tableModel, columns },
  k1: { model: { label: 'Order qty', value: 1750, fmt: 'int', count: 3 } },
  c1: { model: { categories: ['UK', 'PK'], series: [{ key: 'qty', label: 'Order qty', values: [1500, 250] }, { key: 'cut', label: 'Cut', values: [750, DIV0] }], others: false }, columns },
  b2: flatModel,                                                                   // a bare model works too
  f1: { model: [{ key: 'qty', label: 'Order qty', value: 1750, pctOfFirst: 1 }, { key: 'cut', label: 'Cut', value: 750, pctOfFirst: 750 / 1750 }] },
};

async function readBack(layouts) {
  const buf = await buildWorkbook(ExcelJS, layouts).xlsx.writeBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  return wb;
}
const text = (ws, r) => { const v = ws.getCell(r, 1).value; return v === null ? '' : String(v); };
const lastRow = (ws) => ws.rowCount;

test('words: filters, stamp and footer', () => {
  assert.equal(filtersInWords(report.recipe.blocks[0].filters, columns), 'Country is UK or PK; Ship week from 7-Dec-26 to 28-Dec-26');
  assert.equal(filtersInWords([], columns), 'none');
  assert.equal(filterInWords({ key: 'qty', op: '<', value: 5 }, columns), 'Order qty less than 5');
  assert.equal(filterInWords({ key: 'shipWeek', op: '>', value: '2026-12-07' }, columns), 'Ship week after 7-Dec-26');
  assert.equal(filterInWords({ key: 'poNo', op: 'blank' }, columns), 'PO is blank');
  assert.equal(filterInWords({ key: 'poNo', op: 'contains', value: '45' }, columns), 'PO contains "45"');
  assert.equal(filterInWords({ key: 'shipWeek', op: 'withinDays', value: 14 }, columns), 'Ship week within 14 days of today');
  assert.equal(filterInWords({ key: 'country', op: 'in', value: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] }, columns), 'Country is A or B or C or D or E or 2 more');
  assert.equal(filterInWords({ key: 'gone', op: '=', value: 'x' }, columns), 'gone is x');
  assert.equal(stampText(AS_OF, 1284, 2), 'Data as of 13-Dec 09:05 · 1,284 rows · 2 filters');
  assert.equal(footerText('Rahim', NOW), 'Downloaded by Rahim, 13-Dec-2026 14:20 · Square Fashions planning tracker');
  assert.deepEqual(cellValue(DIV0), { value: '–', tone: 'grey' });
  assert.deepEqual(cellValue(null), { value: '' });
  assert.deepEqual(cellValue(0), { value: 0 });
});

test('outline levels: detail under both groups, inner subtotal at 1, outer subtotal and grand total at 0', () => {
  assert.equal(outlineOf({ kind: 'row' }, 2), 2);
  assert.equal(outlineOf({ kind: 'sub', groupPath: ['w', 'UK'] }, 2), 1);
  assert.equal(outlineOf({ kind: 'sub', groupPath: ['w'] }, 2), 0);
  assert.equal(outlineOf({ kind: 'grand' }, 2), 0);
  assert.equal(outlineOf({ kind: 'row' }, 0), 0);
  assert.equal(outlineOf({ kind: 'sub', groupPath: ['w'] }, 1), 0);
  assert.equal(outlineOf({ kind: 'row' }, 1), 1);
});

test('sheets: one per table block (block order), then Summary; names unique and Excel-safe', () => {
  const layouts = reportLayouts(report, results, info);
  assert.deepEqual(layouts.map((l) => l.name), ['Table 1', 'Fabric', 'Summary']);
  const one = reportLayouts({ ...report, recipe: { blocks: [report.recipe.blocks[0]] } }, results, info);
  assert.deepEqual(one.map((l) => l.name), ['Open qty by country'], 'a single table is named after the report; no Summary without KPIs / charts');
  const clash = reportLayouts({ title: 'x', tab: 'orders', recipe: { blocks: [{ id: 'b1', kind: 'table', title: 'Summary' }, { id: 'k1', kind: 'kpi' }, { id: 'b2', kind: 'table', title: 'A/B: very long name of a table that goes on' }] } },
    { b1: flatModel, k1: { label: 'x', value: 1 }, b2: flatModel }, info);
  assert.deepEqual(clash.map((l) => l.name), ['Summary (2)', 'A B  very long name of a table', 'Summary']);
  assert.ok(clash.every((l) => l.name.length <= 31));
});

test('table sheet read back equals the screen model cell by cell, with "–" in grey, formats, bold subtotals, outline and frozen header', async () => {
  const L = reportLayouts(report, results, info);
  const wb = await readBack(L);
  const ws = wb.getWorksheet('Table 1');
  assert.equal(text(ws, 1), 'Open qty by country');
  assert.equal(text(ws, 2), 'Tab: Shipments file');
  assert.equal(text(ws, 3), 'Filters: Country is UK or PK; Ship week from 7-Dec-26 to 28-Dec-26');
  assert.equal(text(ws, 4), 'Data as of 13-Dec 09:05 · 3 rows · 2 filters');
  const H = 6;   // title, tab, filters, stamp, gap, header
  assert.deepEqual(columns.map((c, i) => ws.getCell(H, i + 1).value), columns.map((c) => c.label));
  assert.equal(ws.views[0].ySplit, H, 'header row frozen');
  tableModel.body.forEach((entry, k) => {
    const r = H + 1 + k;
    columns.forEach((c, i) => {
      let want = entry.values[c.key];
      if (i === 0 && entry.kind !== 'row' && (want === null || want === undefined)) want = entry.label;
      const raw = ws.getCell(r, i + 1).value;
      const got = raw && typeof raw === 'object' && 'formula' in raw ? raw.result : raw;   // a SUBTOTAL cell shows the app's figure
      if (want === DIV0) {
        assert.equal(got, '–', `row ${r} col ${i + 1}`);
        assert.equal(ws.getCell(r, i + 1).font.color.argb, 'FF7B8794', 'DIV0 is grey');
      } else if (want === null || want === undefined) assert.equal(got, null, `row ${r} col ${i + 1}`);
      else if (c.type === 'D' && /^\d{4}-\d{2}-\d{2}$/.test(want)) assert.equal(got.toISOString().slice(0, 10), want);
      else assert.equal(got, want, `row ${r} col ${i + 1}`);
    });
    const wantOutline = entry.kind === 'row' ? 2 : entry.kind === 'sub' && entry.groupPath.length === 2 ? 1 : 0;
    assert.equal(ws.getRow(r).outlineLevel ?? 0, wantOutline, `outline of row ${r}`);
    if (entry.kind !== 'row') assert.equal(ws.getCell(r, 4).font.bold, true, 'subtotals and grand total are bold');
  });
  assert.equal(ws.getCell(H + 1, 4).numFmt, '#,##0');
  assert.equal(ws.getCell(H + 1, 5).numFmt, '0%', '50% on screen: no forced .0');
  assert.equal(ws.getCell(H + 1, 1).numFmt, 'dd mmm yyyy', '07 Dec 2026 as on screen');
  assert.equal(ws.getCell(H + 3, 3).numFmt, '#,##0', 'a count in a text column is a whole number');
  // column sums of the detail rows equal the grand total (as on screen)
  const detail = tableModel.body.map((e, k) => (e.kind === 'row' ? ws.getCell(H + 1 + k, 4).value : 0));
  assert.equal(detail.reduce((t, v) => t + v, 0), ws.getCell(H + tableModel.body.length, 4).value.result);
  const n = lastRow(ws);
  assert.equal(text(ws, n), 'Downloaded by Rahim, 13-Dec-2026 14:20 · Square Fashions planning tracker');
  assert.equal(text(ws, n - 1), '1 row divided by zero (shown as –, left out of totals)');
  assert.equal(ws.autoFilter, undefined, 'no filter arrows on a grouped sheet (sorting would break the subtotals)');
});

test('ungrouped table: mixed units in grey, warnings and footer, filter row on the header', async () => {
  const wb = await readBack(reportLayouts(report, results, info));
  const ws = wb.getWorksheet('Fabric');
  assert.equal(text(ws, 1), 'Open qty by country – Fabric');
  assert.equal(text(ws, 3), 'Filters: none');
  assert.equal(ws.getCell(7, 2).value, 12.5);
  assert.equal(ws.getCell(7, 2).numFmt, '#,##0.00');
  assert.equal(ws.getCell(8, 1).value, 'Total');
  assert.equal(ws.getCell(8, 2).value, 'mixed units');
  assert.equal(ws.getCell(8, 2).font.color.argb, 'FF7B8794');
  const n = lastRow(ws);
  assert.equal(text(ws, n - 1), 'Sum across kg / pcs: mixed units');
  assert.match(text(ws, n), /^Downloaded by Rahim, /);
  assert.ok(ws.autoFilter, 'filter arrows on the header row');
});

test('Summary sheet: KPI value, chart data table (DIV0 as –), flow stages with % of first, stamp and footer', async () => {
  const wb = await readBack(reportLayouts(report, results, info));
  const ws = wb.getWorksheet('Summary');
  assert.equal(text(ws, 1), 'Open qty by country – Summary');
  assert.equal(text(ws, 3), 'Data as of 13-Dec 09:05');
  const rows = [];
  ws.eachRow({ includeEmpty: true }, (r) => rows.push([1, 2, 3].map((c) => r.getCell(c).value)));
  const find = (v) => rows.findIndex((r) => r[0] === v);
  const k = find('KPI');
  assert.deepEqual(rows[k + 1], ['Open qty', 1750, 3]);
  const h = find('Country');
  assert.deepEqual(rows[h], ['Country', 'Order qty', 'Cut']);
  assert.deepEqual(rows[h + 1], ['UK', 1500, 750]);
  assert.deepEqual(rows[h + 2], ['PK', 250, '–']);
  assert.equal(ws.getCell(h + 3, 3).font.color.argb, 'FF7B8794');
  assert.equal(rows[h - 1][0], 'Bar chart 1');
  const f = find('Stage');
  assert.deepEqual(rows[f + 1], ['Order qty', 1750, 1]);
  assert.equal(rows[f + 2][0], 'Cut');
  assert.ok(Math.abs(rows[f + 2][2] - 750 / 1750) < 1e-12);
  assert.equal(ws.getCell(f + 3, 3).numFmt, '0.0%');
  assert.equal(ws.getCell(f + 3, 2).numFmt, '#,##0');
  assert.match(text(ws, lastRow(ws)), /^Downloaded by Rahim, 13-Dec-2026 14:20 · Square Fashions planning tracker$/);
});

test('a block that failed to build says so instead of breaking the download; preview tables say totals are hidden', async () => {
  const L = tableLayout(report, report.recipe.blocks[0], { error: new Error('Column missing: Cut') }, info, 'T');
  assert.ok(L.rows.some((r) => r.kind === 'info' && r.values[0] === 'Could not build this table: Column missing: Cut'));
  const P = tableLayout(report, { id: 'x', kind: 'table', filters: [] }, { ...flatModel, preview: true, body: flatModel.body.slice(0, 1) }, info, 'P');
  assert.ok(P.rows.some((r) => r.values[0] === 'Preview: first 1 row – totals hidden'));
  const wb = await readBack([L, P]);
  assert.ok(wb.getWorksheet('T') && wb.getWorksheet('P'));
  const empty = reportLayouts({ title: 'Notes', tab: 'today', recipe: { blocks: [{ id: 'n', kind: 'note', text: 'x' }] } }, {}, info);
  assert.equal(empty.length, 1);
  assert.ok(empty[0].rows.some((r) => /no tables, KPIs or charts/.test(r.values[0])));
});

test('subtotals and the grand total are SUBTOTAL formulas over their rows (cached = the screen), so a column sum does not double (review I2)', async () => {
  const wb = await readBack(reportLayouts(report, results, info));
  const ws = wb.getWorksheet('Table 1');
  const H = 6, at = (k) => H + 1 + k;   // body entry k → sheet row
  const cell = (k, c) => ws.getCell(at(k), c).value;
  assert.deepEqual(cell(2, 4), { formula: `SUBTOTAL(9,D${at(0)}:D${at(1)})`, result: 1500 }, 'Total UK');
  assert.deepEqual(cell(4, 4), { formula: `SUBTOTAL(9,D${at(3)}:D${at(3)})`, result: 250 }, 'Total PK');
  assert.deepEqual(cell(5, 4), { formula: `SUBTOTAL(9,D${at(0)}:D${at(4)})`, result: 1750 }, 'week total: SUBTOTAL skips the inner subtotals');
  assert.deepEqual(cell(6, 4), { formula: `SUBTOTAL(9,D${at(0)}:D${at(5)})`, result: 1750 }, 'grand total over all detail rows');
  // Σ of the detail rows = the grand total
  const detail = tableModel.body.map((e, k) => (e.kind === 'row' ? cell(k, 4) : 0)).reduce((t, v) => t + v, 0);
  assert.equal(detail, cell(6, 4).result);
  // count distinct and ratio totals cannot be a SUBTOTAL: plain values
  assert.equal(cell(2, 3), 2);
  assert.equal(cell(2, 5), 0.5);
  // avg / count / min / max use the matching SUBTOTAL function
  const m = { columns: [{ key: 'g', label: 'G', type: 'T', fmt: 'text' }, { key: 'a', label: 'A', type: 'N', fmt: 'dec2', agg: 'avg' }, { key: 'n', label: 'N', type: 'N', fmt: 'int', agg: 'count' },
    { key: 'lo', label: 'Lo', type: 'N', fmt: 'int', agg: 'min' }, { key: 'hi', label: 'Hi', type: 'N', fmt: 'int', agg: 'max' }, { key: 'o', label: 'Once', type: 'N', fmt: 'int', agg: 'sum', once: true }],
    body: [{ kind: 'row', level: 1, groupPath: ['x'], values: { g: 'x', a: 1, n: 1, lo: 1, hi: 1, o: 5 } }, { kind: 'row', level: 1, groupPath: ['x'], values: { g: 'x', a: 3, n: 3, lo: 3, hi: 3, o: 5 } },
      { kind: 'sub', level: 1, groupPath: ['x'], label: 'Total x', values: { g: null, a: 2, n: 2, lo: 1, hi: 3, o: 5 } }],
    rowCount: 2, div0Rows: 0, warnings: [], notes: [] };
  const L = tableLayout({ title: 'T', tab: 'orders' }, { id: 'b', kind: 'table', group: ['g'], filters: [] }, m, info, 'T');
  const w2 = (await readBack([L])).getWorksheet('T');
  const s = (c) => w2.getCell(H + 3, c).value;
  assert.deepEqual([s(2).formula, s(3).formula, s(4).formula, s(5).formula], [`SUBTOTAL(1,B${H + 1}:B${H + 2})`, `SUBTOTAL(2,C${H + 1}:C${H + 2})`, `SUBTOTAL(5,D${H + 1}:D${H + 2})`, `SUBTOTAL(4,E${H + 1}:E${H + 2})`]);
  assert.deepEqual([s(2).result, s(3).result, s(4).result, s(5).result], [2, 2, 1, 3]);
  assert.equal(s(6), 5, 'a count-once measure stays the app figure (a SUBTOTAL would count it twice)');
});

test('Excel formats match the screen: per cent without a forced .0, dates "05 Dec 2026" (review M2)', async () => {
  const m = { columns: [{ key: 'd', label: 'Day', type: 'D', fmt: 'date' }, { key: 'p', label: 'Cut %', type: 'N', fmt: 'pct' }],
    body: [{ kind: 'row', level: 0, values: { d: '2026-12-05', p: 0.5 } }, { kind: 'row', level: 0, values: { d: '2026-12-06', p: 0.555 } }, { kind: 'row', level: 0, values: { d: null, p: 0.9999 } }],
    rowCount: 3, div0Rows: 0, warnings: [], notes: [] };
  const ws = (await readBack([tableLayout({ title: 'T', tab: 'orders' }, { id: 'b', kind: 'table', filters: [] }, m, info, 'T')])).getWorksheet('T');
  assert.equal(ws.getCell(7, 1).numFmt, 'dd mmm yyyy');
  assert.equal(ws.getCell(7, 2).numFmt, '0%');      // screen: 50%
  assert.equal(ws.getCell(8, 2).numFmt, '0.0%');    // screen: 55.5%
  assert.equal(ws.getCell(9, 2).numFmt, '0%');      // screen: 100%
});

test('a count-once total split by the groups carries the "groups overlap" note in Excel too (review I1)', async () => {
  const m = { ...tableModel, notes: ['Order qty: counted once per style/colour, so groups overlap (the group totals add up to more than the grand total)'] };
  const ws = (await readBack([tableLayout(report, report.recipe.blocks[0], { model: m, columns }, info, 'T')])).getWorksheet('T');
  const lines = []; ws.eachRow((r) => lines.push(String(r.getCell(1).value ?? '')));
  assert.ok(lines.includes('ⓘ Order qty: counted once per style/colour, so groups overlap (the group totals add up to more than the grand total)'), lines.slice(-4));
});
