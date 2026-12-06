import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ppRows, ppFlags, cleanPp, SAMPLE_STATUS, PP_FIELDS } from '../src/lib/preproduction.js';

const style = (o) => ({ style_id: 's1', so_no: '30003533', so_status: 'active', buyer: 'HUGO BOSS', sap_name: 'C-TAUT 01', boss_style_no: '50555844', season: 'FA27', item_type: 'Tee', order_qty: 26857, first_ship: '2027-02-02', last_ship: '2027-02-09', ...o });

test('every style of the app is a row (pre-production filled or not), by SO then first ship date then style', () => {
  const list = [style({ style_id: 'a', sap_name: 'TEGOOD-8243', first_ship: '2027-01-26' }), style({ style_id: 'b', sap_name: 'C-TAUT 01' }), style({ style_id: 'c', so_no: '30003398', sap_name: 'X' })];
  const rows = ppRows(list, [{ style_id: 'b', sample_approval: 'Approved', pp_date: '2026-11-24', operations: 'Batch' }]);
  assert.deepEqual(rows.map((r) => r.styleId), ['c', 'a', 'b']);
  const b = rows.find((r) => r.styleId === 'b');
  assert.equal(b.pp.operations, 'Batch');
  assert.equal(b.pp.sample_approval, 'Approved');
  assert.equal(rows.find((r) => r.styleId === 'a').pp.operations, '', 'empty fields for a style not filled yet');
  assert.equal(b.styleNo, '50555844');
  assert.equal(b.qty, 26857);
});

test('style no and season come from the PO PDFs when the style has none: season written short (W27FA → FA27, S27SU → SU27)', () => {
  const list = [style({ style_id: 'a', boss_style_no: null, season: null }), style({ style_id: 'b', boss_style_no: '', season: '' }), style({ style_id: 'c', boss_style_no: '111', season: 'SP27' })];
  const pos = [{ style_id: 'a', style_no: '50469102', season: 'W27FA Bulk' }, { style_id: 'a', style_no: '50469102', season: 'S27SU NOS Fullprice' },
    { style_id: 'b', style_no: '50560023', season: 'EOSS SU27 push' }, { style_id: 'c', style_no: '999', season: 'W27FA' }];
  const rows = ppRows(list, [], pos);
  const by = Object.fromEntries(rows.map((r) => [r.styleId, r]));
  assert.deepEqual([by.a.styleNo, by.a.season], ['50469102', 'FA27, SU27']);
  assert.deepEqual([by.b.styleNo, by.b.season], ['50560023', 'SU27']);
  assert.deepEqual([by.c.styleNo, by.c.season], ['111', 'SP27'], 'what the style already has wins');
});

test('flags: PP meeting not done, sample not approved, pilot not started — each only before the style ships', () => {
  const today = '2026-12-06';
  assert.deepEqual(ppFlags({ firstShip: '2027-02-02', pp: { sample_approval: 'Wait for App', pp_date: null, pilot_start: null } }, today), ['pp', 'sample', 'pilot']);
  assert.deepEqual(ppFlags({ firstShip: '2027-02-02', pp: { sample_approval: 'Approved', pp_date: '2026-11-24', pilot_start: '2026-12-01' } }, today), []);
  assert.deepEqual(ppFlags({ firstShip: '2026-11-01', pp: { sample_approval: '', pp_date: null, pilot_start: null } }, today), [], 'shipped already: nothing to chase');
});

test('cleanPp keeps only the pre-production fields, trims text, dates as YYYY-MM-DD or null', () => {
  assert.deepEqual(cleanPp({ operations: ' Emb ', pp_date: '2026-11-24', pilot_start: 'x', bogus: 1, sample_approval: 'Approved' }),
    { operations: 'Emb', pp_date: '2026-11-24', pilot_start: null, sample_approval: 'Approved' });
  assert.ok(SAMPLE_STATUS.includes('Wait for App'));
  assert.deepEqual(PP_FIELDS.map((f) => f.key), ['brand', 'mm', 'sample_approval', 'pp_date', 'operations', 'remarks', 'pilot', 'pilot_line', 'pilot_start', 'pilot_end', 'remarks2']);
});
