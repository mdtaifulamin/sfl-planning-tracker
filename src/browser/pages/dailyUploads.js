// dailyUploads.js — "Daily uploads": drop today's fabric received, cutting, printing and embroidery reports (any order).
// Shows per file the report date and how many rows belong to our SOs; asks once for report style names the app
// doesn't know (remembered per SO); Save stores receipts (replacing those posting dates) and only figures that changed.
// Depends on: db, files, ui, lib/reports/*, lib/dailyMatch, lib/progress.
import { db } from '../db.js';
import { readWorkbookGrid } from '../files.js';
import { take } from '../handoff.js';
import { h, fmt, clear, showError, dropZone } from '../ui.js';
import { detectReport } from '../../lib/reports/detect.js';
import { parseFabricReceived } from '../../lib/reports/fabricReceived.js';
import { parseCutting } from '../../lib/reports/cutting.js';
import { parsePrinting } from '../../lib/reports/printing.js';
import { parseEmbroidery } from '../../lib/reports/embroidery.js';
import { matchProgress, matchReceipts, groupUnmatched } from '../../lib/dailyMatch.js';
import { buildProgressRows } from '../../lib/progress.js';

const KINDS = {
  fabric: { label: 'Fabric received', parse: parseFabricReceived },
  cutting: { label: 'Cutting', parse: parseCutting },
  printing: { label: 'Printing', parse: parsePrinting },
  embroidery: { label: 'Embroidery', parse: parseEmbroidery },
};

export async function render(el) {
  const files = {};                 // kind -> { name, recs }
  const chosen = new Map();         // "source|soNo|alias" -> styleId ('' = skip)
  const err = h('div.error');
  const summary = h('div', { id: 'daily-summary' });
  const unknownBox = h('div', { id: 'daily-unknown' });
  const unbookedBox = h('div', { id: 'daily-unbooked' });
  const result = h('div', { id: 'daily-result' });
  const saveBtn = h('button.primary', { onclick: () => save() }, 'Save today\'s figures');
  const input = h('input', { type: 'file', multiple: true, accept: '.xlsx,.xls', id: 'daily-files-input' });
  let ctx = await db.getMatchContext();

  el.append(h('h1', 'Daily uploads'),
    h('div.card', dropZone('Drop today\'s reports here', 'Fabric received, cutting, printing, embroidery — any order', input, (fs) => add(fs)), err),
    summary, unbookedBox, unknownBox, h('div.row', saveBtn), result);
  summary.remove();   // shown once files are read
  const waiting = take('daily');

  const withChoices = () => ({ orders: ctx.orders.map((o) => ({ ...o, aliases: [...o.aliases,
    ...[...chosen].filter(([k, id]) => id && k.split('|')[1] === o.soNo).map(([k, id]) => ({ source: k.split('|')[0], alias: k.split('|').slice(2).join('|'), styleId: id }))] })) });

  async function add(list) {
    showError(err, null);
    for (const f of list) {
      try {
        const found = detectReport(await readWorkbookGrid(f));
        if (!found) { showError(err, `${f.name}: not recognised as a fabric received, cutting, printing or embroidery report`); continue; }
        files[found.kind] = { name: f.name, recs: KINDS[found.kind].parse(found.grid) };
      } catch (ex) { showError(err, `${f.name}: ${ex.message}`); }
    }
    draw();
  }

  function analyse() {
    const c = withChoices();
    const out = {};
    for (const [kind, f] of Object.entries(files)) out[kind] = kind === 'fabric' ? matchReceipts(f.recs, c) : matchProgress(f.recs, c);
    return out;
  }

  function draw() {
    const a = analyse();
    if (!summary.isConnected) unknownBox.before(summary);
    clear(summary).append(h('div.card', h('h3', 'Files read'), h('table', h('thead', h('tr', ['Report', 'File', 'Date', 'Rows read', 'For our SOs', 'Other SOs', 'Needs you'].map((t) => h('th', t)))),
      h('tbody', Object.entries(files).map(([kind, f]) => {
        const r = a[kind];
        const dates = [...new Set(f.recs.map((x) => x.day ?? x.postingDate).filter(Boolean))].sort();
        const ours = kind === 'fabric' ? `${r.matched.length} receipt${r.matched.length === 1 ? '' : 's'}` : `${r.matched.length} rows`;
        const needs = kind === 'fabric' ? [r.unmatchedMaterials ? `${r.unmatchedMaterials} material(s) not in our bookings` : '', r.unknownStyles.length ? `${r.unknownStyles.length} style name(s) to confirm (${r.waiting} receipt(s) wait)` : ''].filter(Boolean).join(' · ')
          : (r.unknownStyles.length ? `${r.unknownStyles.length} style name(s) to confirm` : '');
        return h('tr', h('td', KINDS[kind].label), h('td.small', f.name), h('td', dates.length > 3 ? `${fmt.date(dates[0])} – ${fmt.date(dates[dates.length - 1])} (${dates.length} days)` : dates.map(fmt.date).join(', ')), h('td.num', f.recs.length),
          h('td.num', ours), h('td.num', r.ignored), h('td', needs ? h('span.warn-mark', needs) : '✓'));
      })))));

    clear(unbookedBox);
    const unbooked = groupUnmatched(a.fabric?.unmatched ?? []);
    if (unbooked.length) {
      unbookedBox.append(h('div.card', { id: 'unbooked' }, h('h3', 'Received for our SOs, but the material is not in the fabric booking'),
        h('p.muted.small', 'These receipts are skipped. Update the fabric booking in the SO\'s Update tab (or the material code in SAP), then upload this file again.'),
        h('div.table-wrap', h('table', h('thead', h('tr', ['SO', 'Style', 'Material', 'Description', 'Lines', 'Net qty'].map((t) => h('th', t)))),
          h('tbody', unbooked.map((u) => h('tr', h('td', u.soNo), h('td', u.styleName), h('td', u.material), h('td', u.description), h('td.num', u.lines), h('td.num', `${fmt.dec(u.qty)} ${u.unit}`))))))));
    }

    const unknown = Object.values(a).flatMap((r) => r.unknownStyles ?? []);
    clear(unknownBox);
    if (unknown.length) {
      unknownBox.append(h('div.card', { id: 'which-style' }, h('h3', 'Which style is this?'), h('p.muted.small', 'Asked once per SO and report; the answer is remembered. For fabric received this is asked only when several styles of the SO book the same material: the receipt is kept for the style you choose.'),
        unknown.map((u) => {
          const k = `${u.source}|${u.soNo}|${u.alias}`;
          const sel = h('select.alias', { onchange: () => { chosen.set(k, sel.value); draw(); } },
            h('option', { value: '' }, '— choose style —'), u.styleOptions.map((s) => h('option', { value: s.id }, s.sapName)));
          return h('div.row.ask', h('span', `${KINDS[u.source].label} report, SO ${u.soNo}: "${u.alias}"`), sel);
        })));
    }
  }

  async function save() {
    saveBtn.disabled = true;
    clear(result);
    try {
      for (const [k, id] of chosen) {
        if (!id) continue;
        const [source, soNo, ...rest] = k.split('|');
        await db.saveAlias(ctx.orders.find((o) => o.soNo === soNo).soId, source, rest.join('|'), id);
      }
      ctx = await db.getMatchContext();
      chosen.clear();
      const a = analyse();
      const receipts = (a.fabric?.matched ?? []).map((r) => ({ fabric_id: r.fabricId, posting_date: r.postingDate, batch: r.batch, movement: r.movement, qty: r.qty }));
      // earlier uploads put a shared material's receipts on the first style's fabric: clear those days on the other styles' fabrics
      const cleared = new Set(receipts.map((r) => `${r.fabric_id}|${r.posting_date}`));
      for (const r of a.fabric?.matched ?? []) for (const sib of r.siblingIds ?? []) {
        const k = `${sib}|${r.postingDate}`;
        if (!cleared.has(k)) { cleared.add(k); receipts.push({ fabric_id: sib, posting_date: r.postingDate, batch: '', movement: '101', qty: 0 }); }
      }
      if (receipts.length) await db.saveReceipts(receipts);
      const matched = ['cutting', 'printing', 'embroidery'].flatMap((k) => a[k]?.matched ?? []);
      const existing = matched.length ? await db.listProgress([...new Set(matched.map((m) => m.styleId))]) : [];
      const rows = buildProgressRows(matched, existing);
      if (rows.length) await db.saveProgress(rows);
      const skipped = Object.values(a).reduce((t, r) => t + (r.unknownStyles?.length ?? 0), 0);
      result.append(h('div.notice.ok', `${rows.length} new figures saved · ${(a.fabric?.matched ?? []).length} fabric receipts updated` +
        (skipped ? ` · ${skipped} style name(s) skipped (not chosen)` : '')));
      draw();
    } catch (ex) { showError(err, ex); }
    saveBtn.disabled = false;
  }
  if (waiting) await add(waiting);
}
