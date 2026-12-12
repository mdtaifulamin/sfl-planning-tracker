// chartMath.js — the arithmetic behind the custom report charts, as plain data (no DOM): number scales, "nice" axis ticks,
// category label layout (flat, slanted or every n-th), the "Others" bucket, stacking, and the full geometry of bar, stacked bar,
// line, donut and flow charts (every rectangle, point, arc and label with its position). chartSvg.js only turns this into SVG.
// Input: the runChart / runFlow models of engine.js ({categories, series:[{key,label,values}], others, unit} / [{key,label,value,pctOfFirst}]).
// Blank (null), DIV0 ('–') and "mixed units" values are not drawn; they show as "–" or nothing in the labels.
// Depends on: nothing. Used by: src/browser/chartSvg.js, tests/customReports.chartMath.test.mjs.

/** The six chart colours (each ≥ 4.5:1 against white). styles.css carries the same values as --chart-1 … --chart-6. */
export const CHART_COLORS = ['#1f4e79', '#b54708', '#2e7d32', '#6a4c93', '#0f6e75', '#9c2a6b'];
export const MAX_CATEGORIES = 12;   // bar / stacked / line: at most 12 categories, the rest go into "Others"
export const MAX_SLICES = 6;        // donut: at most 6 slices, otherwise we suggest a bar chart
export const OTHERS = 'Others';
const FONT = 12;                    // label size in SVG units (the chart is drawn at its real pixel width, so 12 = 12px)
const SMALL = 11;                   // value labels on bars and points
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** a drawable number, or null for blank / DIV0 / "mixed units" / text */
export const toNumber = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const isDiv0 = (v) => v !== null && typeof v === 'object' && String(v) === '–';
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

// ---------- numbers as text ----------

/** 1234567 → '1.2M', 12500 → '12.5k', 950 → '950', 0.25 (pct) → '25%' */
export function shortNumber(v, fmt) {
  if (isDiv0(v)) return '–';
  const n = toNumber(v);
  if (n === null) return '';
  if (fmt === 'pct') return `${trim(n * 100, Math.abs(n) < 0.1 ? 1 : 0)}%`;
  const a = Math.abs(n);
  if (a >= 1e9) return `${trim(n / 1e9, 1)}B`;
  if (a >= 1e6) return `${trim(n / 1e6, 1)}M`;
  if (a >= 1e4) return `${trim(n / 1e3, a >= 1e5 ? 0 : 1)}k`;
  return fullNumber(n, a >= 100 || Number.isInteger(n) ? 'int' : 'dec1');
}
const trim = (n, d) => String(round(n, d));

/** the whole number as the table shows it: '12,345' / '12,345.5' / '42.0%' / '–' for DIV0 / '' for blank */
export function fullNumber(v, fmt) {
  if (isDiv0(v)) return '–';
  if (v && typeof v === 'object' && v.mixed) return 'mixed units';
  const n = toNumber(v);
  if (n === null) return '';
  if (fmt === 'pct') return `${(n * 100).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  const d = fmt === 'dec2' ? 2 : fmt === 'dec1' ? 1 : fmt === 'int' ? 0 : (Number.isInteger(n) ? 0 : 2);
  return n.toLocaleString('en-US', { minimumFractionDigits: fmt === 'dec1' || fmt === 'dec2' ? d : 0, maximumFractionDigits: d });
}

/** a category as text: ISO dates become '7-Dec-26', blanks '(blank)' */
export function categoryText(c) {
  if (c === null || c === undefined || c === '') return '(blank)';
  const s = String(c);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? `${Number(m[3])}-${MON[Number(m[2]) - 1]}-${m[1].slice(2)}` : s;
}

/** rough width of a text in SVG units (system UI fonts average ≈ 0.58 em; digits ≈ 0.56 em) */
export const textWidth = (s, size = FONT) => String(s).length * size * 0.58;

/** cut a text to fit maxW, ending with '…' */
export function truncate(s, maxW, size = FONT) {
  s = String(s);
  if (textWidth(s, size) <= maxW) return s;
  const keep = Math.max(1, Math.floor(maxW / (size * 0.58)) - 1);
  return `${s.slice(0, keep)}…`;
}

/** the first value text that fits maxW: the full number, else the short one, else null (no room) */
export function fitNumber(v, maxW, fmt, size = SMALL) {
  const full = fullNumber(v, fmt);
  if (full === '') return null;
  if (textWidth(full, size) <= maxW) return full;
  const short = shortNumber(v, fmt);
  return textWidth(short, size) <= maxW ? short : null;
}

// ---------- scales and ticks ----------

/** step of about `count` ticks over `range`, rounded to 1, 2, 2.5 or 5 × 10^n */
export function niceStep(range, count = 5) {
  if (!(range > 0)) return 1;
  const raw = range / Math.max(1, count);
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

/** axis from min to max that always includes 0, with round ticks: { min, max, step, ticks } */
export function niceTicks(min, max, count = 5) {
  min = Math.min(0, toNumber(min) ?? 0);
  max = Math.max(0, toNumber(max) ?? 0);
  if (min === max) max = 1;
  const step = niceStep(max - min, count);
  const lo = Math.floor(min / step + 1e-9) * step;
  const hi = Math.ceil(max / step - 1e-9) * step;
  const ticks = [];
  for (let t = lo; t <= hi + step / 2; t += step) ticks.push(round(t, 10));
  return { min: round(lo, 10), max: round(hi, 10), step, ticks };
}

/** a linear scale from [d0,d1] to [r0,r1] */
export function scaleLinear([d0, d1], [r0, r1]) {
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  return (v) => r0 + (v - d0) * k;
}

/** n equal bands between start and end; `inner` is the gap as a share of each step */
export function bands(n, start, end, inner = 0.25) {
  const step = n > 0 ? (end - start) / n : 0;
  const width = step * (1 - inner);
  return { step, width, at: (i) => start + i * step + (step - width) / 2, center: (i) => start + i * step + step / 2 };
}

// ---------- categories ----------

/**
 * How the category names under the x axis are laid out in bands `step` wide:
 * 'flat' when all fit, else 'slant' (-40°, cut to 16 characters), showing every `every`-th name when even slanted ones collide.
 * @returns {{ mode:'flat'|'slant', every:number, texts:string[], full:string[], height:number }}
 */
export function labelLayout(labels, step, size = FONT) {
  const full = labels.map(categoryText);
  if (full.every((s) => textWidth(s, size) <= step - 4)) return { mode: 'flat', every: 1, texts: full, full, height: size + 10 };
  const texts = full.map((s) => truncate(s, textWidth('x'.repeat(16), size), size));
  const every = Math.max(1, Math.ceil((size + 3) / Math.max(1, step)));
  const longest = Math.max(...texts.map((s) => textWidth(s, size)), 0);
  return { mode: 'slant', every, texts, full, height: Math.ceil(longest * Math.sin((40 * Math.PI) / 180) + size + 12) };
}

/**
 * Keeps at most `max` categories: the (max-1) biggest by total stay in their order, the rest are added into one "Others"
 * (an "Others" the engine already made is merged into it). Blank / DIV0 values count as 0 in the sums; a bucket of only blanks stays blank.
 * @returns the model with { categories, series, others, hidden } (hidden = how many categories went into Others)
 */
export function othersBucket(model, max = MAX_CATEGORIES) {
  const cats = model.categories ?? [];
  if (cats.length <= max) return { ...model, hidden: model.hidden ?? 0 };
  const total = (i) => model.series.reduce((t, s) => t + Math.abs(toNumber(s.values[i]) ?? 0), 0);
  const idx = cats.map((c, i) => i).filter((i) => cats[i] !== OTHERS);
  const keep = new Set([...idx].sort((a, b) => total(b) - total(a) || a - b).slice(0, max - 1));
  const rest = cats.map((c, i) => i).filter((i) => !keep.has(i));
  const sum = (values) => rest.reduce((t, i) => { const n = toNumber(values[i]); return n === null ? t : (t ?? 0) + n; }, null);
  const kept = [...keep].sort((a, b) => a - b);
  return {
    ...model,
    categories: [...kept.map((i) => cats[i]), OTHERS],
    series: model.series.map((s) => ({ ...s, values: [...kept.map((i) => s.values[i]), sum(s.values)] })),
    others: true,
    hidden: rest.length - (cats.includes(OTHERS) ? 1 : 0) + (model.hidden ?? 0),
  };
}

/** for stacked bars: per series, per category, the [from, to] of its piece; positives stack up from 0, negatives down */
export function stackExtents(series, n) {
  const up = Array(n).fill(0), down = Array(n).fill(0);
  const pieces = series.map((s) => Array.from({ length: n }, (_, i) => {
    const v = toNumber(s.values[i]);
    if (v === null || v === 0) return null;
    if (v > 0) { const from = up[i]; up[i] += v; return [from, up[i]]; }
    const from = down[i]; down[i] += v; return [from, down[i]];
  }));
  return { pieces, up, down, totals: up.map((u, i) => round(u + down[i], 10)), min: Math.min(0, ...down), max: Math.max(0, ...up) };
}

// ---------- shared frame (axes) ----------

function frame(model, { width, height, min, max }) {
  const n = model.categories.length;
  const axis = niceTicks(min, max, height < 240 ? 4 : 5);
  const tickTexts = axis.ticks.map((t) => shortNumber(t, model.fmt));
  const left = Math.ceil(Math.max(...tickTexts.map((s) => textWidth(s, SMALL)), 10) + 10);
  const right = 10, top = 22;
  const step = (width - left - right) / Math.max(1, n);
  const lab = labelLayout(model.categories, step);
  const bottom = lab.height;
  const plot = { x: left, y: top, w: Math.max(10, width - left - right), h: Math.max(40, height - top - bottom) };
  const y = scaleLinear([axis.min, axis.max], [plot.y + plot.h, plot.y]);
  const ticks = axis.ticks.map((t, i) => ({ value: t, y: round(y(t)), text: tickTexts[i] }));
  const band = bands(n, plot.x, plot.x + plot.w);
  const xLabels = lab.texts.map((text, i) => ({ text, full: lab.full[i], x: round(band.center(i)), y: plot.y + plot.h + 16, show: i % lab.every === 0, slant: lab.mode === 'slant' }));
  return { n, axis, plot, y, ticks, band, xLabels, zeroY: round(y(0)) };
}

const emptyOf = (model) => !model?.categories?.length || !model.series?.length
  || model.series.every((s) => s.values.every((v) => toNumber(v) === null));

/**
 * Bar chart (grouped side by side) or stacked bar chart.
 * @returns {{ empty?:true, width, height, plot, ticks, zeroY, xLabels, bars:[{series,cat,x,y,w,h,value,text,label?:{x,y,text}}], totals?:[{x,y,text}] }}
 */
export function barGeometry(model, { width = 640, height = 300, stacked = false } = {}) {
  model = othersBucket(model);
  if (emptyOf(model)) return { empty: true, width, height, model };
  const ns = model.series.length, n = model.categories.length;
  const st = stacked ? stackExtents(model.series, n) : null;
  const all = model.series.flatMap((s) => s.values.map(toNumber)).filter((v) => v !== null);
  const f = frame(model, { width, height, min: stacked ? st.min : Math.min(0, ...all), max: stacked ? st.max : Math.max(0, ...all) });
  const bars = [];
  const totals = [];
  for (let i = 0; i < n; i++) {
    const x0 = f.band.at(i);
    if (stacked) {
      model.series.forEach((s, si) => {
        const p = st.pieces[si][i];
        if (!p) return;
        const ya = f.y(p[0]), yb = f.y(p[1]);
        const bar = { series: si, cat: i, x: round(x0), y: round(Math.min(ya, yb)), w: round(f.band.width), h: round(Math.abs(ya - yb)), value: s.values[i], text: fullNumber(s.values[i], s.fmt ?? model.fmt) };
        const t = bar.h >= SMALL + 4 ? fitNumber(s.values[i], bar.w - 4, s.fmt ?? model.fmt) : null;
        if (t) bar.label = { x: round(x0 + bar.w / 2), y: round(bar.y + bar.h / 2 + SMALL / 2 - 1), text: t, inside: true };
        bars.push(bar);
      });
      const tot = st.totals[i];
      const any = model.series.some((s) => toNumber(s.values[i]) !== null);
      const t = any ? fitNumber(tot, f.band.step - 2, model.fmt) : null;
      if (t) totals.push({ x: round(f.band.center(i)), y: round(tot >= 0 ? f.y(st.up[i]) - 5 : f.y(st.down[i]) + SMALL + 3), text: t, cat: i });
    } else {
      const w = f.band.width / ns;
      model.series.forEach((s, si) => {
        const v = toNumber(s.values[i]);
        if (v === null) return;
        const yv = f.y(v);
        const bar = { series: si, cat: i, x: round(x0 + si * w), y: round(Math.min(yv, f.zeroY)), w: round(Math.max(1, w - (ns > 1 ? 1 : 0))), h: round(Math.max(v === 0 ? 0 : 1, Math.abs(yv - f.zeroY))), value: s.values[i], text: fullNumber(s.values[i], s.fmt ?? model.fmt) };
        const t = fitNumber(v, w + 2, s.fmt ?? model.fmt);
        if (t) bar.label = { x: round(bar.x + bar.w / 2), y: round(v >= 0 ? bar.y - 4 : bar.y + bar.h + SMALL + 2), text: t };
        bars.push(bar);
      });
    }
  }
  return { width, height, plot: f.plot, ticks: f.ticks, zeroY: f.zeroY, xLabels: f.xLabels, bars, totals, model };
}

/**
 * Line chart: one line per series through the category centres; a blank value breaks the line.
 * Value labels are shown when they fit (all series up to 2, else the last point of each line).
 * @returns {{ empty?:true, width, height, plot, ticks, zeroY, xLabels, lines:[{series, segments:[[{x,y}]], points:[{x,y,cat,value,text,label?}]}] }}
 */
export function lineGeometry(model, { width = 640, height = 300 } = {}) {
  model = othersBucket(model);
  if (emptyOf(model)) return { empty: true, width, height, model };
  const all = model.series.flatMap((s) => s.values.map(toNumber)).filter((v) => v !== null);
  const f = frame(model, { width, height, min: Math.min(0, ...all), max: Math.max(0, ...all) });
  const ns = model.series.length;
  const lines = model.series.map((s, si) => {
    const segments = [];
    let seg = null;
    const points = [];
    s.values.forEach((raw, i) => {
      const v = toNumber(raw);
      if (v === null) { seg = null; return; }
      const p = { x: round(f.band.center(i)), y: round(f.y(v)), cat: i, value: raw, text: fullNumber(raw, s.fmt ?? model.fmt) };
      if (!seg) segments.push(seg = []);
      seg.push({ x: p.x, y: p.y });
      points.push(p);
    });
    const labelAll = ns <= 2;
    points.forEach((p, k) => {
      if (!labelAll && k !== points.length - 1) return;
      const t = fitNumber(p.value, f.band.step - 2, s.fmt ?? model.fmt);
      if (t) p.label = { x: p.x, y: si === 1 ? p.y + SMALL + 6 : p.y - 8, text: t };
    });
    return { series: si, segments, points };
  });
  return { width, height, plot: f.plot, ticks: f.ticks, zeroY: f.zeroY, xLabels: f.xLabels, lines, model };
}

/** SVG path of a ring piece from angle a0 to a1 (radians, 0 = 12 o'clock, clockwise), outer radius r, inner ri */
export function arcPath(cx, cy, r, ri, a0, a1) {
  const pt = (rad, a) => `${round(cx + rad * Math.sin(a))} ${round(cy - rad * Math.cos(a))}`;
  if (a1 - a0 >= 2 * Math.PI - 1e-9) {   // a full ring: two halves (an arc cannot start and end at the same point)
    return `M${pt(r, 0)}A${r} ${r} 0 1 1 ${pt(r, Math.PI)}A${r} ${r} 0 1 1 ${pt(r, 0)}Z`
      + `M${pt(ri, 0)}A${ri} ${ri} 0 1 0 ${pt(ri, Math.PI)}A${ri} ${ri} 0 1 0 ${pt(ri, 0)}Z`;
  }
  const big = a1 - a0 > Math.PI ? 1 : 0;
  return `M${pt(r, a0)}A${r} ${r} 0 ${big} 1 ${pt(r, a1)}L${pt(ri, a1)}A${ri} ${ri} 0 ${big} 0 ${pt(ri, a0)}Z`;
}

/**
 * Donut of the first series: at most 6 slices, positive values only (otherwise { ok:false, reason } suggests a bar chart).
 * Each slice carries its share as text; slices big enough also carry it on the ring.
 * @returns {{ ok:true, width, height, cx, cy, r, ri, total, totalText, slices:[{cat,label,value,pct,pctText,valueText,path,a0,a1,tag?:{x,y,text}}] } | { ok:false, reason }}
 */
export function donutGeometry(model, { width = 320, fmt } = {}) {
  const s = model?.series?.[0];
  const cats = model?.categories ?? [];
  if (!s || !cats.length) return { ok: false, reason: 'No data to show.' };
  if (cats.length > MAX_SLICES) return { ok: false, reason: `${cats.length} slices – a donut shows at most ${MAX_SLICES}. Show it as a bar chart instead.`, suggest: 'bar' };
  const values = cats.map((c, i) => toNumber(s.values[i]));
  if (values.some((v) => v !== null && v < 0)) return { ok: false, reason: 'A donut cannot show values below zero. Show it as a bar chart instead.', suggest: 'bar' };
  const total = values.reduce((t, v) => t + (v ?? 0), 0);
  if (!(total > 0)) return { ok: false, reason: 'Nothing to show: every value is zero or blank.' };
  fmt ??= s.fmt ?? model.fmt;
  const size = Math.min(width, 280);
  const cx = size / 2, cy = size / 2, r = size / 2 - 4, ri = round(r * 0.58);
  let a = 0;
  const slices = cats.map((c, i) => {
    const v = values[i] ?? 0;
    const pct = v / total;
    const a0 = a, a1 = a + pct * 2 * Math.PI;
    a = a1;
    const slice = { cat: i, label: categoryText(c), value: s.values[i], pct, pctText: `${round(pct * 100, 1).toFixed(1)}%`, valueText: fullNumber(s.values[i], fmt), a0, a1, path: v > 0 ? arcPath(cx, cy, r, ri, a0, a1) : null };
    if (a1 - a0 >= 0.42) {
      const mid = (a0 + a1) / 2, rm = (r + ri) / 2;
      slice.tag = { x: round(cx + rm * Math.sin(mid)), y: round(cy - rm * Math.cos(mid) + 4), text: `${Math.round(pct * 100)}%` };
    }
    return slice;
  });
  return { ok: true, width: size, height: size, cx, cy, r, ri, total, totalText: fitNumber(total, ri * 1.7, fmt, 16) ?? shortNumber(total, fmt), slices };
}

/**
 * Flow diagram: stage boxes joined by arrows, each with its value and % of the first stage, and a bar filled to that share.
 * Side by side when every box gets ≥ 110 units, otherwise one under the other (phones).
 * @param stages runFlow model [{key,label,value,pctOfFirst}]
 */
export function flowGeometry(stages, { width = 640, fmt } = {}) {
  const n = stages?.length ?? 0;
  if (!n) return { empty: true, width, height: 60, boxes: [], arrows: [] };
  const gap = 26;
  const across = (width - (n - 1) * gap) / n >= 110;
  const boxW = across ? (width - (n - 1) * gap) / n : Math.min(width, 420);
  const boxH = across ? 96 : 74;
  const boxes = stages.map((s, i) => {
    const x = across ? i * (boxW + gap) : 0;
    const y = across ? 0 : i * (boxH + gap);
    const share = toNumber(s.pctOfFirst);
    const pctText = isDiv0(s.pctOfFirst) ? '–' : share === null ? '' : `${(share * 100).toLocaleString('en-US', { maximumFractionDigits: 1 })}%`;
    return {
      key: s.key, x: round(x), y: round(y), w: round(boxW), h: boxH,
      label: truncate(s.label, boxW - 20, FONT), fullLabel: s.label,
      valueText: fullNumber(s.value, fmt) || '–', value: s.value,
      pct: share, pctText: i === 0 && pctText ? '100% (first stage)' : pctText ? `${pctText} of first` : '',
      fill: { x: round(x + 10), y: round(y + boxH - 16), w: round(Math.max(0, Math.min(1, share ?? 0)) * (boxW - 20)), full: round(boxW - 20), h: 6 },
    };
  });
  const arrows = boxes.slice(1).map((b, i) => {
    const a = boxes[i];
    return across
      ? { x1: round(a.x + a.w + 3), y1: round(a.y + boxH / 2), x2: round(b.x - 3), y2: round(b.y + boxH / 2) }
      : { x1: round(a.x + a.w / 2), y1: round(a.y + boxH + 3), x2: round(b.x + b.w / 2), y2: round(b.y - 3) };
  });
  return { across, width: across ? width : boxW, height: across ? boxH : n * boxH + (n - 1) * gap, boxes, arrows };
}

// ---------- colour check ----------

/** WCAG contrast ratio of two '#rrggbb' colours */
export function contrastRatio(a, b) {
  const lum = (h) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
