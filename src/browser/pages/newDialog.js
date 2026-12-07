// newDialog.js — "New in buyer file" button and window on the Shipments file: POs new in the buyer file (or moved into another
// shipment week by the buyer), when (upload date), per ship week, with fabrication and the fabric each needs. Download Excel, Copy list.
// Depends on: db, ui, files, lib/newInPlan, lib/lineFacts. Used by: pages/shipments.js.
import { db } from '../db.js';
import { h, clear, fmt } from '../ui.js';
import { workbookBlob, downloadBlob } from '../files.js';
import { newInPlan, weekSummary } from '../../lib/newInPlan.js';
import { lineFabricFacts } from '../../lib/lineFacts.js';
import { newReportBlob } from '../newReportExcel.js';

const q = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
const when = (iso) => (iso ? `${fmt.date(iso.slice(0, 10))} ${new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : '');
const TYPE = { new: 'New PO', moved: 'Moved into week' };
const SINCE = [['last', 'Last upload'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['all', 'All uploads']];

/** @param {{lines: () => object[], orders: () => Map, upload: () => object|null, lastChanges: () => object[], weekStart: () => number, inPeriod: (l) => boolean, periodLabel: () => string}} src */
export function newWindow(src) {
  let since = 'last', scope = 'all', type = 'all', text = '', changes = null, changesFor = null;
  const facts = new Map();   // order → its line fabric facts (worked out once)
  const fabricFor = (l) => {
    const o = src.orders().get(l.soNo);
    if (!o) return null;
    if (!facts.has(o)) facts.set(o, lineFabricFacts(o, null));
    const f = facts.get(o).get(`${l.poNo}|${l.itemNo}`);
    if (f) return f;
    // the SO and PO are in the app but no fabric is tied to this line's colour: not "not in the app"
    const hasPo = o.styles.some((s) => s.pos.some((p) => p.po_no === l.poNo) || s.sap_lines.some((x) => x.po_no === l.poNo));
    return hasPo ? [] : null;
  };
  const dialog = h('dialog.risk-dialog.new-dialog', { id: 'new-dialog' });
  const button = h('button.risk-btn.new-btn', { id: 'new-open', type: 'button', 'data-icon': 'plus', onclick: () => open() }, 'New in buyer file');
  const note = h('span.muted.small');

  const sinceIso = () => (since === 'last' ? src.upload()?.uploaded_at ?? null : since === 'all' ? null : new Date(Date.now() - Number(since) * 86400000).toISOString());
  async function load() {
    if (changesFor === since && changes) return;
    clear(dialog).append(h('div.risk-head', h('h2', 'New in buyer file'), h('button.risk-close', { type: 'button', onclick: () => dialog.close() }, 'Close')), h('div.risk-body', h('p.muted', 'Loading the changes of the uploads…')));
    changes = await db.listShipmentChanges(sinceIso()); changesFor = since;
  }
  const rowsNow = () => newInPlan({ lines: src.lines(), changes: changes ?? [], since: sinceIso(), weekStart: src.weekStart(), fabricFor })
    .filter((r) => (scope === 'all' || src.inPeriod(r.line)) && (type === 'all' || r.type === type)
      && (!text || [r.line.soNo, r.line.poNo, r.line.styleName, ...(r.fabrics ?? []).map((f) => f.description)].join(' ').toLowerCase().includes(text.toLowerCase())));

  function refresh() {   // count on the button: new POs in the last upload
    const n = newInPlan({ lines: src.lines(), changes: src.lastChanges(), since: null, weekStart: src.weekStart(), fabricFor: () => [] }).filter((r) => r.type === 'new').length;
    button.textContent = `New in buyer file (${n})`;
    button.classList.toggle('on', n > 0);
    changes = null;   // a new upload: read the history again next time
  }

  async function excel(rows) {
    const head = ['Added on', 'Upload file', 'Type', 'Ship week', 'Moved from week', 'SO', 'Style', 'PO', 'Item', 'Destination', 'Proposed IHOD', 'Order qty', 'Fabrication', 'Color', 'Unit', 'Cons./dz', 'Fabric needed', 'Covered (received + stock)', 'Balance'];
    const grid = [head];
    for (const r of rows) {
      const base = [when(r.at), r.fileName, TYPE[r.type], r.week ?? '', r.fromWeek ?? '', r.line.soNo, r.line.styleName ?? '', r.line.poNo, r.line.itemNo, r.line.destination ?? '', r.line.proposedIhod ?? '', r.line.orderQty];
      if (!r.fabrics) grid.push([...base, 'Not in the app (SO or PO not uploaded)', '', '', '', '', '', '']);
      else if (!r.fabrics.length) grid.push([...base, 'No fabric for this colour (check Colors)', '', '', '', '', '', '']);
      else for (const f of r.fabrics) grid.push([...base, f.description, f.color, f.unit, f.consPerDz ?? '', f.need, f.covered, f.balance]);
    }
    const sum = [['Ship week', 'POs', 'Pcs', 'Not in app', 'Unit', 'Fabric needed', 'Balance']];
    for (const w of weekSummary(rows)) (w.units.length ? w.units : [{ unit: '', need: '', balance: '' }]).forEach((u, i) => sum.push([i ? '' : w.week, i ? '' : w.pos, i ? '' : w.pcs, i ? '' : w.notInApp, u.unit, u.need, u.balance]));
    const label = `${SINCE.find(([v]) => v === since)?.[1] ?? ''} · ${scope === 'all' ? 'all weeks' : src.periodLabel()}${type === 'all' ? '' : ` · ${TYPE[type]}s`}`;
    note.textContent = 'Preparing the Excel…';
    try {
      const blob = await newReportBlob(rows, { title: `New in buyer file — ${label} — downloaded ${when(new Date().toISOString())}`, when, day: fmt.date, detail: grid, byWeek: sum });
      downloadBlob(`New in buyer file ${new Date().toLocaleDateString('en-CA')}.xlsx`, blob);
      note.textContent = '';
    } catch { downloadBlob(`New in buyer file ${new Date().toLocaleDateString('en-CA')}.xlsx`, workbookBlob({ Detail: grid, 'By week': sum })); note.textContent = 'Formatted Excel could not load: plain version downloaded.'; }
  }
  function copy(rows) {
    const out = weekSummary(rows).map((w) => [`Ship week ${fmt.date(w.week)}: ${w.pos} PO(s), ${q(w.pcs)} pcs`,
      ...rows.filter((r) => r.week === w.week).map((r) => `- ${r.line.styleName} (SO ${r.line.soNo}) PO ${r.line.poNo}, ${q(r.line.orderQty)} pcs, ${TYPE[r.type].toLowerCase()}${r.fromWeek ? ` from ${fmt.date(r.fromWeek)}` : ''}, ${fmt.date(r.at.slice(0, 10))}`
        + (r.fabrics?.length ? `: ${r.fabrics.map((f) => `${f.description} ${q(f.need)} ${f.unit}`).join('; ')}` : r.fabrics ? '' : ' (not in the app yet)'))].join('\n')).join('\n\n');
    navigator.clipboard?.writeText(out).then(() => { note.textContent = 'Copied.'; }, () => { note.textContent = 'Could not copy: your browser blocked it.'; });
  }

  function draw() {
    const rows = rowsNow();
    const all = newInPlan({ lines: src.lines(), changes: changes ?? [], since: sinceIso(), weekStart: src.weekStart(), fabricFor: () => [] });
    const sel = (id, opts, value, set) => h('select', { id, onchange: async (e) => { set(e.target.value); await rerender(); } }, opts.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
    const chip = (k, t) => h('button.chip', { type: 'button', className: `chip${type === k ? ' on' : ''}`, 'data-type': k, onclick: () => { type = k; draw(); } },
      k === 'all' ? t : `${t} (${all.filter((r) => r.type === k).length})`);
    const search = h('input', { id: 'new-search', type: 'search', placeholder: 'Search SO, PO, style or fabric', value: text,
      oninput: (e) => { text = e.target.value; const pos = e.target.selectionStart; draw(); const s = document.getElementById('new-search'); s?.focus(); s?.setSelectionRange(pos, pos); } });
    const weekBlock = (w) => h('section.new-week', { 'data-week': w.week },
      h('h3', `Ship week ${w.week ? fmt.date(w.week) : '—'}`, h('span.muted', ` · ${w.pos} PO(s) · ${q(w.pcs)} pcs`),
        ...w.units.map((u) => h('span.tag.short', `${q(u.need)} ${u.unit} needed${u.balance > 0.05 ? ` · ${q(u.balance)} to get` : ' · covered'}`)),
        w.notInApp ? h('span.tag', `${w.notInApp} not in app`) : ''),
      h('div.table-wrap', h('table.risk.new-table', h('thead', h('tr', ['Added on', 'Type', 'SO', 'Style', 'PO · item', 'Pcs', 'Fabrication', 'Needed', 'Balance'].map((t) => h('th', t)))),
        h('tbody', rows.filter((r) => r.week === w.week).map((r) => {
          const fabs = r.fabrics ?? [];
          const cell = (fn) => (r.fabrics == null ? '' : fabs.map((f) => h('div', fn(f))));
          return h('tr', { 'data-po': r.line.poNo, 'data-type': r.type },
            h('td.small', when(r.at)), h('td', h(`span.tag.t-${r.type}`, TYPE[r.type]), r.fromWeek ? h('div.small.muted', `from ${fmt.date(r.fromWeek)}`) : ''),
            h('td', r.line.soNo), h('td', h('b', r.line.styleName ?? '')), h('td', `${r.line.poNo} · ${r.line.itemNo}`, h('div.small.muted', r.line.destination ?? '')), h('td.num', q(r.line.orderQty)),
            h('td.new-fab', r.fabrics == null ? h('span.muted', 'Not in the app yet') : fabs.length ? fabs.map((f) => h('div', `${f.description} `, h('span.muted', `(${f.color})`))) : h('span.muted', { title: 'The PO is in the app, but no booked fabric is linked to its colour. Check the SO\'s Colors page or the fabric booking.' }, 'No fabric for this colour (check Colors)')),
            h('td.num.new-fab', cell((f) => `${q(f.need)} ${f.unit}`)), h('td.num.new-fab', cell((f) => h('span', { className: f.balance > 0.05 ? 'soon' : 'ok-text' }, f.balance > 0.05 ? `${q(f.balance)} ${f.unit}` : '0'))));
        })))));
    clear(dialog).append(
      h('div.risk-head', h('h2', 'New in buyer file (', h('span.risk-count', String(rows.length)), ')'), h('button.risk-close', { type: 'button', onclick: () => dialog.close() }, 'Close')),
      h('div.risk-body',
        h('p.muted.small', 'POs that were not in the previous buyer file (or that the buyer moved into another shipment week), per ship week, with the fabric each needs. Fabric needed uses the same rule as the Shipments file; trims are left out.'),
        h('div.row.compact.missing-tools', sel('new-since', SINCE, since, (v) => { since = v; }), sel('new-scope', [['all', 'All weeks'], ['period', `Only ${src.periodLabel()}`]], scope, (v) => { scope = v; }), search,
          h('span.tool-sep'), h('button', { id: 'new-copy', type: 'button', disabled: !rows.length, onclick: () => copy(rows) }, 'Copy list'),
          h('button', { id: 'new-excel', type: 'button', 'data-icon': 'download', disabled: !rows.length, onclick: () => excel(rows) }, 'Download Excel'), note),
        h('div.chips', chip('all', 'All'), chip('new', 'New POs'), chip('moved', 'Moved into week')),
        rows.length ? weekSummary(rows).map(weekBlock)
          : h('p.notice.ok', src.upload() ? 'Nothing new for this choice. (The first upload has nothing to compare with.)' : 'Upload the buyer file to start.')));
  }
  async function rerender() { try { await load(); draw(); } catch (ex) { clear(dialog).append(h('div.risk-head', h('h2', 'New in buyer file'), h('button.risk-close', { type: 'button', onclick: () => dialog.close() }, 'Close')), h('div.risk-body', h('div.error', ex.message))); } }
  async function open() { dialog.showModal(); await rerender(); }

  return { button, dialog, refresh, open };
}
