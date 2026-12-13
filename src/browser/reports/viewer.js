// reports/viewer.js — shows a saved custom report: the title, a "View only – not saved" chip for people who cannot change it, the stamp
// "Data as of 13-Dec 14:20 · 1,284 rows · 2 filters" with Refresh, the blocks on a 12-column grid, ▾ column filters that are never saved
// (they last until the page is left), and "Download Excel" (same figures as the screen, with the column filters in force).
// Depends on: ui, files (download), styledExcel, reportData (Refresh), reports/run, reports/blocks, lib/customReports/{excel, recipe, screen, datasets}.
// Used by: reports/host.js (#/<tab>?r=<id>), reports/builder.js (live preview uses drawGrid).
import { h, clear } from '../ui.js';
import { downloadBlob } from '../files.js';
import { styledWorkbookBlob } from '../styledExcel.js';
import { clearReportCache } from '../reportData.js';
import { runBlocks, withExtra, forgetWeekStart } from './run.js';
import { drawBlock } from './blocks.js';
import { reportLayouts, stampText, TAB_LABELS } from '../../lib/customReports/excel.js';
import { checkRecipe, migrateRecipe } from '../../lib/customReports/recipe.js';
import { stampNumbers } from '../../lib/customReports/screen.js';
import { DATASETS } from '../../lib/customReports/datasets.js';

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

/** the Excel file of a report as shown (blocks with the column filters in force) */
export async function downloadReportExcel(report, blocks, results, extra, me) {
  const eff = blocks.map((b) => withExtra(b, extra[b.id]));
  const asOf = stampNumbers(eff, results).asOf ?? new Date().toISOString();
  const layouts = reportLayouts({ ...report, recipe: { ...report.recipe, blocks: eff } }, results, { userName: me?.name, now: new Date(), asOf, tabLabel: TAB_LABELS[report.tab] });
  const blob = await styledWorkbookBlob(layouts);
  const name = `${String(report.title).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Report'}.xlsx`;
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
  box.append(h('div.rep-view',
    h('div.rep-view-head',
      h('h2.rep-title', report.title),
      canEdit ? '' : h('span.rep-viewonly', { title: 'You can filter and download, but your changes are not saved' }, 'View only – not saved'),
      h('span.spacer'),
      canEdit && onEdit ? h('button.rep-edit', { type: 'button', onclick: onEdit }, '✎ Edit') : '',
      excel, refresh),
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

  async function run() {
    grid.setAttribute('aria-busy', 'true');
    try {
      results = await runBlocks(blocks, db, { extra });
    } catch (e) { msg.replaceChildren(h('div.notice.bad', e.message)); return; } finally { grid.removeAttribute('aria-busy'); }
    const s = stampNumbers(blocks, results, extra);
    stamp.textContent = stampText(s.asOf ?? new Date(), s.rows ?? undefined, s.filters);
    drawGrid(grid, blocks, results, { extra, menus, onFilter, problems });
  }
  refresh.addEventListener('click', async () => { clearReportCache(); forgetWeekStart(); stamp.textContent = 'Reading the data again…'; await run(); });
  excel.addEventListener('click', async () => {
    excel.disabled = true;
    try { await downloadReportExcel({ ...report, recipe }, blocks, results, extra, me); } catch (e) { msg.replaceChildren(h('div.notice.bad', `Excel: ${e.message}`)); }
    finally { excel.disabled = false; }
  });
  await run();
}
