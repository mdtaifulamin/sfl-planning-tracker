import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GROUPS, GROUP_KEYS, groupOf, levelOf, tabLevel, canSeeTab, canWriteTab, canWriteAny, landingHash, hasNoTabs, hasCustomAccess, cleanTabAccess,
  accessForRole, accessOfProfile, sameAccess, accessSummary, writeRefusal, WRITE_GROUPS, tabOfHash, LANDING_ORDER } from '../src/lib/tabGroups.js';
import { REPORT_TABS } from '../src/lib/customReports/storeRules.js';
import { createDemoDb } from '../src/browser/dbDemo.js';
import { guardWrites } from '../src/browser/writeGuard.js';

const admin = { is_admin: true }, editor = { is_admin: false, read_only: false, tab_access: null }, viewer = { read_only: true, tab_access: null };
const ship = (lvl = 'view') => ({ tab_access: { shipping: lvl } });

test('the fixed group list: five groups, every tab in exactly one', () => {
  assert.deepEqual(GROUP_KEYS, ['planning', 'preproduction', 'uploads', 'fabric_store', 'shipping']);
  const tabs = GROUPS.flatMap((g) => g.tabs);
  assert.equal(new Set(tabs).size, tabs.length, 'a tab is in two groups');
  assert.deepEqual(GROUPS.find((g) => g.key === 'planning').tabs, ['today', 'routine', 'orders', 'archived']);
  assert.deepEqual(GROUPS.find((g) => g.key === 'shipping').tabs, ['shipments', 'forecast', 'shipped']);
  assert.ok(LANDING_ORDER.every((t) => groupOf(t)) && tabs.every((t) => LANDING_ORDER.includes(t)), 'landing order lists every tab');
});

test('levels with no custom access (tab_access null) follow the old role: editor edit, viewer view, admin edit', () => {
  for (const g of GROUP_KEYS) {
    assert.equal(levelOf(editor, g), 'edit'); assert.equal(levelOf(viewer, g), 'view'); assert.equal(levelOf(admin, g), 'edit');
    assert.equal(levelOf({ read_only: false }, g), 'edit', 'tab_access missing altogether (before the SQL update) = no custom access');
  }
  assert.equal(levelOf(null, 'planning'), 'none');
  assert.equal(tabLevel(editor, 'shipments'), 'edit'); assert.equal(tabLevel(viewer, 'shipments'), 'view');
  assert.ok(canWriteTab(editor, 'store') && !canWriteTab(viewer, 'store') && canSeeTab(viewer, 'store'));
});

test('custom access: a missing group is none, an admin ignores it, bad values are none', () => {
  const p = { tab_access: { planning: 'edit', shipping: 'view' } };
  assert.deepEqual(['planning', 'preproduction', 'uploads', 'fabric_store', 'shipping'].map((g) => levelOf(p, g)), ['edit', 'none', 'none', 'none', 'view']);
  assert.equal(levelOf({ is_admin: true, tab_access: {} }, 'shipping'), 'edit', 'admins always have everything');
  assert.equal(levelOf({ tab_access: { planning: 'god' } }, 'planning'), 'none');
  assert.equal(levelOf({ tab_access: ['planning'] }, 'planning'), 'none');
  assert.equal(levelOf(p, 'settings'), 'none', 'not a group');
  assert.equal(levelOf({ read_only: true, tab_access: { planning: 'edit' } }, 'planning'), 'edit', 'custom access wins over the old role flag');
  assert.ok(hasCustomAccess(p) && !hasCustomAccess(editor) && !hasCustomAccess(admin) && !hasCustomAccess({ is_admin: true, tab_access: {} }));
});

test('tabs: groups, SO screens and Import with Planning, Settings admin-only (as before for users with no custom access), unknown pages none', () => {
  assert.equal(groupOf('archived'), 'planning'); assert.equal(groupOf('daily'), 'uploads'); assert.equal(groupOf('store'), 'fabric_store');
  assert.equal(groupOf('so'), 'planning'); assert.equal(groupOf('import'), 'planning'); assert.equal(groupOf('settings'), null); assert.equal(groupOf('nope'), null);
  assert.equal(tabLevel(admin, 'settings'), 'edit'); assert.equal(tabLevel(editor, 'settings'), 'view', 'users with no custom access still may look at Settings');
  assert.equal(tabLevel({ tab_access: { planning: 'edit' } }, 'settings'), 'none', 'custom access hides Settings');
  assert.equal(tabLevel(admin, 'whatever'), 'edit'); assert.equal(tabLevel(editor, 'nope'), 'none');
  assert.equal(tabOfHash('#/so/123/fabric'), 'so'); assert.equal(tabOfHash('#/shipments?r=abc'), 'shipments'); assert.equal(tabOfHash(''), '');
});

test('custom report host tabs follow their host tab: every host tab has a group, and the strip is hidden with the tab', () => {
  for (const t of REPORT_TABS) assert.ok(groupOf(t), `${t} has no group`);
  const p = ship('view');
  for (const t of REPORT_TABS) assert.equal(tabLevel(p, t), groupOf(t) === 'shipping' ? 'view' : 'none', t);
  assert.ok(canSeeTab(p, 'forecast') && !canWriteTab(p, 'forecast') && !canSeeTab(p, 'orders') && !canSeeTab(p, 'today'));
  assert.ok(canWriteTab(ship('edit'), 'shipped'));
});

test('write rights shared by several groups: Edit in any one is enough', () => {
  assert.ok(canWriteAny(admin, ['uploads']) && canWriteAny({ tab_access: { fabric_store: 'edit' } }, ['uploads', 'fabric_store']));
  assert.ok(!canWriteAny({ tab_access: { uploads: 'view', fabric_store: 'view' } }, ['uploads', 'fabric_store']) && !canWriteAny(null, ['uploads']));
});

test('first tab after sign-in: Orders when allowed, else the first allowed tab; nobody allowed anything', () => {
  assert.equal(landingHash(admin), '#/orders'); assert.equal(landingHash(editor), '#/orders'); assert.equal(landingHash(viewer), '#/orders');
  assert.equal(landingHash(ship('view')), '#/shipments');
  assert.equal(landingHash({ tab_access: { fabric_store: 'edit', shipping: 'view' } }), '#/received');
  assert.equal(landingHash({ tab_access: { uploads: 'view' } }), '#/upload');
  assert.equal(landingHash({ tab_access: { planning: 'edit' } }), '#/orders');
  assert.ok(hasNoTabs({ tab_access: {} }) && !hasNoTabs(editor) && !hasNoTabs(ship()));
});

test('cleanTabAccess: null = same as role; unknown group or level refused in plain words; missing = none', () => {
  assert.equal(cleanTabAccess(null), null); assert.equal(cleanTabAccess(undefined), null);
  assert.deepEqual(cleanTabAccess({ shipping: 'view' }), { planning: 'none', preproduction: 'none', uploads: 'none', fabric_store: 'none', shipping: 'view' });
  assert.throws(() => cleanTabAccess({ shiping: 'view' }), /Unknown group "shiping"/);
  assert.throws(() => cleanTabAccess({ shipping: 'write' }), /not a level for Shipping/);
  assert.throws(() => cleanTabAccess('edit'), /list of groups/); assert.throws(() => cleanTabAccess([]), /list of groups/);
});

test('access boxes: role defaults, what a profile shows, same-as-role check, summary line', () => {
  assert.equal(accessForRole('admin'), null);
  assert.ok(Object.values(accessForRole('editor')).every((l) => l === 'edit') && Object.values(accessForRole('viewer')).every((l) => l === 'view'));
  assert.deepEqual(accessOfProfile(viewer), accessForRole('viewer')); assert.equal(accessOfProfile({ tab_access: { shipping: 'edit' } }).planning, 'none');
  assert.ok(sameAccess(accessForRole('editor'), accessOfProfile(editor)) && !sameAccess(accessForRole('editor'), accessForRole('viewer')));
  assert.equal(accessSummary(admin), 'Everything'); assert.equal(accessSummary(editor), 'Same as role');
  assert.equal(accessSummary({ tab_access: { planning: 'edit', shipping: 'view' } }), 'Planning: Edit · Shipping: View');
  assert.equal(accessSummary({ tab_access: {} }), 'No tabs');
});

test('write functions: every guarded function exists in the store; View / None refused in plain words, Edit and old roles untouched', () => {
  const have = Object.keys(createDemoDb());
  for (const m of Object.keys(WRITE_GROUPS)) assert.ok(have.includes(m), `${m} is not a store function`);
  for (const gs of Object.values(WRITE_GROUPS)) assert.ok(gs.every((g) => GROUP_KEYS.includes(g)));
  assert.match(writeRefusal(ship('view'), 'saveBuyerPlan'), /view-only access to Shipping/);
  assert.match(writeRefusal(ship('view'), 'saveReceipts'), /Uploads or Fabric & Store/);
  assert.equal(writeRefusal(ship('edit'), 'saveBuyerPlan'), ''); assert.equal(writeRefusal(ship('edit'), 'setMerchandiser'), '', 'shared: Shipping edit is enough');
  assert.equal(writeRefusal(ship('view'), 'listOrders'), '', 'reads are never refused'); assert.equal(writeRefusal(admin, 'saveBuyerPlan'), '');
  assert.equal(writeRefusal(viewer, 'saveBuyerPlan'), '', 'no custom access: the database decides, as before'); assert.equal(writeRefusal(editor, 'saveBuyerPlan'), '');
  assert.equal(writeRefusal({ tab_access: {} }, 'saveShippedFile') !== '', true);
});

test('database mapping and the app agree: the SQL group list and the edge function list match src/lib/tabGroups.js', () => {
  const sql = fs.readFileSync(new URL('../supabase/updates/2026-12-23-tab-access.sql', import.meta.url), 'utf8');
  const listed = sql.match(/select array\[([^\]]+)\]::text\[\]/)[1].split(',').map((x) => x.trim().replace(/'/g, ''));
  assert.deepEqual(listed, GROUP_KEYS);
  const fn = fs.readFileSync(new URL('../supabase/functions/admin-users/index.ts', import.meta.url), 'utf8');
  assert.match(fn, new RegExp(`GROUP_KEYS = \\[${GROUP_KEYS.map((k) => `'${k}'`).join(', ')}\\]`));
  const schema = fs.readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  assert.ok(schema.includes('create or replace function can_write_table'), 'schema.sql carries the update too');
});

test('demo store: users get tab_access on create and with set-role; null = same as role; bad values refused; role change keeps it', async () => {
  const db = createDemoDb();
  await db.signIn('boss@sfl');
  const a = await db.adminUser('create', { email: 'ann@sfl.com', name: 'Ann', role: 'viewer', password: 'abcdefgh' });
  const b = await db.adminUser('create', { email: 'bob@sfl.com', name: 'Bob', role: 'editor', password: 'abcdefgh', tab_access: { shipping: 'view' } });
  const get = async (id) => (await db.getSettings()).profiles.find((p) => p.user_id === id);
  assert.equal((await get(a.userId)).tab_access, null); assert.equal((await get(b.userId)).tab_access.shipping, 'view'); assert.equal((await get(b.userId)).tab_access.planning, 'none');
  await db.adminUser('set-role', { userId: a.userId, tab_access: { planning: 'edit', uploads: 'view' } });
  assert.deepEqual(await get(a.userId).then((p) => accessSummary(p)), 'Planning: Edit · Uploads: View');
  await db.adminUser('setRole', { userId: a.userId, role: 'editor' });
  assert.equal((await get(a.userId)).tab_access.planning, 'edit', 'a role change does not wipe the groups');
  await db.adminUser('set-role', { userId: a.userId, can_build: true });
  assert.equal((await get(a.userId)).tab_access.uploads, 'view', 'can_build alone leaves tab_access alone');
  await db.adminUser('set-role', { userId: a.userId, tab_access: null });
  assert.equal((await get(a.userId)).tab_access, null, 'Same as role');
  await assert.rejects(db.adminUser('set-role', { userId: a.userId, tab_access: { nope: 'edit' } }), /Unknown group/);
  await assert.rejects(db.adminUser('set-role', { userId: a.userId, tab_access: { planning: 'owner' } }), /not a level/);
  await assert.rejects(db.adminUser('create', { email: 'c@sfl.com', role: 'editor', password: 'abcdefgh', tab_access: { shipping: 'x' } }), /not a level/);
  await assert.rejects(db.adminUser('set-role', { userId: a.userId }), /Choose a role/);
  await db.signOut(); await db.signIn('bob@sfl.com');
  await assert.rejects(db.adminUser('set-role', { userId: a.userId, tab_access: null }), /Only an admin/);
});

test('write guard over the demo store: a View-only person is refused at once; an Edit person and a person with no custom access are not', async () => {
  const raw = createDemoDb();
  await raw.signIn('boss@sfl');
  await raw.adminUser('create', { email: 'v@sfl.com', role: 'editor', password: 'abcdefgh', tab_access: { shipping: 'view', uploads: 'edit' } });
  await raw.adminUser('create', { email: 'plain@sfl.com', role: 'editor', password: 'abcdefgh' });
  const db = guardWrites(raw);
  assert.equal(db.mode, 'demo');
  await db.signIn('v@sfl.com');
  await assert.rejects(db.saveForecastCorrection('4900', { shipped: 1 }), /view-only access to Shipping/);
  await assert.rejects(db.saveShippedMap('sig', {}), /view-only access to Shipping/);
  assert.deepEqual(await db.saveReceipts([]), undefined, 'Uploads is Edit: allowed (shared function, any group)');
  assert.ok(Array.isArray(await db.listOrders()), 'reads pass');
  await db.signOut(); await db.signIn('plain@sfl.com');
  await db.saveReceipts([]);
  await db.saveShippedMap('sig', null).catch((e) => assert.doesNotMatch(e.message, /view-only/));   // whatever it does with these arguments, it is not refused for access
});
