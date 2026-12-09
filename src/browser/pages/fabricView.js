// fabricView.js — "Fabric" screen, like the planners' Fabric sheet: one row per style + fabric with
// linked colors, order qty, required, excess, leftover (editable), total required, then per IHOD week the
// order qty and fabric required, coloured by how much received fabric covers it (earliest week first). Depends on: db, ui, soNav, flagsPanel, lib/views.
import { fabricPart } from '../../lib/fabricPart.js';
import { isTrim } from '../../lib/units.js';
import { db } from '../db.js';
import { h, fmt, showError } from '../ui.js';
import { soNav } from './soNav.js';
import { flagsPanel } from './flagsPanel.js';
import { styleFilter } from './styleFilter.js';
import { styleFromHash } from '../layout.js';
import { buildFabricRows } from '../../lib/views.js';
import { ITEM_TYPES } from '../../lib/leadDays.js';
import { posOf, poFabricGrid } from '../../lib/poFabric.js';
import { poFabricLayout } from '../../lib/sheetLayout.js';
import { styledWorkbookBlob } from '../styledExcel.js';
import { downloadBlob } from '../files.js';

/** pick a PO, download its fabric as Excel: items, colours, fabric need, received, balance (owner, 9 Dec 2026) */
function poDownload() {
  const sel = h('select', { id: 'po-fabric-pick', title: 'Choose a PO to download its fabric' }, h('option', { value: '' }, 'PO…'));
  const btn = h('button', { type: 'button', id: 'po-fabric-download', 'data-icon': 'download', disabled: true, onclick: async () => {
    if (!sel.value || !poDownload.order) return;
    const g = poFabricGrid(poDownload.order, sel.value);
    downloadBlob(`Fabric_SO${String(poDownload.order.so_no).replace(/^3000/, '')}_PO${sel.value}.xlsx`, await styledWorkbookBlob([poFabricLayout(g)]));
  } }, 'PO fabric (Excel)');
  sel.onchange = () => { btn.disabled = !sel.value; };
  poDownload.fill = (order) => { poDownload.order = order; sel.replaceChildren(h('option', { value: '' }, 'PO…'), ...posOf(order).map((p) => h('option', { value: p }, p))); };
  return h('span.po-download', sel, btn);
}

export async function render(el, { soNo }) {
  let order = await db.getOrder(soNo);
  if (!order) { el.append(h('div.error', `SO ${soNo} not found`)); return; }
  const tableBox = h('div.table-wrap');
  const legendBox = h('div');
  const removedBox = h('div', { id: 'removed-fabrics' });
  const msg = h('div.error');
  let showWeeks = true;                            // the week columns can be hidden
  const closed = new Set();                       // style names the planner has collapsed
  const filter = styleFilter(order.styles.map((s) => s.sap_name), () => draw());
  if (styleFromHash()) filter.set(styleFromHash());   // opened from a style link: show just that style
  const bulk = (collapse) => { closed.clear(); if (collapse) order.styles.forEach((s) => closed.add(s.sap_name)); draw(); };
  const help = h('p.muted.small', { hidden: true }, 'Week columns: order qty and fabric needed for shipments in that week (Monday date) = (required + excess) × week qty ÷ order qty. * = from SAP dates (no PO PDF linked yet). Cell colour: green = covered by fabric received, amber = partly, red = nothing yet (leftover in stock plus received fabric cover the earliest week first). Hover a week cell for covered / short.');
  el.append(soNav(soNo, 'fabric'), h('div.row.compact', h('h1', 'Fabric'), filter.el,
    h('button', { type: 'button', id: 'expand-all', 'data-icon': 'expand', onclick: () => bulk(false) }, 'Expand'),
    h('button', { type: 'button', id: 'collapse-all', 'data-icon': 'collapse', onclick: () => bulk(true) }, 'Collapse'),
    h('button', { type: 'button', id: 'toggle-weeks', 'data-icon': 'columns', onclick: (e) => { showWeeks = !showWeeks; e.target.textContent = showWeeks ? 'Hide weeks' : 'Show weeks'; draw(); } }, 'Hide weeks'),
    h('button', { type: 'button', id: 'fabric-help', title: 'How to read the week columns', onclick: () => { help.hidden = !help.hidden; } }, '?'),
    poDownload()),
    help,
    msg, tableBox, legendBox, removedBox, flagsPanel(order));

  poDownload.fill(order);
  // Item type per style (lead days per item in Settings › Item types) and expected fabric delivery per fabric.
  const itemNames = ((await db.getItemTypes().catch(() => null)) ?? []).map((i) => i.name);
  const typesFor = (cur) => { const list = itemNames.length ? itemNames : ITEM_TYPES; return list.includes(cur) ? list : [...list, cur]; };   // a removed item still shows on styles that use it
  const styleOf = (name) => order.styles.find((s) => s.sap_name === name);
  const fabricOf = (id) => order.styles.flatMap((s) => s.fabrics).find((f) => f.id === id);
  const itemTypeSelect = (name) => h('select.item-type', { title: 'Item type', 'data-style': name, onclick: (e) => e.stopPropagation(),
    onchange: async (e) => { await db.setStyleItemType(styleOf(name).id, e.target.value); styleOf(name).item_type = e.target.value; } },
    typesFor(styleOf(name).item_type ?? 'Polo').map((t) => h('option', { value: t, selected: (styleOf(name).item_type ?? 'Polo') === t }, t)));
  const expectedInput = (id) => h('input.cell.expected', { type: 'date', value: fabricOf(id).expected_delivery ?? '',
    onchange: async (e) => { await db.setFabricExpectedDelivery(id, e.target.value || null); fabricOf(id).expected_delivery = e.target.value || null; draw(); } });

  // Remove a fabric line (kept for 15 days, so it can be undone) and the list of removed lines with Undo.
  const DAY = 86400000;
  async function afterChange() { order = await db.getOrder(soNo); poDownload.order = order; draw(); await drawRemoved(); }
  async function removeLine(r) {
    showError(msg, null);
    const recv = r.received ? ` Its ${fmt.dec(r.received)} ${r.unit} received are removed with it.` : '';
    if (!confirm(`Remove "${r.description}" from ${r.styleName}?${recv} You can undo this for 15 days.`)) return;
    try { await db.removeFabric(r.id); await afterChange(); } catch (ex) { showError(msg, ex); }
  }
  async function drawRemoved() {
    let list = [];
    try { list = await db.listRemovedFabrics(soNo); } catch { list = []; }   // update script not run yet: nothing to show
    if (!list.length) { removedBox.replaceChildren(); return; }
    removedBox.replaceChildren(h('div.card', h('h3', `Removed fabric lines (${list.length})`), h('p.muted.small', 'Kept for 15 days. Undo puts the line back with its received quantities.'),
      h('table', h('thead', h('tr', ['Style', 'Fabric', 'Required', 'Removed', 'Left to undo', ''].map((t) => h('th', t)))),
        h('tbody', list.map((x) => h('tr', { 'data-removal': x.id }, h('td', x.styleName), h('td', x.description, h('div.small.muted', x.material.replace(/^0+/, ''))),
          h('td.num', `${fmt.dec(x.required)} ${x.unit}`), h('td', fmt.date(x.removedAt.slice(0, 10))), h('td', `${Math.max(0, Math.ceil(15 - (Date.now() - Date.parse(x.removedAt)) / DAY))} days`),
          h('td', h('button.undo-remove', { type: 'button', onclick: async (e) => {
            e.target.disabled = true; showError(msg, null);
            try { await db.restoreFabric(x.id); await afterChange(); } catch (ex) { showError(msg, ex); e.target.disabled = false; }
          } }, 'Undo'))))))));
  }

  // consumption per dozen: booking, and SAP's (from the BOM upload) with the difference; over 5% apart is flagged
  const consCell = (r) => {
    const c = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 3 }));
    if (r.sapCons == null) return h('td.num.cons', { title: 'Booking consumption (no SAP BOM uploaded for this style)' }, c(r.bookingCons));
    const off = Math.abs(r.consDiffPct ?? 0) > 5;
    return h(`td.num.cons${off ? '.cons-off' : ''}`, { title: `Booking ${c(r.bookingCons)} / dz, SAP ${c(r.sapCons)} / dz (${r.consDiffPct > 0 ? '+' : ''}${r.consDiffPct}%). Week fabric uses the bigger need: ${r.consUsed === 'sap' ? 'SAP' : 'Booking'}.` },
      h('div', r.consUsed === 'booking' ? h('b', c(r.bookingCons)) : c(r.bookingCons)),
      h('small.sap-cons', r.consUsed === 'sap' ? h('b', `SAP ${c(r.sapCons)}`) : `SAP ${c(r.sapCons)}`, off ? ` · ${r.consDiffPct > 0 ? '+' : ''}${r.consDiffPct}%` : ''));
  };

  // Excel-like cells: the table is redrawn after each save, so remember which cell the planner is in (and what is typed in it) and put the cursor back.
  let want = null;   // {id, field}: the cell a keyboard move is heading for
  const draw = () => {
    const a = document.activeElement;
    const keep = a?.matches?.('#fabric input.cell[data-fid]') ? { id: a.dataset.fid, field: a.dataset.field, value: a.value, start: a.selectionStart, end: a.selectionEnd } : null;
    const all = buildFabricRows(order);
    const rows = all.rows.filter((r) => filter.matches(r.styleName));
    filter.shown(new Set(rows.map((r) => r.styleName)).size);
    // Each COLOUR shows its own shipment weeks from the first week column (owner, 5 Dec 2026): column 1 = that colour's first shipment week,
    // with no empty weeks in between. The dates sit in the colour's band; the heading only numbers the shipments.
    const colourWeeks = new Map();
    const ck = (r) => `${r.styleName}|${r.group}`;
    for (const r of rows) { const set = colourWeeks.get(ck(r)) ?? new Set(); Object.keys(r.weeks).forEach((w) => set.add(w)); colourWeeks.set(ck(r), set); }
    for (const [k, v] of colourWeeks) colourWeeks.set(k, [...v].sort());
    const nWeeks = showWeeks ? Math.max(0, ...[...colourWeeks.values()].map((v) => v.length)) : 0;
    const weeks = Array.from({ length: nWeeks }, (_, i) => i);
    const ordinal = (n) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
    const weekOf = (r, i) => colourWeeks.get(ck(r))?.[i];
    const BASE = 11;                                   // columns before the week columns
    const span = BASE + weeks.length * 2;
    const wkLabel = (w) => { const d = new Date(`${w}T00:00:00Z`); return `Mon ${d.getUTCDate()} ${d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}`; };
    // Two header rows only (group band with the week labels, then column names), fixed heights so they never overlap.
    const head0 = h('tr.band', h('th.b-fabric', { colSpan: 3 }, 'Fabric'), h('th.b-qty', { colSpan: 5 }, 'Quantity'), h('th.b-recv', { colSpan: 3 }, 'Receiving'),
      weeks.map((i) => h('th.b-week.wk-name', { colSpan: 2, title: 'Each colour\'s own shipment weeks: the dates are in the colour\'s band' }, `${ordinal(i + 1)} shipment`)));
    const head2 = h('tr.cols', ['Description', 'Unit', 'Order', 'Required', 'Cons./dz', 'Excess', 'Leftover', 'Total', 'Received', 'Balance', 'Delivery'].map((t, i) => h(`th${i >= 2 && i <= 9 ? '.num' : ''}`, { title: t === 'Cons./dz' ? 'Consumption per dozen: booking (required ÷ order × 12) and, when the SAP BOM is uploaded, SAP\'s. With SAP consumption, each week\'s fabric = SAP consumption × week qty ÷ 12.' : '' }, t)),
      weeks.flatMap(() => [h('th.num.wk-start', 'Order'), h('th.num', 'Fabric')]));
    let lastStyle = null, lastGroup = null, lastRole = null;
    const body = rows.flatMap((r) => {
      // Excess and leftover are typed by the planner (not taken from SAP); a re-import keeps them. A zero shows as a grey placeholder.
      const manual = (field) => {
        const input = h(`input.cell.${field}`, { type: 'text', inputMode: 'decimal', autocomplete: 'off', placeholder: '0', value: r[field] ? String(r[field]) : '', 'data-fid': r.id, 'data-field': field,
          onfocus: () => input.select() });
        const commit = async () => {
          const f = order.styles.flatMap((x) => x.fabrics).find((x) => x.id === r.id);
          const typed = input.value.replace(/,/g, '').trim();
          const v = typed === '' ? 0 : Number(typed);
          if (Number.isNaN(v) || v < 0) { input.value = f[field] ? String(f[field]) : ''; return; }
          if (v === Number(f[field])) return;
          const before = f[field];
          f[field] = v;
          try { await db.updateFabric(r.id, { [field]: v }); } catch (ex) { f[field] = before; input.value = before ? String(before) : ''; throw ex; }
          draw();
        };
        input.addEventListener('change', commit);
        input.addEventListener('blur', commit);
        // a note on the cell (like an Excel comment): a small corner marker when there is one, hover shows it, click / right-click / Shift+F2 edits it
        const noteField = `${field}_note`;
        const fabric = () => order.styles.flatMap((x) => x.fabrics).find((x) => x.id === r.id);
        const text = fabric()?.[noteField] ?? '';
        const btn = h('button.cell-note', { type: 'button', tabindex: -1, title: text || 'Add a note', 'data-fid': r.id, 'data-note': field, className: `cell-note${text ? ' has' : ''}`,
          onclick: (e) => { e.stopPropagation(); openNote(btn, field, r); } }, text ? '' : '+');
        input.addEventListener('contextmenu', (e) => { e.preventDefault(); openNote(btn, field, r); });
        input.addEventListener('keydown', (e) => { if (e.key === 'F2' && e.shiftKey) { e.preventDefault(); openNote(btn, field, r); } });
        return [input, btn];
      };
      const newStyle = r.styleName !== lastStyle;
      const newGroup = newStyle || r.group !== lastGroup;
      lastStyle = r.styleName; lastGroup = r.group;
      const mine = rows.filter((x) => x.styleName === r.styleName);
      const unlinked = mine.filter((x) => x.unlinked).length;
      const styleHead = newStyle ? [h('tr.style-head', { 'data-style': r.styleName, onclick: () => { closed.has(r.styleName) ? closed.delete(r.styleName) : closed.add(r.styleName); draw(); } },
        h('td', { colSpan: span }, `${closed.has(r.styleName) ? '▶' : '▼'} `, h('strong', r.styleName), h('span.muted.small', `  ${mine.length} fabric lines`),
          unlinked ? h('span.warn-mark', `  ⚠ ${unlinked} not linked`) : '', '  ', itemTypeSelect(r.styleName)))] : [];
      if (closed.has(r.styleName)) return styleHead;
      // colour bar with the kg totals of that colour (pieces are not added to kg), and a total row for the week columns
      let header = [];
      if (newGroup) {
        lastRole = null;
        const g = mine.filter((x) => x.group === r.group && !isTrim(x.unit));
        const sum = (f) => g.reduce((t, x) => t + f(x), 0);
        const totalsText = r.group !== 'other' && g.length ? [h('span.sum', `Fabrics (kg): required ${fmt.dec(sum((x) => x.totalReq))} · received ${fmt.dec(sum((x) => x.received))} · balance `, h('strong', fmt.dec(sum((x) => x.balance))))] : [];
        header = [h('tr.color-group', h('td', { colSpan: BASE }, h('strong', r.groupLabel), totalsText),
          weeks.map((i) => { const w = weekOf(r, i); return h('td.wk-date', { colSpan: 2 }, w ? wkLabel(w) : ''); }))];
        if (g.length && weeks.length && r.group !== 'other') {
          header.push(h('tr.color-sum', h('td', { colSpan: BASE }, 'Colour total (kg fabrics)'), weeks.flatMap((i) => {
            const w = weekOf(r, i);
            if (!w) return [h('td.num.wk-start.none'), h('td.num.none')];
            const have = g.filter((x) => x.weeks[w]);
            return have.length ? [h('td.num.wk-start', fmt.qty(have[0].weeks[w].qty)), h('td.num', fmt.dec(have.reduce((t, x) => t + x.weeks[w].required, 0)))] : [h('td.num.wk-start.dash', '–'), h('td.num.dash', '–')];
          })));
        }
      }
      const divider = r.role === 'piece' && lastRole !== 'piece' ? [h('tr.pieces-divider', h('td', { colSpan: span }, 'Pieces (not in the kg totals)'))] : [];
      lastRole = r.role;
      const isPiece = isTrim(r.unit);
      const num = (n) => (isPiece ? fmt.qty(n) : fmt.dec(n));
      const covered = r.totalReq > 0 ? Math.min(100, Math.round((r.received / r.totalReq) * 100)) : 0;
      const colourNote = r.unlinked ? h('span.warn-mark', { title: 'Not linked to an order color — open Colors' }, '⚠ link')
        : r.alsoColors.length ? h('span.muted.small', { title: `Shared with colors ${r.alsoColors.join(', ')}. This color takes ${Math.round(r.share * 100)}% of the fabric (by order qty). Excess and Leftover are for the whole fabric.` }, `shared with ${r.alsoColors.join(', ')} · ${Math.round(r.share * 100)}%`) : '';
      return [...styleHead, ...header, ...divider, h(`tr.role-${r.role || 'none'}`, { 'data-material': r.material },
        h('td.desc', h('button.remove-line', { type: 'button', title: 'Remove this fabric line (you can undo for 15 days)', onclick: () => removeLine(r) }, '✕'),
          h('div', r.description, fabricPart(r.description) ? h('span.part', ` ${fabricPart(r.description)}`) : '',
          r.role === 'body' ? h('span.part.role-body', 'Body') : r.role === 'trimFabric' ? h('span.part.role-trim', { title: 'Less fabric per piece than the body fabric of this color' }, 'Trim fabric') : ''),
          h('div.small.muted', r.material.replace(/^0+/, ''), colourNote ? ' · ' : '', h('span.colors', colourNote))),
        h('td', r.unit), h('td.num', fmt.qty(r.orderQty)), h('td.num', num(r.required)), consCell(r), h('td.num.typed', ...manual('excess')),
        h('td.num.typed', ...manual('leftover')), h('td.num', h('strong', num(r.totalReq))),
        h('td.num.received', fmt.dec(r.received), h('span.bar', h('i', { style: { width: `${covered}%` } }))),
        h('td.num.balance', r.balance ? h('span.bad-num', num(r.balance)) : h('span.ok-num', '0')),
        h('td', expectedInput(r.id)),
        weeks.flatMap((i) => {
          const w = weekOf(r, i);
          if (!w) return [h('td.num.wk-start.none'), h('td.num.none')];   // this colour has fewer shipment weeks
          const c = r.weeks[w];
          if (!c) return [h('td.num.wk-start.dash', '–'), h('td.num.dash', '–')];
          const cls = c.short <= 0.0005 ? 'cov-ok' : c.covered > 0 ? 'cov-part' : 'cov-none';
          return [h('td.num.wk-start', `${fmt.qty(c.qty)}${c.fromSap ? '*' : ''}`),
            h(`td.num.${cls}`, { title: `covered ${fmt.dec(c.covered)}, short ${fmt.dec(c.short)}` }, h('div', fmt.dec(c.required)),
              h('small', c.short <= 0.0005 ? 'covered' : `short ${fmt.dec(c.short)}`))];
        }))];
    });
    const legend = h('div.legend.small.muted', h('span', h('i.sw.cov-ok'), 'Covered by leftover + received fabric'), h('span', h('i.sw.cov-part'), 'Partly covered (short amount shown)'), h('span', h('i.sw.cov-none'), 'Nothing received for it'), h('span', '* = dates from SAP, no PO PDF yet'));
    tableBox.replaceChildren(h('table', { id: 'fabric' }, h('thead', head0, head2), h('tbody', body)));
    legendBox.replaceChildren(legend);
    const target = want ?? keep;
    want = null;
    const box = target && tableBox.querySelector(`#fabric input.cell[data-fid="${target.id}"][data-field="${target.field}"]`);
    if (box) {
      box.focus();
      if (keep && keep.id === target.id && keep.field === target.field && keep.value !== box.value) { box.value = keep.value; box.setSelectionRange(keep.start ?? box.value.length, keep.end ?? box.value.length); }
      else box.select();
    }
  };

  // The note pop-up: a text box for one cell's note. Save keeps it on the fabric line (blank = remove). One is open at a time.
  let notePop = null;
  const closeNote = () => { notePop?.remove(); notePop = null; document.removeEventListener('mousedown', outsideNote, true); };
  const outsideNote = (e) => { if (notePop && !notePop.contains(e.target)) closeNote(); };
  function openNote(anchor, field, r) {
    closeNote();
    const f = order.styles.flatMap((x) => x.fabrics).find((x) => x.id === r.id);
    const key = `${field}_note`;
    const box = h('textarea.note-text', { rows: 4, maxLength: 1000, placeholder: `History of the ${field}…` }, f[key] ?? '');
    const msg = h('p.small.error');
    const save = async (value) => {
      const clean = value.trim() || null;
      try { await db.updateFabric(r.id, { [key]: clean }); } catch (ex) { msg.textContent = /note/.test(ex.message ?? '') ? 'Cannot save yet: run the fabric cell notes SQL update (2026-12-11-fabric-cell-notes.sql) in Supabase.' : (ex.message ?? String(ex)); return; }
      f[key] = clean; closeNote(); draw();
    };
    notePop = h('div.note-pop', { role: 'dialog' }, h('strong', `${field === 'excess' ? 'Excess' : 'Leftover'} note`, h('span.muted.small', `  ${r.description || r.material}`)), box,
      h('div.row', h('button.primary.note-save', { type: 'button', onclick: () => save(box.value) }, 'Save'),
        h('button.note-remove', { type: 'button', disabled: !f[key], onclick: () => save('') }, 'Remove'), h('button.note-cancel', { type: 'button', onclick: closeNote }, 'Cancel')), msg);
    document.body.append(notePop);
    const b = anchor.getBoundingClientRect(), w = 300;
    notePop.style.left = `${Math.max(8, Math.min(b.left - 200, window.innerWidth - w - 8))}px`;
    notePop.style.top = `${Math.min(b.bottom + 4, Math.max(8, window.innerHeight - 220))}px`;
    document.addEventListener('mousedown', outsideNote, true);
    box.focus();
  }

  // Keyboard: Up / Down / Enter move to the cell above / below (same column) instead of changing the number; Left / Right move between Excess and
  // Leftover when the whole value is selected or the cursor is at the edge. Only typing changes a number.
  const FIELDS = ['excess', 'leftover'];
  tableBox.addEventListener('keydown', (e) => {
    const input = e.target;
    if (!input.matches?.('input.cell[data-fid]')) return;
    const field = input.dataset.field;
    let next = null;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Enter') {
      const up = e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey);
      const col = [...tableBox.querySelectorAll(`#fabric input.cell[data-field="${field}"]`)];
      next = col[col.indexOf(input) + (up ? -1 : 1)] ?? input;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const all = input.selectionStart === 0 && input.selectionEnd === input.value.length;
      const atEdge = e.key === 'ArrowLeft' ? input.selectionStart === 0 && input.selectionEnd === 0 : input.selectionStart === input.value.length && input.selectionEnd === input.value.length;
      if (!all && !atEdge) return;
      const i = FIELDS.indexOf(field) + (e.key === 'ArrowLeft' ? -1 : 1);
      next = FIELDS[i] ? input.closest('tr').querySelector(`input.cell[data-field="${FIELDS[i]}"]`) : input;
    } else return;
    e.preventDefault();
    if (next === input) { input.dispatchEvent(new Event('change')); input.select(); return; }   // edge of the table: save and stay
    want = { id: next.dataset.fid, field: next.dataset.field };
    next.focus();   // the cell being left saves itself (blur), the redraw puts the cursor in `want`
  });
  draw();
  await drawRemoved();
}
