-- Update for databases created before Phase 3 (run once in Supabase → SQL Editor → Run).
-- Safe to run again. New installs get the same thing from schema.sql.

-- 1. The admin can mark an SO "ready to archive" by hand.
alter table sales_orders add column if not exists ready_manual boolean not null default false;

create or replace function guard_ready_manual() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.ready_manual is distinct from old.ready_manual and not is_admin() then
    raise exception 'Only an admin can mark an order ready to archive' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_ready_manual on sales_orders;
create trigger guard_ready_manual before update on sales_orders for each row execute function guard_ready_manual();

-- 2. Log of archived SOs (a few bytes each). Everyone can read it; only an admin can write it.
create table if not exists archive_log (
  id          uuid primary key default gen_random_uuid(),
  so_no       text not null,
  buyer       text,
  styles      text,
  total_qty   numeric,
  file_name   text,
  archived_by uuid default auth.uid(),
  archived_at timestamptz not null default now(),
  restored_at timestamptz
);
alter table archive_log enable row level security;
drop policy if exists read_all on archive_log;
drop policy if exists insert_admin on archive_log;
drop policy if exists update_admin on archive_log;
create policy read_all on archive_log for select to authenticated using (true);
create policy insert_admin on archive_log for insert to authenticated with check (is_admin());
create policy update_admin on archive_log for update to authenticated using (is_admin()) with check (is_admin());

-- 3. Orders list: new columns go at the END of the view (last PDF ship date, POs without a PDF, manual ready flag).
create or replace view order_summary with (security_invoker = true) as
select so.id, so.so_no, so.status, b.name as buyer,
       (select string_agg(s.sap_name, ', ' order by s.sap_name) from styles s where s.so_id = so.id) as styles,
       -- PDF first: PO quantities from saved PO PDFs, SAP quantities only for POs without a PDF
       (select coalesce(sum(q.qty), 0) from po_item_qty q join po_items i on i.id = q.po_item_id join pos p on p.id = i.po_id
          join styles s on s.id = p.style_id where s.so_id = so.id)
       + (select coalesce(sum(l.qty), 0) from sap_lines l join styles s on s.id = l.style_id where s.so_id = so.id
          and not exists (select 1 from pos p join po_items i on i.po_id = p.id where p.po_no = l.po_no)) as total_qty,
       (select min(i.ihod) from po_items i join pos p on p.id = i.po_id join styles s on s.id = p.style_id where s.so_id = so.id) as nearest_ihod,
       (select count(*) from flags f where f.so_id = so.id and not f.checked) as open_flags,
       -- latest PO-PDF ship date, ignoring cancelled items (all quantities 0)
       (select max(i.ihod) from po_items i join pos p on p.id = i.po_id join styles s on s.id = p.style_id
          where s.so_id = so.id and exists (select 1 from po_item_qty q where q.po_item_id = i.id and q.qty > 0)) as last_ihod,
       -- SAP PO numbers of this SO that have no saved PO PDF yet
       (select count(distinct l.po_no) from sap_lines l join styles s on s.id = l.style_id where s.so_id = so.id
          and not exists (select 1 from pos p join po_items i on i.po_id = p.id where p.po_no = l.po_no))::int as pos_without_pdf,
       so.ready_manual
from sales_orders so left join buyers b on b.id = so.buyer_id;
grant select on order_summary to authenticated;

-- 4. Database size for the meter in Settings.
create or replace function database_size() returns bigint language sql security definer set search_path = public as $$
  select pg_database_size(current_database())
$$;
grant execute on function database_size() to authenticated;
