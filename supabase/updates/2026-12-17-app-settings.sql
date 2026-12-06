-- Shared app settings (one value for everyone), for now: the day a shipment week opens on (Shipments file + Today).
-- key 'ship_week_start' → value 0 = Sunday … 6 = Saturday; no row = Monday. Everyone can read; only an admin can change. Safe to run twice.
create table if not exists app_settings (
  key        text primary key,
  value      jsonb not null,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

alter table app_settings enable row level security;
drop policy if exists read_all on app_settings;
drop policy if exists write_admin on app_settings;
drop policy if exists update_admin on app_settings;
drop policy if exists delete_admin on app_settings;
create policy read_all on app_settings for select to authenticated using (true);
create policy write_admin on app_settings for insert to authenticated with check (is_admin());
create policy update_admin on app_settings for update to authenticated using (is_admin()) with check (is_admin());
create policy delete_admin on app_settings for delete to authenticated using (is_admin());
alter table app_settings drop constraint if exists ship_week_start_ok;
alter table app_settings add constraint ship_week_start_ok check (key <> 'ship_week_start' or (jsonb_typeof(value) = 'number' and (value)::int between 0 and 6));
