// admin-users — lets an admin add users, set roles, set passwords and remove users from the Planning Tracker (Settings → Users).
// Runs on Supabase (Edge Function) with the service key, which never reaches the browser. Every call first checks that the caller is signed in AND is an admin.
// Body: { action: 'create' (optional tab_access) | 'setRole' (or 'set-role': role and/or can_build = "Can build reports" and/or tab_access) | 'setPassword' | 'remove', ... }
// tab_access = which groups of tabs the person sees and may change, e.g. {"planning":"edit","shipping":"view"} (a missing group = none); null = same as the role.
// Needs supabase/updates/2026-12-23-tab-access.sql. The group list and levels are the same as src/lib/tabGroups.js and the database's tab_groups().  Deploy: see docs/setup.md ("Adding users from the app").
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const MIN_PASSWORD = 8;
const flagsOf = (role: string) => ({ is_admin: role === 'admin', read_only: role === 'viewer' });
const ROLES = ['admin', 'editor', 'viewer'];
const GROUP_KEYS = ['planning', 'preproduction', 'uploads', 'fabric_store', 'shipping'];   // same as src/lib/tabGroups.js
const LEVELS = ['none', 'view', 'edit'];
/** null / undefined → { value: null } (same as role); an object of known groups and levels → all five groups filled (missing = none); else an error in plain words */
const cleanAccess = (v: unknown): { value?: Record<string, string> | null; error?: string } => {
  if (v === null || v === undefined) return { value: null };
  if (typeof v !== 'object' || Array.isArray(v)) return { error: 'Access must be a list of groups with None, View or Edit.' };
  const o = v as Record<string, unknown>;
  for (const [k, lvl] of Object.entries(o)) {
    if (!GROUP_KEYS.includes(k)) return { error: `Unknown group "${k}". The groups are: ${GROUP_KEYS.join(', ')}.` };
    if (typeof lvl !== 'string' || !LEVELS.includes(lvl)) return { error: `"${String(lvl)}" is not a level for ${k}: choose none, view or edit.` };
  }
  return { value: Object.fromEntries(GROUP_KEYS.map((k) => [k, (o[k] as string) ?? 'none'])) };
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
    const { data: who } = await caller.auth.getUser();
    if (!who?.user) return reply(401, { error: 'Please sign in again.' });
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const { data: me } = await admin.from('profiles').select('is_admin').eq('user_id', who.user.id).maybeSingle();
    if (!me?.is_admin) return reply(403, { error: 'Only an admin can manage users.' });

    const b = await req.json();
    const checkPw = (pw: unknown) => (typeof pw !== 'string' || pw.length < MIN_PASSWORD ? `The password needs at least ${MIN_PASSWORD} characters.` : '');

    if (b.action === 'create') {
      const email = String(b.email ?? '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400, { error: 'Type a valid email address.' });
      if (!ROLES.includes(b.role)) return reply(400, { error: 'Choose a role.' });
      const bad = checkPw(b.password); if (bad) return reply(400, { error: bad });
      const access = cleanAccess(b.tab_access); if (access.error) return reply(400, { error: access.error });
      const { data, error } = await admin.auth.admin.createUser({ email, password: b.password, email_confirm: true });
      if (error) return reply(400, { error: error.message });
      const row: Record<string, unknown> = { name: String(b.name ?? '').trim() || email, ...flagsOf(b.role) };
      if (access.value !== null) row.tab_access = access.value;   // null = same as the role: leave the column alone (also works before the SQL update)
      const { error: e2 } = await admin.from('profiles').update(row).eq('user_id', data.user.id);
      if (e2) {
        await admin.auth.admin.deleteUser(data.user.id);   // do not leave a half-made user behind
        return reply(/tab_access/.test(e2.message) ? 400 : 500, { error: /tab_access/.test(e2.message) ? 'Run supabase/updates/2026-12-23-tab-access.sql first (docs/setup.md, "Tab access").' : e2.message });
      }
      return reply(200, { ok: true, userId: data.user.id });
    }
    if (!b.userId) return reply(400, { error: 'Which user?' });

    if (b.action === 'setPassword') {
      const bad = checkPw(b.password); if (bad) return reply(400, { error: bad });
      const { error } = await admin.auth.admin.updateUserById(b.userId, { password: b.password });
      return error ? reply(400, { error: error.message }) : reply(200, { ok: true });
    }
    if (b.action === 'setRole' || b.action === 'set-role') {
      // role (admin / editor / viewer) and/or can_build (the "Can build reports" tick, supabase/updates/2026-12-22-custom-reports.sql)
      // and/or tab_access (groups of tabs, supabase/updates/2026-12-23-tab-access.sql; null = same as the role)
      const hasRole = b.role !== undefined && b.role !== null;
      const hasAccess = b.tab_access !== undefined;
      if (hasRole && !ROLES.includes(b.role)) return reply(400, { error: 'Choose a role.' });
      if (!hasRole && !hasAccess && typeof b.can_build !== 'boolean') return reply(400, { error: 'Choose a role.' });
      const access = hasAccess ? cleanAccess(b.tab_access) : { value: undefined };
      if (access.error) return reply(400, { error: access.error });
      if (hasRole && b.userId === who.user.id && b.role !== 'admin') return reply(400, { error: 'You cannot take your own admin rights away. Ask another admin.' });
      const patch: Record<string, unknown> = hasRole ? flagsOf(b.role) : {};
      if (typeof b.can_build === 'boolean') patch.can_build_reports = b.can_build;
      if (hasAccess) patch.tab_access = access.value;
      const { error } = await admin.from('profiles').update(patch).eq('user_id', b.userId);
      if (error && /tab_access/.test(error.message)) return reply(400, { error: 'Run supabase/updates/2026-12-23-tab-access.sql first (docs/setup.md, "Tab access").' });
      if (error && /can_build_reports/.test(error.message)) return reply(400, { error: 'Run supabase/updates/2026-12-22-custom-reports.sql first (docs/setup.md, "Custom reports").' });
      return error ? reply(400, { error: error.message }) : reply(200, { ok: true });
    }
    if (b.action === 'remove') {
      if (b.userId === who.user.id) return reply(400, { error: 'You cannot remove yourself.' });
      const { error } = await admin.auth.admin.deleteUser(b.userId);
      return error ? reply(400, { error: error.message }) : reply(200, { ok: true });
    }
    return reply(400, { error: 'Unknown action.' });
  } catch (e) {
    return reply(500, { error: String((e as Error).message ?? e) });
  }
});
