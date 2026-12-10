import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BACKUP_TABLES, backupFile, backupSheets } from '../src/lib/backup.js';

test('backup: the file has the date, row counts and all tables; the Excel has one sheet per table', () => {
  const tables = { buyers: [{ id: 1, name: 'HUGO BOSS', address_map: { a: 'Germany' } }], flags: [] };
  const f = backupFile(tables, '2026-12-10');
  assert.deepEqual([f.made, f.counts], ['2026-12-10', { buyers: 1, flags: 0 }]);
  assert.equal(f.tables, tables);
  const s = backupSheets(tables);
  assert.deepEqual(s.buyers, [['id', 'name', 'address_map'], [1, 'HUGO BOSS', '{"a":"Germany"}']]);
  assert.deepEqual(s.flags, [['(empty)']]);
  assert.ok(BACKUP_TABLES.includes('store_stock') && BACKUP_TABLES.includes('sales_orders'));
});
