import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roleOf, flagsOf, canWrite, checkPassword, checkNewUser, suggestPassword } from '../src/lib/userRoles.js';
import { createDemoDb } from '../src/browser/dbDemo.js';

test('role ↔ profile flags', () => {
  assert.equal(roleOf({ is_admin: true, read_only: true }), 'admin', 'an admin is never held back');
  assert.equal(roleOf({ is_admin: false, read_only: true }), 'viewer'); assert.equal(roleOf({}), 'editor');
  assert.deepEqual(flagsOf('viewer'), { is_admin: false, read_only: true }); assert.deepEqual(flagsOf('admin'), { is_admin: true, read_only: false });
  assert.ok(canWrite({ read_only: false }) && canWrite({ is_admin: true, read_only: true }) && !canWrite({ read_only: true }) && !canWrite(null));
});
test('password and new user checks', () => {
  assert.match(checkPassword('short'), /at least 8/); assert.match(checkPassword(' abcdefgh'), /space/); assert.equal(checkPassword('abcdefgh'), '');
  assert.match(checkNewUser({ email: 'nope', password: 'abcdefgh', role: 'editor' }), /valid email/);
  assert.match(checkNewUser({ email: 'a@b.co', password: 'abcdefgh', role: 'boss' }), /role/);
  assert.equal(checkNewUser({ email: 'a@b.co', password: 'abcdefgh', role: 'viewer' }), '');
  assert.ok(checkPassword(suggestPassword()) === '' && suggestPassword().length === 10);
});
test('demo store: only an admin manages users; add, set role, set password, remove; no self-demotion', async () => {
  const db = createDemoDb();
  await db.signIn('boss@sfl');
  const added = await db.adminUser('create', { email: 'Ann@sfl.com', name: 'Ann', role: 'viewer', password: 'abcdefgh' });
  let { profiles } = await db.getSettings();
  const ann = profiles.find((p) => p.user_id === added.userId);
  assert.deepEqual([ann.name, ann.read_only, ann.is_admin, ann.password], ['Ann', true, false, undefined], 'password is never listed');
  await assert.rejects(db.adminUser('create', { email: 'ann@sfl.com', role: 'editor', password: 'abcdefgh' }), /already exists/);
  await db.adminUser('setRole', { userId: ann.user_id, role: 'admin' });
  assert.equal((await db.getSettings()).profiles.find((p) => p.user_id === ann.user_id).is_admin, true);
  const me = profiles.find((p) => p.name === 'boss@sfl');
  await assert.rejects(db.adminUser('setRole', { userId: me.user_id, role: 'viewer' }), /own admin/);
  await assert.rejects(db.adminUser('remove', { userId: me.user_id }), /yourself/);
  await assert.rejects(db.adminUser('setPassword', { userId: ann.user_id, password: 'x' }), /at least 8/);
  await db.adminUser('setPassword', { userId: ann.user_id, password: 'newpass99' });
  await db.adminUser('remove', { userId: ann.user_id });
  assert.equal((await db.getSettings()).profiles.some((p) => p.user_id === ann.user_id), false);
  await db.adminUser('create', { email: 'bob@sfl.com', role: 'editor', password: 'abcdefgh' });
  await db.signOut(); await db.signIn('bob@sfl.com');
  await assert.rejects(db.adminUser('create', { email: 'x@y.co', role: 'editor', password: 'abcdefgh' }), /Only an admin/);
});
