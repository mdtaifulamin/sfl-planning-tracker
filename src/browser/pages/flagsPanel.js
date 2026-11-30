// flagsPanel.js — the SO's checks (SAP vs price file vs PO PDFs), grouped per PO + color: one line, one note and
// one "Mark checked" per group; "show sizes" lists the size-by-size detail. Open groups first; checked groups
// fold into "N checked ▸". Depends on: db, ui, lib/flagGroups. Used by: fabric and shipment views.
import { db } from '../db.js';
import { h } from '../ui.js';
import { groupFlags } from '../../lib/flagGroups.js';

export function flagsPanel(order) {
  const box = h('div.card', { id: 'flags' });

  const groupLine = (g, draw) => {
    const note = h('input.note', { placeholder: 'note (optional)', value: g.note ?? '' });
    const sizes = h('div.small', { hidden: true }, g.flags.length > 1 || g.kind.endsWith('_differs')
      ? g.flags.map((f) => h('div.size-line', `${f.detail?.size ?? ''}: ${f.detail?.message ?? ''}`)) : null);
    return h(`div.flag.notice.${g.checked ? 'ok' : 'warn'}`,
      h('span', `${g.checked ? '✓' : '⚠'} ${g.message}`),
      g.checked && g.note ? h('span.muted.small', ` — ${g.note}`) : null,
      h('div.row', note,
        h('button', {
          onclick: async () => {
            const checked = !g.checked, text = note.value || null;
            await db.setFlagsChecked(g.ids, checked, text);
            for (const f of order.flags) if (g.ids.includes(f.id)) Object.assign(f, { checked, note: text });
            draw();
          },
        }, g.checked ? 'Reopen' : 'Mark checked'),
        g.ids.length > 1 ? h('button', { onclick: () => { sizes.hidden = !sizes.hidden; } }, `show sizes (${g.ids.length})`) : null),
      sizes);
  };

  const draw = () => {
    const groups = groupFlags(order.flags);
    const open = groups.filter((g) => !g.checked), done = groups.filter((g) => g.checked);
    box.replaceChildren(h('h3', `Checks — ${open.length ? `⚠ ${open.length} open` : 'all checked'}`));
    if (!groups.length) { box.append(h('div.notice.ok', 'No differences between SAP, price file and PO PDFs.')); return; }
    for (const g of open) box.append(groupLine(g, draw));
    if (done.length) box.append(h('details.checked-flags', h('summary', `${done.length} checked ▸`), done.map((g) => groupLine(g, draw))));
  };
  draw();
  return box;
}
