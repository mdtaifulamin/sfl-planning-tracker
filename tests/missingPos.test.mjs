import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missingPos } from '../src/lib/missingPos.js';

const line = (soNo, poNo, qty, date, styleName = 'STYLE', itemNo = '00010') => ({ soNo, poNo, itemNo, seq: 1, orderQty: qty, proposedIhod: date, styleName });
const order = (soNo, styles) => ({ so_no: soNo, styles });
const style = (name, { pdf = [], sap = [] } = {}) => ({ sap_name: name, pos: pdf.map((p) => ({ po_no: p })), sap_lines: sap.map((p) => ({ po_no: p })) });

test('missing POs: SO not imported, PO not in its SO, PO in SAP without a PDF; uploaded POs are not listed', () => {
  const lines = [
    line('30003209', '4901967455', 6055, '2026-12-08', 'Paddy Pro X'),
    line('30003209', '4901967454', 2649, '2026-12-08', 'Paule X'),
    line('30003398', 'P-OK', 100, '2026-12-08'),
    line('30003398', 'P-SAP', 200, '2026-12-20', 'C-TAUT 01'),
    line('30003398', 'P-SAP', 50, '2026-12-27', 'C-TAUT 01', '00020'),
    line('30003398', 'P-NONE', 70, '2026-12-15', 'C-TAUT 82'),
  ];
  const orders = new Map([['30003398', order('30003398', [style('C-TAUT 01', { pdf: ['P-OK'], sap: ['P-OK', 'P-SAP'] })])]]);
  const m = missingPos(lines, orders, { today: '2026-12-06' });
  assert.deepEqual(m.counts, { so: 1, po: 1, pdf: 1, wrong: 0, pos: 4, pcs: 9024 });
  assert.deepEqual(m.groups.map((g) => [g.soNo, g.reason]), [['30003209', 'so'], ['30003398', 'po'], ['30003398', 'pdf']], 'earliest ship date first');
  const so = m.groups[0];
  assert.deepEqual(so.pos.map((p) => p.poNo), ['4901967454', '4901967455']);
  assert.equal(so.qty, 8704);
  assert.deepEqual(so.styles, ['Paddy Pro X', 'Paule X']);
  assert.equal(so.firstDate, '2026-12-08');
  assert.equal(so.urgent, true, 'ships within 14 days');
  const pdf = m.groups[2];
  assert.deepEqual(pdf.pos, [{ poNo: 'P-SAP', qty: 250, firstDate: '2026-12-20', styles: ['C-TAUT 01'] }], 'a PO split in items is one PO with its qty added up');
  assert.equal(pdf.urgent, true);
});

test('missing POs: an SO the database could not send is not called "not imported"; a week filter keeps only that week', () => {
  const lines = [line('30003209', 'A', 10, '2026-12-08'), line('30003500', 'B', 10, '2027-01-20')];
  const m = missingPos(lines, new Map(), { today: '2026-12-06', unread: ['30003209'] });
  assert.deepEqual(m.groups.map((g) => g.soNo), ['30003500']);
  assert.equal(m.groups[0].urgent, false);
  const wk = missingPos(lines, new Map(), { today: '2026-12-06', keep: (l) => l.proposedIhod < '2026-12-31' });
  assert.deepEqual(wk.groups.map((g) => g.soNo), ['30003209']);
});

test('missing POs: lines without an SO or PO number are left out', () => {
  const m = missingPos([line('', 'A', 10, '2026-12-08'), line('30003209', '', 10, '2026-12-08')], new Map(), { today: '2026-12-06' });
  assert.equal(m.groups.length, 0);
});

test('missing POs: a line matched by PO to another SO (wrong SO in the file) is listed as "Wrong SO in file", once per file SO', () => {
  const l = { ...line('30003552', '4901986248', 309, '2027-02-09', 'Dalanee'), fileSoNo: '30003522' };
  const orders = new Map([['30003552', order('30003552', [style('DALANEE', { pdf: ['4901986248'], sap: ['4901986248'] })])]]);
  const m = missingPos([l], orders, { today: '2026-12-06' });
  assert.equal(m.groups.length, 1);
  assert.equal(m.groups[0].reason, 'wrong');
  assert.equal(m.groups[0].fileSoNo, '30003522');
  assert.equal(m.groups[0].soNo, '30003552');
  assert.equal(m.counts.wrong, 1);
});
