// upload.js — "Upload" screen: drop any mix of files (SAP files, PO PDFs, daily reports, buyer plan, shipped-quantity file);
// each is recognised from its headings and sent to the screen that handles it, which then reads it as usual.
// Depends on: db, files, ui, handoff, allOrders, lib/classifyFile. Used by: app.js route #/upload.
import { db } from '../db.js';
import { h, clear, showError, dropZone } from '../ui.js';
import { readWorkbook, readWorkbookGrid } from '../files.js';
import { loadAllOrders } from '../allOrders.js';
import { stash } from '../handoff.js';
import { classifySheets, poFromFileName } from '../../lib/classifyFile.js';
import { parseSapBom } from '../../lib/sapBom.js';

const SCREEN = { import: ['Import SO', '#/import'], daily: ['Daily uploads', '#/daily'], shipments: ['Shipments file', '#/shipments'], shipped: ['Daily shipped', '#/shipped'], store: ['Store stock', '#/store'] };

export async function render(el) {
  const err = h('div.error');
  const out = h('div', { id: 'upload-out' });
  const input = h('input', { type: 'file', multiple: true, accept: '.xlsx,.xls,.csv,.pdf', id: 'any-files' });
  el.append(h('h1', 'Upload'),
    h('div.card', dropZone('Drop any files here', 'SAP ship-date / price / fabric booking, SAP BOM (consumption), PO PDFs, daily reports, buyer plan, shipped-quantity file, store running stock — any mix', input, (fs) => sort(fs)), err), out);

  async function sort(files) {
    showError(err, null); clear(out);
    let orders = null;
    const rows = [], groups = new Map();
    for (const f of files) {
      try {
        let kind = null, label = '', dest = null, href = null, screen = '';
        if (/\.pdf$/i.test(f.name)) {
          const po = poFromFileName(f.name);
          orders ??= await loadAllOrders(db);
          const so = po && orders.find((o) => o.styles.some((s) => (s.sap_lines ?? []).some((l) => l.po_no === po) || (s.pos ?? []).some((p) => p.po_no === po)));
          label = 'PO PDF';
          if (so) { dest = `po:${so.so_no}`; href = `#/so/${encodeURIComponent(so.so_no)}/po`; screen = `PO PDFs of SO ${so.so_no}`; }
          else { label = po ? `PO PDF ${po}` : 'PDF'; screen = po ? 'PO is not in any saved SO: import the SO first' : 'No PO number in the file name: open the SO and drop it on its PO PDFs screen'; }
        } else {
          const grids = await readWorkbookGrid(f);
          const found = classifySheets({ rows: await readWorkbook(f), grids });
          if (found?.dest === 'consumption') {
            // the SAP BOM is saved right here: it has no screen of its own (it shows on the Fabric screen and the Shipments file sheet)
            const { rows: bom, styles } = parseSapBom(Object.values(grids).find((g) => g.length > 1) ?? []);
            const saved = await db.saveConsumption(bom);
            rows.push({ name: f.name, label: found.label, screen: `Saved: consumption of ${saved.lines} fabrics and trims for ${saved.styles} style${saved.styles === 1 ? '' : 's'} (${styles.join(', ')}). It shows on the Fabric screen and the Shipments file sheet.`, ok: true, kind: found.kind });
            continue;
          }
          if (found) { ({ kind, label, dest } = found); [screen, href] = SCREEN[dest]; } else { label = 'Not recognised'; screen = 'Open the matching screen yourself'; }
        }
        rows.push({ name: f.name, label, screen, ok: !!dest, kind });
        if (dest) { if (!groups.has(dest)) groups.set(dest, { screen, href, files: [] }); groups.get(dest).files.push(f); }
      } catch (ex) { rows.push({ name: f.name, label: 'Could not be read', screen: ex.message, ok: false }); }
    }
    out.append(h('div.card', h('table', { id: 'upload-table' },
      h('thead', h('tr', ['File', 'What it is', 'Goes to'].map((t) => h('th', t)))),
      h('tbody', rows.map((r) => h('tr', { className: r.ok ? '' : 'unmatched' }, h('td', r.name), h('td', r.label), h('td', r.screen)))))));
    if (!groups.size) return;
    for (const [dest, g] of groups) stash(dest, g.files);
    if (groups.size === 1 && rows.every((r) => r.ok)) { location.hash = [...groups.values()][0].href; return; }
    out.append(h('div.row', [...groups.values()].map((g) => h('a.button.primary', { href: g.href, className: 'open-group' }, `Open ${g.screen} (${g.files.length} file${g.files.length > 1 ? 's' : ''})`))));
  }
}
