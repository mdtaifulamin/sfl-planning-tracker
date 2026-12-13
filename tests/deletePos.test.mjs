import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDb } from '../src/browser/dbDemo.js';

import { poList, posInText } from '../src/lib/planPos.js';

const line = (poNo, itemNo, extra = {}) => ({ poNo, itemNo, seq: 1, soNo: '3525', styleName: 'Paddy', destination: 'CAN', orderQty: 10, proposedIhod: '2026-12-29', ...extra });

test('poList: one row per PO with pcs, lines and the earliest Proposed IHOD', () => {
  const rows = poList([line('A', '1'), line('A', '2', { orderQty: 5, proposedIhod: '2026-12-20', destination: 'USA' }), line('B', '1', { soNo: '3398' })]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => r.poNo), ['A', 'B']);   // earliest date first
  assert.equal(rows[0].qty, 15); assert.equal(rows[0].lines, 2); assert.equal(rows[0].ihod, '2026-12-20');
  assert.equal(rows[0].dests, 'CAN, USA');
});

test('demo store: deleting POs hides their lines, Undo brings back only those', async () => {
  const db = createDemoDb();
  await db.signIn('planner@x.com');
  await db.saveBuyerPlan('plan.xlsx', [line('A', '1'), line('A', '2'), line('B', '1')]);
  const res = await db.removePlanPos(['A']);
  assert.equal(res.lines, 2);
  assert.deepEqual((await db.getShipmentPlan()).lines.map((l) => l.poNo), ['B']);
  assert.equal(await db.restorePlanPos(['A'], res.stamp), 2);
  assert.deepEqual((await db.getShipmentPlan()).lines.map((l) => l.poNo).sort(), ['A', 'A', 'B']);
});

test('posInText: PO numbers in pasted Excel rows, split into known and unknown', () => {
  const pasted = "13 Dec 2026 20:31\tNew PO\t5072133\tAlly-ME-PC\t4901968282 · 00010\nUSA -Air 10\t1\n4901968283 · 00010\n4901968283 · 00020\n4901999999";
  assert.deepEqual(posInText(pasted, ['4901968282', '4901968283', '4901977291']), { found: ['4901968282', '4901968283'], unknown: ['4901999999'] });
  assert.deepEqual(posInText('SO 5072133 only', ['4901968282']), { found: [], unknown: [] });
});
