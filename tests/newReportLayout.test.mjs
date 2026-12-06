import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newReportLayout } from '../src/lib/newReportLayout.js';

const line = (poNo, itemNo, qty, o = {}) => ({ soNo: '30003398', poNo, itemNo, seq: 1, orderQty: qty, proposedIhod: '2026-12-08', styleName: 'PL_GOC Goal Bodymap', destination: 'China Sea 20', ...o });
const fab = (description, color, need, balance) => ({ description, color, unit: 'KG', need, covered: need - balance, balance });

test('report layout like the window: title, per ship week a heading with totals, the column heads, one block per PO with a row per fabric', () => {
  const rows = [
    { type: 'moved', fromWeek: '2026-11-30', at: '2026-12-06T09:49:00Z', week: '2026-12-07', line: line('4901938851', '00020', 265), fabrics: [fab('SD JACQ JERSEY 180 MER (296 AFTERGLOW)', '296', 216.97, 73.61), fab('SD PIQUE 180 MER (296 AFTERGLOW)', '296', 8.26, 0)] },
    { type: 'new', at: '2026-12-06T09:49:00Z', week: '2026-12-14', line: line('4901976300', '00010', 336, { styleName: 'Parris 81_99', destination: 'AG Sea 10' }), fabrics: null },
  ];
  const L = newReportLayout(rows, { title: 'New in buyer file', when: (iso) => iso.slice(0, 10), day: (d) => d });
  const kinds = L.rows.map((r) => r.kind);
  assert.deepEqual(kinds, ['title', 'gap', 'week', 'header', 'fab', 'fab', 'gap', 'week', 'header', 'fab']);
  const wk = L.rows[2];
  assert.equal(wk.cells[0], 'Ship week 2026-12-07 · 1 PO(s) · 265 pcs');
  assert.equal(wk.cells[5], '225.23 KG needed · 73.61 to get');
  assert.deepEqual(L.rows[3].cells, ['Added on', 'Type', 'SO', 'Style', 'PO · item', 'Pcs', 'Fabrication', 'Needed', 'Balance']);
  const first = L.rows[4], second = L.rows[5];
  assert.deepEqual(first.cells.slice(0, 6), ['2026-12-06', 'Moved into week\nfrom 2026-11-30', '30003398', 'PL_GOC Goal Bodymap', '4901938851 · 00020\nChina Sea 20', 265]);
  assert.deepEqual(first.cells.slice(6), ['SD JACQ JERSEY 180 MER (296 AFTERGLOW) (296)', 216.97, 73.61]);
  assert.equal(first.unit, 'KG');
  assert.equal(first.type, 'moved');
  assert.equal(first.blockEnd, false); assert.equal(second.blockEnd, true);
  for (let c = 0; c < 6; c++) assert.ok(L.merges.some(([r1, c1, r2, c2]) => r1 === 4 && r2 === 5 && c1 === c && c2 === c), `PO cell ${c} spans its fabric rows`);
  const none = L.rows[9];
  assert.equal(none.cells[6], 'Not in the app yet');
  assert.equal(none.cells[7], null);
  assert.ok(L.merges.some(([r1, c1, r2, c2]) => r1 === 0 && c1 === 0 && c2 === 8), 'title across the columns');
});
