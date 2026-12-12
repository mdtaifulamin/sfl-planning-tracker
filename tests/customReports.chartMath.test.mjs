// Tests of src/lib/customReports/chartMath.js: scales, ticks, number text, label layout, the Others bucket, stacking and the
// geometry of bar / stacked / line / donut / flow charts, plus the chart colours (contrast, same values as styles.css).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CHART_COLORS, MAX_CATEGORIES, OTHERS, toNumber, shortNumber, fullNumber, categoryText, textWidth, truncate, fitNumber,
  niceStep, niceTicks, scaleLinear, bands, labelLayout, othersBucket, stackExtents, barGeometry, lineGeometry, arcPath,
  donutGeometry, flowGeometry, contrastRatio,
} from '../src/lib/customReports/chartMath.js';

// the engine's DIV0 sentinel (src/lib/formula.js): a frozen object whose text is '–'
const DIV0 = Object.freeze({ toString: () => '–' });
const model = (cats, ...series) => ({ categories: cats, series: series.map((values, i) => ({ key: `s${i}`, label: `Series ${i}`, values })), others: false });
const close = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test('toNumber: numbers only; blank, DIV0, mixed units and text are not drawn', () => {
  assert.equal(toNumber(5), 5);
  assert.equal(toNumber(0), 0);
  for (const v of [null, undefined, '', '5', DIV0, { mixed: true }, NaN, Infinity]) assert.equal(toNumber(v), null);
});

test('number text: full with thousands, short with k/M, pct, DIV0 → –, blank → empty', () => {
  assert.equal(fullNumber(12345), '12,345');
  assert.equal(fullNumber(12345.678), '12,345.68');
  assert.equal(fullNumber(2, 'dec1'), '2.0');
  assert.equal(fullNumber(0.4237, 'pct'), '42.4%');
  assert.equal(fullNumber(0), '0');
  assert.equal(fullNumber(DIV0), '–');
  assert.equal(fullNumber(null), '');
  assert.equal(fullNumber({ mixed: true }), 'mixed units');
  assert.equal(shortNumber(950), '950');
  assert.equal(shortNumber(12500), '12.5k');
  assert.equal(shortNumber(250000), '250k');
  assert.equal(shortNumber(1234567), '1.2M');
  assert.equal(shortNumber(-15000), '-15k');
  assert.equal(shortNumber(0.25, 'pct'), '25%');
  assert.equal(shortNumber(DIV0), '–');
});

test('category text: ISO dates as 7-Dec-26, blank as (blank)', () => {
  assert.equal(categoryText('2026-12-07'), '7-Dec-26');
  assert.equal(categoryText(null), '(blank)');
  assert.equal(categoryText(''), '(blank)');
  assert.equal(categoryText('UK'), 'UK');
});

test('truncate and fitNumber keep text inside the room it has', () => {
  assert.equal(truncate('Short', 100), 'Short');
  const t = truncate('A very long category name indeed', 60);
  assert.ok(t.endsWith('…') && textWidth(t) <= 60 + 12 * 0.58);
  assert.equal(fitNumber(123456, 200), '123,456');
  assert.equal(fitNumber(123456, 30), '123k');
  assert.equal(fitNumber(123456, 5), null);
  assert.equal(fitNumber(null, 100), null);
});

test('niceStep and niceTicks: round steps, always include 0, cover the data', () => {
  assert.equal(niceStep(100, 5), 20);
  assert.equal(niceStep(1000, 4), 250);
  assert.equal(niceStep(7, 5), 2);
  const a = niceTicks(0, 937);
  assert.equal(a.min, 0);
  assert.ok(a.max >= 937 && a.ticks.includes(0));
  assert.deepEqual(a.ticks, [0, 200, 400, 600, 800, 1000]);
  const b = niceTicks(-120, 480);
  assert.ok(b.min <= -120 && b.max >= 480 && b.ticks.includes(0));
  const c = niceTicks(0, 0);
  assert.deepEqual([c.min, c.max], [0, 1]);
  const d = niceTicks(0, 0.37, 4);
  assert.ok(d.ticks.every((t) => Math.round(t * 1e6) === t * 1e6), 'no float noise in ticks');
});

test('scaleLinear and bands', () => {
  const y = scaleLinear([0, 100], [200, 0]);
  assert.equal(y(0), 200); assert.equal(y(50), 100); assert.equal(y(100), 0);
  const b = bands(4, 0, 400, 0.25);
  assert.equal(b.step, 100); assert.equal(b.width, 75); assert.equal(b.at(0), 12.5); assert.equal(b.center(3), 350);
});

test('labelLayout: flat when names fit, slanted and cut when not, every n-th when bands are too thin', () => {
  const flat = labelLayout(['UK', 'PK', 'DE'], 80);
  assert.equal(flat.mode, 'flat');
  assert.deepEqual(flat.texts, ['UK', 'PK', 'DE']);
  const slant = labelLayout(['A long country name', 'Another long name'], 40);
  assert.equal(slant.mode, 'slant');
  assert.ok(slant.texts[0].endsWith('…'));
  assert.equal(slant.full[0], 'A long country name');
  assert.ok(slant.height > flat.height);
  const dense = labelLayout(Array.from({ length: 12 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`), 8);
  assert.ok(dense.every > 1);
});

test('othersBucket: at most 12 categories, top 11 by total in their order + Others; sums are kept', () => {
  const cats = Array.from({ length: 15 }, (_, i) => `C${i}`);
  const vals = cats.map((_, i) => (i + 1) * 10);   // C14 biggest … C0 smallest
  const m = othersBucket(model(cats, vals, vals.map((v) => v / 10)));
  assert.equal(m.categories.length, MAX_CATEGORIES);
  assert.equal(m.categories.at(-1), OTHERS);
  assert.deepEqual(m.categories.slice(0, 11), cats.slice(4));       // the 11 biggest, in their original order
  assert.equal(m.series[0].values.at(-1), 10 + 20 + 30 + 40);
  const sum = (a) => a.reduce((t, v) => t + v, 0);
  assert.equal(sum(m.series[0].values), sum(vals));
  assert.equal(sum(m.series[1].values), sum(vals) / 10);
  assert.equal(m.others, true);
  assert.equal(m.hidden, 4);
  assert.deepEqual(othersBucket(m).categories, m.categories, 'running it again changes nothing');
  const small = model(['A', 'B'], [1, 2]);
  assert.deepEqual(othersBucket(small).categories, ['A', 'B']);
});

test('othersBucket merges an Others the engine already made, and blank-only buckets stay blank', () => {
  const cats = [...Array.from({ length: 12 }, (_, i) => `C${i}`), OTHERS];
  const vals = [...cats.slice(0, 12).map((_, i) => 100 - i), 7];
  const m = othersBucket(model(cats, vals, cats.map(() => null)));
  assert.equal(m.categories.length, 12);
  assert.equal(m.series[0].values.at(-1), 89 + 7);
  assert.equal(m.series[1].values.at(-1), null);
});

test('stackExtents: positives stack up, negatives down, blanks and DIV0 skipped', () => {
  const st = stackExtents([{ values: [10, -5, null] }, { values: [20, -5, DIV0] }], 3);
  assert.deepEqual(st.pieces[0][0], [0, 10]);
  assert.deepEqual(st.pieces[1][0], [10, 30]);
  assert.deepEqual(st.pieces[1][1], [-5, -10]);
  assert.equal(st.pieces[0][2], null);
  assert.deepEqual(st.totals, [30, -10, 0]);
  assert.deepEqual([st.min, st.max], [-10, 30]);
});

test('barGeometry: heights in proportion, bars start at the zero line, inside the plot, values written above', () => {
  const g = barGeometry(model(['W49', 'W50', 'W51'], [100, 200, 0]), { width: 640, height: 300 });
  assert.equal(g.bars.length, 3);
  const [a, b, c] = g.bars;
  close(b.h, 2 * a.h, 0.05);
  assert.equal(c.h, 0);
  for (const bar of g.bars) {
    close(bar.y + bar.h, g.zeroY, 0.02);
    assert.ok(bar.x >= g.plot.x && bar.x + bar.w <= g.plot.x + g.plot.w + 0.01);
    assert.ok(bar.y >= g.plot.y - 0.01);
  }
  assert.equal(a.label.text, '100');
  assert.ok(a.label.y < a.y);
  assert.equal(b.text, '200');
});

test('barGeometry: negatives hang below zero; DIV0 and blank make no bar; grouped series sit side by side', () => {
  const g = barGeometry(model(['A', 'B', 'C'], [50, -25, DIV0], [10, null, 5]), { width: 640, height: 300 });
  const neg = g.bars.find((b) => b.series === 0 && b.cat === 1);
  close(neg.y, g.zeroY, 0.02);
  assert.ok(neg.label.y > neg.y + neg.h);
  assert.ok(!g.bars.some((b) => b.series === 0 && b.cat === 2));
  assert.ok(!g.bars.some((b) => b.series === 1 && b.cat === 1));
  const a0 = g.bars.find((b) => b.series === 0 && b.cat === 0), a1 = g.bars.find((b) => b.series === 1 && b.cat === 0);
  assert.ok(a1.x >= a0.x + a0.w - 0.01, 'second series to the right of the first');
});

test('barGeometry stacked: pieces touch, the stack height is the total, the total is written on top', () => {
  const g = barGeometry(model(['A', 'B'], [100, 50], [300, 50]), { width: 640, height: 300, stacked: true });
  const a0 = g.bars.find((b) => b.series === 0 && b.cat === 0), a1 = g.bars.find((b) => b.series === 1 && b.cat === 0);
  close(a1.y + a1.h, a0.y, 0.02);
  close(a0.h * 3, a1.h, 0.05);
  assert.deepEqual(g.totals.map((t) => t.text), ['400', '100']);
  assert.ok(g.totals[0].y < a1.y);
});

test('barGeometry on a phone width keeps 11–12px text and slants long names; empty models say so', () => {
  const cats = ['United Kingdom', 'Germany Sea', 'Netherlands', 'Pakistan Air', 'Sweden', 'Japan'];
  const g = barGeometry(model(cats, [1, 2, 3, 4, 5, 6]), { width: 340, height: 260 });
  assert.ok(g.xLabels.every((l) => l.slant));
  assert.ok(g.plot.h >= 40);
  assert.equal(barGeometry(model(['A'], [null]), {}).empty, true);
  assert.equal(barGeometry({ categories: [], series: [] }, {}).empty, true);
});

test('lineGeometry: one point per value, a blank breaks the line, labels for up to 2 series', () => {
  const g = lineGeometry(model(['A', 'B', 'C', 'D'], [10, 20, null, 40], [5, 5, 5, 5]), { width: 640, height: 300 });
  const [l0, l1] = g.lines;
  assert.equal(l0.points.length, 3);
  assert.equal(l0.segments.length, 2);
  assert.ok(l0.points.every((p) => p.label));
  assert.ok(l1.points[0].label.y > l1.points[0].y, 'second series labels sit under the points');
  const three = lineGeometry(model(['A', 'B'], [1, 2], [3, 4], [5, 6]), { width: 640 });
  assert.ok(three.lines.every((l) => !l.points[0].label && l.points[1].label), 'with 3+ series only the last point is labelled');
});

test('donutGeometry: angles add to a full turn, shares add to 100%, slices big enough carry their %', () => {
  const g = donutGeometry(model(['UK', 'DE', 'PK'], [50, 30, 20]));
  assert.equal(g.ok, true);
  close(g.slices.at(-1).a1, 2 * Math.PI, 1e-9);
  close(g.slices.reduce((t, s) => t + s.pct, 0), 1, 1e-9);
  assert.deepEqual(g.slices.map((s) => s.pctText), ['50.0%', '30.0%', '20.0%']);
  assert.equal(g.slices[0].tag.text, '50%');
  assert.equal(g.totalText, '100');
  assert.ok(g.slices.every((s) => s.path.startsWith('M')));
});

test('donutGeometry: more than 6 slices or negatives suggest a bar chart; all zero says nothing to show', () => {
  const seven = donutGeometry(model(['a', 'b', 'c', 'd', 'e', 'f', 'g'], [1, 1, 1, 1, 1, 1, 1]));
  assert.equal(seven.ok, false);
  assert.equal(seven.suggest, 'bar');
  assert.match(seven.reason, /at most 6/);
  assert.equal(donutGeometry(model(['a', 'b'], [5, -1])).suggest, 'bar');
  assert.equal(donutGeometry(model(['a'], [0])).ok, false);
  const one = donutGeometry(model(['a', 'b'], [5, null]));
  assert.equal(one.slices[1].path, null, 'a blank slice is not drawn');
  assert.match(arcPath(50, 50, 40, 20, 0, 2 * Math.PI), /Z.*Z/, 'a full ring is drawn as two halves');
});

test('flowGeometry: boxes side by side on a wide screen, one under the other on a phone; % of the first stage', () => {
  const stages = [
    { key: 'qty', label: 'Order qty', value: 1000, pctOfFirst: 1 },
    { key: 'cut', label: 'Cut', value: 800, pctOfFirst: 0.8 },
    { key: 'sew', label: 'Sewing input', value: 450, pctOfFirst: 0.45 },
  ];
  const wide = flowGeometry(stages, { width: 640 });
  assert.equal(wide.across, true);
  assert.equal(wide.boxes.length, 3);
  assert.equal(wide.arrows.length, 2);
  assert.ok(wide.boxes[1].x > wide.boxes[0].x + wide.boxes[0].w);
  assert.deepEqual(wide.boxes.map((b) => b.valueText), ['1,000', '800', '450']);
  assert.deepEqual(wide.boxes.map((b) => b.pctText), ['100% (first stage)', '80% of first', '45% of first']);
  close(wide.boxes[1].fill.w / wide.boxes[1].fill.full, 0.8);
  const phone = flowGeometry([...stages, { key: 'x', label: 'Print out', value: 10, pctOfFirst: 0.01 }, { key: 'y', label: 'Emb out', value: 5, pctOfFirst: 0.005 }], { width: 340 });
  assert.equal(phone.across, false);
  assert.ok(phone.boxes[1].y > phone.boxes[0].y + phone.boxes[0].h);
  assert.ok(phone.boxes.every((b) => b.w <= 340));
  const zero = flowGeometry([{ key: 'a', label: 'A', value: 0, pctOfFirst: null }, { key: 'b', label: 'B', value: 5, pctOfFirst: DIV0 }], { width: 640 });
  assert.equal(zero.boxes[1].pctText, '– of first');
  assert.equal(flowGeometry([], {}).empty, true);
});

test('chart colours: each ≥ 4.5:1 on white, six different ones, and styles.css carries the same values', () => {
  assert.equal(new Set(CHART_COLORS).size, 6);
  for (const c of CHART_COLORS) assert.ok(contrastRatio(c, '#ffffff') >= 4.5, `${c} contrast ${contrastRatio(c, '#ffffff').toFixed(2)}`);
  const css = fs.readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  CHART_COLORS.forEach((c, i) => assert.match(css, new RegExp(`--chart-${i + 1}: ${c};`), `--chart-${i + 1}`));
  assert.match(css, /\.sr-only \{/);
});
