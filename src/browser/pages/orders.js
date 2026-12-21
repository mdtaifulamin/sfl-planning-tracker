// orders.js — the start page: every SO with buyer, styles, total qty, nearest IHOD, open flags and whether it is
// ready to archive. Shown as cards (default, easy to read on a phone too) or, with the Cards | List switch, as the table.
// The SO number opens that SO's Production screen. "Export all to Excel" saves a backup workbook of every active SO.
// Depends on: db.js, ui.js, files, lib/readyToArchive, lib/archiveSheets, lib/orderList. Used by: app.js route #/orders.
import { db } from '../db.js';
import { newSoLayout } from '../layout.js';
import { h, fmt } from '../ui.js';
import { workbookBlob, downloadBlob } from '../files.js';
import { readyToArchive } from '../../lib/readyToArchive.js';
import { archiveSheets, ordersSheet } from '../../lib/archiveSheets.js';
import { sortOrders, filterOrders, shortStyles } from '../../lib/orderList.js';

const today = () => new Date().toLocaleDateString('en-CA');
const VIEW_KEY = 'orders-view';   // 'cards' (default) or 'list', remembered on this device
const getView = () => { try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'cards'; } catch { return 'cards'; } };
const setView = (v) => { try { localStorage.setItem(VIEW_KEY, v); } catch { /* not remembered */ } };

/** "in 12 days" / "today" / "3 days ago" for an ISO date, with how many days away it is */
function dueNote(iso) {
  if (!iso) return null;
  const days = Math.round((new Date(`${String(iso).slice(0, 10)}T00:00:00`) - new Date(`${today()}T00:00:00`)) / 86400000);
  if (!Number.isFinite(days)) return null;
  const s = (n) => `${n} day${n === 1 ? '' : 's'}`;
  return { days, text: days === 0 ? 'today' : days > 0 ? `in ${s(days)}` : `${s(-days)} ago` };
}

// The look of the cards. Kept here so this screen is one file; it is added to the page once.
const CSS = `
.so-tools { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin: 6px 0 12px; }
.so-tools input[type=search] { flex: 1 1 240px; max-width: 380px; }
.so-tools .spacer { flex: 1; }
.so-tools [hidden], .muted.small[hidden] { display: none !important; }
.seg { display: inline-flex; padding: 3px; gap: 2px; background: #eceef2; border-radius: 999px; }
.seg button { border: 0; background: transparent; box-shadow: none; border-radius: 999px; padding: 5px 14px; color: var(--muted); font-weight: 600; cursor: pointer; }
.seg button.on { background: #fff; color: var(--ink); box-shadow: var(--raise); }
.so-summary { display: flex; gap: 8px; flex-wrap: wrap; margin: 0 0 14px; }
.so-summary span { background: #fff; border: 1px solid var(--hair); border-radius: 999px; padding: 3px 12px; font-size: 13px; color: var(--muted); }
.so-summary b { color: var(--ink); margin-left: 4px; }
.so-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); gap: 16px; }
.so-card { background: #fff; border: 1px solid var(--hair); border-left: 4px solid #cfd6e1; border-radius: 16px; box-shadow: var(--lift); padding: 16px 18px; display: flex; flex-direction: column; gap: 12px; transition: box-shadow .15s, transform .15s; }
.so-card:hover { box-shadow: 0 8px 24px rgba(16, 24, 40, .10); transform: translateY(-1px); }
.so-card.has-flags { border-left-color: #f0a23b; } .so-card.clean { border-left-color: #4cb782; }
.so-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
.so-id { display: grid; line-height: 1.2; }
.so-id a { font-size: 20px; font-weight: 700; color: var(--brand); text-decoration: none; }
.so-id a:hover { text-decoration: underline; }
.so-buyer { font-size: 12px; color: var(--muted); letter-spacing: .03em; }
.so-styles { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; min-height: 24px; }
.so-styles .chip { background: var(--brand-2); color: var(--brand); border-radius: 999px; padding: 2px 10px; font-size: 12px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.so-styles a.more { font-size: 12px; }
.so-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; background: #f6f8fb; border-radius: 12px; padding: 10px 12px; }
.so-stats .stat { display: grid; gap: 2px; align-content: start; }
.so-stats small { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .05em; }
.so-stats b { font-size: 15px; }
.so-stats em { font-style: normal; font-size: 11px; color: var(--muted); }
.so-stats em.soon { color: var(--warn); font-weight: 600; }
.so-actions { display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; margin-top: auto; }
.so-actions a { font-size: 13px; text-decoration: none; color: var(--brand); padding: 4px 10px; border-radius: 999px; background: var(--brand-2); }
.so-actions a:hover { background: #d8e6f4; }
.so-actions a.btn.primary { color: #fff; padding: 5px 14px; font-weight: 600; }
.so-actions a.archive { background: transparent; color: var(--muted); margin-left: auto; }
.so-actions a.archive:hover { color: var(--bad); background: var(--bad-bg); }
`;
const addStyle = () => { if (!document.getElementById('orders-style')) document.head.append(h('style', { id: 'orders-style' }, CSS)); };

export async function render(el, params, profile) {
  addStyle();
  const orders = (await db.listOrders()).map((o) => ({
    ...o, ...(() => { const r = readyToArchive({ lastIhod: o.last_ihod, posWithoutPdf: o.pos_without_pdf, readyManual: o.ready_manual }, today()); return { ready: r.ready, readyReason: r.reason }; })(),
  }));
  const exportAll = async () => {
    const sheets = { Orders: ordersSheet(orders) };
    for (const o of orders) {
      const s = archiveSheets(await db.getOrder(o.so_no), []);
      sheets[`${o.so_no} fabric`] = s.Fabric;
      sheets[`${o.so_no} shipment`] = s['Shipment & production'];
    }
    downloadBlob(`planning-tracker-export_${today()}.xlsx`, workbookBlob(sheets));
  };
  el.append(h('div.row', h('h1', 'Orders'), h('span.spacer'),
    orders.length ? h('button', { id: 'export-all', onclick: exportAll }, 'Export all to Excel') : '',
    h('a.btn.primary', { href: '#/import' }, '+ Import SO')));
  if (!orders.length) {
    el.append(h('div.card', h('p', 'No orders yet. '), h('a', { href: '#/import' }, 'Import the first SO')));
    return;
  }
  const so = (o, page, text, cls = '') => h(`a${cls}`, { href: `#/so/${encodeURIComponent(o.so_no)}/${page}` }, text);
  // Sorted by SO number unless the planner picks another order (cards) or taps a heading (list; tap again to reverse). A search box narrows the list.
  let sortKey = 'so', sortDir = 'asc', text = '', view = getView();
  const expanded = new Set();
  const COLS = [['SO', 'so'], ['Buyer', 'buyer'], ['Styles', null], ['Total qty', 'total'], ['Nearest IHOD', 'ihod'], ['Open flags', 'flags'], ['Archive', null], ['Open', null]];
  const SORTS = [['so', 'SO number'], ['buyer', 'Buyer'], ['total', 'Total qty'], ['ihod', 'Nearest IHOD'], ['flags', 'Open flags']];
  const box = h('div', { id: 'orders-box' });
  const summary = h('div.so-summary', { id: 'orders-summary' });
  const search = h('input', { type: 'search', id: 'order-search', placeholder: 'Search SO number or style…', oninput: (e) => { text = e.target.value; draw(); } });
  const sortSel = h('select', { id: 'order-sort', title: 'Sort the cards by', onchange: (e) => { sortKey = e.target.value; draw(); } },
    SORTS.map(([k, t]) => h('option', { value: k }, t)));
  const dirBtn = h('button', { id: 'order-dir', type: 'button', onclick: () => { sortDir = sortDir === 'asc' ? 'desc' : 'asc'; draw(); } });
  const viewBtn = (v, t) => h('button', { id: `view-${v}`, type: 'button', onclick: () => { view = v; setView(v); draw(); } }, t);
  const bCards = viewBtn('cards', 'Cards'), bList = viewBtn('list', 'List');
  const hint = h('span.muted.small', 'Sorted by SO number — tap a heading to sort by it');
  const tools = h('div.so-tools', search, sortSel, dirBtn, h('span.spacer'), h('div.seg', bCards, bList));

  const stat = (label, value, note) => h('div.stat', h('small', label), h('b', value), note ?? null);

  const card = (o) => {
    const names = String(o.styles ?? '').split(/,\s*/).filter(Boolean), open = expanded.has(o.so_no);
    const shown = open ? names : names.slice(0, 3), more = names.length - 3;
    const due = dueNote(o.nearest_ihod);
    return h(`article.so-card${o.open_flags ? '.has-flags' : '.clean'}`, { 'data-so': o.so_no },
      h('div.so-head',
        h('div.so-id', so(o, 'shipment', h('strong', o.so_no)), h('span.so-buyer', o.buyer)),
        h(`span.ready-pill.pill${o.ready ? '.ok' : ''}`, { title: o.readyReason }, o.ready ? 'Ready' : 'Not ready')),
      h('div.so-styles', shown.map((n) => h('span.chip', { title: n }, n)),
        more > 0 ? h('a.more', { href: 'javascript:void(0)', onclick: () => { open ? expanded.delete(o.so_no) : expanded.add(o.so_no); draw(); } }, open ? 'show less' : `+ ${more} more`) : null),
      h('div.so-stats',
        stat('Total qty', fmt.qty(o.total_qty)),
        stat('Nearest IHOD', o.nearest_ihod ? fmt.date(o.nearest_ihod) : '–', due ? h(`em${due.days >= 0 && due.days <= 14 ? '.soon' : ''}`, due.text) : null),
        stat('Open flags', o.open_flags ? h('span.pill.warn', `⚠ ${o.open_flags}`) : h('span.pill.ok', '✓ none'))),
      h('div.so-actions',
        so(o, 'shipment', 'Production', '.btn.primary'),
        newSoLayout() ? so(o, 'overview', 'Overview') : null,
        so(o, 'fabric', 'Fabric'), so(o, 'colors', 'Colors'), so(o, 'po', 'POs'),
        so(o, 'archive', 'Archive', '.archive')));
  };

  const listTable = (rows) => {
    const head = h('thead', h('tr', COLS.map(([t, k]) => k
      ? h('th.sortable', { 'data-sort': k, onclick: () => { if (sortKey === k) sortDir = sortDir === 'asc' ? 'desc' : 'asc'; else { sortKey = k; sortDir = 'asc'; } draw(); } },
        t, sortKey === k ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '')
      : h('th', t))));
    const body = h('tbody', rows.map((o) => {
      const st = shortStyles(o.styles, 4), open = expanded.has(o.so_no);
      return h('tr', { 'data-so': o.so_no },
        h('td', so(o, 'shipment', h('strong', o.so_no))), h('td', o.buyer),   // the SO number opens its Production screen (owner, 21 Dec 2026)
        h('td.styles', open || !st.more ? o.styles : st.shown, st.more ? [' ', h('a.more', { href: 'javascript:void(0)', onclick: () => { open ? expanded.delete(o.so_no) : expanded.add(o.so_no); draw(); } }, open ? 'show less' : `+ ${st.more} more`)] : ''),
        h('td.num', fmt.qty(o.total_qty)), h('td', fmt.date(o.nearest_ihod)),
        h('td.num', o.open_flags ? h('span.pill.warn', `⚠ ${o.open_flags}`) : h('span.pill.ok', '✓')),
        h('td', h(`span.ready-pill.pill${o.ready ? '.ok' : ''}`, { title: o.readyReason }, o.ready ? 'Ready' : 'Not ready'), ' ', so(o, 'archive', 'Archive')),
        h('td.open-links', newSoLayout() ? so(o, 'overview', 'Overview') : '', so(o, 'fabric', 'Fabric'), so(o, 'shipment', 'Production'), so(o, 'colors', 'Colors'), so(o, 'po', 'POs')));
    }));
    return h('div.table-wrap', h('table', { id: 'orders' }, head, body));
  };

  const draw = () => {
    const rows = sortOrders(filterOrders(orders, text), sortKey, sortDir);
    bCards.className = view === 'cards' ? 'on' : ''; bList.className = view === 'list' ? 'on' : '';
    sortSel.value = sortKey; sortSel.hidden = view === 'list';
    dirBtn.hidden = view === 'list'; dirBtn.textContent = sortDir === 'asc' ? '↑ Low to high' : '↓ High to low';
    hint.hidden = view !== 'list';
    const qty = rows.reduce((t, o) => t + (Number(o.total_qty) || 0), 0), flagged = rows.filter((o) => o.open_flags).length;
    summary.replaceChildren(h('span', 'Orders', h('b', String(rows.length))), h('span', 'Total qty', h('b', fmt.qty(qty))),
      h('span', 'With open flags', h('b', String(flagged))), h('span', 'Ready to archive', h('b', String(rows.filter((o) => o.ready).length))));
    if (!rows.length) box.replaceChildren(h('p.muted', 'No SO matches that search.'));
    else box.replaceChildren(view === 'list' ? listTable(rows) : h('div.so-grid', { id: 'orders-cards' }, rows.map(card)));
  };
  el.append(tools, hint, summary, box);
  draw();
}
