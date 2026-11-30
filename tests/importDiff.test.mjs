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

import { mergeCorrections } from '../src/lib/importDiff.js';
test('mergeCorrections keeps manual values', () => {
  const m = mergeCorrections([{ key: '00010|001|S', qty: 120, readQty: 113 }],
    [{ key: '00010|001|S', readQty: 113 }, { key: '00010|001|M', readQty: 135 }]);
  assert.deepEqual(m.find((x) => x.key === '00010|001|S'), { key: '00010|001|S', qty: 120, readQty: 113, kept: true });
  assert.deepEqual(m.find((x) => x.key === '00010|001|M'), { key: '00010|001|M', qty: 135, readQty: 135, kept: false });
});
test('mergeCorrections with replace drops corrections', () => {
  const m = mergeCorrections([{ key: 'k', qty: 120, readQty: 113 }], [{ key: 'k', readQty: 113 }], true);
  assert.deepEqual(m, [{ key: 'k', qty: 113, readQty: 113, kept: false }]);
});
