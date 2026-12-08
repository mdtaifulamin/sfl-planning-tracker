import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isStockGrid, parseStockGrid, stockKey, storeList, REMARKS, TEAM_LEADER } from '../src/lib/storeStock.js';

const HEAD = ['Material', 'Material Description', 'Team Leader', 'Sales Order', 'Buyer', 'Sales item', 'Batch', 'UNIT', 'Unrestricted Stock', 'STYLE Number', 'LOACTION', 'Remarks'];
const grid = () => [
  ['Square Fashions Ltd'], ['Finished Fabrics Running Stock'], ['Stock as on 04.12.26'],
  ['Determine based on below 08 points', null, null, null, null, null, 'Also Mention  in mentioned column'],
  ['Use in the upcoming order', null, null, null, null, null, null, null, null, 0, null, 'Reporting Date 07/12/26'],
  HEAD,
  ['9500003103', 'Left Over Finished Fabrics', null, '', 'HUGO BOSS', '0', '0KG', 'KG', 256.73, '', null, null],
  ['1500090040', 'SD L/P/PIQUE 180 (002 BLACK)', null, 30003470, 'HUGO BOSS', '169', '30003470169KG', 'KG', 22.5, 'PADDY PRO-9102', null, null],
  ['1500011111', 'OTHER BUYER FAB', null, 30009999, 'BRAX', '1', 'x', 'KG', 10, 'X', null, null],
  ['1500090041', 'SD L/P/PIQUE 180 (493 MONACO BLUE)', null, 30003470, 'HUGO BOSS', '169', 'b2', 'KG', 11.4, 'PADDY PRO-9102', null, null],
  ['1500090099', 'SD S/J (001 BLACK)', null, 30003111, 'HUGO BOSS', '5', 'b3', 'KG', 5, 'GONE STYLE', null, null],
  ['1500090098', 'SD S/J (001 BLACK)', null, 30003222, 'HUGO BOSS', '5', 'b4', 'KG', 7, 'UNKNOWN', null, null],
];

test('recognises the store running-stock file and reads the Hugo Boss rows only', () => {
  assert.equal(isStockGrid(grid()), true);
  assert.equal(isStockGrid([['Material', 'Qty']]), false);
  const { reportDate, rows } = parseStockGrid(grid());
  assert.equal(reportDate, '2026-12-07');
  assert.equal(rows.length, 5);
  assert.deepEqual(rows[1], { rowNo: 8, material: '1500090040', description: 'SD L/P/PIQUE 180 (002 BLACK)', soNo: '30003470', soItem: '169', batch: '30003470169KG', unit: 'KG', qty: 22.5, style: 'PADDY PRO-9102' });
  assert.equal(rows[0].soNo, '');
  assert.equal(stockKey(rows[1]), '1500090040|30003470|169|30003470169KG|22.5');
});

const order = () => ({ so_no: '30003470', styles: [{
  id: 's1', sap_name: 'PADDY PRO-9102',
  sap_lines: [{ po_no: 'P', color_code: '002', qty: 100 }, { po_no: 'P', color_code: '493', qty: 50 }],
  fabrics: [{ id: 'f1', material: '000000001500090040', color_code: '002', description: 'x' }, { id: 'f2', material: '000000001500090041', color_code: '493', description: 'y' }],
  color_links: [{ target_kind: 'fabric', sap_color_code: '002', target_ref: 'f1' }, { target_kind: 'fabric', sap_color_code: '493', target_ref: 'f2' }],
  daily_progress: [{ style_id: 's1', color_code: '002', day: '2026-12-01', cut_total: 104 }, { style_id: 's1', color_code: '493', day: '2026-12-01', cut_total: 20 }],
}] });

test('remarks: cutting complete → Leftover or Closed Style; cutting open → by pre-production; no SO → leftover; archived SO → closed; unknown → planner chooses', () => {
  const { rows } = parseStockGrid(grid());
  const list = storeList(rows, { orders: new Map([['30003470', order()]]), archived: new Set(['30003111']), pp: new Map([['s1', { sample_approval: 'Approved', pp_date: null }]]), overrides: new Map() });
  assert.deepEqual(list.map((r) => [r.material, r.remark, r.auto]), [
    ['9500003103', 'Leftover or Closed Style', true],
    ['1500090040', 'Leftover or Closed Style', true],     // 002: cut 104 of 100
    ['1500090041', 'Pre-production', true],               // 493: cut 20 of 50, PP meeting not held
    ['1500090099', 'Leftover or Closed Style', true],     // SO archived
    ['1500090098', '', true],                             // SO not in the app: the planner chooses
  ]);
  assert.match(list[1].why, /cut 104 of 100/i);
  assert.match(list[4].why, /not in the app/i);
  assert.equal(list[2].styleName, 'PADDY PRO-9102');
});

test('remarks: sample not approved → Sample or Approval Pending; PP held → Free for production; a typed remark wins', () => {
  const { rows } = parseStockGrid(grid());
  const one = rows.filter((r) => r.material === '1500090041');
  const at = (pp, overrides = new Map()) => storeList(one, { orders: new Map([['30003470', order()]]), archived: new Set(), pp: new Map([['s1', pp]]), overrides })[0];
  assert.equal(at({ sample_approval: 'Wait for App', pp_date: '2026-12-01' }).remark, 'Sample or Approval Pending');
  assert.equal(at({ sample_approval: 'Approved', pp_date: '2026-12-01' }).remark, 'Free for production');
  const typed = at({ sample_approval: 'Approved', pp_date: '2026-12-01' }, new Map([[stockKey(one[0]), 'SFL-2']]));
  assert.deepEqual([typed.remark, typed.auto], ['SFL-2', false]);
  assert.equal(REMARKS.length, 8);
  assert.equal(TEAM_LEADER, 'Mr. Arif');
});

test('a generic "Left Over Finished Fabrics" row is leftover even with an SO; a material not booked in the SO is not guessed', () => {
  const rows = [
    { rowNo: 1, material: '9500008579', description: 'Left Over Finished Fabrics (Mer.)', soNo: '30003470', soItem: '1', batch: 'b', unit: 'KG', qty: 520.9, style: 'PADDY PRO-9102' },
    { rowNo: 2, material: '1599999999', description: 'SD S/J 160 (002 BLACK)', soNo: '30003470', soItem: '1', batch: 'c', unit: 'KG', qty: 9, style: 'PADDY PRO-9102' },
  ];
  const list = storeList(rows, { orders: new Map([['30003470', order()]]), archived: new Set(), pp: new Map([['s1', { sample_approval: 'Approved', pp_date: '2026-12-01' }]]), overrides: new Map() });
  assert.deepEqual(list.map((r) => r.remark), ['Leftover or Closed Style', '']);
  assert.match(list[0].why, /leftover/i);
  assert.match(list[1].why, /not in .*booking/i);
});
