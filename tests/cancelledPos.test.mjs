import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cancelledSet, poSummary, withoutCancelled, skipCancelled } from '../src/lib/cancelledPos.js';

const order = {
  styles: [
    { sap_name: 'Paddy Pro', sap_lines: [{ po_no: '4901', qty: 100 }, { po_no: '4901', qty: 50 }, { po_no: '4902', qty: 30 }, { po_no: null, qty: 5 }], pos: [{ po_no: '4901' }] },
    { sap_name: 'Paule X', sap_lines: [{ po_no: '4902', qty: 20 }], pos: [{ po_no: '4999' }] },
  ],
};

test('poSummary: one row per PO with qty, line count, styles and PDF flag; lines without a PO are ignored', () => {
  const s = poSummary(order);
  assert.deepEqual(s.map((r) => r.poNo), ['4901', '4902', '4999']);
  assert.deepEqual(s[0], { poNo: '4901', qty: 150, lines: 2, styles: ['Paddy Pro'], pdf: true });
  assert.deepEqual(s[1], { poNo: '4902', qty: 50, lines: 2, styles: ['Paddy Pro', 'Paule X'], pdf: false });
  assert.deepEqual(s[2], { poNo: '4999', qty: 0, lines: 0, styles: ['Paule X'], pdf: true });   // PDF saved, no SAP lines
});

test('cancelledSet trims and ignores blanks; withoutCancelled keeps other POs and lines with no PO', () => {
  const set = cancelledSet([{ po_no: ' 4901 ' }, { po_no: '' }, { po_no: null }]);
  assert.deepEqual([...set], ['4901']);
  const kept = withoutCancelled([{ po_no: '4901' }, { po_no: '4902' }, { po_no: null }], set);
  assert.deepEqual(kept.map((l) => l.po_no), ['4902', null]);
});

test('skipCancelled removes cancelled lines from every style of an import group and reports them per PO', () => {
  const group = { styles: [{ lines: [{ po_no: '4901' }, { po_no: '4901' }, { po_no: '4902' }] }, { lines: [{ po_no: '4901' }, { po_no: '4903' }] }] };
  const skipped = skipCancelled(group, new Set(['4901']));
  assert.deepEqual(skipped, [{ poNo: '4901', lines: 3 }]);
  assert.deepEqual(group.styles.map((s) => s.lines.map((l) => l.po_no)), [['4902'], ['4903']]);
  assert.deepEqual(skipCancelled(group, new Set()), []);
});
