// missingDialog.js — the "Missing POs" button and window on the Shipments file: POs in the buyer's file that are not in the app yet,
// per SO and reason (SO not imported · PO not in SO · PO PDF missing), earliest ship first, red when shipping within 14 days.
// All weeks by default, or only the period on screen. Search, reason chips, Copy list (to send to merchandisers), Download Excel.
// Depends on: ui, files, lib/missingPos. Used by: pages/shipments.js.
import { h, clear, fmt } from '../ui.js';
import { workbookBlob, downloadBlob } from '../files.js';
import { missingPos, REASONS } from '../../lib/missingPos.js';

const q = (n) => Number(n).toLocaleString('en-US');
const day = (d) => (d ? fmt.date(d) : '—');
const ACTION = {
  so: () => ['#/import', 'Import SO'],
  po: (so) => [`#/so/${encodeURIComponent(so)}/update`, 'Update from SAP'],
  pdf: (so) => [`#/so/${encodeURIComponent(so)}/po`, 'Upload PO PDFs'],
  wrong: () => [null, 'Ask the finishing team to correct the SO in the file'],
};

/** @param {{lines: () => object[], orders: () => Map, unread: () => string[], inPeriod: (line) => boolean, periodLabel: () => string, today: () => string}} src */
export function missingWindow(src) {
  let scope = 'all', reason = 'all', text = '';
  const dialog = h('dialog.risk-dialog.missing-dialog', { id: 'missing-dialog' });
  const button = h('button.risk-btn', { id: 'missing-open', type: 'button', 'data-icon': 'flag', onclick: () => { draw(); dialog.showModal(); } }, 'Missing POs');
  const note = h('span.muted.small', { id: 'missing-note' });

  const compute = () => missingPos(src.lines(), src.orders(), { today: src.today(), unread: src.unread(), keep: scope === 'period' ? src.inPeriod : () => true });
  const filtered = (m) => m.groups.filter((g) => (reason === 'all' || g.reason === reason)
    && (!text || [g.soNo, ...g.styles, ...g.pos.map((p) => p.poNo)].join(' ').toLowerCase().includes(text.toLowerCase())));

  function refresh() {   // the count on the button follows every reload (whole file)
    const n = missingPos(src.lines(), src.orders(), { today: src.today(), unread: src.unread() }).counts.pos;
    button.textContent = `Missing POs (${n})`;
    button.classList.toggle('on', n > 0);
    if (dialog.open) draw();
  }

  function copy(groups) {
    const out = groups.map((g) => `SO ${g.reason === 'wrong' ? `${g.fileSoNo} in the file should be ${g.soNo}` : g.soNo} — ${REASONS[g.reason]} (${g.styles.join(', ')}): ${g.pos.map((p) => `${p.poNo} · ${q(p.qty)} pcs · ships ${day(p.firstDate)}`).join('; ')}`).join('\n');
    navigator.clipboard?.writeText(out).then(() => { note.textContent = `Copied ${groups.length} SO line(s).`; }, () => { note.textContent = 'Could not copy: your browser blocked it.'; });
  }
  function excel(groups) {
    const grid = [['SO', 'SO in the buyer file', 'Reason', 'PO', 'Style', 'Pcs', 'First ship (Proposed IHOD)', 'Ships within 14 days', 'What to do']];
    for (const g of groups) for (const p of g.pos) grid.push([g.soNo, g.fileSoNo ?? g.soNo, REASONS[g.reason], p.poNo, p.styles.join(', '), p.qty, p.firstDate ?? '', g.urgent ? 'Yes' : '', ACTION[g.reason](g.soNo)[1]]);
    downloadBlob(`Missing POs ${src.today()}.xlsx`, workbookBlob({ 'Missing POs': grid }));
  }

  function draw() {
    const m = compute();
    const shown = filtered(m);
    const chip = (k, t, n) => h('button.chip', { type: 'button', className: `chip${reason === k ? ' on' : ''}`, 'data-reason': k, onclick: () => { reason = k; draw(); } }, n == null ? t : `${t} (${n})`);
    const scopeSel = h('select', { id: 'missing-scope', onchange: (e) => { scope = e.target.value; draw(); } },
      h('option', { value: 'all', selected: scope === 'all' }, 'All weeks'), h('option', { value: 'period', selected: scope === 'period' }, `Only ${src.periodLabel()}`));
    const search = h('input', { id: 'missing-search', type: 'search', placeholder: 'Search SO, PO or style', value: text,
      oninput: (e) => { text = e.target.value; const pos = e.target.selectionStart; draw(); const s = document.getElementById('missing-search'); s?.focus(); s?.setSelectionRange(pos, pos); } });
    const rows = shown.map((g) => {
      const [href, label] = ACTION[g.reason](g.soNo);
      return h(`tr${g.urgent ? '.urgent' : ''}`, { 'data-so': g.soNo, 'data-reason': g.reason },
        h('td', h('b', g.soNo), g.reason === 'wrong' ? h('div.small.soon', `file says ${g.fileSoNo}`) : ''), h('td', h(`span.tag.r-${g.reason}`, REASONS[g.reason])), h('td', g.styles.join(', ')),
        h('td.missing-pos', g.pos.map((p) => h('div', h('b', p.poNo), h('span.muted', ` · ${q(p.qty)} pcs · ${day(p.firstDate)}`)))),
        h('td.num', q(g.qty)), h('td', { className: g.urgent ? 'soon' : '' }, day(g.firstDate)),
        h('td', href ? h('a.small', { href, onclick: () => dialog.close() }, `${label} →`) : h('span.small.muted', label)));
    });
    clear(dialog).append(
      h('div.risk-head', h('h2', 'Missing POs (', h('span.risk-count', String(shown.reduce((t, g) => t + g.pos.length, 0))), ')'),
        h('button.risk-close', { type: 'button', onclick: () => dialog.close() }, 'Close')),
      h('div.risk-body',
        h('p.muted.small', 'POs in the buyer file that are not in the app yet, and lines whose SO number in the file is wrong (matched by PO number). Earliest ship first; red = ships within 14 days. A PO drops off by itself once it is uploaded or the file is corrected.'),
        h('div.row.compact.missing-tools', scopeSel, search, h('span.tool-sep'),
          h('button', { id: 'missing-copy', type: 'button', disabled: !shown.length, onclick: () => copy(shown) }, 'Copy list'),
          h('button', { id: 'missing-excel', type: 'button', 'data-icon': 'download', disabled: !shown.length, onclick: () => excel(shown) }, 'Download Excel'), note),
        h('div.chips', chip('all', 'All', null), chip('so', REASONS.so, m.counts.so), chip('po', REASONS.po, m.counts.po), chip('pdf', REASONS.pdf, m.counts.pdf), m.counts.wrong ? chip('wrong', REASONS.wrong, m.counts.wrong) : ''),
        shown.length
          ? h('div.table-wrap', h('table.risk', { id: 'missing-table' }, h('thead', h('tr', ['SO', 'Reason', 'Style', 'POs', 'Pcs', 'First ship', 'What to do'].map((t) => h('th', t)))), h('tbody', rows)))
          : h('p.notice.ok', m.groups.length ? 'Nothing matches the search.' : 'Every PO in the buyer file is in the app.')));
  }

  return { button, dialog, refresh, open: () => { draw(); dialog.showModal(); } };
}
