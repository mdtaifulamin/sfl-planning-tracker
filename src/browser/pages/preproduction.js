// preproduction.js — "Pre-production" tab: every SO and style in the app (SO, buyer, style, style no, season, item, qty, ship date come
// from the app) and the fields the planner fills after the PP meeting, saved as they are typed. Filters for what is still open before
// shipping (PP meeting, sample approval, pilot), search, Excel in the pre-production report's column order.
// Depends on: db, ui, styledExcel (ExcelJS), lib/preproduction. Route: #/preproduction.
import { db } from '../db.js';
import { canWriteTab } from '../../lib/tabGroups.js';
import { h, clear, fmt, helpNote, loadingView } from '../ui.js';
import { loadExcelJS } from '../styledExcel.js';
import { downloadBlob } from '../files.js';
import { ppRows, ppFlags, PP_FIELDS, SAMPLE_STATUS } from '../../lib/preproduction.js';
import { parsePpWorkbook, matchPpRecords } from '../../lib/ppImport.js';
import { readWorkbookGrid } from '../files.js';
import { enableGridNav } from '../gridNav.js';
import { columnFilters } from '../columnFilter.js';

const q = (n) => Number(n).toLocaleString('en-US');
const todayIso = () => new Date().toLocaleDateString('en-CA');
const FLAG = { pp: 'PP meeting not done', sample: 'Sample not approved', pilot: 'Pilot not started' };

export async function render(el, _params, me) {
  const readOnly = !canWriteTab(me, 'preproduction');   // read-only role, or View level for this group (lib/tabGroups.js)
  let rows = [], so = 'all', flag = 'all', text = '';
  // Excel-like ▾ filter on every column heading (owner, 8 Dec 2026); an SO heading row hides when none of its styles is shown
  const colFilters = columnFilters({ onChange: ({ shown, total }) => {
    const t = document.getElementById('pp-table');
    if (!t) return;
    for (const so of t.querySelectorAll('tr.pp-so')) {
      let n = so.nextElementSibling, any = false;
      while (n && !n.classList.contains('pp-so')) { if (!n.classList.contains('f-hidden')) any = true; n = n.nextElementSibling; }
      so.classList.toggle('f-hidden', !any);
    }
    const c = document.getElementById('pp-filter-count');
    if (c) c.textContent = shown === total ? '' : `${shown} of ${total} styles shown by the column filters · `;
    if (c && shown !== total) c.append(h('button.link', { type: 'button', onclick: () => colFilters.clear() }, 'clear column filters'));
  } });
  const msg = h('div');
  const tools = h('div.row.compact.pp-tools');
  const box = h('div.pp-box');
  el.append(h('h1', 'Pre-production'), tools, msg, box,
    helpNote('Every style of every SO in the app is listed. SO, buyer, style, style no, season, item, order qty and ship date come from the app; fill the rest after the PP meeting. Each change is saved as soon as you leave the box. The chips show what is still open for styles that have not shipped yet.'));
  const wait = loadingView('Loading styles…');
  box.append(wait);

  try {
    const { list, pp, pos } = await db.listPreproduction();
    rows = ppRows(list, pp, pos);
  } catch (ex) {
    clear(box);
    msg.replaceChildren(h('div.notice.error', /preproduction|pp_style_list/.test(ex.message) ? 'The database update for Pre-production has not been run yet (supabase/updates/2026-12-19-preproduction.sql). Ask the admin.' : ex.message));
    return;
  }

  const shown = () => rows.filter((r) => (so === 'all' || r.soNo === so) && (flag === 'all' || ppFlags(r, todayIso()).includes(flag))
    && (!text || [r.styleName, r.styleNo, r.soNo, r.pp.operations, r.pp.pilot_line].join(' ').toLowerCase().includes(text.toLowerCase())));

  function drawTools() {
    const sos = [...new Set(rows.map((r) => r.soNo))];
    const count = (k) => rows.filter((r) => (so === 'all' || r.soNo === so) && ppFlags(r, todayIso()).includes(k)).length;
    const chip = (k, t) => h('button.chip', { type: 'button', className: `chip${flag === k ? ' on' : ''}`, 'data-flag': k, onclick: () => { flag = k; drawTools(); draw(); } }, k === 'all' ? t : `${t} (${count(k)})`);
    const search = h('input', { id: 'pp-search', type: 'search', placeholder: 'Search style, style no, operation…', value: text,
      oninput: (e) => { text = e.target.value; draw(); } });
    clear(tools).append(
      h('select', { id: 'pp-so', onchange: (e) => { so = e.target.value; drawTools(); draw(); } }, h('option', { value: 'all' }, `All SOs (${sos.length})`), sos.map((s) => h('option', { value: s, selected: s === so }, `SO ${s}`))),
      search, h('span.tool-sep'),
      h('div.chips', chip('all', 'All styles'), chip('pp', FLAG.pp), chip('sample', FLAG.sample), chip('pilot', FLAG.pilot)),
      h('button', { id: 'pp-excel', type: 'button', 'data-icon': 'download', onclick: () => excel(shown()) }, 'Download Excel'),
      readOnly ? '' : h('label.btn', { 'data-icon': 'upload', title: 'Bring in pre-production already done in your old Excel (one sheet per SO)' }, 'Import old Excel',
        h('input', { id: 'pp-import', type: 'file', accept: '.xlsx,.xls,.xlsm', hidden: true, onchange: (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importFile(f); } })));
  }

  async function save(row, key, value, input) {
    if ((row.pp[key] ?? '') === (value ?? '')) return;
    const prev = row.pp[key];
    row.pp[key] = value;
    input.classList.remove('saved', 'failed');
    try { await db.savePreproduction(row.styleId, { [key]: value }); input.classList.add('saved'); setTimeout(() => input.classList.remove('saved'), 1200); drawTools(); markFlags(row); }
    catch (ex) { row.pp[key] = prev; input.classList.add('failed'); msg.replaceChildren(h('div.notice.error', ex.message)); }
  }

  function field(row, f) {
    const v = row.pp[f.key];
    let input;
    if (f.kind === 'sample') {
      // the list = the usual statuses + any status already used on this page; "+ Add new…" types a new one (owner, 12 Dec 2026)
      const used = [...new Set(rows.map((r) => r.pp.sample_approval).filter((x) => x && !SAMPLE_STATUS.includes(x)))].sort();
      const ADD = '__add__';
      input = h('select', { disabled: readOnly, 'data-key': f.key, onchange: (e) => {
        if (e.target.value !== ADD) { save(row, f.key, e.target.value, input); return; }
        const name = (prompt('New sample approval status (it is added to the list for every style):') ?? '').trim().slice(0, 40);
        if (!name) { input.value = row.pp[f.key] ?? ''; return; }
        save(row, f.key, name, input).then(() => draw());   // redraw so every list on the page has the new status
      } },
        [...SAMPLE_STATUS, ...used].map((s) => h('option', { value: s, selected: s === (v ?? '') }, s || '—')),
        readOnly ? '' : h('option', { value: ADD }, '+ Add new…'));
    } else {
      input = h('input', { type: f.kind === 'date' ? 'date' : 'text', value: v ?? '', disabled: readOnly, 'data-key': f.key,
        onchange: (e) => save(row, f.key, f.kind === 'date' ? (e.target.value || null) : e.target.value, input) });
    }
    return h('td', { 'data-col': f.key }, input);
  }

  function markFlags(row) {
    const tr = box.querySelector(`tr[data-style="${row.styleId}"]`);
    if (!tr) return;
    const fl = ppFlags(row, todayIso());
    tr.querySelector('td[data-col="pp_date"]')?.classList.toggle('pp-open', fl.includes('pp'));
    tr.querySelector('td[data-col="sample_approval"]')?.classList.toggle('pp-open', fl.includes('sample'));
    tr.querySelector('td[data-col="pilot_start"]')?.classList.toggle('pp-open', fl.includes('pilot'));
  }

  function draw() {
    const list = shown();
    if (!rows.length) { clear(box).append(h('p.notice', 'No SOs in the app yet. Import an SO first.')); return; }
    if (!list.length) { clear(box).append(h('p.notice.ok', 'Nothing matches.')); return; }
    const widths = [190, 92, 70, 92, 84, 108, ...PP_FIELDS.map((f) => f.w)];   // column widths can be dragged (tableResize, for every table)
    const head = ['Style Name', 'Style-No', 'Season', 'Item', 'Order qty', 'Ship date', ...PP_FIELDS.map((f) => f.label)];
    const body = [];
    for (const s of [...new Set(list.map((r) => r.soNo))]) {
      const mine = list.filter((r) => r.soNo === s);
      body.push(h('tr.pp-so', h('td', { colSpan: head.length }, h('b', `SO ${s}`), ` · ${mine[0].buyer} · ${mine.length} style${mine.length === 1 ? '' : 's'} · ${q(mine.reduce((t, r) => t + r.qty, 0))} pcs`)));
      for (const r of mine) {
        body.push(h('tr', { 'data-style': r.styleId, 'data-so': r.soNo },
          h('td.pp-style', h('b', r.styleName)), h('td', r.styleNo), h('td', r.season), h('td', r.item), h('td.num', q(r.qty)),
          h('td', { title: r.lastShip && r.lastShip !== r.firstShip ? `Last shipment ${fmt.date(r.lastShip)}` : '' }, r.firstShip ? fmt.date(r.firstShip) : '—'),
          ...PP_FIELDS.map((f) => field(r, f))));
      }
    }
    clear(box).append(h('p.small.muted', { id: 'pp-filter-count' }), h('div.table-wrap.pp-wrap', h('table.pp-table.navgrid.navgrid-all', { id: 'pp-table', style: { width: `${widths.reduce((a, b) => a + b, 0)}px` } },
      h('colgroup', widths.map((w) => h('col', { style: { width: `${w}px` } }))),
      h('thead', h('tr', head.map((t, i) => h(i >= 6 ? 'th.pp-edit' : 'th', t)))), h('tbody', body))));
    list.forEach(markFlags);
    colFilters.attach(document.getElementById('pp-table'), 'tbody tr[data-style]');
  }

  // ── import an old pre-production workbook: preview what matches, then fill (empty boxes only, or replace) ──
  const importDialog = h('dialog.risk-dialog.missing-dialog', { id: 'pp-import-dialog' });
  el.append(importDialog);
  async function importFile(file) {
    let m;
    try {
      const recs = parsePpWorkbook(await readWorkbookGrid(file));
      if (!recs.length) throw new Error('No pre-production rows found: the sheets need a header row with "Style Name".');
      m = matchPpRecords(recs, rows.map((r) => ({ style_id: r.styleId, so_no: r.soNo, sap_name: r.styleName })));
    } catch (ex) { msg.replaceChildren(h('div.notice.error', ex.message)); return; }
    const withData = m.matched.filter((x) => Object.keys(x.values).length);
    let mode = 'empty';
    const note = h('div');
    const plan = () => withData.map((x) => {
      const row = rows.find((r) => r.styleId === x.styleId);
      const vals = mode === 'replace' ? x.values : Object.fromEntries(Object.entries(x.values).filter(([k]) => row.pp[k] == null || row.pp[k] === ''));
      return { row, vals };
    }).filter((p) => Object.keys(p.vals).length);
    const sos = (list) => [...new Set(list.map((x) => x.soNo))];
    const summary = h('div');
    const drawSummary = () => {
      const p = plan();
      clear(summary).append(h('p', h('b', `${p.length} style(s)`), ` will get ${p.reduce((t, x) => t + Object.keys(x.vals).length, 0)} value(s) from ${file.name}.`));
    };
    const modeSel = h('select', { id: 'pp-import-mode', onchange: (e) => { mode = e.target.value; drawSummary(); } },
      h('option', { value: 'empty' }, 'Fill only empty boxes (keep what is already in the app)'), h('option', { value: 'replace' }, 'Replace with the Excel values where the Excel has one'));
    const go = h('button.primary', { id: 'pp-import-go', type: 'button', onclick: async () => {
      const p = plan();
      go.disabled = true; note.replaceChildren(h('p.muted', `Saving ${p.length} style(s)…`));
      try {
        await db.savePreproductionMany(p.map(({ row, vals }) => ({ styleId: row.styleId, values: { ...row.pp, ...vals } })));
        for (const { row, vals } of p) Object.assign(row.pp, vals);
        importDialog.close(); msg.replaceChildren(h('div.notice.ok', `Imported: ${p.length} style(s) updated from ${file.name}.`)); drawTools(); draw();
      } catch (ex) { go.disabled = false; note.replaceChildren(h('div.notice.error', ex.message)); }
    } }, 'Import');
    const listOf = (title, items, fmtItem) => (items.length ? h('details', h('summary', `${title} (${items.length})`), h('p.small.muted', items.slice(0, 300).map(fmtItem).join(' · '))) : '');
    drawSummary();
    clear(importDialog).append(
      h('div.risk-head', h('h2', 'Import old pre-production Excel'), h('button.risk-close', { type: 'button', onclick: () => importDialog.close() }, 'Close')),
      h('div.risk-body',
        h('p', `${m.matched.length} style(s) match the app in ${sos(m.matched).length} SO(s); ${withData.length} of them have pre-production filled in the Excel.`),
        listOf('SOs not in the app (skipped)', sos(m.noSo), (s) => `SO ${s}`),
        listOf('Styles not found in their SO (skipped — fill them by hand)', m.noStyle, (x) => `${x.styleName} (SO ${x.soNo})`),
        h('label', 'How: ', modeSel), summary, note,
        h('div.row.compact', h('span', { style: { flex: '1' } }), h('button', { type: 'button', onclick: () => importDialog.close() }, 'Cancel'), go)));
    importDialog.showModal();
  }

  async function excel(list) {
    const ExcelJS = await loadExcelJS();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Pre-production');
    const cols = ['SO', 'Buyer', 'Style Name', 'Style- No', 'Season', 'Brand', 'M&M', 'Item', 'Order qty', 'Ship date', 'Sample Approval', 'PP Date', 'Operations', 'Remarks', 'Pilot', 'Pilot Line', 'Pilot Start date', 'Pilot End date', 'Remarks2'];
    ws.columns = [12, 12, 22, 12, 9, 12, 10, 11, 11, 12, 15, 12, 20, 20, 10, 11, 14, 14, 20].map((width) => ({ width }));
    const d = (v) => (v ? new Date(`${v}T00:00:00Z`) : null);
    const thin = { style: 'thin', color: { argb: 'FFD9DEE7' } };
    ws.addRow(cols);
    for (const r of list) ws.addRow([`SO-${r.soNo.replace(/^3000/, '')}`, r.buyer, r.styleName, r.styleNo, r.season, r.pp.brand, r.pp.mm, r.item, r.qty, d(r.firstShip),
      r.pp.sample_approval, d(r.pp.pp_date), r.pp.operations, r.pp.remarks, r.pp.pilot, r.pp.pilot_line, d(r.pp.pilot_start), d(r.pp.pilot_end), r.pp.remarks2]);
    ws.eachRow((row, i) => row.eachCell({ includeEmpty: true }, (cell, c) => {
      cell.font = { name: 'Calibri', size: 10, bold: i === 1, color: { argb: i === 1 ? 'FFFFFFFF' : 'FF1D2433' } };
      cell.border = { top: thin, left: thin, right: thin, bottom: thin };
      if (i === 1) { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: c >= 11 || c === 6 || c === 7 ? 'FF5B3F8A' : 'FF1F4E79' } }; cell.alignment = { vertical: 'middle', wrapText: true }; }
      if ([10, 12, 17, 18].includes(c) && i > 1) cell.numFmt = 'dd-mmm-yy';
      if (c === 9 && i > 1) cell.numFmt = '#,##0';
    }));
    ws.getRow(1).height = 30;
    ws.views = [{ state: 'frozen', xSplit: 3, ySplit: 1 }];
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
    const blob = new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    downloadBlob(`Pre-production ${todayIso()}.xlsx`, blob);
  }

  enableGridNav(box);
  drawTools(); draw();
}
