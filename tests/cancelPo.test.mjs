import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDb } from '../src/browser/dbDemo.js';

const line = (item, po, color, qty) => ({ sap_item: item, material: 'M1', color_label: color, color_code: color.slice(0, 3), size: 'M', po_no: po, qty, delivery_date: '2026-12-30', net_price: 10 });
const group = () => ({
  so: '30003525',
  styles: [{ sapName: 'Paddy Pro', lines: [line('1', '4901', '001 BLACK', 100), line('2', '4901', '059 GREY', 50), line('3', '4902', '001 BLACK', 30)], fabrics: [] }],
  errors: [],
});
const poRows = (poNo) => ({ po: { po_no: poNo, total_qty: 10 }, items: [{ item_no: '10', country: 'Germany', qty: [{ color_code: '001', size: 'M', qty: 10 }] }] });
const poNos = (order) => order.styles.flatMap((s) => s.sap_lines.map((l) => l.po_no));

async function setup() {
  const db = createDemoDb(); await db.signIn('boss@sfl');
  await db.saveImport(group());
  const order = await db.getOrder('30003525');
  await db.savePo(order.styles[0].id, poRows('4901'));
  await db.savePo(order.styles[0].id, poRows('4902'));
  return db;
}

test('cancelPo removes the PO\'s SAP lines and PDF data, keeps the other PO, and remembers it', async () => {
  const db = await setup();
  const removed = await db.cancelPo('30003525', '4901', 'Buyer cancelled');
  assert.equal(removed, 2);
  const order = await db.getOrder('30003525');
  assert.deepEqual(poNos(order), ['4902']);
  assert.deepEqual(order.styles[0].pos.map((p) => p.po_no), ['4902']);
  const list = await db.getCancelledPos('30003525');
  assert.deepEqual(list.map((c) => [c.po_no, c.reason]), [['4901', 'Buyer cancelled']]);
});

test('importing the SAP files again does not bring a cancelled PO back; Restore then import does', async () => {
  const db = await setup();
  await db.cancelPo('30003525', '4901');
  await db.saveImport(group());                                   // the file still lists 4901
  assert.deepEqual(poNos(await db.getOrder('30003525')), ['4902']);
  await db.restoreCancelledPo('30003525', '4901');
  assert.deepEqual(await db.getCancelledPos('30003525'), []);
  assert.deepEqual(poNos(await db.getOrder('30003525')), ['4902']);   // restore alone changes no lines
  await db.saveImport(group());
  assert.deepEqual(poNos(await db.getOrder('30003525')).sort(), ['4901', '4901', '4902']);
});

test('cancelPo needs a PO number and a known SO, and cancelling twice is harmless', async () => {
  const db = await setup();
  await assert.rejects(() => db.cancelPo('30003525', '  '), /Which PO/);
  await assert.rejects(() => db.cancelPo('99999999', '4901'), /not found/);
  await db.cancelPo('30003525', '4901'); await db.cancelPo('30003525', '4901');
  assert.equal((await db.getCancelledPos('30003525')).length, 1);
  assert.deepEqual(await db.getCancelledPos('99999999'), []);
});

test('a view-only user cannot cancel a PO (write guard)', async () => {
  const { WRITE_GROUPS } = await import('../src/lib/tabGroups.js');
  assert.deepEqual(WRITE_GROUPS.cancelPo, ['planning']);
  assert.deepEqual(WRITE_GROUPS.restoreCancelledPo, ['planning']);
});

// Before supabase/updates/2026-12-24-cancelled-pos.sql is run the table is missing: reading gives an empty list, cancelling explains what to run.
test('Supabase store: a missing cancelled_pos table reads as empty, and cancelPo says which SQL to run', async () => {
  const missing = { message: "Could not find the table 'public.cancelled_pos' in the schema cache" };
  const chain = (table) => {
    const q = { select: () => q, eq: () => q, order: () => q, in: () => q, like: () => q, delete: () => q, upsert: () => q,
      maybeSingle: async () => ({ data: { id: 'so1' }, error: null }),
      then: (res) => res(table === 'cancelled_pos' ? { data: null, error: missing } : { data: [], error: null }) };
    return q;
  };
  globalThis.supabase = { createClient: () => ({ from: chain, auth: { getSession: async () => ({ data: {} }), onAuthStateChange: () => {} } }) };
  const { createSupabaseDb } = await import('../src/browser/dbSupabase.js');
  const db = createSupabaseDb('https://x.supabase.co', 'key');
  assert.deepEqual(await db.getCancelledPos('30003525'), []);
  await assert.rejects(() => db.cancelPo('30003525', '4901'), /run supabase\/updates\/2026-12-24-cancelled-pos\.sql/);
  delete globalThis.supabase;
});
