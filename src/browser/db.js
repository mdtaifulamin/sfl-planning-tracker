// db.js — the one data door every page uses. Picks the real Supabase store when src/config.js
// has a URL, otherwise (or when the address has ?demo=1) demo mode: dbDemo.js, data kept in this browser only.
// Pages import { db } from here and call e.g. db.getOrder(soNo); they never talk to Supabase directly.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';
import { createDemoDb } from './dbDemo.js';

const forceDemo = new URLSearchParams(globalThis.location?.search ?? '').has('demo');

export const db = SUPABASE_URL && !forceDemo
  ? (await import('./dbSupabase.js')).createSupabaseDb(SUPABASE_URL, SUPABASE_ANON_KEY)
  : createDemoDb({ persist: true });
