import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDb } from '../src/browser/dbDemo.js';

const group = () => ({
  so: '30003525',
  styles: [{
    sapName: 'PADDY PROX6736',
    lines: [
      { sap_item: '1', color_code: '001', size: 'S', po_no: '4901977294', qty: 10, delivery_date: '2026-12-29', net_price: 10.25 },
      { sap_item: '2', color_code: '001', size: 'M', po_no: '4901977294', qty: 20, delivery_date: '2026-12-29', net_price: 10.25 },
    ],
    fabrics: [{ material: 'M1', description: 'SD PIQUE (001 BLACK)', unit: 'KG', required: 100, excess: 0, color_code: '001' }],
  }],
});
const poRowsFixture = (qtyS = 10, read = 10) => ({
  po: { po_no: '4901977294', created_on: '2026-10-30', season: 'S27SU', total_qty: 30, total_value: 307.5 },
  items: [{ item_no: '00010', address: 'DC Filderstadt', country: 'Germany', ihod: '2026-12-29',
    qty: [{ color_code: '001', color_desc: 'Black', size: 'S', qty: qtyS, read_qty: read, price: 10.25 }] }],
});

test('sign in, import, list and read an order', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  assert.equal((await db.currentProfile()).is_admin, true);
  await db.saveImport(group(), 'HUGO BOSS');
  const list = await db.listOrders();
  assert.deepEqual(list.map((o) => [o.so_no, o.buyer, o.total_qty]), [['30003525', 'HUGO BOSS', 30]]);
  const o = await db.getOrder('30003525');
  assert.equal(o.styles[0].sap_lines.length, 2);
  assert.equal(o.styles[0].fabrics[0].leftover, 0);
});

test('re-import updates in place, removes deleted lines, keeps leftover', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  await db.saveImport(group(), 'HUGO BOSS');
  let o = await db.getOrder('30003525');
  await db.updateFabric(o.styles[0].fabrics[0].id, { leftover: 7 });
  const g = group();
  g.styles[0].lines = [{ ...g.styles[0].lines[0], qty: 12 }];
  await db.saveImport(g, 'HUGO BOSS');
  o = await db.getOrder('30003525');
  assert.equal(o.styles[0].sap_lines.length, 1);
  assert.equal(o.styles[0].sap_lines[0].qty, 12);
  assert.equal(o.styles[0].fabrics.length, 1);
  assert.equal(o.styles[0].fabrics[0].leftover, 7);
});

test('re-import keeps a planner-entered excess but SAP excess fills new lines', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  const first = group(); first.styles[0].fabrics[0].excess = 3;
  await db.saveImport(first, 'HUGO BOSS');
  let o = await db.getOrder('30003525');
  assert.equal(o.styles[0].fabrics[0].excess, 3);
  await db.updateFabric(o.styles[0].fabrics[0].id, { excess: 9 });
  const again = group(); again.styles[0].fabrics[0].excess = 5;
  await db.saveImport(again, 'HUGO BOSS');
  o = await db.getOrder('30003525');
  assert.equal(o.styles[0].fabrics[0].excess, 9);
});

test('savePo upserts items and quantities without duplicates; priority survives', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  await db.saveImport(group(), 'HUGO BOSS');
  const styleId = (await db.getOrder('30003525')).styles[0].id;
  await db.savePo(styleId, poRowsFixture(12, 10));
  let item = (await db.getOrder('30003525')).styles[0].pos[0].po_items[0];
  await db.setPriority(item.id, 1);
  await db.savePo(styleId, poRowsFixture(12, 10));
  const pos = (await db.getOrder('30003525')).styles[0].pos;
  assert.equal(pos.length, 1);
  item = pos[0].po_items[0];
  assert.equal(pos[0].po_items.length, 1);
  assert.equal(item.priority, 1);
  assert.deepEqual(item.po_item_qty.map((q) => [q.size, q.qty, q.read_qty]), [['S', 12, 10]]);
});

test('flags keep checked state across re-checks and vanish when resolved', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  const soId = await db.saveImport(group(), 'HUGO BOSS');
  await db.saveFlags(soId, [{ kind: 'qty_differs', poNo: 'P', colorCode: '001', size: 'S', message: 'm' },
    { kind: 'po_missing_pdf', poNo: 'Q', message: 'n' }]);
  let flags = (await db.getOrder('30003525')).flags;
  await db.setFlagChecked(flags.find((f) => f.kind === 'qty_differs').id, true, 'ok per merch');
  await db.saveFlags(soId, [{ kind: 'qty_differs', poNo: 'P', colorCode: '001', size: 'S', message: 'm2' }]);
  flags = (await db.getOrder('30003525')).flags;
  assert.equal(flags.length, 1);
  assert.equal(flags[0].checked, true);
  assert.equal(flags[0].note, 'ok per merch');
  assert.equal((await db.listOrders())[0].open_flags, 0);
});

test('color links are replaced per style; settings save', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  await db.saveImport(group(), 'HUGO BOSS');
  const st = (await db.getOrder('30003525')).styles[0];
  await db.saveColorLinks(st.id, [{ sapColorCode: '001', targetKind: 'fabric', targetId: 'a', auto: true }]);
  await db.saveColorLinks(st.id, [{ sapColorCode: '001', targetKind: 'po', targetId: '4901977294|001', auto: false }]);
  const links = (await db.getOrder('30003525')).styles[0].color_links;
  assert.deepEqual(links.map((l) => [l.target_kind, l.target_ref, l.auto]), [['po', '4901977294|001', false]]);
  const { buyers } = await db.getSettings();
  await db.saveBuyer({ ...buyers[0], address_map: { Milano: 'Italy' } });
  assert.deepEqual((await db.getSettings()).buyers[0].address_map, { Milano: 'Italy' });
  await db.saveStyleAllowances(st.id, 5, 2);
  const s2 = (await db.getOrder('30003525')).styles[0];
  assert.deepEqual([s2.cut_pct, s2.sew_pct], [5, 2]);
});

test('deleting an order needs admin', async () => {
  const db = createDemoDb({ admin: false });
  await db.signIn('p@sfl', 'x');
  await db.saveImport(group(), 'HUGO BOSS');
  await assert.rejects(db.deleteOrder('30003525'), /admin/i);
});

test('persisted demo store keeps the signed-in user across reloads', async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  globalThis.sessionStorage = { getItem: (k) => store.get(`s:${k}`) ?? null, setItem: (k, v) => store.set(`s:${k}`, v), removeItem: (k) => store.delete(`s:${k}`) };
  try {
    const a = createDemoDb({ persist: true });
    await a.signIn('me@sfl', 'x');
    const b = createDemoDb({ persist: true });
    assert.equal((await b.currentProfile())?.name, 'me@sfl');
    await b.signOut();
    assert.equal(await createDemoDb({ persist: true }).currentProfile(), null);
  } finally { delete globalThis.localStorage; delete globalThis.sessionStorage; }
});

test('re-import without prices keeps saved prices', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  await db.saveImport(group(), 'HUGO BOSS');
  const g = group();
  for (const l of g.styles[0].lines) delete l.net_price;
  await db.saveImport(g, 'HUGO BOSS');
  assert.equal((await db.getOrder('30003525')).styles[0].sap_lines[0].net_price, 10.25);
});

test('re-uploaded PO drops items and cells the buyer removed', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  await db.saveImport(group(), 'HUGO BOSS');
  const styleId = (await db.getOrder('30003525')).styles[0].id;
  const two = poRowsFixture();
  two.items[0].qty.push({ color_code: '001', color_desc: 'Black', size: 'M', qty: 20, read_qty: 20, price: 10.25 });
  two.items.push({ item_no: '00020', address: 'UK', country: 'UK', ihod: '2026-12-29', qty: [{ color_code: '001', color_desc: 'Black', size: 'S', qty: 5, read_qty: 5, price: 10.25 }] });
  await db.savePo(styleId, two);
  await db.savePo(styleId, poRowsFixture());          // buyer cancelled item 00020 and size M
  const po = (await db.getOrder('30003525')).styles[0].pos[0];
  assert.deepEqual(po.po_items.map((i) => i.item_no), ['00010']);
  assert.deepEqual(po.po_items[0].po_item_qty.map((q) => q.size), ['S']);
});

test('orders total uses PDF qty for POs with a PDF, SAP for the rest', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  await db.saveImport(group(), 'HUGO BOSS');                 // SAP: PO 4901977294 = 30
  const styleId = (await db.getOrder('30003525')).styles[0].id;
  await db.savePo(styleId, poRowsFixture(12, 10));           // PDF: 12
  assert.equal((await db.listOrders())[0].total_qty, 12);
});

test('daily data: match context, receipts replace by posting date, progress merge, aliases, sewing input', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  const soId = await db.saveImport(group(), 'HUGO BOSS');
  const ctx = await db.getMatchContext();
  const o = ctx.orders[0];
  assert.equal(o.soNo, '30003525');
  assert.equal(o.styles[0].sapName, 'PADDY PROX6736');
  const fabricId = o.fabrics[0].id;
  await db.saveReceipts([{ fabric_id: fabricId, posting_date: '2026-11-29', batch: 'b1', movement: '101', qty: 100 },
    { fabric_id: fabricId, posting_date: '2026-11-28', batch: 'b0', movement: '101', qty: 7 }]);
  await db.saveReceipts([{ fabric_id: fabricId, posting_date: '2026-11-29', batch: 'b1', movement: '101', qty: 120 }]);
  const fab = (await db.getOrder('30003525')).styles[0].fabrics[0];
  assert.deepEqual(fab.fabric_receipts.map((r) => r.qty).sort((a, b) => a - b), [7, 120]);

  const styleId = o.styles[0].id;
  await db.saveProgress([{ style_id: styleId, color_code: '001', day: '2026-11-29', cut_total: 10, parts: {} }]);
  await db.saveProgress([{ style_id: styleId, color_code: '001', day: '2026-11-29', print_in: 4, parts: { print: { A: { in: 4, out: 0 } } } }]);
  await db.setSewInput(styleId, '001', '2026-11-29', 3, 'manual');
  const p = (await db.listProgress([styleId]))[0];
  assert.deepEqual([p.cut_total, p.print_in, p.sew_input, p.sew_source], [10, 4, 3, 'manual']);
  assert.equal((await db.getOrder('30003525')).styles[0].daily_progress.length, 1);

  await db.saveAlias(soId, 'embroidery', 'Paddy X', styleId);
  assert.deepEqual((await db.getMatchContext()).orders[0].aliases, [{ source: 'embroidery', alias: 'Paddy X', styleId }]);
});

// ───── Phase 3: archive, restore, ready flag, size ─────
const loaded = async ({ admin = true } = {}) => {
  const db = createDemoDb({ admin });
  await db.signIn('me@sfl', 'x');
  await db.saveImport(group());
  const style = (await db.getOrder('30003525')).styles[0];
  await db.savePo(style.id, poRowsFixture());
  return db;
};

test('listOrders reports last PDF ship date (cancelled items ignored), POs without PDF, and the manual flag', async () => {
  const db = createDemoDb(); await db.signIn('me@sfl', 'x');
  const g = group(); g.styles[0].lines.push({ sap_item: '3', color_code: '001', size: 'S', po_no: '4901977999', qty: 5, delivery_date: '2027-02-01', net_price: 1 });
  await db.saveImport(g);
  const style = (await db.getOrder('30003525')).styles[0];
  const rows = poRowsFixture();
  rows.items.push({ item_no: '00020', address: 'X', country: 'Germany', ihod: '2027-03-30', qty: [{ color_code: '001', color_desc: 'Black', size: 'S', qty: 0, read_qty: 0, price: 1 }] });
  await db.savePo(style.id, rows);
  const o = (await db.listOrders())[0];
  assert.equal(o.last_ihod, '2026-12-29');
  assert.equal(o.pos_without_pdf, 1);
  assert.equal(o.ready_manual, false);
  await db.setReadyManual('30003525', true);
  assert.equal((await db.listOrders())[0].ready_manual, true);
});

test('archive round trip: export, delete, restore gives back the same order', async () => {
  const db = await loaded();
  const before = await db.getOrder('30003525');
  const raw = await db.exportOrderRaw('30003525');
  assert.equal(raw.buyerName, 'HUGO BOSS');
  assert.ok(raw.tables.po_item_qty.length > 0);
  await db.deleteOrder('30003525');
  assert.equal(await db.getOrder('30003525'), null);
  const { parseRestoreFile, makeRestoreFile } = await import('../src/lib/archiveFile.js');
  const parsed = parseRestoreFile(makeRestoreFile(raw, { archivedBy: 'x', archivedAt: 'y' }));
  await db.restoreOrderRaw(parsed);
  assert.deepEqual(await db.getOrder('30003525'), before);
});

test('restore refuses an SO that already exists and writes nothing', async () => {
  const db = await loaded();
  const raw = await db.exportOrderRaw('30003525');
  const { parseRestoreFile, makeRestoreFile } = await import('../src/lib/archiveFile.js');
  const parsed = parseRestoreFile(makeRestoreFile(raw, {}));
  const before = JSON.stringify(await db.getOrder('30003525'));
  await assert.rejects(() => db.restoreOrderRaw(parsed), /already exists/);
  assert.equal(JSON.stringify(await db.getOrder('30003525')), before);
  assert.equal((await db.listOrders()).length, 1);
});

test('only an admin can delete, restore, log an archive or mark ready', async () => {
  const db = await loaded({ admin: false });
  const raw = await db.exportOrderRaw('30003525');                          // reading is fine for everyone
  await assert.rejects(() => db.deleteOrder('30003525'), /admin/i);
  await assert.rejects(() => db.restoreOrderRaw({ soNo: 'X', buyerName: null, tables: raw.tables }), /admin/i);
  await assert.rejects(() => db.logArchive({ soNo: '30003525', buyer: 'HUGO BOSS', styles: 'A', totalQty: 1, fileName: 'f' }), /admin/i);
  await assert.rejects(() => db.setReadyManual('30003525', true), /admin/i);
  await assert.rejects(() => db.markRestored('30003525'), /admin/i);
});

test('archive log lists newest first and markRestored stamps the latest entry', async () => {
  const db = await loaded();
  await db.logArchive({ soNo: '111', buyer: 'HUGO BOSS', styles: 'A', totalQty: 10, fileName: 'SO-111_2026-12-01.xlsx' });
  await db.logArchive({ soNo: '222', buyer: 'HUGO BOSS', styles: 'B', totalQty: 20, fileName: 'SO-222_2026-12-02.xlsx' });
  let log = await db.listArchived();
  assert.deepEqual(log.map((l) => l.so_no), ['222', '111']);
  assert.equal(log[0].restored_at, null);
  await db.markRestored('222');
  log = await db.listArchived();
  assert.ok(log[0].restored_at);
  assert.equal(log[1].restored_at, null);
});

test('database size and change log are available (demo: size of the stored data, empty log)', async () => {
  const db = await loaded();
  const size = await db.getDatabaseSize();
  assert.ok(size.bytes > 0);
  assert.equal(size.limitBytes, 524288000);
  assert.deepEqual(await db.getChangeLog('30003525'), []);
});

// ───────── Shipments (buyer plan) ─────────
const planLine = (o = {}) => ({ seq: 1, soNo: '30003525', poNo: '4901977294', itemNo: '00010', season: 'S27SU', styleNo: '50566736', styleName: 'Paddy Pro X',
  destination: 'AG Sea 10', orderQty: 100, actualIhod: '2026-12-08', proposedIhod: '2026-12-08', exfactoryDate: null, trShoNo: '', buyerRemarks: '', buyerComments: '', ...o });

test('buyer plan: first upload stores lines and reports no changes', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  assert.deepEqual(await db.getShipmentPlan(), { upload: null, lines: [], soFixes: [] });
  const r = await db.saveBuyerPlan('plan1.xls', [planLine(), planLine({ itemNo: '00020' })]);
  assert.deepEqual(r.changes, []);
  const { upload, lines } = await db.getShipmentPlan();
  assert.equal(upload.file_name, 'plan1.xls');
  assert.equal(upload.line_count, 2);
  assert.deepEqual(lines.map((l) => l.itemNo), ['00010', '00020']);
  assert.deepEqual(lines[0], planLine());
});

test('buyer plan: a line with a wrong SO number is matched by its PO to the SO that has it (fileSoNo keeps the file number)', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  await db.saveImport(group(), 'HUGO BOSS');
  const po = (await db.getOrder('30003525')).styles[0].sap_lines[0].po_no;
  await db.saveBuyerPlan('plan1.xls', [planLine({ soNo: '30003255', poNo: po }), planLine({ soNo: '30009999', poNo: 'NOWHERE', itemNo: '00020' })]);
  const { lines, soFixes } = await db.getShipmentPlan();
  const fixed = lines.find((l) => l.poNo === po);
  assert.deepEqual([fixed.soNo, fixed.fileSoNo], ['30003525', '30003255']);
  assert.equal(lines.find((l) => l.poNo === 'NOWHERE').soNo, '30009999');
  assert.deepEqual(soFixes, [{ fileSoNo: '30003255', soNo: '30003525', poNos: [po] }]);
});

test('buyer plan: second upload reports moves, additions and removals; removed lines leave the plan', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  await db.saveBuyerPlan('plan1.xls', [planLine(), planLine({ itemNo: '00020' })]);
  const r = await db.saveBuyerPlan('plan2.xls', [planLine({ proposedIhod: '2027-01-04' }), planLine({ itemNo: '00030' })]);
  assert.deepEqual(r.changes.map((c) => [c.itemNo, c.field]).sort(), [['00010', 'proposedIhod'], ['00020', 'removed'], ['00030', 'added']]);
  assert.deepEqual((await db.getShipmentChanges(r.uploadId)).map((c) => c.field).sort(), ['added', 'proposedIhod', 'removed']);
  const { upload, lines } = await db.getShipmentPlan();
  assert.equal(upload.file_name, 'plan2.xls');
  assert.deepEqual(lines.map((l) => [l.itemNo, l.proposedIhod]), [['00010', '2027-01-04'], ['00030', '2026-12-08']]);
});

test('buyer plan: split shipment (same PO + item, seq 1 and 2) is kept as two lines and a removed line can return', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  const split = [planLine({ orderQty: 1348 }), planLine({ seq: 2, orderQty: 153, proposedIhod: '2026-12-08' })];
  await db.saveBuyerPlan('a.xls', split);
  await db.saveBuyerPlan('b.xls', [split[0]]);
  assert.equal((await db.getShipmentPlan()).lines.length, 1);
  const r = await db.saveBuyerPlan('c.xls', split);
  assert.deepEqual(r.changes.map((c) => [c.seq, c.field]), [[2, 'added']]);
  assert.deepEqual((await db.getShipmentPlan()).lines.map((l) => [l.seq, l.orderQty]), [[1, 1348], [2, 153]]);
});

test('item type and expected fabric delivery date are saved on the style and fabric', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  await db.saveImport(group());
  let order = await db.getOrder('30003525');
  assert.ok([undefined, 'Polo'].includes(order.styles[0].item_type));
  await db.setStyleItemType(order.styles[0].id, 'Jacket');
  await db.setFabricExpectedDelivery(order.styles[0].fabrics[0].id, '2026-11-25');
  order = await db.getOrder('30003525');
  assert.equal(order.styles[0].item_type, 'Jacket');
  assert.equal(order.styles[0].fabrics[0].expected_delivery, '2026-11-25');
  await db.setFabricExpectedDelivery(order.styles[0].fabrics[0].id, null);
  assert.equal((await db.getOrder('30003525')).styles[0].fabrics[0].expected_delivery, null);
});

test('buyer plan functions need sign-in', async () => {
  const db = createDemoDb();
  await assert.rejects(db.saveBuyerPlan('x.xls', []), /sign in/i);
});

// ───────── Shipment sheet: typed values ─────────
test('typed notes: start empty; saving a line note twice with different fields keeps both', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  assert.deepEqual(await db.getShipmentNotes(), { lines: [], fabrics: [] });
  await db.saveLineNote('P1', '00010', 1, { scanQty: 40 });
  await db.saveLineNote('P1', '00010', 1, { tr: 'TR1', remarks: 'hold' });
  const { lines } = await db.getShipmentNotes();
  assert.deepEqual(lines, [{ poNo: 'P1', itemNo: '00010', seq: 1, scanQty: 40, shortQty: null, tr: 'TR1', lineNumber: '', remarks: 'hold', styleOk: false }]);
});

test('typed notes: a correction of 0 is stored as 0; clearing removes it, and the row too when no cutting status remains', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  await db.saveFabricNote('P1', '00010', 1, 'f1', { overrideField: 'received', overrideValue: 0, reason: 'stock found' });
  let [n] = (await db.getShipmentNotes()).fabrics;
  assert.deepEqual([n.overrideField, n.overrideValue, n.reason, n.cuttingStatus], ['received', 0, 'stock found', '']);
  await db.saveFabricNote('P1', '00010', 1, 'f1', { overrideField: null });
  assert.deepEqual((await db.getShipmentNotes()).fabrics, []);
  // with a cutting status the row stays after clearing
  await db.saveFabricNote('P1', '00010', 1, 'f1', { cuttingStatus: 'Cutting ok', overrideField: 'cutQty', overrideValue: 10, reason: 'r' });
  await db.saveFabricNote('P1', '00010', 1, 'f1', { overrideField: null });
  [n] = (await db.getShipmentNotes()).fabrics;
  assert.deepEqual([n.cuttingStatus, n.overrideField, n.overrideValue, n.reason], ['Cutting ok', null, null, '']);
});

test('merchandiser name shows on the style of getOrder', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  await db.saveImport(group());
  const order = await db.getOrder('30003525');
  await db.setMerchandiser(order.styles[0].id, 'Mr. Khalil');
  assert.equal((await db.getOrder('30003525')).styles[0].merchandiser, 'Mr. Khalil');
});

test('typed notes functions need sign-in', async () => {
  const db = createDemoDb();
  for (const f of [() => db.getShipmentNotes(), () => db.saveLineNote('P', '1', 1, {}), () => db.saveFabricNote('P', '1', 1, 'f', {}), () => db.setMerchandiser('s', 'x')])
    await assert.rejects(f(), /sign in/i);
});

// ───────── shipped file + forecast ─────────
const srow = (o) => ({ rowNo: 2, shipDate: '2026-12-01', poNo: 'P1', soNo: '30003525', fileStyle: 'Paddy Pro', shipped: 100, excess: 0, short: 0, ...o });

test('shipped rows: a new file replaces every row of the dates it contains and keeps other dates', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  const first = await db.saveShippedFile('a.xlsx', [srow({}), srow({ shipDate: '2026-12-02', shipped: 50 })]);
  assert.deepEqual([first.added, first.replaced], [2, 0]);
  const second = await db.saveShippedFile('b.xlsx', [srow({ shipped: 120, excess: 5 }), srow({ poNo: 'P2', shipped: 7 })]);
  assert.deepEqual([second.added, second.replaced], [2, 1]);
  const rows = await db.getShippedRows();
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.filter((r) => r.shipDate === '2026-12-01').map((r) => [r.poNo, r.shipped, r.excess]).sort(), [['P1', 120, 5], ['P2', 7, 0]]);
  assert.equal(rows.find((r) => r.shipDate === '2026-12-02').shipped, 50);
  const meta = await db.getShippedMeta();
  assert.equal(meta.uploads.length, 2); assert.equal(meta.uploads[0].fileName, 'b.xlsx');
});

test('column map, style alias and PO correction are remembered', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  await db.saveShippedMap('date|po|qty', { date: 0, po: 1, shipped: 2 });
  await db.saveShippedAlias('gbgoal', 'GOAL BODYMAP');
  await db.saveForecastCorrection('P1', { shippedQty: 1180, excessQty: null, shortQty: 5, reason: 'return counted twice' });
  let meta = await db.getShippedMeta();
  assert.deepEqual(meta.maps['date|po|qty'], { date: 0, po: 1, shipped: 2 });
  assert.equal(meta.aliases.gbgoal, 'GOAL BODYMAP');
  assert.deepEqual(meta.corrections.P1, { shippedQty: 1180, excessQty: null, shortQty: 5, reason: 'return counted twice' });
  await db.saveForecastCorrection('P1', { shippedQty: 1000, excessQty: null, shortQty: null, reason: 'again' });
  assert.equal((await db.getShippedMeta()).corrections.P1.shippedQty, 1000);
  await db.clearForecastCorrection('P1');
  meta = await db.getShippedMeta();
  assert.deepEqual(meta.corrections, {});
});

test('shared extra columns: text and formula, cells, rename, delete', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  const text = await db.saveForecastColumn({ name: 'Remark', kind: 'text' });
  const calc = await db.saveForecastColumn({ name: 'Value left', kind: 'formula', formula: '=[Balance]*[Price/pcs]' });
  await db.saveForecastCell(text.id, 'PADDY PRO', 'hold');
  await db.saveForecastCell(text.id, 'PADDY PRO', 'ok now');
  let r = await db.getForecastColumns();
  assert.deepEqual(r.columns.map((c) => [c.name, c.kind, c.position]), [['Remark', 'text', 1], ['Value left', 'formula', 2]]);
  assert.deepEqual(r.cells, [{ columnId: text.id, styleName: 'PADDY PRO', value: 'ok now' }]);
  await db.saveForecastColumn({ id: calc.id, name: 'Value open', kind: 'formula', formula: '=[Balance]*2' });
  r = await db.getForecastColumns();
  assert.deepEqual([r.columns[1].name, r.columns[1].formula], ['Value open', '=[Balance]*2']);
  await db.saveForecastCell(text.id, 'PADDY PRO', '');
  assert.deepEqual((await db.getForecastColumns()).cells, []);
  await db.deleteForecastColumn(text.id);
  r = await db.getForecastColumns();
  assert.equal(r.columns.length, 1);
});

test('shipped and forecast functions need sign-in', async () => {
  const db = createDemoDb();
  for (const f of [() => db.getShippedRows(), () => db.saveShippedFile('x', []), () => db.getShippedMeta(), () => db.saveShippedMap('s', {}),
    () => db.saveShippedAlias('a', 'b'), () => db.saveForecastCorrection('P', {}), () => db.clearForecastCorrection('P'),
    () => db.getForecastColumns(), () => db.saveForecastColumn({ name: 'x', kind: 'text' }), () => db.deleteForecastColumn('x'), () => db.saveForecastCell('c', 's', 'v')])
    await assert.rejects(f(), /sign in/i);
});

test('line edits: shown on read, survive a re-import, clearable, need a reason', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  await db.saveImport(group(), 'HUGO BOSS');
  const styleId = (await db.getOrder('30003525')).styles[0].id;
  const key = { poNo: '4901977294', colorLabel: undefined };
  const label = (await db.getOrder('30003525')).styles[0].sap_lines[0].color_label;
  const e = { poNo: '4901977294', colorLabel: label ?? '' };
  await assert.rejects(db.saveLineEdit(styleId, { ...e, field: 'net_price', value: '11', reason: ' ' }), /reason/);
  await assert.rejects(db.saveLineEdit(styleId, { ...e, field: 'delivery_date', value: 'soon', reason: 'x' }), /date/i);
  await db.saveLineEdit(styleId, { ...e, field: 'net_price', value: '11', reason: 'buyer agreed' });
  await db.saveLineEdit(styleId, { ...e, field: 'delivery_date', value: '2026-12-30', reason: 'moved' });
  let l = (await db.getOrder('30003525')).styles[0].sap_lines;
  assert.deepEqual(l.map((x) => [x.net_price, x.delivery_date, x._raw.net_price]), [[11, '2026-12-30', 10.25], [11, '2026-12-30', 10.25]]);
  await db.saveImport(group(), 'HUGO BOSS');                       // re-import of the same SAP file
  l = (await db.getOrder('30003525')).styles[0].sap_lines;
  assert.equal(l[0].net_price, 11, 'edit survives re-import');
  await db.clearLineEdit(styleId, e.poNo, e.colorLabel, 'net_price');
  l = (await db.getOrder('30003525')).styles[0].sap_lines;
  assert.equal(l[0].net_price, 10.25); assert.equal(l[0].delivery_date, '2026-12-30');
  void key;
});

test('routine: own tasks, team routine for admins, copy team routine, ticks per week and day', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');                       // the first user is admin
  await db.saveRoutineTask({ title: 'Team: check Today', days: [6, 0, 1, 2, 3, 4], time: '09:00', screen: '#/today' }, { team: true });
  const id = await db.saveRoutineTask({ title: ' Upload buyer file ', days: [0, 3, 5], time: '12:00', screen: '#/shipments' });
  let r = await db.listRoutine();
  assert.deepEqual(r.mine.map((t) => [t.title, t.days]), [['Upload buyer file', [0, 3]]]);
  assert.deepEqual(r.team.map((t) => t.title), ['Team: check Today']);
  await assert.rejects(db.saveRoutineTask({ title: '', days: [0] }), /name and at least one working day/);
  assert.equal(await db.copyTeamRoutine(), 1);
  r = await db.listRoutine();
  assert.equal(r.mine.length, 2);
  await db.setRoutineTick(id, '2026-12-05', 0, true);
  await db.setRoutineTick(id, '2026-12-05', 0, true);   // twice: still one tick
  assert.deepEqual(await db.listRoutineTicks('2026-12-05'), [{ taskId: id, day: 0 }]);
  assert.deepEqual(await db.listRoutineTicks('2026-12-12'), [], 'a new week starts fresh');
  await db.setRoutineTick(id, '2026-12-05', 0, false);
  assert.deepEqual(await db.listRoutineTicks('2026-12-05'), []);
  await db.deleteRoutineTask(id);
  assert.equal((await db.listRoutine()).mine.length, 1);
});

test('pre-production: every style is listed with SO, buyer, qty and ship dates; planner values are saved and cleaned', async () => {
  const db = createDemoDb();
  await db.signIn('me@sfl', 'x');
  await db.saveImport(group(), 'HUGO BOSS');
  let { list, pp } = await db.listPreproduction();
  assert.equal(list.length, 1);
  assert.deepEqual([list[0].so_no, list[0].buyer, list[0].order_qty, list[0].first_ship], ['30003525', 'HUGO BOSS', 30, '2026-12-29']);
  assert.deepEqual(pp, []);
  await db.savePreproduction(list[0].style_id, { operations: ' Emb ', pp_date: '2026-11-24', bogus: 'x' });
  await db.savePreproduction(list[0].style_id, { sample_approval: 'Approved' });
  ({ pp } = await db.listPreproduction());
  assert.deepEqual([pp[0].operations, pp[0].pp_date, pp[0].sample_approval, pp[0].bogus], ['Emb', '2026-11-24', 'Approved', undefined]);
});
