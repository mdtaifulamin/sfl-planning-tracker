import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createDemoDb } from '../src/browser/dbDemo.js';

// dbSupabase.js needs window.supabase, so compare its method names from the source.
test('Supabase store offers exactly the demo store functions', () => {
  const src = fs.readFileSync(new URL('../src/browser/dbSupabase.js', import.meta.url), 'utf8');
  const supa = [...src.matchAll(/^\s{4}async (\w+)\(/gm)].map((m) => m[1]).sort();
  const demo = Object.entries(createDemoDb()).filter(([, v]) => typeof v === 'function').map(([k]) => k).sort();
  assert.deepEqual(supa, demo);
});

// tab access (supabase/updates/2026-12-23-tab-access.sql): both stores take tab_access through adminUser, and every guarded write function exists in both
test('tab access: both stores and the admin-users function handle tab_access; the write guard list names real functions in both stores', async () => {
  const supa = fs.readFileSync(new URL('../src/browser/dbSupabase.js', import.meta.url), 'utf8');
  const fn = fs.readFileSync(new URL('../supabase/functions/admin-users/index.ts', import.meta.url), 'utf8');
  assert.match(supa, /tab_access/); assert.match(fn, /b\.tab_access/); assert.match(fn, /action === 'create'[\s\S]*cleanAccess\(b\.tab_access\)/);
  const { WRITE_GROUPS } = await import('../src/lib/tabGroups.js');
  const supaNames = new Set([...supa.matchAll(/^\s{4}async (\w+)\(/gm)].map((m) => m[1]));
  for (const name of Object.keys(WRITE_GROUPS)) assert.ok(supaNames.has(name), `${name} is not in dbSupabase.js`);
  const demo = createDemoDb(); await demo.signIn('boss@sfl');
  const u = await demo.adminUser('create', { email: 'p@sfl.com', role: 'viewer', password: 'abcdefgh', tab_access: { shipping: 'edit' } });
  assert.equal((await demo.getSettings()).profiles.find((p) => p.user_id === u.userId).tab_access.shipping, 'edit');
});
