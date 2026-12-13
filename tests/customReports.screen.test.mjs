// The small rules behind the report screens (src/lib/customReports/screen.js): strip order, who may change / delete, Move ←/→, near-duplicate
// names, "(copy)" names, "Search first", ▾ filter → report filters, formula examples (they parse and run), and the "Data as of" stamp numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportsOnTab, canEditReport, canDeleteReport, similarTitles, copyTitle, moveChanges, reportsUsingSet, menuToFilters, formulaExamples, stampNumbers } from '../src/lib/customReports/screen.js';
import { DATASETS } from '../src/lib/customReports/datasets.js';
import { toKeys } from '../src/lib/customReports/formulaText.js';
import { applyCalc, filterRows } from '../src/lib/customReports/engine.js';

const rep = (id, title, more = {}) => ({ id, title, tab: 'shipments', sort: 0, owner: 'u1', recipe: { v: 1, blocks: [] }, ...more });

test('strip: reports of the tab in sort order (store order breaks ties)', () => {
  const list = [rep('a', 'A', { sort: 2 }), rep('b', 'B', { tab: 'today' }), rep('c', 'C', { sort: 1 }), rep('d', 'D', { sort: 1 })];
  assert.deepEqual(reportsOnTab(list, 'shipments').map((r) => r.id), ['c', 'd', 'a']);
  assert.deepEqual(reportsOnTab(null, 'x'), []);
});

test('who may change or delete', () => {
  const r = rep('a', 'A');
  assert.ok(canEditReport(r, { user_id: 'u1' }, true));
  assert.ok(!canEditReport(r, { user_id: 'u1' }, false), 'owner without "Can build reports"');
  assert.ok(!canEditReport(r, { user_id: 'u2' }, true), 'shared with, not owner');
  assert.ok(canEditReport(r, { user_id: 'u2', is_admin: true }, true));
  assert.ok(canDeleteReport(r, { user_id: 'u1' }) && canDeleteReport(r, { user_id: 'x', is_admin: true }) && !canDeleteReport(r, { user_id: 'u2' }));
  assert.ok(!canEditReport(r, null, true));
});

test('Move ←/→: swap with an editable neighbour, step past one that is not', () => {
  const list = [rep('a', 'A', { sort: 0 }), rep('b', 'B', { sort: 5 }), rep('c', 'C', { sort: 5, owner: 'u2' })];
  assert.deepEqual(moveChanges(list, 'b', -1), [{ id: 'b', sort: 0 }, { id: 'a', sort: 5 }]);
  assert.deepEqual(moveChanges(list, 'b', 1, (r) => r.owner === 'u1'), [{ id: 'b', sort: 6 }]);
  assert.deepEqual(moveChanges(list, 'a', -1), [], 'first cannot go left');
  assert.deepEqual(moveChanges(list, 'c', 1), [], 'last cannot go right');
  assert.deepEqual(moveChanges([rep('x', 'X'), rep('y', 'Y')], 'y', -1), [{ id: 'y', sort: -1 }], 'equal numbers: step before');
});

test('near-duplicate names: same words, 1–2 letters apart, or one inside the other', () => {
  const list = [rep('a', 'Open qty by week'), rep('b', 'Weekly KPI'), rep('c', 'Fabric short by ship week')];
  assert.deepEqual(similarTitles('open  QTY by-week', list).map((r) => r.id), ['a']);
  assert.deepEqual(similarTitles('Open qty by weak', list).map((r) => r.id), ['a']);
  assert.deepEqual(similarTitles('Fabric short', list).map((r) => r.id), ['c']);
  assert.deepEqual(similarTitles('Cut vs order', list), []);
  assert.deepEqual(similarTitles('Weekly KPI', list, { exceptId: 'b' }), [], 'itself is not a duplicate');
  assert.deepEqual(similarTitles('KP', list), [], 'too short to judge');
});

test('copy names: "(copy)", "(copy 2)", at most 40 letters', () => {
  assert.equal(copyTitle('Weekly KPI', []), 'Weekly KPI (copy)');
  assert.equal(copyTitle('Weekly KPI', ['Weekly KPI (copy)']), 'Weekly KPI (copy 2)');
  const long = copyTitle('x'.repeat(40), []);
  assert.equal(long.length, 40); assert.ok(long.endsWith(' (copy)'));
});

test('Search first: reports with a block on the same data set', () => {
  const a = rep('a', 'A', { recipe: { v: 1, blocks: [{ dataset: 'orderLines' }] } });
  const b = rep('b', 'B', { recipe: { v: 1, blocks: [{ dataset: 'shipped' }, { kind: 'note' }] } });
  assert.deepEqual(reportsUsingSet([a, b], 'orderLines').map((r) => r.id), ['a']);
  assert.deepEqual(reportsUsingSet([a, b], 'orderLines', 'a'), []);
});

test('a ▾ column filter becomes report filters the engine understands', () => {
  const cols = [{ key: 'country', label: 'Country', type: 'T' }, { key: 'qty', label: 'Qty', type: 'N' }, { key: 'ihod', label: 'IHOD', type: 'D' }];
  const rows = [{ country: 'UK', qty: 5, ihod: '2026-12-05' }, { country: null, qty: 50, ihod: '2026-12-06' }, { country: 'DE', qty: 500, ihod: null }];
  const back = new Map([['05 Dec 2026', '2026-12-05']]);
  assert.deepEqual(menuToFilters('country', null), []);
  const f1 = menuToFilters('country', { values: new Set(['UK', '(Blanks)']), min: null, max: null });
  assert.deepEqual(f1, [{ key: 'country', op: 'in', value: ['UK', '(blank)'] }]);
  assert.deepEqual(filterRows(rows, cols, f1).map((r) => r.qty), [5, 50]);
  const f2 = menuToFilters('qty', { values: null, min: 10, max: null });
  assert.deepEqual(filterRows(rows, cols, f2).map((r) => r.qty), [50, 500]);
  const f3 = menuToFilters('ihod', { values: new Set(['05 Dec 2026']), min: null, max: null }, (t) => back.get(t) ?? t);
  assert.deepEqual(filterRows(rows, cols, f3).map((r) => r.qty), [5]);
});

test('formula examples use the set\'s own labels, parse and run on every data set', () => {
  for (const set of Object.values(DATASETS)) {
    const ex = formulaExamples(set.columns);
    assert.ok(ex.length >= 2 && ex.length <= 6, set.key);
    const calc = ex.map((x, i) => ({ id: `c${i}`, label: x.label, formula: toKeys(x.formula, set.columns), fmt: x.fmt }));
    const row = Object.fromEntries(set.columns.map((c) => [c.key, c.type === 'N' ? 0 : c.type === 'D' ? '2026-12-13' : 'A']));
    const out = applyCalc([row], set.columns, calc, { today: '2026-12-13', weekStart: 1 });
    assert.equal(out.rows.length, 1, set.key);
  }
  const ol = formulaExamples(DATASETS.orderLines.columns);
  assert.equal(ol.length, 6);
  assert.match(ol[0].formula, /^DIVIDE\(\[/);
});

test('stamp numbers: oldest data time, rows and filters of the main (first table) block', () => {
  const blocks = [{ id: 'k', kind: 'kpi', filters: [] }, { id: 't', kind: 'table', filters: [{}, {}] }, { id: 'n', kind: 'note' }];
  const results = { k: { asOf: '2026-12-13T08:00:00Z', model: { count: 7 } }, t: { asOf: '2026-12-13T07:00:00Z', model: { rowCount: 1284 } }, n: { model: null } };
  assert.deepEqual(stampNumbers(blocks, results, { t: [{}] }), { asOf: '2026-12-13T07:00:00Z', rows: 1284, filters: 3 });
  assert.deepEqual(stampNumbers([blocks[0]], results), { asOf: '2026-12-13T08:00:00Z', rows: 7, filters: 0 });
  assert.deepEqual(stampNumbers([], {}), { asOf: null, rows: null, filters: 0 });
});

test('styles: the reports red Delete button is scoped to the report screens, other Delete buttons keep their colour (review M5)', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  const bare = css.split('\n').filter((l) => /^button\.danger\s*\{/.test(l.trim()) && /#d92d20/.test(l));
  assert.deepEqual(bare, [], 'no app-wide button.danger rule from the reports');
  assert.match(css, /dialog\.rep-dialog button\.danger\s*\{[^}]*#d92d20/);
});
