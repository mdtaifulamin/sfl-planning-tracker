-- 2026-12-03-shipment-sheet.sql — Shipments week sheet (part A). Run ONCE in the Supabase SQL Editor, AFTER the shipments script (2026-12-02).
-- Safe to run twice. Adds: the values you type on the week sheet (per shipment line and per fabric row,
-- including corrections with a reason) and a merchandiser name per style.

alter table styles add column if not exists merchandiser text;

-- typed per shipment line (key = PO + item + seq, same as the buyer plan lines)
create table if not exists shipment_line_notes (
  po_no       text not null,
  item_no     text not null,
  seq         integer not null,
  scan_qty    numeric,
  short_qty   numeric,
  tr          text,
  line_number text,
  remarks     text,
  updated_at  timestamptz not null default now(),
  primary key (po_no, item_no, seq)
);

-- typed per fabric row of a shipment line: cutting status and ONE optional correction
create table if not exists shipment_fabric_notes (
  po_no          text not null,
  item_no        text not null,
  seq            integer not null,
  fabric_id      uuid not null references fabrics(id) on delete cascade,
  cutting_status text,
  override_field text check (override_field in ('fabricQty', 'received', 'cutQty')),
  override_value numeric,
  reason         text,
  updated_at     timestamptz not null default now(),
  primary key (po_no, item_no, seq, fabric_id)
);

do $$
declare t text;
begin
  foreach t in array array['shipment_line_notes','shipment_fabric_notes']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists read_all on %I', t);
    execute format('drop policy if exists write_all on %I', t);
    execute format('drop policy if exists update_all on %I', t);
    execute format('drop policy if exists delete_all on %I', t);
    execute format('create policy read_all on %I for select to authenticated using (true)', t);
    execute format('create policy write_all on %I for insert to authenticated with check (true)', t);
    execute format('create policy update_all on %I for update to authenticated using (true) with check (true)', t);
    -- planners may delete these (clearing a correction); everything else stays admin-only
    execute format('create policy delete_all on %I for delete to authenticated using (true)', t);
  end loop;
end $$;
