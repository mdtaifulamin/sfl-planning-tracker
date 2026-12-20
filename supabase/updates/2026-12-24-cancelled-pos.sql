-- Cancelled POs (owner, 20 Dec 2026): a PO the buyer cancelled is taken off its sales order and remembered here, so that importing the SAP
-- files again (which may still list it) does not bring it back. "Restore" in the app removes the row. Safe to run twice.
create table if not exists cancelled_pos (
  id           uuid primary key default gen_random_uuid(),
  so_id        uuid not null references sales_orders(id) on delete cascade,
  po_no        text not null,
  reason       text,
  updated_by   uuid default auth.uid(),
  updated_at   timestamptz not null default now(),
  unique (so_id, po_no)
);

alter table cancelled_pos enable row level security;
drop policy if exists read_all on cancelled_pos;
drop policy if exists write_all on cancelled_pos;
drop policy if exists update_all on cancelled_pos;
drop policy if exists delete_all on cancelled_pos;
create policy read_all on cancelled_pos for select to authenticated using (true);
create policy write_all on cancelled_pos for insert to authenticated with check (public.can_write());
create policy update_all on cancelled_pos for update to authenticated using (true) with check (public.can_write());
create policy delete_all on cancelled_pos for delete to authenticated using (true);
drop trigger if exists touch on cancelled_pos;
create trigger touch before insert or update on cancelled_pos for each row execute function touch_row();
drop trigger if exists log on cancelled_pos;
create trigger log after insert or update or delete on cancelled_pos for each row execute function log_change();
drop trigger if exists aa_read_only on cancelled_pos;
create trigger aa_read_only before insert or update or delete on cancelled_pos for each row execute function public.enforce_can_write();

-- who may write it: the Planning tabs
insert into tab_group_tables (table_name, groups) values ('cancelled_pos', '{planning}')
on conflict (table_name) do update set groups = excluded.groups;
