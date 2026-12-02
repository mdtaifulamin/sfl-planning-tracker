-- Planner's own corrections to SAP lines (colour code, ship date, price), one per PO + colour of a style.
-- Applied when an order is read, so re-importing the SAP files never overwrites them. Safe to run twice.
create table if not exists line_edits (
  style_id    uuid not null references styles(id) on delete cascade,
  po_no       text not null,
  color_label text not null,
  field       text not null check (field in ('color_code', 'delivery_date', 'net_price')),
  value       text not null,
  reason      text not null,
  updated_at  timestamptz not null default now(),
  primary key (style_id, po_no, color_label, field)
);

alter table line_edits enable row level security;
drop policy if exists read_all on line_edits;
drop policy if exists write_all on line_edits;
drop policy if exists update_all on line_edits;
drop policy if exists delete_all on line_edits;
create policy read_all on line_edits for select to authenticated using (true);
create policy write_all on line_edits for insert to authenticated with check (true);
create policy update_all on line_edits for update to authenticated using (true) with check (true);
create policy delete_all on line_edits for delete to authenticated using (true);
