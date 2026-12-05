import test from 'node:test';
import assert from 'node:assert/strict';
import { getOrders, readOrders } from '../src/browser/allOrders.js';

test('reads a few orders at once (at most 3), keeps their order and leaves missing ones out', async () => {
  let running = 0, most = 0;
  const db = { getOrder: async (so) => { running++; most = Math.max(most, running); await new Promise((r) => setTimeout(r, 5)); running--; return so === 'X' ? null : { so_no: so }; } };
  const out = await getOrders(db, ['1', '2', 'X', '3', '4', '5', '6', '7', '8']);
  assert.deepEqual(out.map((o) => o.so_no), ['1', '2', '3', '4', '5', '6', '7', '8']);
  assert.ok(most > 1 && most <= 3, `ran ${most} at once`);
  assert.deepEqual(await getOrders(db, []), []);
});

test('a timed-out order is tried again; one that keeps failing is named, the rest still arrive', async () => {
  const calls = {};
  const db = { getOrder: async (so) => {
    calls[so] = (calls[so] ?? 0) + 1;
    if (so === 'A' && calls[so] < 2) throw new Error('canceling statement due to statement timeout');
    if (so === 'B') throw new Error('canceling statement due to statement timeout');
    return { so_no: so };
  } };
  const r = await readOrders(db, ['A', 'B', 'C'], { wait: 1 });
  assert.deepEqual(r.orders.map((o) => o.so_no), ['A', 'C'], 'A worked on its second try');
  assert.deepEqual(r.failed.map((f) => f.soNo), ['B']);
  assert.equal(calls.B, 3, 'tried three times');
  await assert.rejects(getOrders(db, ['B'], { wait: 1 }), /Could not read SO B/);
});

test('reports progress after each order (for the loading message)', async () => {
  const seen = [];
  await readOrders({ getOrder: async (so) => ({ so_no: so }) }, ['1', '2', '3'], { onProgress: (n, of) => seen.push(`${n}/${of}`) });
  assert.deepEqual(seen, ['1/3', '2/3', '3/3']);
});
