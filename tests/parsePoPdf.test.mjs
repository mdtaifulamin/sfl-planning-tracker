import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPdfItems } from './helpers.mjs';
import { parsePoPdf } from '../src/lib/parsePoPdf.js';

test('PO 4901977294 header and items', async () => {
  const p = parsePoPdf(await loadPdfItems('po-94.pdf'));
  assert.equal(p.poNo, '4901977294');
  assert.equal(p.createdOn, '2026-10-30');
  assert.equal(p.season, 'S27SU NOS Offprice');
  assert.equal(p.formName, 'Paddy Pro X');
  assert.equal(p.totalQty, 12439);
  assert.equal(p.totalValue, 127499.75);
  assert.deepEqual(p.items.map((i) => i.country), ['Germany', 'China', 'UK', 'Hong Kong', 'Canada', 'USA']);
  const it = p.items[0];
  assert.equal(it.itemNo, '00010');
  assert.equal(it.ihod, '2026-12-29');
  assert.equal(it.styleNo, '50566736');
  assert.match(it.address, /Filderstadt/);
  assert.deepEqual(it.colors[0].sizes, { S: 113, M: 135, L: 346, XL: 329, XXL: 225, XXXL: 153 });
  assert.equal(it.colors[0].price, 10.25);
  assert.equal(it.colors[0].desc, 'Black');
  assert.equal(it.colors.find((c) => c.code === '402').sizes.XS, 12);
  assert.deepEqual(p.warnings, []);
});

test('item spanning pages is merged', async () => {
  const it = parsePoPdf(await loadPdfItems('po-94.pdf')).items[0];
  assert.equal(it.colors.length, 8);
  assert.equal(it.colors.reduce((s, c) => s + c.total, 0), 6523);
});

test('blank size cell stays blank', async () => {
  const p = parsePoPdf(await loadPdfItems('po-92.pdf'));
  assert.deepEqual(p.items[0].colors[0].sizes, { S: 225, M: 428, XL: 438, XXL: 206, XXXL: 93 });
  assert.equal(p.items[0].colors[0].total, 1390);
  assert.equal(p.items[0].ihod, '2027-01-05');
  assert.equal(p.totalValue, 140685.25);
  assert.deepEqual(p.warnings, []);
});

test('single-item PO with extended sizes', async () => {
  const p = parsePoPdf(await loadPdfItems('po-1183.pdf'));
  assert.equal(p.season, 'W27FA Bulk');
  assert.equal(p.items.length, 1);
  assert.equal(p.items[0].country, 'UK');
  assert.equal(p.items[0].ihod, '2027-02-02');
  assert.equal(p.items[0].colors[0].code, '103');
  assert.deepEqual(p.items[0].colors[0].sizes, { S: 4, M: 23, L: 28, XL: 25, XXL: 9, XXXL: 1, '4XL': 8, '5XL': 4, '6XL': 2 });
});

test('remaining POs parse without warnings and totals match', async () => {
  for (const [f, total] of [['po-91.pdf', 6059], ['po-93.pdf', 11009], ['po-92.pdf', 13087]]) {
    const p = parsePoPdf(await loadPdfItems(f));
    assert.deepEqual(p.warnings, [], f);
    const sum = p.items.flatMap((i) => i.colors).reduce((s, c) => s + c.total, 0);
    assert.equal(sum, total, f);
  }
});

test('unknown delivery address produces a warning and null country', async () => {
  const pages = (await loadPdfItems('po-1183.pdf'))
    .map((pg) => pg.map((it) => ({ ...it, str: it.str.replace(/Biggleswade/g, 'Sometown') })));
  const p = parsePoPdf(pages);
  assert.equal(p.items[0].country, null);
  assert.ok(p.warnings.some((w) => /country/i.test(w)));
});

test('PO 4901978576 (two delivery items on ONE page): both items are read, none bleeds into the other', async () => {
  const doc = parsePoPdf(await loadPdfItems('po-8576.pdf'));
  assert.equal(doc.poNo, '4901978576');
  assert.deepEqual(doc.warnings, []);
  assert.deepEqual(doc.items.map((i) => [i.itemNo, i.country]), [['00010', 'Germany'], ['00020', 'UK']]);
  const total = (it) => it.colors.reduce((t, c) => t + c.total, 0);
  assert.equal(total(doc.items[0]), 1961);
  assert.equal(total(doc.items[1]), 83);
  const white = doc.items[1].colors.find((c) => c.code === '100');
  assert.deepEqual(white.sizes, { XS: 7, S: 7, M: 13, L: 8 });          // XL cell is blank in the PDF
  assert.equal(white.total, 35);
  assert.match(doc.items[0].address, /Filderstadt/);
  assert.match(doc.items[1].address, /Biggleswade/);
});

test('PO 4901980518: label text split into pieces, one delivery item continued over several pages', async () => {
  const doc = parsePoPdf(await loadPdfItems('po-0518.pdf'));
  assert.equal(doc.poNo, '4901980518');
  assert.deepEqual(doc.items.map((i) => i.itemNo), ['00010', '00020']);
  assert.deepEqual(doc.items.map((i) => i.country), ['Germany', 'UK']);
  assert.deepEqual(doc.items.map((i) => i.colors.length), [11, 11]);
  assert.deepEqual(doc.items.map((i) => i.ihod), ['2026-12-22', '2026-12-22']);   // date printed as pieces "2" "2" ".12.2026"
  assert.equal(doc.formName, 'C - Parris 80');
  assert.equal(doc.totalValue, 332968.6);
  assert.equal(doc.totalQty, 26218);
  assert.equal(doc.items.flatMap((i) => i.colors).reduce((t, c) => t + c.total, 0), 26218);
  assert.deepEqual(doc.warnings, []);
});
