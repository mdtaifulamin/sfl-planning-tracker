-- Sewing input per shipment line (Production screen): the planner can type the sewing input of one PO line + colour, add two remarks and
-- mark it ok / not ok. A row exists only where the planner typed or marked something. Safe to run twice.
-- item_no = '' when the line has no item number (a PO that is only in SAP).
create table if not exists sewing_line_notes (
  style_id    uuid not null references styles(id) on delete cascade,
  color_code  text not null,
  po_no       text not null,
  item_no     text not null default '',
  sew_input   numeric check (sew_input is null or sew_input >= 0),
  remarks1    text,
  remarks2    text,
  mark        text check (mark in ('ok', 'not')),
  updated_at  timestamptz not null default now(),
  primary key (style_id, color_code, po_no, item_no)
);

alter table sewing_line_notes enable row level security;
drop policy if exists read_all on sewing_line_notes;
drop policy if exists write_all on sewing_line_notes;
drop policy if exists update_all on sewing_line_notes;
drop policy if exists delete_all on sewing_line_notes;
create policy read_all on sewing_line_notes for select to authenticated using (true);
create policy write_all on sewing_line_notes for insert to authenticated with check (true);
create policy update_all on sewing_line_notes for update to authenticated using (true) with check (true);
create policy delete_all on sewing_line_notes for delete to authenticated using (true);
