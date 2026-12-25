// reports/viewer.js — shows a saved custom report: the title, a "View only – not saved" chip for people who cannot change it, the stamp
// "Data as of 13-Dec 14:20 · 1,284 rows · 2 filters" with Refresh, the blocks on a 12-column grid, ▾ column filters that are never saved
// (they last until the page is left), and "Download Excel" (same figures as the screen, with the column filters in force).
// Depends on: ui, files (download), styledExcel, reportData (Refresh), reports/run, reports/blocks, lib/customReports/{excel, recipe, screen, datasets}.
// Used by: reports/host.js (#/<tab>?r=<id>), reports/builder.js (live preview uses drawGrid).
import { h, clear } from '../ui.js';
import { downloadBlob } from '../files.js';
import { styledWorkbookBlob } from '../styledExcel.js';
import { clearReportCache, todayIso } from '../reportData.js';
import { runBlocks, withExtra, forgetWeekStart, hasMonth } from './run.js';
import { drawBlock } from './blocks.js';
import { reportLayouts, stampText, TAB_LABELS } from '../../lib/customReports/excel.js';
import { checkRecipe, migrateRecipe } from '../../lib/customReports/recipe.js';
import { stampNumbers } from '../../lib/customReports/screen.js';
import { DATASETS } from '../../lib/customReports/datasets.js';
import { MONTH_RE, shiftMonth } from '../../lib/customReports/months.js';

// the month picker's look (added once); small, so it lives here with the viewer
const MONTH_CSS = `
.rep-month { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 6px 0 4px; }
.rep-month label { font-weight: 600; }
.rep-month input { min-height: 40px; box-sizing: border-box; padding: 0 10px; border: 1px solid #d5dbe4; border-radius: 10px; background: #fff; }
.rep-month button { min-height: 40px; min-width: 40px; }
`;
/** problems of a recipe per block id ("Column missing: X – pick a replacement") */
export function problemsByBlock(recipe) {
  const out = {};
  for (const p of checkRecipe(recipe, DATASETS)) (out[p.blockId ?? '_'] ??= []).push(p.message);
  return out;
}

/**
 * Draws all blocks into `grid` (div.rep-grid). @param {object[]} blocks @param {object} results runBlocks()
 * @param {{extra?:object, menus?:object, onFilter?:(blockId)=>((key, filters, menu)=>void), problems?:object}} ctx
 */
export function drawGrid(grid, blocks, results, ctx = {}) {
  clear(grid);
  if (!blocks.length) { grid.append(h('p.muted.rep-empty', 'This report has no blocks yet.')); return; }
  for (const b of blocks) {
    grid.append(drawBlock(b, results[b.id], {
      eff: withExtra(b, ctx.extra?.[b.id]), extra: ctx.extra?.[b.id] ?? [], menus: ctx.menus?.[b.id],
      onFilter: ctx.onFilter ? ctx.onFilter(b.id) : null, problems: ctx.problems?.[b.id],
    }));
  }
}

/** the Excel file of a report as shown (blocks with the column filters in force); a month picked in the viewer is added to the file name */
export async function downloadReportExcel(report, blocks, results, extra, me, month = null) {
  const eff = blocks.map((b) => withExtra(b, extra[b.id]));
  const asOf = stampNumbers(eff, results).asOf ?? new Date().toISOString();
  const layouts = reportLayouts({ ...report, recipe: { ...report.recipe, blocks: eff } }, results, { userName: me?.name, now: new Date(), asOf, tabLabel: TAB_LABELS[report.tab] });
  const blob = await styledWorkbookBlob(layouts);
  const name = `${String(report.title).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Report'}${month ? ` ${month}` : ''}.xlsx`;   // the picked month is in the file name
  downloadBlob(name, blob);
  return name;
}

/**
 * @param {HTMLElement} box @param {{report:object, db:object, me:object, canEdit:boolean, onEdit?:()=>void}} o
 */
export async function renderReportView(box, { report, db, me, canEdit, onEdit }) {
  const recipe = migrateRecipe(report.recipe);
  const blocks = recipe.blocks;
  const extra = {};     // block id → report filters from the ▾ menus (never saved)
  const menus = {};     // block id → Map(column key → ▾ menu state)
  let results = {};
  const stamp = h('p.rep-stamp', { 'aria-live': 'polite' }, 'Reading the data…');
  const msg = h('div.rep-msg', { role: 'status' });
  const grid = h('div.rep-grid');
  const refresh = h('button.rep-refresh', { type: 'button', title: 'Read the data again from the database' }, '↻ Refresh');
  const excel = h('button.rep-excel', { type: 'button', 'data-icon': 'download' }, 'Download Excel');
  const problems = problemsByBlock(recipe);
  // Month picker (owner, 25 Dec 2026): a report with a month-based data set (Forecast vs shipped) can be looked at for any month. It starts on the month
  // the report was saved with (else this month), is never saved, and moves every block that has a month at once.
  const monthBlocks = blocks.filter((b) => hasMonth(b.dataset));
  const thisMonth = () => todayIso().slice(0, 7);
  let month = monthBlocks.length ? (monthBlocks.map((b) => b.params?.month).find((m) => MONTH_RE.test(m ?? '')) ?? thisMonth()) : null;
  const monthIn = h('input', { type: 'month', id: 'rep-month', value: month ?? '', 'aria-label': 'Month', placeholder: 'YYYY-MM', onchange: (e) => setMonth(e.target.value) });
  const monthBtn = (id, label, title, onclick) => h('button', { type: 'button', id, title, 'aria-label': title, onclick }, label);
  const picker = monthBlocks.length ? h('div.rep-month', { id: 'rep-month-bar' }, h('label', { for: 'rep-month' }, 'Month'),
    monthBtn('rep-month-prev', '‹', 'Previous month', () => setMonth(shiftMonth(month, -1))), monthIn,
    monthBtn('rep-month-next', '›', 'Next month', () => setMonth(shiftMonth(month, 1))),
    monthBtn('rep-month-now', 'This month', 'Back to this month', () => setMonth(thisMonth())),
    h('span.muted.small', 'Only for looking: the report keeps its own setting')) : '';
  if (picker && !document.getElementById('rep-month-style')) document.head.append(h('style', { id: 'rep-month-style' }, MONTH_CSS));
  box.append(h('div.rep-view',
    h('div.rep-view-head',
      h('h2.rep-title', report.title),
      canEdit ? '' : h('span.rep-viewonly', { title: 'You can filter and download, but your changes are not saved' }, 'View only – not saved'),
      h('span.spacer'),
      canEdit && onEdit ? h('button.rep-edit', { type: 'button', onclick: onEdit }, '✎ Edit') : '',
      excel, refresh),
    picker,
    h('div.rep-stampline', stamp),
    (problems._ ?? []).map((p) => h('div.notice.warn', p)),
    msg, grid));

  const onFilter = (id) => (key, filters, menu) => {
    if (key === null) { delete extra[id]; delete menus[id]; }
    else {
      extra[id] = [...(extra[id] ?? []).filter((f) => f.key !== key), ...filters];
      menus[id] ??= new Map();
      if (menu) menus[id].set(key, menu); else menus[id].delete(key);
      if (!extra[id].length) { delete extra[id]; delete menus[id]; }
    }
    run();
  };

  function setMonth(v) {
    if (!MONTH_RE.test(v ?? '')) { monthIn.value = month; return; }   // not a month (typed text in a browser without a month box): keep the old one
    month = v; monthIn.value = v; run();
  }

  async function run() {
    grid.setAttribute('aria-busy', 'true');
    try {
      results = await runBlocks(blocks, db, { extra, params: month ? { month } : {} });
    } catch (e) { msg.replaceChildren(h('div.notice.bad', e.message)); return; } finally { grid.removeAttribute('aria-busy'); }
    const s = stampNumbers(blocks, results, extra);
    stamp.textContent = stampText(s.asOf ?? new Date(), s.rows ?? undefined, s.filters);
    drawGrid(grid, blocks, results, { extra, menus, onFilter, problems });
  }
  refresh.addEventListener('click', async () => { clearReportCache(); forgetWeekStart(); stamp.textContent = 'Reading the data again…'; await run(); });
  excel.addEventListener('click', async () => {
    excel.disabled = true;
    try { await downloadReportExcel({ ...report, recipe }, blocks, results, extra, me, month); } catch (e) { msg.replaceChildren(h('div.notice.bad', `Excel: ${e.message}`)); }
    finally { excel.disabled = false; }
  });
  await run();
}
