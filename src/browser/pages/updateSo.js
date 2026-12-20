// updateSo.js — "Update" tab of one SO: bring in later changes without redoing the whole import.
//   1. Fabric booking — new or changed fabric lines (nothing is removed; your own excess is kept)
//   2. Ship-date file (+ optional price file) — changed SAP lines, shown as added / removed / changed before saving
//   3. New PO PDFs — handed to the PO PDFs tab, which checks each one
// Each file is checked to be the right kind and the same SO. Depends on: db, files, ui, handoff, soNav, lib parsers/importRows/importDiff/soUpdate.
import { db } from '../db.js';
import { readWorkbook } from '../files.js';
import { stash } from '../handoff.js';
import { h, fmt, clear, showError, dropZone, helpNote } from '../ui.js';
import { soNav } from './soNav.js';
import { detectExcelKind } from '../../lib/detectKind.js';
import { parseShipDates } from '../../lib/parseShipDates.js';
import { parsePrices } from '../../lib/parsePrices.js';
import { parseFabricBooking } from '../../lib/parseFabricBooking.js';
import { groupImport } from '../../lib/importRows.js';
import { cancelledSet, skipCancelled } from '../../lib/cancelledPos.js';
import { diffImport } from '../../lib/importDiff.js';
import { diffFabrics } from '../../lib/soUpdate.js';
import { findMismatches } from '../../lib/checks.js';
import { orderToParsed } from '../../lib/orderData.js';
import { bookingFileCard, orderSummary } from './bookingFileCard.js';

const LINE_FIELDS = ['color_code', 'size', 'po_no', 'qty', 'delivery_date', 'net_price'];
const NAME = { ship: 'SAP ship-date file', price: 'SAP price file', fabric: 'fabric booking file' };

/** the rows of the sheet that looks like `kind`; throws a plain sentence when the file is something else */
async function rowsOf(file, kind) {
  const sheets = Object.values(await readWorkbook(file));
  const hit = sheets.map((rows) => [detectExcelKind(rows), rows]).find(([k]) => k);
  if (!hit) throw new Error(`${file.name}: not recognised. Use Import SO to say what kind of file it is and pick its columns.`);
  if (hit[0] !== kind) throw new Error(`${file.name} looks like a ${NAME[hit[0]]}, not a ${NAME[kind]}.`);
  return hit[1];
}

export async function render(el, { soNo }) {
  let order = await db.getOrder(soNo);
  if (!order) { el.append(h('div.error', `SO ${soNo} not found`)); return; }
  const fabBox = h('div', { id: 'upd-fabric-out' }), shipBox = h('div', { id: 'upd-ship-out' }), err = h('div.error');
  const fabIn = h('input', { type: 'file', id: 'upd-fabric', accept: '.xlsx,.xls' });
  const shipIn = h('input', { type: 'file', id: 'upd-ship', multiple: true, accept: '.xlsx,.xls' });
  const poIn = h('input', { type: 'file', id: 'upd-po', multiple: true, accept: '.pdf' });
  const sameSo = (rows, what) => {
    const other = [...new Set(rows.map((r) => r.so))].filter((s) => s && s !== order.so_no);
    if (other.length) throw new Error(`The ${what} is for SO ${other.join(', ')}, but you are in SO ${order.so_no}.`);
  };

  el.append(soNav(soNo, 'update'), h('h1', `Update — SO ${soNo}`),
    helpNote('Bring in later changes for this SO. Nothing is saved until you press the button under the summary; your corrections, colour links and notes are kept.'),
    err,
    h('div.card', h('h2', '1. Fabric booking update'),
      dropZone('Drop the new fabric booking file', 'New or changed fabric lines are added. Lines missing from the file stay as they are.', fabIn, (fs) => fabric(fs[0])), fabBox),
    h('div.card', h('h2', '2. Ship-date file update'),
      dropZone('Drop the new ship-date file (and the price file, if you have it)', 'You see what is added, removed or changed before saving. Without a price file the saved prices stay.', shipIn, (fs) => ship(fs)), shipBox),
    h('div.card', h('h2', '3. New PO PDFs'),
      dropZone('Drop new PO PDFs', 'They open in the PO PDFs tab, where each one is checked before saving.', poIn, (fs) => {
        if (!fs.length) return; stash(`po:${soNo}`, fs); location.hash = `#/so/${encodeURIComponent(soNo)}/po`;
      })));

  async function fabric(file) {
    clear(fabBox); showError(err, null);
    if (!file) return;
    try {
      const fabrics = parseFabricBooking(await rowsOf(file, 'fabric'));
      sameSo(fabrics, 'fabric booking file');
      const d = diffFabrics(order.styles, fabrics);
      const group = groupImport({ sapLines: orderToParsed(order).sapLines, priceLines: [], fabrics });
      if (group.errors.length) throw new Error(group.errors.join(' ') + ' Update the ship-date file first.');
      const n = d.added.length + d.changed.length;
      fabBox.append(h('div', { className: `notice ${n ? 'warn' : 'ok'}` }, n ? `${d.added.length} new fabric lines, ${d.changed.length} changed, ${d.same} unchanged.` : `No changes: all ${d.same} fabric lines are already saved.`),
        d.added.slice(0, 60).map((f) => h('div.small', `New: ${f.styleName} — ${f.description} (${fmt.qty(f.required)} ${f.unit})`)),
        d.changed.slice(0, 60).map((c) => h('div.small', `Changed: ${c.row.styleName} — ${c.row.description}: ${c.fields.map((k) => `${k} ${c.before[k] ?? '–'} → ${k === 'color_code' ? c.row.colorCode : c.row[k]}`).join(', ')}`)));
      if (n) { const go = h('button.primary', { id: 'upd-fabric-save', onclick: async () => {
        go.disabled = true;
        try { await db.saveImport(group); order = await db.getOrder(soNo); await db.saveFlags(order.id, findMismatches(orderToParsed(order))); clear(fabBox); fabBox.append(h('div.notice.ok', `Saved: ${d.added.length} new, ${d.changed.length} changed fabric lines.`)); }
        catch (ex) { showError(err, ex); go.disabled = false; }
      } }, 'Save fabric update'); fabBox.append(h('div.row', go)); }
    } catch (ex) { showError(err, ex); }
  }

  async function ship(files) {
    clear(shipBox); showError(err, null);
    if (!files.length) return;
    try {
      let sapLines = null, priceLines = [];
      for (const f of files) {
        const sheets = Object.values(await readWorkbook(f));
        const kind = sheets.map(detectExcelKind).find(Boolean);
        if (kind === 'ship') sapLines = parseShipDates(sheets.find((r) => detectExcelKind(r) === 'ship'));
        else if (kind === 'price') priceLines = parsePrices(sheets.find((r) => detectExcelKind(r) === 'price'));
        else throw new Error(`${f.name} is not a ship-date or price file${kind ? ` (it looks like a ${NAME[kind]})` : ''}.`);
      }
      if (!sapLines) throw new Error('Drop the ship-date file too: the price file alone cannot update the lines.');
      sameSo(sapLines, 'ship-date file');
      const group = groupImport({ sapLines, priceLines, fabrics: [] });
      const skipped = skipCancelled(group, cancelledSet(await db.getCancelledPos(soNo)));   // POs cancelled on this SO stay off it
      const key = (style) => (l) => `${style}|${l.sap_item}`;
      const saved = order.styles.flatMap((s) => s.sap_lines.map((l) => ({ ...l, ...(l._raw ?? {}), _k: key(s.sap_name)(l) })));
      const incoming = group.styles.flatMap((s) => s.lines.map((l) => ({ ...l, _k: key(s.sapName)(l) })));
      const fields = priceLines.length ? LINE_FIELDS : LINE_FIELDS.filter((f) => f !== 'net_price');
      const d = diffImport(saved, incoming, (l) => l._k, fields);
      const n = d.added.length + d.removed.length + d.changed.length;
      shipBox.append(h('div', { className: `notice ${n ? 'warn' : 'ok'}` }, n ? `${d.added.length} new lines, ${d.removed.length} removed lines, ${d.changed.length} changed lines.` : 'No changes compared with what is saved.'),
        d.changed.slice(0, 60).map((c) => h('div.small', `${c.after._k}: ${fields.filter((f) => String(c.before[f] ?? '') !== String(c.after[f] ?? '')).map((f) => `${f} ${c.before[f]} → ${c.after[f]}`).join(', ')}`)),
        skipped.length ? h('div.notice.warn', `Skipped cancelled PO${skipped.length > 1 ? 's' : ''}: ${skipped.map((k) => `${k.poNo} (${k.lines} lines)`).join(', ')}.`) : null,
        d.removed.length ? h('div.notice.bad', 'Lines that are no longer in the file are deleted from this SO when you save.') : '');
      if (n) { const go = h('button.primary', { id: 'upd-ship-save', onclick: async () => {
        go.disabled = true;
        try {
          const before = orderSummary(order);
          await db.saveImport(group); order = await db.getOrder(soNo); await db.saveFlags(order.id, findMismatches(orderToParsed(order)));
          clear(shipBox); shipBox.append(h('div.notice.ok', `Saved: ${d.added.length} new, ${d.removed.length} removed, ${d.changed.length} changed lines.`),
            bookingFileCard({ soNo, before, order }));   // the New booking file with the changed styles highlighted (owner, 9 Dec 2026)
        }
        catch (ex) { showError(err, ex); go.disabled = false; }
      } }, 'Accept changes and save'); shipBox.append(h('div.row', go)); }
    } catch (ex) { showError(err, ex); }
  }
}
