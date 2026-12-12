// admin-users — lets an admin add users, set roles, set passwords and remove users from the Planning Tracker (Settings → Users).
// Runs on Supabase (Edge Function) with the service key, which never reaches the browser. Every call first checks that the caller is signed in AND is an admin.
// Body: { action: 'create' | 'setRole' (or 'set-role': role and/or can_build = "Can build reports") | 'setPassword' | 'remove', ... }  Deploy: see docs/setup.md ("Adding users from the app").
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const MIN_PASSWORD = 8;
const flagsOf = (role: string) => ({ is_admin: role === 'admin', read_only: role === 'viewer' });
const ROLES = ['admin', 'editor', 'viewer'];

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
      const { data, error } = await admin.auth.admin.createUser({ email, password: b.password, email_confirm: true });
      if (error) return reply(400, { error: error.message });
      const { error: e2 } = await admin.from('profiles').update({ name: String(b.name ?? '').trim() || email, ...flagsOf(b.role) }).eq('user_id', data.user.id);
      if (e2) return reply(500, { error: e2.message });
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
      const hasRole = b.role !== undefined && b.role !== null;
      if (hasRole && !ROLES.includes(b.role)) return reply(400, { error: 'Choose a role.' });
      if (!hasRole && typeof b.can_build !== 'boolean') return reply(400, { error: 'Choose a role.' });
      if (hasRole && b.userId === who.user.id && b.role !== 'admin') return reply(400, { error: 'You cannot take your own admin rights away. Ask another admin.' });
      const patch: Record<string, boolean> = hasRole ? flagsOf(b.role) : {};
      if (typeof b.can_build === 'boolean') patch.can_build_reports = b.can_build;
      const { error } = await admin.from('profiles').update(patch).eq('user_id', b.userId);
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
