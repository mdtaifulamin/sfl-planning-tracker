-- Store stock: the latest "Finished Fabrics Running Stock" file from the store, Hugo Boss rows only (owner, 8 Dec 2026). Each upload
-- replaces the rows; remark = a Remarks value a planner picked by hand (null = the app's suggestion), carried to the next day's rows by the
-- app. Safe to run twice. Everyone signed in can read; planners with write access change it (can_write + aa_read_only).
create table if not exists store_stock (
  id           bigserial primary key,
  report_date  date,
  file_name    text,
  row_no       integer not null,
  material     text not null,
  description  text,
  so_no        text,
  so_item      text,
  batch        text,
  unit         text,
  qty          numeric not null,
  style        text,
  remark       text,
  updated_by   uuid default auth.uid(),
  uploaded_at  timestamptz not null default now()
);

alter table store_stock enable row level security;
drop policy if exists read_all on store_stock;
drop policy if exists write_all on store_stock;
drop policy if exists update_all on store_stock;
drop policy if exists delete_all on store_stock;
create policy read_all on store_stock for select to authenticated using (true);
create policy write_all on store_stock for insert to authenticated with check (public.can_write());
create policy update_all on store_stock for update to authenticated using (true) with check (public.can_write());
create policy delete_all on store_stock for delete to authenticated using (true);
drop trigger if exists aa_read_only on store_stock;
create trigger aa_read_only before insert or update or delete on store_stock for each row execute function public.enforce_can_write();
