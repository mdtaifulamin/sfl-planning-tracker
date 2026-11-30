// flagsPanel.js — lists the SO's mismatch flags (SAP vs price file vs PO PDFs). Each can be marked
// "checked" with a note; checked flags stay visible but greyed. Depends on: db, ui. Used by: fabric/shipment views.
import { db } from '../db.js';
import { h } from '../ui.js';

export function flagsPanel(order) {
  const box = h('div.card', { id: 'flags' });
  const draw = () => {
    const open = order.flags.filter((f) => !f.checked).length;
    box.replaceChildren(h('h3', `Checks — ${open ? `⚠ ${open} open` : 'all checked'}`, h('span.muted.small', ` (${order.flags.length} total)`)));
    if (!order.flags.length) { box.append(h('div.notice.ok', 'No differences between SAP, price file and PO PDFs.')); return; }
    const sorted = [...order.flags].sort((a, b) => Number(a.checked) - Number(b.checked) || a.flag_key.localeCompare(b.flag_key));
    for (const f of sorted) {
      const note = h('input.note', { placeholder: 'note (optional)', value: f.note ?? '' });
      box.append(h(`div.flag.notice.${f.checked ? 'ok' : 'warn'}`,
        h('span', `${f.checked ? '✓' : '⚠'} ${f.detail?.message ?? f.kind}`),
        f.checked ? h('span.muted.small', ` — checked${f.note ? `: ${f.note}` : ''}`) : null,
        h('div.row', note, h('button', {
          onclick: async () => { await db.setFlagChecked(f.id, !f.checked, note.value || null); f.checked = !f.checked; f.note = note.value || null; draw(); },
        }, f.checked ? 'Reopen' : 'Mark checked'))));
    }
  };
  draw();
  return box;
}
