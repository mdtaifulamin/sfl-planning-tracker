import test from 'node:test';
import assert from 'node:assert/strict';
import { RESTORE_TABLES, makeRestoreFile, parseRestoreFile, archiveFileNames } from '../src/lib/archiveFile.js';

const raw = () => ({
  buyerName: 'HUGO BOSS',
  tables: {
    sales_orders: [{ id: 'so1', so_no: '30003525', buyer_id: 'b1' }],
    styles: [{ id: 's1', so_id: 'so1', sap_name: 'PADDY PRO-9102' }],
    fabrics: [{ id: 'f1', style_id: 's1', material: '1500090040', excess: 20 }],
  },
});
const meta = { archivedBy: 'planner@sfl.com', archivedAt: '2026-12-01T10:00:00Z' };

test('restore file round trip keeps every table row; missing tables become empty', () => {
  const parsed = parseRestoreFile(makeRestoreFile(raw(), meta));
  assert.equal(parsed.soNo, '30003525');
  assert.equal(parsed.buyerName, 'HUGO BOSS');
  assert.deepEqual(parsed.tables.fabrics, raw().tables.fabrics);
  assert.deepEqual(parsed.tables.po_items, []);
  assert.equal(parsed.meta.archivedBy, 'planner@sfl.com');
  assert.deepEqual(Object.keys(parsed.tables), RESTORE_TABLES);
});

test('restore file refuses things that are not a valid archive', () => {
  assert.throws(() => parseRestoreFile('not json'), /not a valid/);
  assert.throws(() => parseRestoreFile(JSON.stringify({ format: 'something-else', version: 1 })), /not a Planning Tracker archive/);
  const newer = JSON.parse(makeRestoreFile(raw(), meta)); newer.version = 2;
  assert.throws(() => parseRestoreFile(JSON.stringify(newer)), /newer/);
  const noSo = JSON.parse(makeRestoreFile(raw(), meta)); noSo.tables.sales_orders = [];
  assert.throws(() => parseRestoreFile(JSON.stringify(noSo)), /no sales order/);
});

test('archive file names carry the SO number and the day', () => {
  assert.deepEqual(archiveFileNames('30003525', '2026-12-01'),
    { xlsx: 'SO-30003525_2026-12-01.xlsx', restore: 'SO-30003525_2026-12-01.restore.json' });
});
