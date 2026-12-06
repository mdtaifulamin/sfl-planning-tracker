import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newInPlan, weekSummary } from '../src/lib/newInPlan.js';

const line = (poNo, itemNo, qty, date, o = {}) => ({ soNo: '30003560', poNo, itemNo, seq: 1, orderQty: qty, proposedIhod: date, styleName: 'TEGOOD-8243', destination: 'AG Sea 10', ...o });
const ch = (poNo, itemNo, field, at, oldValue = '', newValue = '') => ({ poNo, itemNo, seq: 1, field, oldValue, newValue, uploadedAt: at, fileName: `plan ${at.slice(0, 10)}.xlsx` });
const fab = (description, unit, fabricQty, received, colorQty = 1200) => ({ description, unit, isTrim: unit === 'PC', color: '100', fabricQty, received, colorQty });

test('new POs and POs moved into another week, with their fabrics (trims left out), latest week first grouping by ship week', () => {
  const lines = [line('P1', '00010', 1200, '2026-12-08'), line('P2', '00010', 600, '2026-12-15'), line('P3', '00010', 50, '2026-12-16'), line('P4', '00010', 10, '2026-12-09')];
  const changes = [
    ch('P1', '00010', 'added', '2026-12-05T10:00:00Z'),
    ch('P2', '00010', 'proposedIhod', '2026-12-05T10:00:00Z', '2026-12-29', '2026-12-15'),   // moved in from week of 28 Dec
    ch('P3', '00010', 'proposedIhod', '2026-12-05T10:00:00Z', '2026-12-15', '2026-12-16'),   // same week: not a move
    ch('GONE', '00010', 'added', '2026-12-05T10:00:00Z'),                                     // not in the plan any more
    ch('P4', '00010', 'added', '2026-11-01T10:00:00Z'),                                       // before "since"
  ];
  const fabrics = { 'P1|00010': [fab('SD S/J 150', 'KG', 200, 150), fab('Collar', 'PC', 1200, 0)], 'P2|00010': null };
  const rows = newInPlan({ lines, changes, since: '2026-12-01T00:00:00Z', weekStart: 1, fabricFor: (l) => fabrics[`${l.poNo}|${l.itemNo}`] ?? null });
  assert.deepEqual(rows.map((r) => [r.line.poNo, r.type, r.week, r.fromWeek ?? null]), [['P1', 'new', '2026-12-07', null], ['P2', 'moved', '2026-12-14', '2026-12-28']]);
  assert.equal(rows[0].at, '2026-12-05T10:00:00Z');
  assert.deepEqual(rows[0].fabrics, [{ description: 'SD S/J 150', color: '100', unit: 'KG', consPerDz: 2, need: 200, covered: 150, balance: 50 }]);
  assert.equal(rows[1].fabrics, null, 'not in the app: no fabric figures');
});

test('a line added and later moved shows once, as new', () => {
  const lines = [line('P1', '00010', 100, '2026-12-15')];
  const changes = [ch('P1', '00010', 'added', '2026-12-02T10:00:00Z'), ch('P1', '00010', 'proposedIhod', '2026-12-05T10:00:00Z', '2026-12-08', '2026-12-15')];
  const rows = newInPlan({ lines, changes, since: null, weekStart: 1, fabricFor: () => [] });
  assert.deepEqual(rows.map((r) => r.type), ['new']);
});

test('week summary: POs, pcs and fabric needed per unit for each ship week', () => {
  const rows = [
    { week: '2026-12-07', type: 'new', line: line('P1', '00010', 1200, '2026-12-08'), fabrics: [{ unit: 'KG', need: 200, balance: 50 }, { unit: 'YD', need: 30, balance: 0 }] },
    { week: '2026-12-07', type: 'new', line: line('P2', '00010', 300, '2026-12-09'), fabrics: [{ unit: 'KG', need: 40.04, balance: 40.04 }] },
    { week: '2026-12-14', type: 'moved', line: line('P3', '00010', 10, '2026-12-15'), fabrics: null },
  ];
  assert.deepEqual(weekSummary(rows), [
    { week: '2026-12-07', pos: 2, pcs: 1500, notInApp: 0, units: [{ unit: 'KG', need: 240.04, balance: 90.04 }, { unit: 'YD', need: 30, balance: 0 }] },
    { week: '2026-12-14', pos: 1, pcs: 10, notInApp: 1, units: [] },
  ]);
});
