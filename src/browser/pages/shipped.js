// shipped.js — the Shipped file tab: upload the planner's daily shipped-quantity Excel file, confirm which column is which (remembered per file
// layout), see what matched which style (by PO, then SO + style, then a style name the planner assigned) and what did not, save it (a file replaces
// every row of the dates it contains), and check the shipped / excess / short qty day by day for any month, with an Excel download.
// Depends on: db.js, ui.js, files, allOrders, lib/shippedFile, shippedMatch, shippedGrid. Used by: app.js route #/shipped.
import { db } from '../db.js';
import { h, fmt, showError, clear, dropZone, helpNote } from '../ui.js';
import { readWorkbookGrid, workbookBlob, downloadBlob } from '../files.js';
import { take } from '../handoff.js';
import { loadAllOrders } from '../allOrders.js';
import { findHeaderRow, guessMapping, headerSignature, missingFields, parseShippedRows, FIELDS, FIELD_LABEL } from '../../lib/shippedFile.js';
import { buildIndex, matchShipped, normStyle } from '../../lib/shippedMatch.js';
import { shippedDayGrid, shippedExcelRows, monthsOf } from '../../lib/shippedGrid.js';

const monthName = (ym) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const METRICS = { shipped: 'Shipped qty', excess: 'Excess qty', short: 'Short qty' };

export async function render(el) {
  const state = { orders: [], index: null, stored: [], meta: { uploads: [], maps: {}, aliases: {}, corrections: {} }, pending: null, month: '', metric: 'shipped' };
  const err = h('div.error');
  const result = h('p.muted', { id: 'shipped-result' });
  const flow = h('div', { id: 'shipped-flow' });
  const gridBox = h('div', { id: 'shipped-grid-box' });
  const uploadsBox = h('div', { id: 'shipped-uploads' });
  const input = h('input', { type: 'file', id: 'shipped-file', accept: '.xlsx,.xls,.csv' });
  const zone = dropZone('Drop the shipped-quantity file here', 'Excel or CSV with the daily shipped qty (date, PO, style, shipped / excess / short qty). Column names can be anything.', input, (files) => files[0] && onFile(files[0]));

  async function load() {
    state.orders = await loadAllOrders(db);
    state.index = buildIndex(state.orders);
    state.stored = await db.getShippedRows();
    state.meta = await db.getShippedMeta();
  }
  const matchAll = (rows) => matchShipped(rows, state.index, state.meta.aliases);

  // ───────── 1. read the file
  async function onFile(file) {
    showError(err, null); result.textContent = '';
    try {
      const sheets = await readWorkbookGrid(file);
      let found = null;
      for (const [name, grid] of Object.entries(sheets)) { const hr = findHeaderRow(grid); if (hr >= 0) { found = { name, grid, hr }; break; } }
      if (!found) throw new Error('Could not find the heading row. The file needs headings such as Date, PO, Style and Shipped qty.');
      const headers = found.grid[found.hr].map((c) => (c === null || c === undefined ? '' : String(c).trim()));
      const signature = headerSignature(headers);
      const saved = state.meta.maps[signature];
      state.pending = { fileName: file.name, grid: found.grid, hr: found.hr, headers, signature, mapping: saved && !missingFields(saved).length ? saved : guessMapping(headers), ignored: new Set(), remembered: !!saved };
      if (saved && !missingFields(saved).length) drawCheck(); else drawMapping();
    } catch (ex) { showError(err, ex); }
  }

  // ───────── 2. confirm the columns
  function drawMapping() {
    const p = state.pending;
    const selects = FIELDS.map((f) => {
      const sel = h('select', { id: `map-${f}`, onchange: () => { p.mapping[f] = sel.value === '' ? null : Number(sel.value); } },
        h('option', { value: '' }, '(none)'), ...p.headers.map((t, i) => (t ? h('option', { value: i, selected: p.mapping[f] === i }, t) : null)));
      return h('label.map-field', h('span', `${FIELD_LABEL[f]}${f === 'date' || f === 'shipped' ? ' *' : ''}`), sel);
    });
    const sample = p.grid.slice(p.hr + 1, p.hr + 6);
    const show = (v) => (v === null || v === undefined ? '' : v instanceof Date ? fmt.date(v.toISOString()) : String(v));
    const sampleTable = h('table.small',
      h('thead', h('tr', p.headers.map((t) => h('th', t)))),
      h('tbody', sample.map((r) => h('tr', p.headers.map((_, i) => h('td', show(r[i])))))));
    const msg = h('p.error');
    clear(flow).append(h('section.card', { id: 'mapping' },
      h('h2', 'Which column is which?'),
      h('p.muted', `${p.fileName}: we guessed from the headings. Check each box. It is remembered for files with these same headings. * needed, and at least one of PO, SO or Style.`),
      h('div.map-grid', selects),
      h('div.scroll', sampleTable),
      msg,
      h('button', { id: 'map-apply', type: 'button', onclick: async () => {
        const missing = missingFields(p.mapping);
        if (missing.length) { msg.textContent = `Still needed: ${missing.join(', ')}.`; return; }
        try { await db.saveShippedMap(p.signature, p.mapping); state.meta.maps[p.signature] = { ...p.mapping }; drawCheck(); } catch (ex) { msg.textContent = ex.message; }
      } }, 'Use these columns')));
  }

  // ───────── 3. check, assign unmatched styles, save
  function drawCheck() {
    const p = state.pending;
    const parsed = parseShippedRows(p.grid, p.hr, p.mapping);
    p.rows = parsed.rows;
    const matched = matchAll(parsed.rows);
    const unmatched = matched.filter((r) => !r.match && !r.foreign);
    const foreign = matched.filter((r) => r.foreign);
    const groups = new Map();
    for (const r of unmatched) {
      const k = `${r.poNo}|${normStyle(r.fileStyle)}`;
      const g = groups.get(k) ?? { key: k, poNo: r.poNo, fileStyle: r.fileStyle, rows: 0, qty: 0 };
      g.rows++; g.qty += r.shipped; groups.set(k, g);
    }
    const byHow = (how) => matched.filter((r) => r.by === how).length;
    const dates = parsed.rows.map((r) => r.shipDate).sort();
    const styleNames = [...new Set(state.index.styles.map((s) => s.styleName))].sort();
    const differs = [...new Set(matched.filter((r) => r.styleDiffers).map((r) => `${r.poNo}: "${r.fileStyle}" → ${r.match.styleName}`))];
    const saveRows = () => matched.filter((r) => !r.foreign && !p.ignored.has(`${r.poNo}|${normStyle(r.fileStyle)}`));

    const groupRow = (g) => {
      const pick = h('select', { 'aria-label': 'Style' }, h('option', { value: '' }, 'Choose the style…'), ...styleNames.map((n) => h('option', { value: n }, n)));
      return h('tr.unmatched', { 'data-key': g.key },
        h('td', g.poNo || '(no PO)'), h('td', g.fileStyle || '(no style)'), h('td.num', g.rows), h('td.num', fmt.qty(g.qty)),
        h('td', g.fileStyle ? [pick, ' ', h('button.assign', { type: 'button', onclick: async () => {
          if (!pick.value) return;
          try { await db.saveShippedAlias(normStyle(g.fileStyle), pick.value); state.meta.aliases[normStyle(g.fileStyle)] = pick.value; drawCheck(); } catch (ex) { showError(err, ex); }
        } }, 'Assign')] : h('span.muted', 'PO not in the app. Import its SO first, or ignore.')),
        h('td', h('label', h('input', { type: 'checkbox', className: 'ignore', checked: p.ignored.has(g.key), onchange: (e) => { if (e.target.checked) p.ignored.add(g.key); else p.ignored.delete(g.key); drawCheck(); } }), ' ignore')));
    };

    clear(flow).append(h('section.card', { id: 'check' },
      h('h2', `Check ${p.fileName}`),
      h('p', { id: 'check-summary' },
        `${parsed.rows.length} rows, ${fmt.date(dates[0])} to ${fmt.date(dates.at(-1))}. Matched by PO: ${byHow('po')}; by SO + style: ${byHow('so+style')}; by an assigned style name: ${byHow('alias') + byHow('style')}; not matched: ${unmatched.length}. ${foreign.length ? `${foreign.length} rows are of SOs not in the app (other orders) and are left out.` : ''}`),
      p.remembered ? h('p.muted', 'Columns remembered from the last file with these headings. ', h('button.link', { type: 'button', id: 'change-columns', onclick: drawMapping }, 'Change columns')) : h('button.link', { type: 'button', id: 'change-columns', onclick: drawMapping }, 'Change columns'),
      parsed.warnings.length ? h('details', h('summary', `${parsed.warnings.length} rows skipped`), h('ul', parsed.warnings.slice(0, 50).map((w) => h('li', w)))) : null,
      differs.length ? h('details', { id: 'differs' }, h('summary', `${differs.length} PO(s) have another style name in the file (matched by PO, nothing to do)`), h('ul', differs.slice(0, 50).map((w) => h('li', w)))) : null,
      groups.size ? h('div', h('h3', 'Not matched to a style'), h('p.muted', 'Choose the style for a file style name once; it is remembered. Rows left unmatched are still saved (they match later) unless ignored.'),
        h('table.small', h('thead', h('tr', ['PO', 'Style in the file', 'Rows', 'Shipped qty', 'Assign', ''].map((t) => h('th', t)))), h('tbody', [...groups.values()].map(groupRow)))) : h('p.muted', 'Everything matched a style.'),
      h('p', h('button', { id: 'save-shipped', type: 'button', onclick: save }, `Save ${saveRows().length} rows`), ' ', h('span.muted', `Replaces what is saved for ${fmt.date(dates[0])} – ${fmt.date(dates.at(-1))}.`))));

    async function save() {
      try {
        const rows = saveRows();
        if (!rows.length) throw new Error('There is nothing to save.');
        const r = await db.saveShippedFile(p.fileName, rows);
        state.pending = null; clear(flow);
        await load();
        result.textContent = `Saved ${r.added} rows from ${p.fileName}` + (r.replaced ? `, replacing ${r.replaced} rows already saved for those dates.` : '.');
        state.month = monthsOf(rows).at(-1) ?? state.month;
        drawGrid(); drawUploads();
      } catch (ex) { showError(err, ex); }
    }
  }

  // ───────── 4. day-by-day view of what is saved
  function drawGrid() {
    const months = monthsOf(state.stored);
    if (!months.length) { clear(gridBox).append(h('p.muted', { id: 'shipped-empty' }, 'No shipped file saved yet. Upload one above.')); return; }
    if (!months.includes(state.month)) state.month = months.at(-1);
    const grid = shippedDayGrid(matchAll(state.stored), state.month, state.metric);
    const monthSel = h('select', { id: 'shipped-month', onchange: (e) => { state.month = e.target.value; drawGrid(); } }, months.map((m) => h('option', { value: m, selected: m === state.month }, monthName(m))));
    const metricSel = h('select', { id: 'shipped-metric', onchange: (e) => { state.metric = e.target.value; drawGrid(); } }, Object.entries(METRICS).map(([k, v]) => h('option', { value: k, selected: k === state.metric }, v)));
    const cell = (v, cls = 'num') => h(`td.${cls}`, v ? fmt.qty(v) : '');
    clear(gridBox).append(
      h('div.controls', monthSel, metricSel, h('button', { id: 'download-shipped', type: 'button', 'data-icon': 'download', onclick: () => downloadBlob(`Shipped_${state.month}.xlsx`, workbookBlob({ [state.month]: shippedExcelRows(grid) })) }, 'Download this month (Excel)')),
      h('div.scroll', h('table.sheet.day-grid', { id: 'shipped-grid' },
        h('thead', h('tr', h('th', 'Style'), h('th', 'PO'), grid.days.map((d) => h('th.num', Number(d.slice(8)))), h('th.num', 'Total'))),
        h('tbody', grid.rows.map((r) => h(`tr.${r.level}-row${r.differs ? '.differs' : ''}`, h('td', r.level === 'style' ? r.label : ''), h('td', r.level === 'po' ? r.label : ''), grid.days.map((d) => cell(r.byDay[d])), cell(r.total, 'num.total-col')))),
        h('tfoot', h('tr.grand', h('td', 'Total'), h('td'), grid.days.map((d) => cell(grid.total.byDay[d])), cell(grid.total.total, 'num.total-col'))))),
      helpNote('Calendar days of the month. The Forecast tab uses the same calendar months (each PO on its exact date).'));
  }
  function drawUploads() {
    clear(uploadsBox).append(state.meta.uploads.length ? h('details', h('summary', `Last uploads (${state.meta.uploads.length})`),
      h('table.small', h('tbody', state.meta.uploads.map((u) => h('tr', h('td', u.fileName), h('td', `${fmt.date(u.dateFrom)} – ${fmt.date(u.dateTo)}`), h('td.num', `${u.rowCount} rows`), h('td', fmt.date(u.uploadedAt))))))) : '');
  }

  el.append(h('h1', 'Daily shipped'), err, zone, result, flow, h('h2', 'Shipped day by day'), gridBox, uploadsBox);
  const waiting = take('shipped');
  try { await load(); drawGrid(); drawUploads(); if (waiting?.[0]) await onFile(waiting[0]); } catch (ex) { showError(err, ex); clear(gridBox).append(h('p.muted', 'The shipped-file tables are not in the database yet. Run the forecast SQL update (docs/setup.md).')); }
}
