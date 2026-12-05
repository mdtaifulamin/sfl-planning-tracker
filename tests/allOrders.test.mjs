import test from 'node:test';
import assert from 'node:assert/strict';
import { getOrders } from '../src/browser/allOrders.js';

test('getOrders reads several orders at once, keeps their order and leaves missing ones out', async () => {
  let running = 0, most = 0;
  const db = { getOrder: async (so) => { running++; most = Math.max(most, running); await new Promise((r) => setTimeout(r, 5)); running--; return so === 'X' ? null : { so_no: so }; } };
  const out = await getOrders(db, ['1', '2', 'X', '3', '4', '5', '6', '7', '8']);
  assert.deepEqual(out.map((o) => o.so_no), ['1', '2', '3', '4', '5', '6', '7', '8']);
  assert.ok(most > 1 && most <= 6, `ran ${most} at once`);
  assert.deepEqual(await getOrders(db, []), []);
});
