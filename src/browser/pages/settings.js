// settings.js — buyers (which country is filled last when IHODs tie; extra address → country pairs)
// and the users: an admin adds users, sets each one's role (admin / read & write / read only), sets which GROUPS of tabs each user sees and may change
// (the Access button: None / View / Edit per group, hidden until supabase/updates/2026-12-23-tab-access.sql is run), ticks who can build custom reports
// (hidden until the custom reports SQL update is run), sets or resets passwords and removes users.
// Depends on: db, ui, lib/countries, lib/tabGroups, lib/customReports/storeRules. Used by: app.js route #/settings.
import { db } from '../db.js';
import { newSoLayout, setNewSoLayout } from '../layout.js';
import { WEEKDAYS } from '../../lib/shipmentWeeks.js';
import { DEFAULT_ITEMS } from '../../lib/leadDays.js';
import { h } from '../ui.js';
import { DEFAULT_ADDRESS_MAP } from '../../lib/countries.js';
import { ROLES, roleOf, checkNewUser, checkPassword, suggestPassword } from '../../lib/userRoles.js';
import { BACKUP_TABLES, backupFile, backupSheets } from '../../lib/backup.js';
import { downloadBlob, workbookBlob } from '../files.js';
import { canBuild } from '../../lib/customReports/storeRules.js';
import { GROUPS, LEVELS, accessForRole, accessOfProfile, accessSummary, hasCustomAccess, sameAccess, groupLabel } from '../../lib/tabGroups.js';

const TAB_WORDS = { today: 'Today', routine: 'Routine', orders: 'Orders', archived: 'Archived', preproduction: 'Pre-production', upload: 'Upload', daily: 'Daily uploads',
  received: 'Fabric received', store: 'Store stock', shipments: 'Shipments file', forecast: 'Forecast', shipped: 'Daily shipped' };

export async function render(el, _params, me) {
  const { buyers, profiles } = await db.getSettings();
  const countries = [...new Set([...Object.values(DEFAULT_ADDRESS_MAP), ...buyers.flatMap((b) => Object.values(b.address_map ?? {}))])].sort();
  el.append(h('h1', 'Settings'), backupCard(me), layoutCard(), await weekCard(me), await itemsCard(me));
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
  // the "Can build reports" tick shows only once the custom reports table is in the database
  const reportsReady = await db.listReports().then((r) => !r?.notReady).catch(() => false);
  // the Access boxes show only once the tab access column is in the database (the demo store always has it)
  const accessReady = db.mode === 'demo' || profiles.some((p) => 'tab_access' in p);
  el.append(box, usersCard(profiles, me, reportsReady, accessReady));
}

function usersCard(profiles, me, reportsReady = false, accessReady = false) {
  const isAdmin = !!me?.is_admin;
  const card = h('div.card', { id: 'users' }, h('h2', 'Users'));
  const msg = h('div', { id: 'users-msg' });
  const say = (text, ok = true) => msg.replaceChildren(h(`div.notice${ok ? '.ok' : '.error'}`, text));
  const reload = async () => { const fresh = await db.getSettings(); profiles = fresh.profiles; draw(); };
  const act = async (action, payload, done) => { try { await db.adminUser(action, payload); say(done); await reload(); } catch (ex) { say(ex.message, false); } };
  const roleName = (r) => ROLES.find(([k]) => k === r)[1];
  const table = h('div.table-wrap', { id: 'users-table' });   // scrolls sideways on a phone
  // "Can build reports": admins always can, read-only users never can (the box shows that and is locked); an admin ticks the rest
  const buildTick = (p) => {
    const locked = !!p.is_admin || !!p.read_only;
    const box = h('input.can-build', { type: 'checkbox', 'data-user': p.user_id, checked: locked ? canBuild(p) : !!p.can_build_reports, disabled: !isAdmin || locked,
      'aria-label': `Can build reports: ${p.name}`,
      title: p.is_admin ? 'Admins can always build reports' : p.read_only ? 'Read-only users can view reports but not build them' : isAdmin ? '' : 'Only an admin can change this',
      onchange: () => act('set-role', { userId: p.user_id, can_build: box.checked },
        box.checked ? `${p.name} can now build reports.` : `${p.name} can no longer build reports (their reports stay; they can still view them).`) });
    return box;
  };

  // "Access": per group None / View / Edit. `selects` = { groupKey: <select> }
  const levelSelect = (key, value, user = '') => h('select.access-level', { 'data-group': key, 'data-user': user, 'aria-label': `${groupLabel(key)} access` },
    LEVELS.map(([k, label]) => h('option', { value: k, selected: k === value }, label)));
  const accessFields = (selects) => h('div.access-grid', GROUPS.map((g) => h('label.access-field', h('span.access-name', h('b', g.label)),
    h('span.muted.small', g.tabs.map((t) => TAB_WORDS[t]).join(', ')), selects[g.key])));
  const readAccess = (selects) => Object.fromEntries(GROUPS.map((g) => [g.key, selects[g.key].value]));
  const openAccess = new Set();   // users whose Access panel is open (kept when the list redraws)

  function accessRow(p) {
    const selects = Object.fromEntries(GROUPS.map((g) => [g.key, levelSelect(g.key, accessOfProfile(p)[g.key], p.user_id)]));
    const done = (text) => act('set-role', { userId: p.user_id, tab_access: text.access }, text.say);
    return h('tr.access-row', { 'data-user-access': p.user_id }, h('td', { colSpan: 6 }, h('div.access-panel',
      h('p.small', h('b', `What can ${p.name} see and change?`), ' ', h('span.muted', 'None hides the tabs of that group. View lets them look but not save. Edit lets them read and write. Settings stays for admins.')),
      accessFields(selects),
      h('div.row.compact', h('button.primary.access-save', { type: 'button', onclick: () => {
        const values = readAccess(selects);
        const same = sameAccess(values, accessForRole(roleOf(p)));   // same as what the role gives: store "same as role"
        done({ access: same ? null : values, say: same ? `${p.name}'s access is the same as their role.` : `${p.name}'s access was saved (${accessSummary({ ...p, tab_access: values })}).` });
      } }, 'Save access'),
      h('button.access-reset', { type: 'button', disabled: !hasCustomAccess(p), title: hasCustomAccess(p) ? '' : 'Already the same as their role', onclick: () => done({ access: null, say: `${p.name}'s access is now the same as their role.` }) }, 'Same as role'),
      h('button', { type: 'button', onclick: () => { openAccess.delete(p.user_id); draw(); } }, 'Close')))));
  }

  function draw() {
    table.replaceChildren(h('table', h('thead', h('tr', h('th', 'Name / email'), h('th', 'Role'), isAdmin && accessReady ? h('th', 'Access') : null, reportsReady ? h('th', 'Can build reports') : null, isAdmin ? h('th', 'Password') : null, isAdmin ? h('th', '') : null)),
      h('tbody', profiles.flatMap((p) => {
        const self = p.user_id === me?.user_id;
        const role = h('select.role', { 'data-user': p.user_id, disabled: !isAdmin || self, title: self ? 'You cannot change your own role' : '',
          onchange: () => act('setRole', { userId: p.user_id, role: role.value }, `${p.name} is now: ${roleName(role.value)}.`) },
          ROLES.map(([k, label]) => h('option', { value: k, selected: roleOf(p) === k }, label)));
        const pwBox = h('span');
        const openPw = () => {
          const pw = h('input.pw', { type: 'text', placeholder: 'new password (8+ letters)', size: 18, autocomplete: 'off' });
          pwBox.replaceChildren(pw, ' ', h('button.suggest', { type: 'button', onclick: () => { pw.value = suggestPassword(); } }, 'Suggest'), ' ',
            h('button.primary.pw-save', { type: 'button', onclick: () => {
              const bad = checkPassword(pw.value); if (bad) { say(bad, false); return; }
              act('setPassword', { userId: p.user_id, password: pw.value }, `New password for ${p.name}: ${pw.value} — tell them, they can use it right away.`);
              pwBox.replaceChildren(setBtn);
            } }, 'Save'), ' ', h('button', { type: 'button', onclick: () => pwBox.replaceChildren(setBtn) }, 'Cancel'));
          pw.focus();
        };
        const setBtn = h('button.set-pw', { type: 'button', onclick: openPw }, 'Set password');
        pwBox.append(setBtn);
        const rm = h('button.remove-user', { type: 'button', disabled: self, title: self ? 'You cannot remove yourself' : '', onclick: () => {
          if (!confirm(`Remove ${p.name}? They will no longer be able to sign in. Their past changes stay in the history.`)) return;
          act('remove', { userId: p.user_id }, `${p.name} was removed.`);
        } }, 'Remove');
        // Access: admins have everything; for the others a summary and the button that opens the None / View / Edit boxes
        const accessBtn = h('button.access-open', { type: 'button', 'data-user': p.user_id, 'aria-expanded': String(openAccess.has(p.user_id)), onclick: () => { openAccess.has(p.user_id) ? openAccess.delete(p.user_id) : openAccess.add(p.user_id); draw(); } }, 'Access');
        const accessCell = p.is_admin ? h('td.muted.small', 'Everything') : h('td', h('div.small.access-summary', accessSummary(p)), accessBtn);
        const row = h('tr', { 'data-user': p.user_id }, h('td', p.name, self ? h('span.muted.small', ' (you)') : null),
          h('td', isAdmin ? role : roleName(roleOf(p))), isAdmin && accessReady ? accessCell : null, reportsReady ? h('td', buildTick(p)) : null, isAdmin ? h('td', pwBox) : null, isAdmin ? h('td', rm) : null);
        return isAdmin && accessReady && !p.is_admin && openAccess.has(p.user_id) ? [row, accessRow(p)] : [row];
      }))));
  }
  draw();
  card.append(table, msg);

  if (!isAdmin) { card.append(h('p.muted.small', 'Only an admin can add users, change roles or set passwords.')); return card; }

  const email = h('input', { id: 'nu-email', type: 'email', placeholder: 'name@squaregroup.com', size: 26, autocomplete: 'off' });
  const name = h('input', { id: 'nu-name', type: 'text', placeholder: 'Display name', size: 18 });
  const role = h('select', { id: 'nu-role' }, ROLES.map(([k, label]) => h('option', { value: k, selected: k === 'editor' }, label)));
  // the group boxes of a new user follow the chosen role (Read & write = Edit everywhere, Read only = View everywhere); change any of them for a custom start
  const newSelects = Object.fromEntries(GROUPS.map((g) => [g.key, levelSelect(g.key, 'edit', 'new')]));
  const accessBox = h('div.access-panel', { id: 'nu-access' }, h('p.small', h('b', 'Access by group'), ' ', h('span.muted', 'Starts from the role; change a box to give this person less or more.')), accessFields(newSelects));
  const setDefaults = () => {
    const d = accessForRole(role.value);
    for (const g of GROUPS) { newSelects[g.key].value = d?.[g.key] ?? 'edit'; newSelects[g.key].disabled = !d; }
    accessBox.hidden = !d || !accessReady;   // an admin has everything: nothing to choose
  };
  role.addEventListener('change', setDefaults); setDefaults();
  const pw = h('input', { id: 'nu-pw', type: 'text', placeholder: 'first password (8+ letters)', size: 20, autocomplete: 'off' });
  const add = h('button.primary', { id: 'nu-add', type: 'button', onclick: async () => {
    const u = { email: email.value.trim(), name: name.value.trim(), role: role.value, password: pw.value };
    if (accessReady && role.value !== 'admin') {   // same as the role's default = "same as role" (null), else the chosen levels
      const chosen = readAccess(newSelects);
      u.tab_access = sameAccess(chosen, accessForRole(role.value)) ? null : chosen;
    }
    const bad = checkNewUser(u); if (bad) { say(bad, false); return; }
    add.disabled = true;
    try {
      await db.adminUser('create', u);
      say(`${u.name || u.email} was added (${roleName(u.role)}). Sign-in: ${u.email} / ${u.password} — tell them, and ask them to keep it private.`);
      email.value = name.value = pw.value = ''; await reload();
    } catch (ex) { say(ex.message, false); } finally { add.disabled = false; }
  } }, 'Add user');
  card.append(h('h3', 'Add a user'), h('div.row', email, name, role), accessBox, h('div.row', pw, h('button', { type: 'button', id: 'nu-suggest', onclick: () => { pw.value = suggestPassword(); } }, 'Suggest a password'), add),
    h('p.muted.small', accessReady ? 'Access: each group of tabs is None (hidden), View (read only) or Edit (read & write). ' : '', 'Read only: can look at everything but cannot change anything. Read & write: the normal planner. Admin: also manages users, archives and deletes SOs.',
      reportsReady ? ' Can build reports: may add their own report sub-tabs and share them (admins always can).' : ''));
  return card;
}

// The "New SO layout" switch: kept in this browser only, so trying it changes nothing for anyone else; Off = the screens as before.
function layoutCard() {
  const box = h('input', { type: 'checkbox', id: 'new-so-layout', checked: newSoLayout(),
    onchange: () => { setNewSoLayout(box.checked); note.replaceChildren(h('div.notice.ok', box.checked ? 'New SO layout is on. Open any SO from Orders to see it.' : 'Back to the usual layout.')); } });
  const note = h('div');
  return h('div.card', { id: 'layout-card' }, h('h2', 'Layout'),
    h('label.switch-row', box, h('span', h('b', 'New SO layout'), h('span.muted.small', ' — SO Overview page, Orders › SO › page trail, tabs Overview · Fabric · Production · Setup ▾, and style names on the Shipments file and Today screens open the style in its SO.'))),
    h('p.muted.small', 'Only this browser changes; your data stays the same. Turn it off any time to get the usual layout back.'), note);
}

// Shipment week: the day a week opens on, for the Shipments file and the Today screen. One setting for everyone; only an admin changes it.
async function weekCard(me) {
  const isAdmin = !!me?.is_admin;
  const now = await db.getWeekStart().catch(() => 1);
  const note = h('div');
  const pick = h('select', { id: 'week-start', disabled: !isAdmin, onchange: async () => {
    try { await db.saveWeekStart(Number(pick.value)); note.replaceChildren(h('div.notice.ok', `Saved. Shipment weeks now open on ${WEEKDAYS[Number(pick.value)]} for everyone.`)); }
    catch (ex) { note.replaceChildren(h('div.notice.error', /app_settings/.test(ex.message) ? 'The database update for this setting has not been run yet (supabase/updates/2026-12-17-app-settings.sql).' : ex.message)); pick.value = String(now); }
  } }, WEEKDAYS.map((d, i) => h('option', { value: String(i), selected: i === now }, d)));
  const end = (i) => WEEKDAYS[(i + 6) % 7];
  return h('div.card', { id: 'week-card' }, h('h2', 'Shipment week'),
    h('label', 'A shipment week opens on ', pick),
    h('p.muted.small', `Used by the Shipments file and the Today screen. Now: ${WEEKDAYS[now]} to ${end(now)}, named by its ${WEEKDAYS[now]}; a week counts in the month it opens in. `,
      isAdmin ? 'This changes the weeks for everyone.' : 'Only an admin can change it.'), note);
}

// Item types: the list in the Fabric screen's item drop-down, with how many days before shipment each item's fabric must be in house
// (used by the Risks on the Shipments file and Today). One list for everyone; only an admin changes it.
async function itemsCard(me) {
  const isAdmin = !!me?.is_admin;
  const copy = (list) => (list ?? DEFAULT_ITEMS).map((x) => ({ ...x }));   // edit a copy, never the default list itself
  let items = copy(await db.getItemTypes().catch(() => null));
  const note = h('div');
  const body = h('tbody');
  const draw = () => body.replaceChildren(...items.map((it, i) => h('tr', { 'data-item': it.name },
    h('td', it.name === 'Other' ? h('b', 'Other') : h('input.item-name', { type: 'text', value: it.name, disabled: !isAdmin, oninput: (e) => { items[i] = { ...items[i], name: e.target.value }; } })),
    h('td', h('input.item-days', { type: 'number', min: 1, max: 90, value: it.leadDays, disabled: !isAdmin, oninput: (e) => { items[i] = { ...items[i], leadDays: e.target.value }; } }), ' days'),
    h('td', isAdmin && it.name !== 'Other' ? h('button.item-remove', { type: 'button', title: `Remove ${it.name}`, onclick: () => { items.splice(i, 1); draw(); } }, 'Remove') : ''))));
  draw();
  const newName = h('input', { id: 'new-item', type: 'text', placeholder: 'New item, e.g. Coat' });
  const newDays = h('input', { id: 'new-item-days', type: 'number', min: 1, max: 90, value: 10 });
  const add = () => {
    const name = newName.value.trim();
    if (!name) return;
    if (items.some((x) => x.name.toLowerCase() === name.toLowerCase())) { note.replaceChildren(h('div.notice.error', `${name} is already in the list.`)); return; }
    items.splice(items.length - 1, 0, { name, leadDays: Number(newDays.value) || 10 });   // before "Other"
    newName.value = ''; newDays.value = 10; note.replaceChildren(); draw();
  };
  const saveBtn = h('button.primary', { id: 'save-items', type: 'button', onclick: async () => {
    try { await db.saveItemTypes(items); items = copy(await db.getItemTypes()); draw(); note.replaceChildren(h('div.notice.ok', 'Saved. The item list is updated for everyone.')); }
    catch (ex) { note.replaceChildren(h('div.notice.error', /app_settings/.test(ex.message) ? 'The database update for settings has not been run yet (supabase/updates/2026-12-17-app-settings.sql).' : ex.message)); }
  } }, 'Save item list');
  return h('div.card', { id: 'items-card' }, h('h2', 'Item types'),
    h('p.muted.small', 'The items in the Fabric screen\'s item drop-down, and how many days before shipment each item\'s fabric must be in house (used by Risks). ',
      isAdmin ? 'Changes apply to everyone after you press Save. A removed item stays on styles that already use it.' : 'Only an admin can change this list.'),
    h('div.table-wrap', h('table', { id: 'item-types' }, h('thead', h('tr', h('th', 'Item'), h('th', 'Fabric in house before shipment'), h('th', ''))), body)),
    isAdmin ? h('div.row.compact', newName, newDays, h('span.muted', 'days'), h('button', { id: 'add-item', type: 'button', 'data-icon': 'plus', onclick: add }, 'Add item'), saveBtn) : '',
    note);
}

/** "Download full backup" (owner, 10 Dec 2026): every table with all its rows saved to this computer. JSON = the copy that can be put back;
 *  Excel = the same, one sheet per table, to look at. Admins only (it holds every planner's data). Login passwords are not included. */
function backupCard(me) {
  const card = h('div.card', { id: 'backup-card' }, h('h2', 'Backup'));
  if (!me?.is_admin) { card.append(h('p.muted.small', 'An admin downloads the weekly backup here.')); return card; }
  const msg = h('div');
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const run = (kind) => async (e) => {
    const btn = e.target; btn.disabled = true;
    try {
      const tables = await db.exportAllTables(BACKUP_TABLES, (t) => msg.replaceChildren(h('div.muted', `Reading ${t}…`)));
      const rows = Object.values(tables).reduce((n, r) => n + r.length, 0);
      if (kind === 'json') downloadBlob(`planning-backup-${today}.json`, new Blob([JSON.stringify(backupFile(tables, today))], { type: 'application/json' }));
      else downloadBlob(`planning-backup-${today}.xlsx`, workbookBlob(backupSheets(tables)));
      msg.replaceChildren(h('div.notice.ok', `Saved ${Object.keys(tables).length} tables, ${rows.toLocaleString('en-US')} rows. Keep the file in a safe folder (e.g. D:\\Backups).`));
    } catch (ex) { msg.replaceChildren(h('div.notice.error', ex.message)); }
    finally { btn.disabled = false; }
  };
  card.append(h('p', 'Saves the whole planning database to this computer: every SO, PO, fabric, receipt, cutting figure, note and setting. Do it once a week (for example every Friday). The login passwords are not in it.'),
    h('div.row', h('button.primary', { id: 'backup-json', type: 'button', onclick: run('json') }, '⬇ Download full backup'),
      h('button', { id: 'backup-xlsx', type: 'button', onclick: run('xlsx') }, '⬇ Same as Excel (to look at)')),
    h('p.small.muted', 'Keep the .json file: that is the one that can be put back into the app if data is ever lost. The Excel copy is for reading only.'), msg);
  return card;
}
