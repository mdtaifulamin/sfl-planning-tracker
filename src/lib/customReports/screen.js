// customReports/screen.js — the small rules behind the report screens, kept pure so they can be tested: which reports sit on a tab and in what
// order, who may change / delete one, "Move ←/→" as sort changes, the near-duplicate name warning, the "(copy)" name, which reports already
// use a data set ("Search first"), a ▾ column filter turned into report filters, the six formula examples, and the "Data as of" stamp numbers.
// Pure: no screen, no database. Depends on: nothing. Used by: src/browser/reports/* (strip, builder, viewer).

export const MAX_TITLE = 40;

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** the reports of one host tab, in strip order (sort, then the order the store gave) */
export function reportsOnTab(reports, tab) {
  return (reports ?? []).map((r, i) => [r, i]).filter(([r]) => r.tab === tab)
    .sort(([a, ia], [b, ib]) => (a.sort ?? 0) - (b.sort ?? 0) || ia - ib).map(([r]) => r);
}

/** may this profile change the report? an admin always; the owner when ticked "Can build reports" */
export const canEditReport = (report, me, canBuild) => !!me && !!report && (!!me.is_admin || (report.owner === me.user_id && !!canBuild));
/** may this profile delete it? the owner or an admin */
export const canDeleteReport = (report, me) => !!me && !!report && (!!me.is_admin || report.owner === me.user_id);

// typing distance (letters added, dropped or changed)
function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Reports whose name is the same or nearly the same as `title` (case, spaces and signs ignored; 1–2 letters apart; or one name inside the other).
 * @param {string} title @param {object[]} reports @param {{exceptId?:string}} [opts] @returns {object[]}
 */
export function similarTitles(title, reports, { exceptId } = {}) {
  const t = norm(title);
  if (t.length < 3) return [];
  return (reports ?? []).filter((r) => {
    if (r.id === exceptId) return false;
    const o = norm(r.title);
    if (!o) return false;
    if (o === t) return true;
    const short = Math.min(o.length, t.length);
    if (short >= 5 && distance(o, t) <= (short >= 10 ? 2 : 1)) return true;
    return short >= 6 && (o.includes(t) || t.includes(o));
  });
}

/** "Weekly KPI (copy)", "Weekly KPI (copy 2)" … not one of `taken`, at most 40 letters */
export function copyTitle(title, taken = []) {
  const used = new Set(taken.map((x) => norm(x)));
  const base = String(title ?? 'Report').trim() || 'Report';
  for (let n = 1; ; n++) {
    const tail = n === 1 ? ' (copy)' : ` (copy ${n})`;
    const name = base.slice(0, MAX_TITLE - tail.length).trim() + tail;
    if (!used.has(norm(name))) return name;
  }
}

/**
 * "Move ←" (dir −1) or "Move →" (dir +1) on the strip: the sort values to save, as [{ id, sort }].
 * Two reports the user may change swap places; a neighbour they may not change keeps its number and the moved one goes just past it.
 * @param {object[]} list the tab's reports in strip order @param {string} id @param {-1|1} dir @param {(r)=>boolean} mayEdit
 */
export function moveChanges(list, id, dir, mayEdit = () => true) {
  const i = list.findIndex((r) => r.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return [];
  const me = list[i], other = list[j];
  const a = me.sort ?? 0, b = other.sort ?? 0;
  if (mayEdit(other) && a !== b) return [{ id: me.id, sort: b }, { id: other.id, sort: a }];
  return [{ id: me.id, sort: b + dir }];   // same number, or a neighbour the user may not change: step just past it
}

/** the visible reports with a block on data set `key` ("Search first": N reports already use this set) */
export const reportsUsingSet = (reports, key, exceptId) => (reports ?? []).filter((r) => r.id !== exceptId && (r.recipe?.blocks ?? []).some((b) => b.dataset === key));

/**
 * A ▾ column filter ({ values:Set<text>|null, min, max }) as report filters on column `key`. `rawOf` turns a shown text back into the stored
 * value ('(Blanks)' → '(blank)', '05 Dec 2026' → '2026-12-05'). Empty filter → [].
 */
export function menuToFilters(key, menu, rawOf = (t) => t) {
  if (!menu) return [];
  const out = [];
  if (menu.values) out.push({ key, op: 'in', value: [...menu.values].map((t) => (t === '(Blanks)' ? '(blank)' : rawOf(t))) });
  if (menu.min !== null && menu.min !== undefined || menu.max !== null && menu.max !== undefined) out.push({ key, op: 'between', value: [menu.min ?? null, menu.max ?? null] });
  return out;
}

/**
 * Six formula examples written with the labels of this data set's columns (shown in the Calculated section; a click puts one in the box).
 * @param {{key,label,type}[]} columns @returns {{label:string, formula:string, fmt:string, what:string}[]}
 */
export function formulaExamples(columns) {
  const nums = columns.filter((c) => c.type === 'N' && !c.calc);
  const dates = columns.filter((c) => c.type === 'D');
  const texts = columns.filter((c) => c.type === 'T');
  const [a, b] = [nums[1] ?? nums[0], nums[0]];
  const L = (c) => `[${c.label}]`;
  const out = [];
  if (a && b) {
    out.push({ label: `${a.label} %`, formula: `DIVIDE(${L(a)},${L(b)})`, fmt: 'pct', what: `${a.label} as a share of ${b.label}; ÷0 shows "–"` });
    out.push({ label: `${b.label} left`, formula: `${L(b)}-${L(a)}`, fmt: 'int', what: 'the difference of two columns' });
    out.push({ label: 'Status', formula: `IF(${L(a)}>=${L(b)},"Done","Open")`, fmt: 'text', what: 'a word picked by a test' });
    out.push({ label: `${b.label} + 4%`, formula: `ROUND(${L(b)}*1.04,0)`, fmt: 'int', what: 'an allowance, rounded' });
  }
  if (dates[0]) {
    out.push({ label: `Days to ${dates[0].label}`, formula: `DAYS(${L(dates[0])},TODAY())`, fmt: 'int', what: 'days from today (negative = past)' });
    out.push({ label: `Week of ${dates[0].label}`, formula: `WEEK(${L(dates[0])})`, fmt: 'date', what: 'the first day of the ship week' });
  }
  if (texts[0] && out.length < 6) out.push({ label: `${texts[0].label} or none`, formula: `IFBLANK(${L(texts[0])},"(none)")`, fmt: 'text', what: 'a word for blank cells' });
  if (texts[1] && out.length < 6) out.push({ label: `${texts[0].label} / ${texts[1].label}`, formula: `${L(texts[0])}&" / "&${L(texts[1])}`, fmt: 'text', what: 'two texts joined' });
  return out.slice(0, 6);
}

/**
 * The numbers of the stamp under the title: the oldest "as of" of the blocks, the rows of the main block (first table, else first data
 * block) and its filters (saved + the viewer's own ▾ filters).
 * @param {object[]} blocks @param {{[id]:{asOf?, model?, rowCount?}}} results @param {{[id]:object[]}} [extra] viewer filters per block
 */
export function stampNumbers(blocks, results, extra = {}) {
  const data = (blocks ?? []).filter((b) => b.kind !== 'note' && results?.[b.id] && !results[b.id].error);
  const asOfs = data.map((b) => results[b.id].asOf).filter(Boolean).sort();
  const main = data.find((b) => b.kind === 'table') ?? data[0];
  if (!main) return { asOf: asOfs[0] ?? null, rows: null, filters: 0 };
  const r = results[main.id];
  const rows = typeof r.model?.rowCount === 'number' ? r.model.rowCount : typeof r.model?.count === 'number' ? r.model.count : r.rowCount ?? null;
  return { asOf: asOfs[0] ?? null, rows, filters: (main.filters?.length ?? 0) + (extra[main.id]?.length ?? 0) };
}
