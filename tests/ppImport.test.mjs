import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePpWorkbook, matchPpRecords } from '../src/lib/ppImport.js';

const d = (s) => new Date(`${s}T00:00:00Z`);
const sheets = {
  'SO-3014': [['Hugo Boss'], ['SO', 'Buyer', 'Style Name', 'Item', 'Order qty', 'Ship date', 'PP Date', 'Season', 'O/P', 'Pilot ', 'Pilot Line', 'Pilot Start date', 'Pilot End date', 'Remarks'],
    [3014, 'Hugo Boss', 'C-ESOGO-1', null, 2217, null, d('2025-08-20'), 'SU26', 'E', 'Yes', 'L-12', d('2025-09-01'), '05-Sep-25', 'ok'],
    [null, null, null, null, null, null, null, null, null, null, null, null, null, null]],
  'SO- 3533': [['Hugo Boss'], ['SO', 'Buyer', 'Style Name', 'Style- No', 'Season', 'Brand', 'M&M', 'Item', 'Order qty', 'Ship date', 'Sample Approval Status', 'PP Date', 'Operations', 'Remarks', 'Pilot ', 'Pilot Line', 'Pilot Start date', 'Pilot End date', 'Remarks2'],
    ['SO-3533', 'Hugo Boss', 'C-TAUT 01', 50555844, 'FA27', 'BOSS', 'MM1', 'Tee', 26857, d('2026-02-02'), 'approved', d('2026-11-24'), 'Batch', '', null, null, null, null, 'r2'],
    [null, 'Hugo Boss', 'PL ACE AIM', null, 'FA27', null, null, 'Polo', 5784, null, 'Carry over ', null, null, null, null, null, null, null, null],
    ['SO-3533', 'Hugo Boss', 'UNKNOWN STYLE', null, null, null, null, null, 1, null, null, null, 'X', null, null, null, null, null, null]],
};

test('reads every SO sheet: header found by "Style Name", SO from the row or the sheet name, PP fields by header name', () => {
  const recs = parsePpWorkbook(sheets);
  assert.equal(recs.length, 4);
  const a = recs[0];
  assert.deepEqual([a.soNo, a.styleName], ['30003014', 'C-ESOGO-1']);
  assert.deepEqual(a.values, { pp_date: '2025-08-20', operations: 'E', pilot: 'Yes', pilot_line: 'L-12', pilot_start: '2025-09-01', pilot_end: '2025-09-05', remarks: 'ok' });
  const b = recs[1];
  assert.deepEqual([b.soNo, b.styleNo], ['30003533', '50555844']);
  assert.deepEqual(b.values, { brand: 'BOSS', mm: 'MM1', sample_approval: 'Approved', pp_date: '2026-11-24', operations: 'Batch', remarks2: 'r2' });
  assert.equal(recs[2].soNo, '30003533', 'no SO on the row: from the sheet name');
  assert.equal(recs[2].values.sample_approval, 'Carry Over');
});

test('matches to app styles by SO + style name (spaces, dashes and case ignored); lists what did not match', () => {
  const recs = parsePpWorkbook(sheets);
  const list = [{ style_id: 's1', so_no: '30003533', sap_name: 'C-TAUT 01' }, { style_id: 's2', so_no: '30003533', sap_name: 'PL  ACE-AIM' }, { style_id: 's3', so_no: '30003525', sap_name: 'X' }];
  const m = matchPpRecords(recs, list);
  assert.deepEqual(m.matched.map((x) => [x.styleId, x.values.operations ?? null]), [['s1', 'Batch'], ['s2', null]]);
  assert.deepEqual(m.noSo.map((x) => x.soNo), ['30003014']);
  assert.deepEqual(m.noStyle.map((x) => x.styleName), ['UNKNOWN STYLE']);
});
