// reports/builder.js — the report builder: a 360px side panel beside the live report. A new report starts with a template picker (the 7
// starter templates + Blank). The panel has the name (with a near-duplicate warning), Save, the block being edited, and folding sections
// Data → Columns → Calculated → Filters → Group & totals → Blocks → Look → Share. The preview redraws a moment after each change. When
// someone else saved the report since it was opened, Save shows "Changed by X – Reload / Save as copy". Desktop only.
// Depends on: ui, reports/{run, viewer, sections, share, dialogs}, lib/customReports/{recipe, screen, datasets, excel, formulaText}.
// Used by: reports/host.js (#/<tab>?r=new, #/<tab>?r=<id>&edit=1).
import { h, clear } from '../ui.js';
import { runBlocks } from './run.js';
import { drawGrid, problemsByBlock } from './viewer.js';
import { blockHeading } from './blocks.js';
import { dataSection, columnsSection, calcSection, filtersSection, groupSection, blocksSection, lookSection, presetBlock } from './sections.js';
import { sharePicker } from './share.js';
import { confirmBox } from './dialogs.js';
import { templates, migrateRecipe, RECIPE_V } from '../../lib/customReports/recipe.js';
import { similarTitles, copyTitle, reportsOnTab, MAX_TITLE } from '../../lib/customReports/screen.js';
import { DATASETS } from '../../lib/customReports/datasets.js';
import { TAB_LABELS, stampText } from '../../lib/customReports/excel.js';
import { stampNumbers } from '../../lib/customReports/screen.js';

const SECTIONS = [['data', 'Data'], ['columns', 'Columns'], ['calc', 'Calculated'], ['filters', 'Filters'], ['group', 'Group & totals'], ['blocks', 'Blocks'], ['look', 'Look'], ['share', 'Share']];
const KIND_WORDS = { table: 'table', kpi: 'KPI', bar: 'bar chart', stack: 'stacked bar', line: 'line chart', pie: 'donut', flow: 'flow', note: 'note' };

/** what a template holds, in words: "Order lines · table + bar chart" */
const templateLine = (t) => `${[...new Set(t.blocks.map((b) => DATASETS[b.dataset]?.label).filter(Boolean))].join(', ')} · ${t.blocks.map((b) => KIND_WORDS[b.kind]).join(' + ')}`;

/**
 * @param {HTMLElement} box @param {{tab:string, report:object|null, db:object, me:object, reports:object[], onSaved:()=>void}} o
 */
export async function renderBuilder(box, { tab, report, db, me, reports, onSaved }) {
  if (globalThis.matchMedia?.('(max-width: 899px)').matches) {
    box.append(h('div.notice.warn.rep-desktop', 'Building a report needs a computer screen. Open this page on a computer; on the phone you can view and download reports.'));
    return;
  }
  const users = await db.listUsersForSharing().catch(() => []);
  if (!report) {
    pickTemplate(box, tab, (draft) => { clear(box); startBuilder(box, { tab, draft, db, me, reports, users, onSaved }); });
    return;
  }
  startBuilder(box, { tab, db, me, reports, users, onSaved,
    draft: { id: report.id, title: report.title, sharedWith: [...(report.sharedWith ?? [])], recipe: migrateRecipe(report.recipe), version: report.version, sort: report.sort, owner: report.owner, ownerName: report.ownerName } });
}

/** the template picker of a new report */
function pickTemplate(box, tab, done) {
  const list = templates();
  const card = (title, line, onclick, extra = {}) => h('button.rep-template', { type: 'button', onclick, ...extra }, h('b', title), h('span', line));
  box.append(h('section.rep-picker', { 'aria-labelledby': 'rep-pick-h' },
    h('h2', { id: 'rep-pick-h' }, 'New report – start from a template'),
    h('p.muted', `It goes under ${TAB_LABELS[tab] ?? tab}. You can change everything afterwards.`),
    h('div.rep-templates',
      list.map((t) => card(t.title, templateLine(t), () => done({ id: null, title: t.title, sharedWith: [], recipe: { v: RECIPE_V, blocks: t.blocks } }), { 'data-template': t.templateId })),
      card('Blank', 'One table – pick the data set and columns yourself', () => done({ id: null, title: '', sharedWith: [], recipe: { v: RECIPE_V, blocks: [{ ...presetBlock('table', 'orderLines'), id: 'b1' }] } }), { 'data-template': 'blank' }))));
  box.querySelector('.rep-template')?.focus();
}

function startBuilder(box, { tab, draft, db, me, reports, users, onSaved }) {
  const blocks = () => draft.recipe.blocks;
  let sel = 0, dirty = !draft.id, results = {}, runNo = 0, timer = 0;
  const open = new Set(['data', 'columns']);
  const calcText = {};
  let sampleWaiters = [];
  const status = h('span.rep-status', { role: 'status', 'aria-live': 'polite' }, draft.id ? '' : 'Not saved yet');
  const name = h('input.rep-name', { id: 'rep-name', type: 'text', value: draft.title, maxLength: MAX_TITLE, placeholder: 'Report name', 'aria-describedby': 'rep-name-warn',
    oninput: () => { draft.title = name.value; markDirty(); nameWarn(); } });
  const warn = h('div.rep-name-warn', { id: 'rep-name-warn', 'aria-live': 'polite' });
  const banner = h('div.rep-banner', { role: 'alert' });
  const saveBtn = h('button.primary.rep-save', { type: 'button', id: 'rep-save', onclick: () => save(false) }, 'Save');
  const doneBtn = h('button.rep-done', { type: 'button', onclick: () => leave() }, 'Close');
  const blockPick = h('select.rep-blockpick', { id: 'rep-block', 'aria-label': 'Block being edited', onchange: (e) => { sel = Number(e.target.value); renderPanel(); } });
  const sectionsBox = h('div.rep-sections');
  const stamp = h('span.rep-stamp.muted');
  const grid = h('div.rep-grid');
  box.append(h('div.rep-builder',
    h('aside.rep-panel', { 'aria-label': 'Report builder' },
      h('div.rep-panel-top', h('label.rep-field', h('span.rep-field-label', 'Name'), name), warn, h('div.rep-save-row', saveBtn, doneBtn, status), banner,
        h('label.rep-field', h('span.rep-field-label', 'Editing'), blockPick)),
      sectionsBox),
    h('section.rep-preview', { 'aria-label': 'Live preview' },
      h('div.rep-preview-head', h('h2.rep-title', { id: 'rep-preview-title' }, draft.title || 'New report'), h('span.rep-preview-tag', 'Live preview'), stamp),
      grid)));

  function nameWarn() {
    const near = similarTitles(name.value, reports ?? [], { exceptId: draft.id });
    warn.replaceChildren(...(near.length ? [h('div.notice.warn.rep-near', 'A report with a similar name already exists: ',
      ...near.slice(0, 3).flatMap((r, i) => [i ? ', ' : '', h('a', { href: `#/${r.tab}?r=${encodeURIComponent(r.id)}`, target: '_blank', rel: 'noopener' }, `"${r.title}"`), ` (${TAB_LABELS[r.tab] ?? r.tab}${r.ownerName ? `, ${r.ownerName}` : ''})`]),
      '. Pick a clearer name, or use that one.')] : []));
    box.querySelector('#rep-preview-title').textContent = name.value || 'New report';
  }
  function markDirty() { dirty = true; status.textContent = 'Unsaved changes'; }

  // ---- the context the sections work through ----
  const ctx = {
    draft, reports: reports ?? [], calcText, users,
    get sel() { return sel; },
    select: (i) => { sel = Math.max(0, i); },
    update: (fn, redraw = true) => { fn(blocks()[sel]); markDirty(); schedule(); if (redraw) renderPanel(); },
    updateAll: (fn) => { fn(); markDirty(); schedule(); renderPanel(); },
    sampleRows: (b) => results[b.id]?.rows ?? null,
    onSample: (fn) => sampleWaiters.push(fn),
    copyOf: async (r) => {
      try {
        const copy = await db.saveReport({ tab, title: copyTitle(r.title, reportsOnTab(reports, tab).map((x) => x.title)), sharedWith: [], recipe: r.recipe });
        location.hash = `#/${tab}?r=${encodeURIComponent(copy.id)}&edit=1`;
      } catch (e) { await confirmBox({ title: 'Could not copy', text: e.message }); }
    },
  };

  function renderPanel() {
    const focusKey = ctx.focusNext ?? document.activeElement?.dataset?.fk;
    ctx.focusNext = null;
    sampleWaiters = [];
    const list = blocks();
    sel = Math.min(sel, list.length - 1);
    blockPick.replaceChildren(...list.map((b, i) => h('option', { value: i, selected: i === sel }, `${i + 1}. ${blockHeading(b)}`)));
    const b = list[sel];
    ctx.calcOpts = results[b.id]?.opts;
    const body = {
      data: () => dataSection(b, ctx), columns: () => columnsSection(b, ctx), calc: () => calcSection(b, ctx), filters: () => filtersSection(b, ctx),
      group: () => groupSection(b, ctx), blocks: () => blocksSection(ctx), look: () => lookSection(b, ctx),
      share: () => [sharePicker({ users, ownerId: draft.owner ?? me.user_id, ownerName: draft.ownerName || me.name, picked: draft.sharedWith, onChange: (ids) => { draft.sharedWith = ids; markDirty(); } })],
    };
    const count = { calc: b.calc?.length, filters: b.filters?.length, blocks: list.length, share: draft.sharedWith.length };
    sectionsBox.replaceChildren(...SECTIONS.map(([k, label]) => {
      const d = h('details.rep-sec', { 'data-sec': k, open: open.has(k) },
        h('summary', h('span', label), count[k] ? h('span.rep-count', String(count[k])) : ''),
        h('div.rep-sec-body', body[k]()));
      d.addEventListener('toggle', () => { if (d.open) open.add(k); else open.delete(k); });
      return d;
    }));
    if (focusKey) sectionsBox.querySelector(`[data-fk="${CSS.escape(focusKey)}"]`)?.focus();
  }

  function schedule() { clearTimeout(timer); timer = setTimeout(runPreview, 250); }
  async function runPreview() {
    const no = ++runNo;
    grid.setAttribute('aria-busy', 'true');
    let res;
    try { res = await runBlocks(blocks(), db); } catch (e) { grid.replaceChildren(h('div.notice.bad', e.message)); return; } finally { if (no === runNo) grid.removeAttribute('aria-busy'); }
    if (no !== runNo) return;
    results = res;
    ctx.calcOpts = results[blocks()[sel]?.id]?.opts;
    const s = stampNumbers(blocks(), results);
    stamp.textContent = stampText(s.asOf ?? new Date(), s.rows ?? undefined, s.filters);
    // ▾ in the preview headings adds a saved filter to that block
    const onFilter = (id) => (key, filters) => {
      const b = blocks().find((x) => x.id === id);
      if (!b) return;
      if (key === null) return;
      b.filters = [...b.filters.filter((f) => !(f.key === key && (f.op === 'in' || f.op === 'between'))), ...filters];
      sel = blocks().indexOf(b); open.add('filters'); markDirty(); renderPanel(); schedule();
    };
    drawGrid(grid, blocks(), results, { problems: problemsByBlock(draft.recipe), onFilter });
    for (const fn of sampleWaiters) fn();
  }

  async function save(asCopy) {
    const title = name.value.trim().replace(/\s+/g, ' ');
    if (!title) { status.textContent = 'Give the report a name first.'; name.focus(); return; }
    saveBtn.disabled = true;
    banner.replaceChildren();
    try {
      const mineHere = reportsOnTab(reports ?? [], tab);
      let saved;
      if (!draft.id || asCopy) {
        saved = await db.saveReport({ tab, title: asCopy ? copyTitle(title, mineHere.map((r) => r.title)) : title, sharedWith: draft.sharedWith, recipe: draft.recipe, sort: (mineHere.at(-1)?.sort ?? 0) + 1 });
      } else {
        saved = await db.saveReport({ id: draft.id, tab, title, sort: draft.sort, sharedWith: draft.sharedWith, recipe: draft.recipe, version: draft.version });
      }
      Object.assign(draft, { id: saved.id, version: saved.version, title: saved.title, owner: saved.owner, ownerName: saved.ownerName, sort: saved.sort });
      name.value = saved.title;
      reports = [...(reports ?? []).filter((r) => r.id !== saved.id), saved];
      ctx.reports = reports;
      dirty = false;
      status.textContent = `Saved ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}${asCopy ? ' as a copy' : ''}`;
      history.replaceState(null, '', `#/${tab}?r=${encodeURIComponent(saved.id)}&edit=1`);
      onSaved?.();
    } catch (e) {
      if (e.code === 'CHANGED') {
        banner.replaceChildren(h('div.notice.warn.rep-changed', h('b', `Changed by ${e.by || 'someone else'}`), ' after you opened it. ',
          h('button.rep-reload', { type: 'button', onclick: () => window.dispatchEvent(new HashChangeEvent('hashchange')) }, 'Reload'), ' ',
          h('button.rep-savecopy', { type: 'button', onclick: () => save(true) }, 'Save as copy'),
          h('p.small', 'Reload shows their version (your changes are lost); Save as copy keeps yours as a new report.')));
        banner.querySelector('.rep-reload').focus();
      } else status.textContent = e.message;
    } finally { saveBtn.disabled = false; }
  }

  async function leave() {
    if (dirty && !await confirmBox({ title: 'Leave without saving?', text: 'Your changes to this report are not saved.', okText: 'Leave' })) return;
    location.hash = draft.id ? `#/${tab}?r=${encodeURIComponent(draft.id)}` : `#/${tab}`;
  }

  nameWarn();
  renderPanel();
  runPreview();
  if (!draft.title) name.focus();
}
