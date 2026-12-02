// settings.js — buyers (which country is filled last when IHODs tie; extra address → country pairs)
// and the list of users. Users are invited in the Supabase dashboard (docs/setup.md).
// Depends on: db, ui, lib/countries. Used by: app.js route #/settings.
import { db } from '../db.js';
import { h } from '../ui.js';
import { DEFAULT_ADDRESS_MAP } from '../../lib/countries.js';

export async function render(el) {
  const { buyers, profiles } = await db.getSettings();
  const countries = [...new Set([...Object.values(DEFAULT_ADDRESS_MAP), ...buyers.flatMap((b) => Object.values(b.address_map ?? {}))])].sort();
  el.append(h('h1', 'Settings'));
  await db.trimLog();   // the change log keeps the last 90 days only
  const size = await db.getDatabaseSize();
  const pct = Math.min(100, (size.bytes / size.limitBytes) * 100);
  const mb = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
  el.append(h('div.card', { id: 'db-size' }, h('h2', 'Database size'),
    h('div.bar', h('div', { className: `fill ${pct < 70 ? 'ok' : pct < 90 ? 'warn' : 'bad'}`, style: { width: `${Math.max(1, pct)}%` } })),
    h('p', `${mb(size.bytes)} used of ${mb(size.limitBytes)} free space (${pct.toFixed(1)}%). `,
      h('span.muted.small', pct >= 70 ? 'Archive finished SOs to free space.' : 'Plenty of room; archive finished SOs from time to time.'))));
  const box = h('div.card', { id: 'buyers' }, h('h2', 'Buyers'));
  for (const b of buyers) {
    const last = h('select.last-country', h('option', { value: '' }, '— none —'), countries.map((c) => h('option', { value: c, selected: c === b.last_country }, c)));
    const map = { ...(b.address_map ?? {}) };
    const mapBox = h('div');
    const drawMap = () => mapBox.replaceChildren(
      ...Object.entries(map).map(([k, v]) => h('div.row.small', h('span', `"${k}" → ${v}`), h('button', { onclick: () => { delete map[k]; drawMap(); } }, 'Remove'))),
      Object.keys(map).length ? '' : h('p.muted.small', 'No extra addresses. Built-in: ' + Object.entries(DEFAULT_ADDRESS_MAP).map(([k, v]) => `${k} → ${v}`).join(', ')));
    drawMap();
    const key = h('input', { placeholder: 'address contains…' }), val = h('input', { placeholder: 'country' });
    const msg = h('div');
    box.append(h('div.card', h('h3', b.name),
      h('label', 'Country filled last when IHODs are the same: ', last),
      h('h3', 'Delivery address → country'), mapBox,
      h('div.row', key, val, h('button', { onclick: () => { if (key.value && val.value) { map[key.value] = val.value; key.value = val.value = ''; drawMap(); } } }, 'Add')),
      h('div.row', h('button.primary', { onclick: async () => {
        await db.saveBuyer({ ...b, last_country: last.value || null, address_map: map });
        msg.replaceChildren(h('div.notice.ok', 'Saved'));
      } }, 'Save'), msg)));
  }
  el.append(box, h('div.card', h('h2', 'Users'),
    h('table', h('thead', h('tr', h('th', 'Name / email'), h('th', 'Admin'))),
      h('tbody', profiles.map((p) => h('tr', h('td', p.name), h('td', p.is_admin ? 'yes' : ''))))),
    h('p.muted.small', 'To add a planner: Supabase → Authentication → Users → Add user (see docs/setup.md).')));
}
