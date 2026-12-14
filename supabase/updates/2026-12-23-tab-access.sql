-- ───────────── 2026-12-23: tab access (which GROUPS of tabs each user sees and may change) ─────────────
-- Per user an admin sets, for each of five groups, None (tabs hidden) · View (read only) · Edit (read & write):
--   planning (Today, Routine, Orders, Archived, and an SO's screens) · preproduction · uploads (Upload, Daily uploads) · fabric_store (Fabric received, Store stock)
--   · shipping (Shipments file, Forecast, Daily shipped). Settings is not a group: admins only. Admins always have everything.
--   profiles.tab_access = {"planning":"edit","shipping":"view"}; a missing group means none. NULL (everyone today) = no custom access: every group
--   follows the old role (profiles.read_only), so existing users are unchanged. Only an admin changes it (the admin-users function, or the SQL Editor).
--
-- WHAT THE DATABASE ENFORCES, honestly:
--   * WRITES (insert / update / delete) are enforced per table. Each table below belongs to one or more groups (tab_group_tables); a user with custom access may write
--     a table only if at least one of its groups is Edit (a table shared by two groups, such as styles, needs Edit in ANY of them). Tables not listed (buyers and the like)
--     need Edit in at least one group. This is done by can_write_table() inside the existing aa_read_only trigger, so a View / None user gets a clear error.
--   * READS are NOT enforced. Every signed-in user can still read every table (the screens share data: the Orders list, a style's fabric, the shipment plan feed
--     several tabs, and custom reports read across tabs). A hidden tab is hidden in the app only; someone who knows how to call the database directly could still read it.
--   * Nobody but an admin can change their own is_admin / read_only / tab_access (column grants, plus the profiles_guard trigger below as a second lock).
-- Safe to run twice.

alter table profiles add column if not exists tab_access jsonb;   -- set by the admin-users function only (not in grant update (name))

-- the fixed list of groups (the app has the same list in src/lib/tabGroups.js)
create or replace function tab_groups() returns text[] language sql immutable as $$
  select array['planning','preproduction','uploads','fabric_store','shipping']::text[];
$$;

-- valid shape: NULL, or an object whose keys are groups and whose values are 'none' | 'view' | 'edit'
create or replace function tab_access_ok(j jsonb) returns boolean language sql immutable as $$
  select j is null or (jsonb_typeof(j) = 'object' and not exists (
    select 1 from jsonb_each(j) e
    where not (e.key = any (tab_groups())) or jsonb_typeof(e.value) <> 'string' or (e.value #>> '{}') not in ('none', 'view', 'edit')));
$$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_tab_access_ok' and conrelid = 'public.profiles'::regclass) then
    alter table profiles add constraint profiles_tab_access_ok check (tab_access_ok(tab_access));
  end if;
end $$;

-- the caller's level in one group: 'none' | 'view' | 'edit' (admin: edit; no custom access: edit, or view for a read-only user; custom: the stored level, none when missing)
create or replace function group_level(grp text) returns text language sql stable security definer set search_path = public as $$
  select coalesce((select case
      when p.is_admin then 'edit'
      when p.tab_access is null then case when p.read_only then 'view' else 'edit' end
      else coalesce(nullif(p.tab_access ->> grp, ''), 'none')
    end from public.profiles p where p.user_id = auth.uid()), 'none');
$$;

-- which group(s) own each table (the tables a screen WRITES). More than one group = Edit in any of them lets the user write it.
create table if not exists tab_group_tables (
  table_name text primary key,
  groups     text[] not null check (cardinality(groups) > 0 and groups <@ tab_groups())
);
insert into tab_group_tables (table_name, groups) values
  ('sales_orders', '{planning}'), ('sap_lines', '{planning}'), ('pos', '{planning}'), ('po_items', '{planning}'), ('po_item_qty', '{planning}'),
  ('color_links', '{planning}'), ('flags', '{planning}'), ('line_edits', '{planning}'), ('sewing_notes', '{planning}'),
  ('sewing_line_notes', '{planning}'), ('removed_fabrics', '{planning}'), ('sap_consumption', '{planning}'),
  ('styles', '{planning,shipping}'), ('fabrics', '{planning,shipping}'),            -- the Shipments sheet types delivery dates and merchandiser on them
  ('style_aliases', '{planning,uploads}'), ('daily_progress', '{planning,uploads}'),   -- Production screen and Daily uploads
  ('fabric_receipts', '{uploads,fabric_store}'),
  ('preproduction', '{preproduction}'),
  ('store_stock', '{fabric_store}'),
  ('shipment_uploads', '{shipping}'), ('shipment_plan_lines', '{shipping}'), ('shipment_changes', '{shipping}'), ('shipment_line_notes', '{shipping}'),
  ('shipment_fabric_notes', '{shipping}'), ('shipped_uploads', '{shipping}'), ('shipped_qty', '{shipping}'), ('shipped_column_maps', '{shipping}'),
  ('shipped_style_aliases', '{shipping}'), ('forecast_corrections', '{shipping}'), ('forecast_columns', '{shipping}'), ('forecast_cells', '{shipping}')
on conflict (table_name) do update set groups = excluded.groups;
alter table tab_group_tables enable row level security;
drop policy if exists read_all on tab_group_tables;
create policy read_all on tab_group_tables for select to authenticated using (true);
revoke insert, update, delete on tab_group_tables from authenticated, anon;   -- read-only for the app; changed here in the SQL Editor only

-- May the caller write this table? Admin: yes. No custom access: as before (not read-only). Custom: Edit in at least one group that owns the table.
create or replace function can_write_table(tbl text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select case
      when p.is_admin then true
      when p.tab_access is null then not p.read_only
      else exists (select 1 from jsonb_each_text(p.tab_access) a
                   where a.value = 'edit'
                     and (not exists (select 1 from public.tab_group_tables m where m.table_name = tbl)
                          or a.key = any (select unnest(m.groups) from public.tab_group_tables m where m.table_name = tbl)))
    end from public.profiles p where p.user_id = auth.uid()), false);
$$;

-- can_write() (used by every insert / update rule) now also says yes to a user with Edit in some group. The per-table decision is made by the trigger below.
create or replace function can_write() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_admin
                       or (p.tab_access is null and not p.read_only)
                       or (p.tab_access is not null and exists (select 1 from jsonb_each_text(p.tab_access) a where a.value = 'edit'))
                   from public.profiles p where p.user_id = auth.uid()), false);
$$;

-- The save refusal: gives a clear message. Direct database work with no signed-in user (SQL Editor, the admin-users function) is never blocked.
create or replace function enforce_can_write() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.can_write_table(tg_table_name) then
    if exists (select 1 from public.profiles where user_id = auth.uid() and not is_admin and tab_access is not null) then
      raise exception 'View-only access to this section: ask an admin to give you Edit access.' using errcode = '42501';
    end if;
    raise exception 'Read-only access: ask an admin to give you read/write access.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

-- make sure every table with a write rule has the trigger (new tables from later updates add their own; this just repairs gaps)
do $$
declare t text;
begin
  for t in select distinct tablename from pg_policies where schemaname = 'public' and policyname = 'write_all' loop
    execute format('drop trigger if exists aa_read_only on public.%I', t);
    execute format('create trigger aa_read_only before insert or update or delete on public.%I for each row execute function public.enforce_can_write()', t);
  end loop;
end $$;

-- Second lock: a signed-in non-admin cannot change is_admin / read_only / tab_access of any profile (the column grants already stop it; this also holds if a grant is ever widened).
-- The SQL Editor and the admin-users function (no app user) are not affected.
create or replace function profiles_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and current_setting('role', true) = 'authenticated' and not public.is_admin()
     and (new.is_admin is distinct from old.is_admin or new.read_only is distinct from old.read_only or new.tab_access is distinct from old.tab_access) then
    raise exception 'Only an admin can change access rights.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists aa_profiles_guard on profiles;
create trigger aa_profiles_guard before update on profiles for each row execute function profiles_guard();
