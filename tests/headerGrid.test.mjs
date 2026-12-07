import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headerGrid } from '../src/lib/headerGrid.js';

test('one header row: one cell per column', () => {
  assert.deepEqual(headerGrid([[{ colSpan: 1, rowSpan: 1 }, { colSpan: 1, rowSpan: 1 }]]), { columns: 2, owner: [[0, 0], [0, 1]] });
});

test('two rows with a band (colspan) above: each column is owned by its lowest single-column cell', () => {
  // [Fabric(2) | Qty(1, rowspan 2)] / [Desc | Unit]
  const g = headerGrid([[{ colSpan: 2, rowSpan: 1 }, { colSpan: 1, rowSpan: 2 }], [{ colSpan: 1, rowSpan: 1 }, { colSpan: 1, rowSpan: 1 }]]);
  assert.deepEqual(g, { columns: 3, owner: [[1, 0], [1, 1], [0, 1]] });
});

test('a column only covered by a wide cell has no owner (no grip there)', () => {
  const g = headerGrid([[{ colSpan: 1, rowSpan: 1 }, { colSpan: 2, rowSpan: 1 }]]);
  assert.deepEqual(g, { columns: 3, owner: [[0, 0], null, null] });
});
