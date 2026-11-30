import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildProgressRows, latestByColor } from '../src/lib/progress.js';

const m = (source, values, o = {}) => ({ source, day: '2026-11-29', styleId: 's1', colorCode: '002', part: null, partName: null, values, ...o });

test('cutting and lowest print part go into one row per style + color + day', () => {
  const rows = buildProgressRows([
    m('cutting', { cut_total: 2616, sew_input_report: 0 }),
    m('printing', { print_in: 765, print_out: 765 }, { part: 'A', partName: 'Moon' }),
    m('printing', { print_in: 700, print_out: 650 }, { part: 'B', partName: 'Sleeve' }),
  ], []);
  assert.equal(rows.length, 1);
  const r = rows[0];
  assert.deepEqual([r.style_id, r.color_code, r.day, r.cut_total, r.sew_input_report, r.print_in, r.print_out], ['s1', '002', '2026-11-29', 2616, 0, 700, 650]);
  assert.deepEqual(r.parts.print, { A: { in: 765, out: 765, name: 'Moon' }, B: { in: 700, out: 650, name: 'Sleeve' } });
});

test('same report twice stores nothing new', () => {
  const first = buildProgressRows([m('cutting', { cut_total: 2616, sew_input_report: 0 })], []);
  assert.deepEqual(buildProgressRows([m('cutting', { cut_total: 2616, sew_input_report: 0 })], first), []);
});

test('a later day stores only fields that changed; parts of the same day are kept', () => {
  const day1 = buildProgressRows([m('cutting', { cut_total: 100, sew_input_report: 0 }), m('embroidery', { emb_in: 50, emb_out: 40 }, { part: 'E' })], []);
  const day2 = buildProgressRows([m('cutting', { cut_total: 100, sew_input_report: 20 }, { day: '2026-11-30' }), m('embroidery', { emb_in: 60, emb_out: 40 }, { part: 'E', day: '2026-11-30' })], day1);
  assert.equal(day2.length, 1);
  assert.equal(day2[0].cut_total, undefined);
  assert.equal(day2[0].sew_input_report, 20);
  assert.equal(day2[0].emb_in, 60);
  assert.equal(day2[0].emb_out, undefined);
  const sameDayPrint = buildProgressRows([m('printing', { print_in: 5, print_out: 5 }, { part: 'P' })], day1);
  assert.deepEqual(Object.keys(sameDayPrint[0].parts).sort(), ['emb', 'print']);
});

test('latestByColor takes each figure from its most recent day', () => {
  const rows = [
    { style_id: 's1', color_code: '002', day: '2026-11-28', cut_total: 90, sew_input: 10, sew_source: 'manual' },
    { style_id: 's1', color_code: '002', day: '2026-11-29', cut_total: 100, print_in: 5 },
  ];
  const l = latestByColor(rows).get('s1|002');
  assert.deepEqual([l.cut_total, l.print_in, l.sew_input, l.sew_source, l.day], [100, 5, 10, 'manual', '2026-11-29']);
});
