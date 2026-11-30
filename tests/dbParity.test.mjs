import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createDemoDb } from '../src/browser/dbDemo.js';

// dbSupabase.js imports from a CDN, so Node cannot load it; compare its method names from the source.
test('Supabase store offers exactly the demo store functions', () => {
  const src = fs.readFileSync(new URL('../src/browser/dbSupabase.js', import.meta.url), 'utf8');
  const supa = [...src.matchAll(/^\s{4}async (\w+)\(/gm)].map((m) => m[1]).sort();
  const demo = Object.entries(createDemoDb()).filter(([, v]) => typeof v === 'function').map(([k]) => k).sort();
  assert.deepEqual(supa, demo);
});
