-- 2026-12-02-shipments.sql — Shipments screen (step 1). Run ONCE in the Supabase SQL Editor, AFTER the Phase 3 script.
-- Safe to run twice. Adds: item type per style, expected delivery date per fabric, and the buyer-plan tables
-- (keyed by PO + item + seq so they survive archiving an SO).

alter table styles  add column if not exists item_type text not null default 'Polo';
alter table fabrics add column if not exists expected_delivery date;

create table if not exists shipment_uploads (
  id          uuid primary key default gen_random_uuid(),
  file_name   text not null,
  line_count  integer not null default 0,
  uploaded_by uuid default auth.uid(),
  uploaded_at timestamptz not null default now()
);

create table if not exists shipment_plan_lines (
  po_no          text not null,
  item_no        text not null,
  seq            integer not null,
  so_no          text,
  season         text,
  style_no       text,
  style_name     text,
  destination    text,
  order_qty      numeric not null default 0,
  actual_ihod    date,
  proposed_ihod  date,
  exfactory_date date,
  tr_sho_no      text,
  buyer_remarks  text,
  buyer_comments text,
  last_upload_id uuid references shipment_uploads(id),
  removed_at     timestamptz,              -- set when a newer buyer file no longer has this line
  primary key (po_no, item_no, seq)
);
create index if not exists shipment_plan_lines_so on shipment_plan_lines (so_no);

create table if not exists shipment_changes (
  id         uuid primary key default gen_random_uuid(),
  upload_id  uuid not null references shipment_uploads(id) on delete cascade,
  po_no      text not null,
  item_no    text not null,
  seq        integer not null,
  field      text not null,
  old_value  text,
  new_value  text
);
create index if not exists shipment_changes_upload on shipment_changes (upload_id);

do $$
declare t text;
begin
  foreach t in array array['shipment_uploads','shipment_plan_lines','shipment_changes']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists read_all on %I', t);
    execute format('drop policy if exists write_all on %I', t);
    execute format('drop policy if exists update_all on %I', t);
    execute format('drop policy if exists delete_admin on %I', t);
    execute format('create policy read_all on %I for select to authenticated using (true)', t);
    execute format('create policy write_all on %I for insert to authenticated with check (true)', t);
    execute format('create policy update_all on %I for update to authenticated using (true) with check (true)', t);
    execute format('create policy delete_admin on %I for delete to authenticated using (is_admin())', t);
  end loop;
end $$;
