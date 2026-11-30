import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffImport } from '../src/lib/importDiff.js';

test('diffImport reports changes without duplicates', () => {
  const a = [{ sapItem: '1', qty: 10 }, { sapItem: '2', qty: 5 }];
  const b = [{ sapItem: '1', qty: 12 }, { sapItem: '3', qty: 7 }];
  const d = diffImport(a, b);
  assert.deepEqual(d.added.map((x) => x.sapItem), ['3']);
  assert.deepEqual(d.removed.map((x) => x.sapItem), ['2']);
  assert.equal(d.changed.length, 1);
  assert.equal(d.changed[0].after.qty, 12);
  assert.deepEqual(diffImport(b, b), { added: [], removed: [], changed: [] });
});

test('diffImport compares only the given fields and a custom key', () => {
  const saved = [{ sap_item: '1', qty: 10, id: 'x', updated_at: 't1' }];
  const incoming = [{ sap_item: '1', qty: 10 }];
  const d = diffImport(saved, incoming, (l) => l.sap_item, ['qty']);
  assert.deepEqual(d, { added: [], removed: [], changed: [] });
});
