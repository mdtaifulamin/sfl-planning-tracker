-- Update for databases created before Phase 2 (run once in Supabase → SQL Editor → Run).
-- Safe to run again. New installs get the same thing from schema.sql.

alter table daily_progress add column if not exists sew_input_report numeric;

-- Orders list in one cheap query (respects the caller's permissions).
create or replace view order_summary with (security_invoker = true) as
select so.id, so.so_no, so.status, b.name as buyer,
       (select string_agg(s.sap_name, ', ' order by s.sap_name) from styles s where s.so_id = so.id) as styles,
       -- PDF first: PO quantities from saved PO PDFs, SAP quantities only for POs without a PDF
       (select coalesce(sum(q.qty), 0) from po_item_qty q join po_items i on i.id = q.po_item_id join pos p on p.id = i.po_id
          join styles s on s.id = p.style_id where s.so_id = so.id)
       + (select coalesce(sum(l.qty), 0) from sap_lines l join styles s on s.id = l.style_id where s.so_id = so.id
          and not exists (select 1 from pos p join po_items i on i.po_id = p.id where p.po_no = l.po_no)) as total_qty,
       (select min(i.ihod) from po_items i join pos p on p.id = i.po_id join styles s on s.id = p.style_id where s.so_id = so.id) as nearest_ihod,
       (select count(*) from flags f where f.so_id = so.id and not f.checked) as open_flags
from sales_orders so left join buyers b on b.id = so.buyer_id;
grant select on order_summary to authenticated;
