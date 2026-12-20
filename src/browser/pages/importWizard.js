// importWizard.js — "Import SO": planner drops the SAP ship-date, price and fabric booking Excel files
// (any order). Shows what was read, any mismatches, and — for an SO already saved — what would change.
// Saving goes on to the PO PDF step. Depends on: db, files, ui, lib parsers/checks/importRows/importDiff.
import { db } from '../db.js';
import { readWorkbook } from '../files.js';
import { take } from '../handoff.js';
import { missingColumns, applyColumnMap, guessHeader, headersOf, mapSignature } from '../../lib/columnFix.js';
import { h, fmt, clear, showError, dropZone } from '../ui.js';
import { detectExcelKind } from '../../lib/detectKind.js';
import { parseShipDates } from '../../lib/parseShipDates.js';
import { parsePrices } from '../../lib/parsePrices.js';
import { parseFabricBooking } from '../../lib/parseFabricBooking.js';
import { groupImport } from '../../lib/importRows.js';
import { cancelledSet, skipCancelled } from '../../lib/cancelledPos.js';
import { diffImport } from '../../lib/importDiff.js';
import { bookingFileCard, orderSummary } from './bookingFileCard.js';
import { findMismatches } from '../../lib/checks.js';
import { orderToParsed } from '../../lib/orderData.js';

const KIND_LABEL = { ship: 'SAP ship-date file', price: 'SAP price file', fabric: 'Fabric booking' };
const LINE_FIELDS = ['color_code', 'size', 'po_no', 'qty', 'delivery_date', 'net_price'];

export async function render(el) {
  const files = {};           // kind -> {name, rows}
  const err = h('div.error');
  const list = h('ul', { id: 'file-list' });
  const result = h('div');
  const maps = {};   // remembered column choices: signature -> { expected name: file heading }
  try { Object.assign(maps, (await db.getShippedMeta()).maps ?? {}); } catch { /* table not there yet: choices are just not remembered */ }
  const input = h('input', { type: 'file', multiple: true, accept: '.xlsx,.xls' });
  const drop = dropZone('Drop the SO files here', 'Ship-date, price and fabric booking Excel files — any order', input, (fs) => add(fs));

  el.append(h('h1', 'Import SO'), h('div.card', drop, list, err), result);
  const waiting = take('import');
  if (waiting) await add(waiting);

  async function add(newFiles) {
    showError(err, null);
    for (const f of newFiles) {
      try {
        const sheets = await readWorkbook(f);
        const hit = Object.values(sheets).map((rows) => [detectExcelKind(rows), rows]).find(([k]) => k);
        if (!hit) { askKind(f.name, Object.values(sheets).sort((a, b) => b.length - a.length)[0] ?? []); continue; }
        await keep(hit[0], f.name, hit[1]);
      } catch (ex) { list.append(h('li', `${f.name} — could not be read: ${ex.message}`)); }
    }
    showList();
    await review();
  }


  /** store a file under its kind, applying a column choice remembered for this layout */
  async function keep(kind, name, rows) {
    const sig = mapSignature(kind, headersOf(rows));
    const known = maps[sig];
    files[kind] = { name, rows: known ? applyColumnMap(rows, known) : rows, sig, original: rows };
  }

  /** the file was not recognised: the planner says which kind it is */
  function askKind(name, rows) {
    const pick = h('select', { 'aria-label': 'Kind of file' }, h('option', { value: '' }, 'What is this file?'), ...Object.entries(KIND_LABEL).map(([k, t]) => h('option', { value: k }, t)));
    const li = h('li.ask-kind', `${name} — not recognised. `, pick, ' ', h('button', { type: 'button', onclick: async () => {
      if (!pick.value) return;
      li.remove(); await keep(pick.value, name, rows); showList(); await review();
    } }, 'Use it as this'));
    list.append(li);
  }

  function showList() {
    for (const li of [...list.children]) if (li.dataset.kind) li.remove();
    for (const [kind, f] of Object.entries(files)) {
      // a wrong choice can always be undone: move the file to another kind, or take it out
      const change = h('select', { 'aria-label': 'Change kind', onchange: async () => {
        if (!change.value) return;
        delete files[kind]; await keep(change.value, f.name, f.original ?? f.rows); showList(); await review();
      } }, h('option', { value: '' }, 'Wrong kind? Change to…'), ...Object.entries(KIND_LABEL).filter(([k]) => k !== kind).map(([k, t]) => h('option', { value: k }, t)));
      list.append(h('li', { 'data-kind': kind }, `${KIND_LABEL[kind]}: ${f.name} (${f.rows.length} rows) `, change, ' ',
        h('button.remove-file', { type: 'button', onclick: async () => { delete files[kind]; showList(); await review(); } }, 'Remove')));
    }
  }

  /** a needed column is missing: ask which column of the file holds it */
  function drawFix(todo) {
    const msg = h('div', { className: 'error' });
    const picks = [];
    const body = todo.map(([kind, miss]) => {
      const heads = headersOf(files[kind].original ?? files[kind].rows);
      return h('div', h('h3', `${KIND_LABEL[kind]}: ${files[kind].name}`),
        h('table.small', h('tbody', miss.map((want) => {
          const sel = h('select', { 'data-want': want, 'data-kind': kind }, h('option', { value: '' }, 'Choose the column…'), ...heads.map((c) => h('option', { value: c, selected: c === guessHeader(want, heads) }, c)));
          picks.push(sel);
          return h('tr', h('td', `The app needs “${want}”`), h('td', sel));
        }))));
    });
    result.append(h('div.card', { id: 'column-fix' }, h('h2', 'Which column is it?'),
      h('p.muted', 'These columns are not in the file under the name the app expects. Choose which column of your file holds each one. It is remembered for files with the same headings.'),
      body, msg,
      h('button.primary', { id: 'fix-apply', type: 'button', onclick: async () => {
        if (picks.some((p) => !p.value)) { msg.textContent = 'Choose a column for every line, or drop a different file.'; return; }
        for (const kind of new Set(picks.map((p) => p.dataset.kind))) {
          const choice = Object.fromEntries(picks.filter((p) => p.dataset.kind === kind).map((p) => [p.dataset.want, p.value]));
          const f = files[kind];
          const all = { ...(maps[f.sig] ?? {}), ...choice };
          maps[f.sig] = all;
          f.rows = applyColumnMap(f.original ?? f.rows, all);
          try { await db.saveShippedMap(f.sig, all); } catch { /* not remembered, still used now */ }
        }
        await review();
      } }, 'Use these columns')));
  }

  async function review() {
    clear(result);
    const todo = Object.entries(files).map(([kind, f]) => [kind, missingColumns(kind, f.rows)]).filter(([, m]) => m.length);
    if (todo.length) return drawFix(todo);
    if (!files.ship || !files.fabric) {
      result.append(h('p.muted', `Still needed: ${['ship', 'fabric'].filter((k) => !files[k]).map((k) => KIND_LABEL[k]).join(', ')}.` +
        (files.price ? '' : ' (Price file optional but recommended.)')));
      return;
    }
    let sapLines, priceLines, fabrics;
    try {
      sapLines = parseShipDates(files.ship.rows);
      priceLines = files.price ? parsePrices(files.price.rows) : [];
      fabrics = parseFabricBooking(files.fabric.rows);
    } catch (ex) { return showError(err, ex); }
    const group = groupImport({ sapLines, priceLines, fabrics });
    // POs cancelled on this SO are skipped, even when the files still list them
    const cancelled = cancelledSet(await db.getCancelledPos(group.so));
    const skipped = skipCancelled(group, cancelled);
    const notCancelled = (l) => !cancelled.has(String(l.poNo ?? '').trim());
    sapLines = sapLines.filter(notCancelled); priceLines = priceLines.filter(notCancelled);
    const existing = await db.getOrder(group.so);
    const flags = findMismatches({ sapLines, priceLines, poDocs: [] }).filter((f) => f.kind !== 'po_missing_pdf');

    const total = sapLines.reduce((t, l) => t + l.qty, 0);
    result.append(h('div.card', { id: 'import-summary' },
      h('h2', `SO ${group.so} — ${group.styles.length} styles — ${fmt.qty(total)} pcs`),
      group.errors.map((e) => h('div.notice.bad', e)),
      skipped.length ? h('div.notice.warn', `Skipped cancelled PO${skipped.length > 1 ? 's' : ''}: ${skipped.map((k) => `${k.poNo} (${k.lines} lines)`).join(', ')}. They stay off this SO; Restore them on the Edit data screen if needed.`) : null,
      h('table', h('thead', h('tr', ['Style', 'Colors', 'POs', 'Qty', 'Fabric lines', 'Fabric lines without color code'].map((t) => h('th', t)))),
        h('tbody', group.styles.map((s) => h('tr',
          h('td', s.sapName),
          h('td.num', new Set(s.lines.map((l) => l.color_code)).size),
          h('td.num', new Set(s.lines.map((l) => l.po_no)).size),
          h('td.num', fmt.qty(s.lines.reduce((t, l) => t + l.qty, 0))),
          h('td.num', s.fabrics.length),
          h('td.num', s.fabrics.filter((f) => !f.color_code).length || '')))))),
    h('div.card', { id: 'import-flags' }, h('h3', 'Checks'),
      flags.length ? flags.map((f) => h('div.notice.warn', `⚠ ${f.message}`)) : h('div.notice.ok', 'No problems found between the SAP files.')));

    const diffBox = h('div.card', { id: 'import-diff' });
    let changes = 0;
    if (existing) {
      const key = (styleName) => (l) => `${styleName}|${l.sap_item}`;
      const saved = existing.styles.flatMap((s) => s.sap_lines.map((l) => ({ ...l, ...(l._raw ?? {}), _k: key(s.sap_name)(l) })));
      const incoming = group.styles.flatMap((s) => s.lines.map((l) => ({ ...l, _k: key(s.sapName)(l) })));
      const fields = files.price ? LINE_FIELDS : LINE_FIELDS.filter((f) => f !== 'net_price');
      const d = diffImport(saved, incoming, (l) => l._k, fields);
      changes = d.added.length + d.removed.length + d.changed.length;
      diffBox.append(h('h3', `SO ${group.so} is already saved`),
        changes ? h('div.notice.warn', `${d.added.length} new lines, ${d.removed.length} removed lines, ${d.changed.length} changed lines. Review and accept to update.`)
          : h('div.notice.ok', 'No changes compared with what is saved.'),
        d.changed.slice(0, 50).map((c) => h('div.small', `${c.after._k}: ${fields.filter((f) => String(c.before[f] ?? '') !== String(c.after[f] ?? '')).map((f) => `${f} ${c.before[f]} → ${c.after[f]}`).join(', ')}`)));
      result.append(diffBox);
    }

    const save = h('button.primary', {
      disabled: group.errors.length > 0,
      onclick: async () => {
        save.disabled = true;
        try {
          const soId = await db.saveImport(group);
          const order = await db.getOrder(group.so);
          await db.saveFlags(soId, findMismatches(orderToParsed(order)));
          // the New booking file for the planning manager, then on to the PO PDFs (owner, 9 Dec 2026)
          clear(result).append(h('div.notice.ok', `SO ${group.so} saved.`), bookingFileCard({ soNo: group.so, before: orderSummary(existing), order }),
            h('div.row', h('button', { id: 'go-po', onclick: () => { location.hash = `#/so/${encodeURIComponent(group.so)}/po`; } }, 'Next: upload the PO PDFs ▸')));
        } catch (ex) { showError(err, ex); save.disabled = false; }
      },
    }, existing ? (changes ? 'Accept changes and save SO' : 'Save SO again') : 'Save SO');
    result.append(h('div.row', save, h('span.muted', 'Next: upload the PO PDFs.')));
  }
}
