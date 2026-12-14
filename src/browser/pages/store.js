// store.js — "Store stock": the store's daily Finished Fabrics Running Stock file (owner, 8 Dec 2026). Drop the file: the Hugo Boss rows
// are kept (each new file replaces the last; remarks picked by hand follow their row). Each row gets the store's Remark suggested from the
// app (cutting complete → Leftover or Closed Style, cutting open → by pre-production, no SO → leftover; see lib/storeStock), the planner can
// pick another, and "Download filled file" writes Remarks + Team Leader (Mr. Arif) into the store's own file, ready to send back.
// Depends on: db, ui, files, allOrders, handoff, styledExcel (ExcelJS), lib/storeStock. Route: #/store.
import { db } from '../db.js';
import { canWriteTab } from '../../lib/tabGroups.js';
import { h, clear, dropZone, loadingView, helpNote } from '../ui.js';
import { readWorkbookGrid, downloadBlob } from '../files.js';
import { readOrders } from '../allOrders.js';
import { take } from '../handoff.js';
import { loadExcelJS } from '../styledExcel.js';
import { isStockGrid, parseStockGrid, stockKey, storeList, stockColumns, stockHeaderRow, REMARKS, TEAM_LEADER, BUYER } from '../../lib/storeStock.js';

const q = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const day = (iso) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
let lastFile = null;   // the store's file dropped in this visit: "Download filled file" fills it without asking again

/** the stock grid in a workbook (the Details sheet, or whichever sheet has the headings) */
const stockSheet = (grids) => Object.values(grids).find((g) => isStockGrid(g)) ?? null;

export async function render(el, _params, me) {
  const readOnly = !canWriteTab(me, 'store');   // read-only role, or View level for this group (lib/tabGroups.js)
  const input = h('input', { type: 'file', accept: '.xlsx,.xls', hidden: true });
  const msg = h('div'), box = h('div.store-box');
  let stock = null, list = [], show = 'all', text = '';
  el.append(h('h1', 'Store stock'),
    readOnly ? '' : h('div.card', dropZone("Drop the store's running-stock file here", 'Finished Fabrics Running Stock (the daily file from the store); Hugo Boss rows are read', input, (fs) => upload(fs[0]))),
    msg, box,
    helpNote(`Each day's file replaces the last. For every Hugo Boss row the app suggests the store's Remark: no SO or an archived SO → Leftover or Closed Style; the fabric's colour fully cut (cut ≥ order qty) → Leftover or Closed Style; cutting still open → Sample or Approval Pending (sample not approved), Pre-production (PP meeting not held) or Free for production. Advance/Buffer Stock, Without Trims, SFL-2 and Use in the upcoming order you pick by hand; a remark you pick stays with that row in the next days' files. "Download filled file" writes the remarks and Team Leader (${TEAM_LEADER}) into the store's own file.`));

  async function load() {
    clear(box).append(loadingView('Loading store stock…'));
    try { stock = await db.getStoreStock(); } catch (ex) {
      clear(box);
      msg.replaceChildren(h('div.notice.error', /store_stock/.test(ex.message) ? 'The database update for Store stock has not been run yet (supabase/updates/2026-12-21-store-stock.sql). Ask the admin.' : ex.message));
      return;
    }
    if (!stock.rows.length) { clear(box).append(h('p.muted', 'No stock file yet: drop the store’s running-stock file above.')); return; }
    const [inApp, archived, ppData] = await Promise.all([
      db.listOrders().then((r) => new Set(r.map((o) => o.so_no))).catch(() => new Set()),
      db.listArchived().then((r) => new Set(r.filter((a) => !a.restored_at).map((a) => a.so_no))).catch(() => new Set()),
      db.listPreproduction().catch(() => ({ pp: [] }))]);
    const sos = [...new Set(stock.rows.map((r) => r.soNo).filter((s) => s && inApp.has(s)))];
    const read = await readOrders(db, sos);
    const orders = new Map(read.orders.map((o) => [o.so_no, o]));
    const pp = new Map((ppData.pp ?? []).map((p) => [p.style_id, p]));
    const overrides = new Map(stock.rows.filter((r) => r.remark).map((r) => [stockKey(r), r.remark]));
    list = storeList(stock.rows, { orders, archived, pp, overrides }).map((r, i) => ({ ...r, id: stock.rows[i].id }));
    draw();
  }

  async function upload(file) {
    if (!file) return;
    msg.replaceChildren(h('div.muted', `Reading ${file.name}…`));
    try {
      const grid = stockSheet(await readWorkbookGrid(file));
      if (!grid) throw new Error(`${file.name} is not the store running-stock file (no Material … Unrestricted Stock … STYLE Number headings).`);
      const { reportDate, rows } = parseStockGrid(grid);
      if (!rows.length) throw new Error(`${file.name} has no ${BUYER} rows.`);
      const keep = new Map((stock?.rows ?? []).filter((r) => r.remark).map((r) => [stockKey(r), r.remark]));   // remarks picked by hand follow their row
      await db.saveStoreStock({ reportDate, fileName: file.name, rows: rows.map((r) => ({ ...r, remark: keep.get(stockKey(r)) ?? null })) });
      lastFile = file;
      msg.replaceChildren(h('div.notice.ok', `Saved ${rows.length} ${BUYER} rows from ${file.name}${reportDate ? ` (report of ${day(reportDate)})` : ''}.`));
      await load();
    } catch (ex) { msg.replaceChildren(h('div.notice.error', ex.message)); }
  }

  function draw() {
    const count = (fn) => list.filter(fn).length, kg = (fn) => list.filter(fn).reduce((t, r) => t + r.qty, 0);
    const chips = [['all', 'All', () => true], ['choose', 'Needs a choice', (r) => !r.remark], ...REMARKS.map((x) => [x, x, (r) => r.remark === x])]
      .filter(([k, , fn]) => k === 'all' || k === show || count(fn));
    const pick = chips.find(([k]) => k === show)?.[2] ?? (() => true);
    const tools = h('div.row.compact.store-tools',
      h('span.muted', `Report of ${day(stock.reportDate) || '—'} · ${stock.fileName} · ${list.length} ${BUYER} rows · ${q(kg(() => true))} KG`),
      h('input.store-search', { type: 'search', placeholder: 'Search SO, style, material…', value: text, oninput: (e) => { text = e.target.value; drawTable(); } }),
      h('button', { id: 'store-download', onclick: () => downloadFilled() }, '⬇ Download filled file'));
    const chipRow = h('div.store-chips', chips.map(([k, label, fn]) => h(`button.chip${k === show ? '.on' : ''}${k === 'choose' ? '.warn' : ''}`, { 'data-k': k, onclick: () => { show = k; draw(); } },
      `${label} (${count(fn)} · ${q(kg(fn))} KG)`)));
    const tableBox = h('div.table-wrap.store-wrap');
    function drawTable() {
      const shown = list.filter((r) => pick(r) && (!text || [r.soNo, r.style, r.styleName, r.material, r.description].join(' ').toLowerCase().includes(text.toLowerCase())));
      tableBox.replaceChildren(h('table.store-table',
        h('thead', h('tr', ['SO', 'Style', 'Material', 'Description', 'Item', 'Batch', 'Qty', 'Unit', 'In the app', 'Remarks'].map((t) => h('th', t)))),
        h('tbody', shown.map((r) => h(`tr${r.remark ? '' : '.need'}`, { 'data-id': r.id },
          h('td', r.soNo || '—'), h('td', r.style || r.styleName || '—'), h('td', r.material), h('td.desc', r.description), h('td', r.soItem), h('td.small', r.batch),
          h('td.num', q(r.qty)), h('td', r.unit), h('td.why', r.why),
          h('td.rem', h('select.store-remark', { disabled: readOnly, onchange: (e) => setRemark(r, e.target.value) },
            h('option', { value: '' }, '— choose —'), REMARKS.map((x) => h('option', { value: x, selected: x === r.remark }, x))),
            r.auto && r.remark ? h('span.auto-tag', { title: 'Suggested by the app; pick another to change it' }, 'auto') : '')))),
        h('tfoot', h('tr', h('td', { colSpan: 6 }, `${shown.length} rows`), h('td.num', q(shown.reduce((t, r) => t + r.qty, 0))), h('td', { colSpan: 3 })))));
    }
    drawTable();
    clear(box).append(tools, chipRow, tableBox);
  }

  async function setRemark(r, value) {
    const back = value === r.autoRemark;          // picking the suggestion again = no hand-picked remark
    try {
      await db.setStoreRemark(r.id, back ? null : value || null);
      const s = stock.rows.find((x) => x.id === r.id); if (s) s.remark = back ? null : value || null;
      Object.assign(r, { remark: value, auto: back });
      draw();
    } catch (ex) { msg.replaceChildren(h('div.notice.error', ex.message)); }
  }

  /** fills Remarks and Team Leader of the Hugo Boss rows in the store's own file (rows matched by material, SO, item, batch and qty) */
  async function downloadFilled() {
    let file = lastFile;
    if (!file) {
      file = await new Promise((res) => { const pickIt = h('input', { type: 'file', accept: '.xlsx', onchange: () => res(pickIt.files[0] ?? null) }); pickIt.click(); });
      if (!file) return;
    }
    try {
      const ExcelJS = await loadExcelJS();
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      const val = (c) => { const v = c.value; return v && typeof v === 'object' ? (v.result ?? v.richText?.map((t) => t.text).join('') ?? v.text ?? '') : v; };
      let ws = null, hr = -1, cols = null;
      for (const sheet of wb.worksheets) {
        const grid = [];
        sheet.eachRow({ includeEmpty: true }, (row, n) => { if (n <= 60) grid[n - 1] = row.values.slice(1).map((v) => (v && typeof v === 'object' ? (v.result ?? v.richText?.map((t) => t.text).join('') ?? '') : v)); });
        const at = stockHeaderRow(grid.map((r) => r ?? []));
        if (at >= 0) { ws = sheet; hr = at + 1; cols = stockColumns(grid[at]); break; }
      }
      if (!ws) throw new Error(`${file.name} is not the store running-stock file.`);
      const queue = new Map();
      for (const r of list) { const k = stockKey(r); if (!queue.has(k)) queue.set(k, []); queue.get(k).push(r.remark); }
      let filled = 0;
      ws.eachRow((row, n) => {
        if (n <= hr) return;
        const cell = (i) => row.getCell(i + 1);
        if (String(val(cell(cols.buyer)) ?? '').trim().toUpperCase() !== BUYER) return;
        const k = stockKey({ material: val(cell(cols.material)), soNo: String(val(cell(cols.so)) ?? '').trim(), soItem: String(val(cell(cols.item)) ?? '').trim(),
          batch: String(val(cell(cols.batch)) ?? '').trim(), qty: Number(val(cell(cols.qty))) });
        const remark = queue.get(k)?.shift();
        if (remark === undefined) return;
        if (cols.teamLeader >= 0) cell(cols.teamLeader).value = TEAM_LEADER;
        if (cols.remarks >= 0) cell(cols.remarks).value = remark || null;
        filled++;
      });
      const buf = await wb.xlsx.writeBuffer();
      downloadBlob(file.name.replace(/\.xlsx?$/i, '') + '_HB_filled.xlsx', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      msg.replaceChildren(h('div.notice.ok', `Filled Remarks and Team Leader on ${filled} ${BUYER} rows of ${file.name}.`));
    } catch (ex) { msg.replaceChildren(h('div.notice.error', ex.message)); }
  }

  const waiting = take('store');
  await load();
  if (waiting?.length && !readOnly) await upload(waiting[0]);
}
