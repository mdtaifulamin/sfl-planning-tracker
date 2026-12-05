import test from 'node:test';
import assert from 'node:assert/strict';
import { receivedLog, receivedLogLayout, quickRange } from '../src/lib/fabricReceivedLog.js';

const r = (o) => ({ date: '2026-12-02', soNo: '30003398', style: 'C-PARRIS 01', material: 'F100', description: 'Single jersey', color: 'NAVY', unit: 'KG', batch: 'B1', movement: '101', qty: 100, ...o });
const rows = [
  r({}), r({ material: 'F200', qty: 50.5 }), r({ date: '2026-12-01', style: 'C-TAUT 08', qty: 30 }),
  r({ date: '2026-12-02', qty: -20, movement: '102' }), r({ date: '2026-12-03', unit: 'M', qty: 12 }),
];

test('groups receipts by day, newest first, with day and grand totals per unit', () => {
  const log = receivedLog(rows);
  assert.deepEqual(log.days.map((d) => d.date), ['2026-12-03', '2026-12-02', '2026-12-01']);
  const d2 = log.days[1];
  assert.equal(d2.rows.length, 3);
  assert.deepEqual(d2.totals, { KG: 130.5 }, 'a 102 return (negative in SAP) is subtracted');
  assert.deepEqual(log.totals, { KG: 160.5, M: 12 });
  assert.equal(log.count, 5);
  assert.equal(log.dayCount, 3);
  assert.deepEqual(d2.rows.map((x) => x.material), ['F100', 'F100', 'F200'], 'inside a day: SO, style, fabric');
});

test('search matches SO (also the short number), style, fabric, colour or batch, any case', () => {
  assert.equal(receivedLog(rows, { search: 'taut' }).count, 1);
  assert.equal(receivedLog(rows, { search: '3398' }).count, 5);
  assert.equal(receivedLog(rows, { search: 'f200' }).count, 1);
  assert.equal(receivedLog(rows, { search: 'zzz' }).days.length, 0);
});

test('quick ranges', () => {
  assert.deepEqual(quickRange('today', '2026-12-05'), { from: '2026-12-05', to: '2026-12-05' });
  assert.deepEqual(quickRange('7d', '2026-12-05'), { from: '2026-11-29', to: '2026-12-05' });
  assert.deepEqual(quickRange('month', '2026-12-05'), { from: '2026-12-01', to: '2026-12-05' });
});

test('Excel layout: title, header, each receipt, a total row per day and a grand total', () => {
  const L = receivedLogLayout(receivedLog(rows), { from: '2026-12-01', to: '2026-12-05' });
  assert.match(L.rows[0].values[0], /Fabric received 1 Dec 2026 – 5 Dec 2026/);
  assert.equal(L.rows[1].kind, 'header');
  const totals = L.rows.filter((x) => x.kind === 'total');
  assert.equal(totals.length, 4);
  assert.equal(totals.at(-1).values[0], 'Total');
  assert.equal(L.rows.filter((x) => x.kind === 'line').length, 5);
  assert.equal(L.rows[2].values[0], '2026-12-03');
});
