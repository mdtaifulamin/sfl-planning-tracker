import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineColors } from '../src/lib/lineColors.js';

const style = {
  sap_lines: [{ po_no: 'P2', color_code: '001', color_label: '001-BLACK', qty: 30 }, { po_no: 'P2', color_code: '100', color_label: '100-WHITE', qty: 5 }, { po_no: 'P2', color_code: '001', color_label: '001-BLACK', qty: 10 }],
  pos: [{ po_no: 'P1', po_items: [
    { item_no: '00010', po_item_qty: [{ color_code: '286', color_desc: 'Sandstone Glow', qty: 10 }, { color_code: '286', color_desc: 'Sandstone Glow', qty: 4 }, { color_code: '373', color_desc: 'Green Bay', qty: 2 }] },
    { item_no: '00020', po_item_qty: [{ color_code: '286', color_desc: 'Sandstone Glow', qty: 99 }] }] }],
};

test('PO with a PDF: colour-wise qty of that PO item only, sizes added up', () => {
  assert.deepEqual(lineColors(style, 'P1', '00010'), { fromSap: false, colors: [{ code: '286', name: 'Sandstone Glow', qty: 14 }, { code: '373', name: 'Green Bay', qty: 2 }] });
});

test('PO without a PDF: colour-wise qty from SAP for the whole PO', () => {
  assert.deepEqual(lineColors(style, 'P2', '00010'), { fromSap: true, colors: [{ code: '001', name: 'BLACK', qty: 40 }, { code: '100', name: 'WHITE', qty: 5 }] });
});

test('unknown PO or no style: nothing', () => {
  assert.deepEqual(lineColors(style, 'P9', '00010').colors, []);
  assert.deepEqual(lineColors(null, 'P1', '00010').colors, []);
});
