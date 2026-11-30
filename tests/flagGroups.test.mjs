import { test } from 'node:test';
import assert from 'node:assert/strict';
import { so3525 } from './so3525.mjs';
import { findMismatches } from '../src/lib/checks.js';
import { orderToParsed } from '../src/lib/orderData.js';
import { groupFlags } from '../src/lib/flagGroups.js';

async function savedFlags() {
  const { db, order } = await so3525({ pdfs: ['po-1183.pdf'] });
  await db.saveFlags(order.id, findMismatches(orderToParsed(order)));
  return { db, flags: (await db.getOrder('30003525')).flags };
}

test('size flags of one PO + color form one group, recognised as shifted', async () => {
  const { flags } = await savedFlags();
  const groups = groupFlags(flags);
  const g = groups.find((x) => x.poNo === '4901981183' && x.kind === 'qty_differs');
  assert.equal(g.ids.length, 10);
  assert.equal(g.colorCode, '103');
  assert.equal(g.sap, 104);
  assert.equal(g.pdf, 104);
  assert.equal(g.shifted, true);
  assert.match(g.message, /SAP sizes look shifted by one/);
  assert.ok(groups.some((x) => x.kind === 'po_missing_in_price' && x.ids.length === 1));
});

test('a group is checked only when all its flags are', async () => {
  const { db, flags } = await savedFlags();
  const g = groupFlags(flags).find((x) => x.poNo === '4901981183' && x.kind === 'qty_differs');
  await db.setFlagChecked(g.ids[0], true, null);
  let again = groupFlags((await db.getOrder('30003525')).flags).find((x) => x.key === g.key);
  assert.equal(again.checked, false);
  await db.setFlagsChecked(g.ids, true, 'SAP wrong');
  again = groupFlags((await db.getOrder('30003525')).flags).find((x) => x.key === g.key);
  assert.equal(again.checked, true);
  assert.equal(again.note, 'SAP wrong');
});

test('real differences are not called shifted', () => {
  const f = (size, sap, po, id) => ({ id, checked: false, kind: 'qty_differs', detail: { kind: 'qty_differs', poNo: 'P', colorCode: '001', size, sap, po } });
  const [g] = groupFlags([f('S', 10, 12, 'a'), f('M', 5, 3, 'b')]);
  assert.equal(g.shifted, false);
  assert.equal(g.ids.length, 2);
});
