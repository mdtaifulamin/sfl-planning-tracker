import { test } from 'node:test';
import assert from 'node:assert/strict';
import { poFabricGrid, posOf } from '../src/lib/poFabric.js';
import { miniOrder } from './helpers.mjs';

test('the POs of an SO, for the picker', () => {
  assert.deepEqual(posOf(miniOrder()), ['P1']);
});

test('one PO: every item and fabric with colour qty, fabric need, received and balance; a total of the fabric (not pieces)', () => {
  const g = poFabricGrid(miniOrder(), 'P1');
  assert.equal(g.name, 'PO P1');
  assert.deepEqual(g.grid[1], ['Style', 'PO', 'Item', 'Country', 'IHOD', 'Color', 'Color qty', 'Unit', 'Fabric', 'Fabric need', 'Received', 'Balance']);
  assert.deepEqual(g.grid[2], ['PADDY PRO', 'P1', '00010', 'Germany', '2026-12-08', '001', 1000, 'KG', 'SD PIQUE (001 BLACK)', 1000, 1000, 0]);
  assert.deepEqual(g.grid.at(-1), ['Total', '', '', '', '', '', 1000, '', '', 1000, 1000, 0]);
  assert.deepEqual(g.meta.map((m) => m.kind), ['title', 'header', 'line', 'total']);
  assert.match(g.grid[0][0], /SO 30003525 · PO P1/);
  assert.deepEqual(poFabricGrid(miniOrder(), 'NOPE').grid.length, 3);   // title, header, total
});
