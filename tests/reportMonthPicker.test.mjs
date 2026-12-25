// The report viewer's month picker (25 Dec 2026): the month is only for looking, replaces the month of every month-based block when given, leaves
// the saved block alone, and moves by whole months across year ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { miniOrder } from './helpers.mjs';
import { MONTH_RE, shiftMonth } from '../src/lib/customReports/months.js';
import { runBlocks, hasMonth } from '../src/browser/reports/run.js';
import { templates } from '../src/lib/customReports/recipe.js';
import { clearReportCache } from '../src/browser/reportData.js';

test('shiftMonth and MONTH_RE: whole months, across year ends; only real months are accepted', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2027-01', -1), '2026-12');
  assert.equal(shiftMonth('2026-03', -3), '2025-12');
  assert.equal(shiftMonth('2026-12', 0), '2026-12');
  assert.equal(shiftMonth('2026-01', 14), '2027-03');
  for (const ok of ['2026-12', '1999-01']) assert.ok(MONTH_RE.test(ok), ok);
  for (const bad of ['2026-13', '2026-00', '2026-1', '26-12', '2026/12', '', null, undefined, 'Dec 2026']) assert.ok(!MONTH_RE.test(bad ?? ''), String(bad));
});

test('runBlocks: params.month replaces the month of the forecast blocks (and only those); the saved blocks are not touched', async () => {
  const base = { soNo: '30003525', poNo: 'P1', itemNo: '00010', styleName: 'Paddy Pro', destination: 'Germany 10', actualIhod: null, exfactoryDate: null };
  const PLAN = [{ ...base, seq: 1, orderQty: 600, proposedIhod: '2026-12-03' }, { ...base, seq: 2, orderQty: 15, proposedIhod: '2027-01-05' }];
  const db = {
    listOrders: async () => [{ so_no: '30003525' }], getOrder: async () => miniOrder(),
    getShipmentPlan: async () => ({ lines: PLAN }), getShippedRows: async () => [], getShippedMeta: async () => ({ aliases: {} }), getWeekStart: async () => 1,
  };
  assert.ok(hasMonth('forecastVsShipped')); assert.ok(!hasMonth('orderLines')); assert.ok(!hasMonth('noSuchSet'));
  const t = templates().find((x) => x.templateId === 'month-ship-sewing');
  const frozen = JSON.stringify(t.blocks);
  const kpi = (res) => res[t.blocks.find((b) => b.kind === 'kpi').id].model.value;   // the first KPI: Forecast this month
  clearReportCache();
  assert.equal(kpi(await runBlocks(t.blocks, db, { params: { month: '2026-12' } })), 600);
  assert.equal(kpi(await runBlocks(t.blocks, db, { params: { month: '2027-01' } })), 15);
  assert.ok(!kpi(await runBlocks(t.blocks, db, { params: { month: '2027-02' } })), 'a month with no plan: nothing to total');
  assert.equal(JSON.stringify(t.blocks), frozen, 'the report itself keeps its own setting');
  // a block saved with its own month is moved too, then the picker's month wins
  const saved = t.blocks.map((b) => ({ ...b, params: { ...b.params, month: '2026-12' } }));
  assert.equal(kpi(await runBlocks(saved, db, { params: {} })), 600, 'no picker month: the saved month');
  assert.equal(kpi(await runBlocks(saved, db, { params: { month: '2027-01' } })), 15, 'the picker month wins');
  assert.equal(saved[0].params.month, '2026-12');
  clearReportCache();
});
