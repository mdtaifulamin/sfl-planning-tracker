-- ───────────── 2026-12-22: custom reports (report sub-tabs) ─────────────
-- Custom reports: a planner's own report "recipe" (columns, filters, groups, charts; never the figures) shown as a sub-tab under a screen.
-- Who may build: an admin, or a user an admin ticked "Can build reports" in Settings › Users (and not read-only); can_build() says so.
-- Who sees a report: its owner, the people in shared_with (at most 50) and admins. Only the owner (while allowed to build) or an admin changes it;
-- only an admin moves a report to another owner. Every save bumps version (two editors: the app compares it). Safe to run twice.
alter table profiles add column if not exists can_build_reports boolean not null default false;   -- set by the admin-users function only (not in grant update (name))

create or replace function can_build() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin or (can_build_reports and not read_only) from public.profiles where user_id = auth.uid()), false);
$$;

create table if not exists custom_reports (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid default auth.uid() references auth.users(id) on delete set null,
  tab         text not null check (tab in ('today','orders','preproduction','received','store','shipments','forecast','shipped','daily')),
  title       text not null check (char_length(btrim(title)) between 1 and 40),
  sort        integer not null default 0,
  shared_with uuid[] not null default '{}' check (cardinality(shared_with) <= 50),
  recipe      jsonb not null check (jsonb_typeof(recipe) = 'object' and coalesce((recipe->>'v')::int, 0) >= 1 and pg_column_size(recipe) < 65536),
  version     integer not null default 1,
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  unique (tab, owner, title)
);
create index if not exists custom_reports_owner on custom_reports (owner);

alter table custom_reports enable row level security;
drop policy if exists cr_select on custom_reports;
drop policy if exists cr_insert on custom_reports;
drop policy if exists cr_update on custom_reports;
drop policy if exists cr_delete on custom_reports;
create policy cr_select on custom_reports for select to authenticated using (owner = auth.uid() or auth.uid() = any(shared_with) or is_admin());
create policy cr_insert on custom_reports for insert to authenticated with check (owner = auth.uid() and can_build());
create policy cr_update on custom_reports for update to authenticated using ((owner = auth.uid() and can_build()) or is_admin()) with check ((owner = auth.uid() and can_build()) or is_admin());
create policy cr_delete on custom_reports for delete to authenticated using (owner = auth.uid() or is_admin());

-- Stamps who / when and the version on every save; an owner change is refused unless an admin makes it.
-- A new report always starts at version 1. Direct database work with no signed-in user (SQL Editor) may move owners.
create or replace function cr_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.version := 1;
  else
    if new.owner is distinct from old.owner and auth.uid() is not null and not is_admin() then
      raise exception 'Only an admin can give a report to another owner.' using errcode = '42501';
    end if;
    new.version := old.version + 1;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists cr_guard on custom_reports;
create trigger cr_guard before insert or update on custom_reports for each row execute function cr_guard();
