// Custom reports storage: the demo store follows the same rules as supabase/updates/2026-12-22-custom-reports.sql
// (who builds, who sees, who changes, version check), and the shared save rules in src/lib/customReports/storeRules.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDb } from '../src/browser/dbDemo.js';
import { cleanReport, canBuild, changedError, rowToReport, REPORT_TABS } from '../src/lib/customReports/storeRules.js';

const recipe = (n = 0) => ({ v: 1, blocks: [{ id: 'b1', kind: 'table', dataset: 'orderLines', columns: [{ key: 'qty' }], n }] });

/** admin "boss" plus planners ann (ticked), bob (not ticked), vic (read only, ticked) */
async function setup() {
  const db = createDemoDb();
  await db.signIn('boss@sfl.com');
  const add = async (email, role) => (await db.adminUser('create', { email, name: email.split('@')[0], role, password: 'abcdefgh' })).userId;
  const ids = { ann: await add('ann@sfl.com', 'editor'), bob: await add('bob@sfl.com', 'editor'), vic: await add('vic@sfl.com', 'viewer') };
  ids.boss = (await db.currentProfile()).user_id;
  await db.adminUser('set-role', { userId: ids.ann, can_build: true });
  await db.adminUser('setRole', { userId: ids.vic, role: 'viewer', can_build: true });
  const as = async (who) => { await db.signOut(); await db.signIn(`${who}@sfl.com`); };
  return { db, ids, as };
}

test('save rules: tabs, title, sharing limit, recipe version, can build', () => {
  assert.ok(REPORT_TABS.includes('shipments') && REPORT_TABS.includes('daily') && REPORT_TABS.length === 9);
  assert.deepEqual(cleanReport({ tab: 'orders', title: '  Open   qty ', sharedWith: ['a', 'a', 'b'], recipe: recipe(), sort: 2.7 }),
    { tab: 'orders', title: 'Open qty', shared_with: ['a', 'b'], recipe: recipe(), sort: 2 });
  assert.throws(() => cleanReport({ tab: 'nowhere', title: 'x', recipe: recipe() }), /cannot be added/);
  assert.throws(() => cleanReport({ tab: 'orders', title: '   ', recipe: recipe() }), /name/);
  assert.throws(() => cleanReport({ tab: 'orders', title: 'x'.repeat(41), recipe: recipe() }), /40 letters/);
  assert.equal(cleanReport({ tab: 'orders', title: 'x'.repeat(40), recipe: recipe() }).title.length, 40);
  const many = Array.from({ length: 51 }, (_, i) => `u${i}`);
  assert.throws(() => cleanReport({ tab: 'orders', title: 'x', sharedWith: many, recipe: recipe() }), /at most 50/);
  assert.equal(cleanReport({ tab: 'orders', title: 'x', sharedWith: many.slice(1), recipe: recipe() }).shared_with.length, 50);
  assert.throws(() => cleanReport({ tab: 'orders', title: 'x', recipe: { blocks: [] } }), /version/);
  assert.throws(() => cleanReport({ tab: 'orders', title: 'x', recipe: [1] }), /version/);
  assert.throws(() => cleanReport({ tab: 'orders', title: 'x', recipe: { v: 1, text: 'é'.repeat(40000) } }), /too big/);
  assert.ok(canBuild({ is_admin: true, read_only: true }) && canBuild({ can_build_reports: true }));
  assert.ok(!canBuild({ can_build_reports: true, read_only: true }) && !canBuild({}) && !canBuild(null));
  const e = changedError('Ann');
  assert.equal(e.code, 'CHANGED'); assert.equal(e.by, 'Ann'); assert.match(e.message, /changed by Ann/);
  assert.equal(rowToReport({ id: 1, owner: 'u', tab: 'orders', title: 't', recipe: {}, updated_by: 'u' }, new Map([['u', 'Ann']])).ownerName, 'Ann');
});

test('demo store: who builds — admin and ticked planners; not unticked or read-only users', async () => {
  const { db, as } = await setup();
  assert.equal(await db.canBuildReports(), true, 'admin');
  assert.ok((await db.saveReport({ tab: 'orders', title: 'Admin report', sharedWith: [], recipe: recipe() })).id);
  await as('ann'); assert.equal(await db.canBuildReports(), true);
  await as('bob'); assert.equal(await db.canBuildReports(), false);
  await assert.rejects(db.saveReport({ tab: 'orders', title: 'Nope', sharedWith: [], recipe: recipe() }), /Can build reports/);
  await as('vic'); assert.equal(await db.canBuildReports(), false, 'read-only beats the tick');
  await assert.rejects(db.saveReport({ tab: 'orders', title: 'Nope', sharedWith: [], recipe: recipe() }), /Can build reports/);
  assert.equal((await db.getSettings()).profiles.find((p) => p.name === 'vic').can_build_reports, true, 'profiles carry the tick');
});

test('demo store: saved report, sharing, visibility, version conflict, delete, owner change', async () => {
  const { db, ids, as } = await setup();
  assert.deepEqual(await db.listReports(), { reports: [] });
  await as('ann');
  const r = await db.saveReport({ tab: 'shipments', title: 'Open qty by week', sharedWith: [], recipe: recipe() });
  assert.deepEqual([r.owner, r.ownerName, r.tab, r.title, r.version, r.updatedByName, r.sort], [ids.ann, 'ann', 'shipments', 'Open qty by week', 1, 'ann', 0]);
  await assert.rejects(db.saveReport({ tab: 'shipments', title: 'Open qty by week', sharedWith: [], recipe: recipe() }), /already a report/);
  assert.ok((await db.saveReport({ tab: 'orders', title: 'Open qty by week', sharedWith: [], recipe: recipe() })).id, 'same name on another tab is fine');

  await as('bob');
  assert.equal((await db.listReports()).reports.length, 0, 'not shared: sees nothing');
  await assert.rejects(db.saveReport({ id: r.id, tab: 'shipments', title: 'Hijack', sharedWith: [], recipe: recipe() }), /no longer exists/);
  await assert.rejects(db.deleteReport(r.id), /owner or an admin/);

  await as('ann');
  const shared = await db.saveReport({ ...r, sharedWith: [ids.bob, ids.vic], version: r.version });
  assert.equal(shared.version, 2, 'version bumps on every save');
  assert.deepEqual(shared.sharedWith, [ids.bob, ids.vic]);

  await as('bob');
  const seen = (await db.listReports()).reports;
  assert.deepEqual(seen.map((x) => x.title), ['Open qty by week']);
  assert.deepEqual(seen[0].recipe, recipe(), 'recipe comes back whole');
  await assert.rejects(db.saveReport({ ...seen[0], title: 'Mine now' }), /only its owner/);
  await assert.rejects(db.deleteReport(r.id), /owner or an admin/);
  await as('vic');
  assert.equal((await db.listReports()).reports.length, 1, 'a read-only user sees what is shared');

  // two editors: the admin saves in between, Ann's save from version 2 is refused with the admin's name
  await as('boss');
  const all = (await db.listReports()).reports;
  assert.equal(all.length, 2, 'admin sees every report');
  const byAdmin = await db.saveReport({ ...all.find((x) => x.id === r.id), title: 'Open qty (checked)', version: 2 });
  assert.equal(byAdmin.version, 3);
  await as('ann');
  await assert.rejects(db.saveReport({ ...shared, title: 'Ann edit', version: 2 }), (e) => e.code === 'CHANGED' && e.by === 'boss@sfl.com' && /changed by boss@sfl\.com/.test(e.message));
  const fresh = (await db.listReports()).reports.find((x) => x.id === r.id);
  assert.equal((await db.saveReport({ ...fresh, title: 'Ann edit', version: fresh.version })).version, 4);

  // owner change: admin only
  await assert.rejects(db.saveReport({ ...fresh, owner: ids.bob, version: 4 }), /Only an admin/);
  await as('boss');
  const moved = await db.saveReport({ ...fresh, title: 'Ann edit', owner: ids.bob, version: 4 });
  assert.deepEqual([moved.owner, moved.ownerName, moved.version], [ids.bob, 'bob', 5]);

  // the tick taken away: Ann can no longer build or change her own reports, but can still delete them
  await db.adminUser('set-role', { userId: ids.ann, can_build: false });
  await as('ann');
  const other = (await db.listReports()).reports.find((x) => x.tab === 'orders');
  await assert.rejects(db.saveReport({ ...other, title: 'x' }), /only its owner/);
  await db.deleteReport(other.id);
  assert.equal((await db.listReports()).reports.some((x) => x.id === other.id), false);
  await db.deleteReport(other.id);   // already gone: nothing happens
});

test('demo store: sharing list, strip order, reports persist like other demo data', async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  try {
    const db = createDemoDb({ persist: true });
    await db.signIn('boss@sfl');
    await db.adminUser('create', { email: 'ann@sfl.com', name: 'Ann', role: 'editor', password: 'abcdefgh' });
    assert.deepEqual((await db.listUsersForSharing()).map((u) => u.name), ['Ann', 'boss@sfl']);
    await db.saveReport({ tab: 'orders', title: 'B', sort: 2, sharedWith: [], recipe: recipe() });
    await db.saveReport({ tab: 'orders', title: 'A', sort: 1, sharedWith: [], recipe: recipe() });
    await db.saveReport({ tab: 'daily', title: 'C', sharedWith: [], recipe: recipe(7) });
    const again = createDemoDb({ persist: true });
    await again.signIn('boss@sfl');
    const list = (await again.listReports()).reports;
    assert.deepEqual(list.map((x) => `${x.tab}/${x.title}`), ['daily/C', 'orders/A', 'orders/B']);
    assert.equal(list[0].recipe.blocks[0].n, 7);
  } finally { delete globalThis.localStorage; delete globalThis.sessionStorage; }
});
