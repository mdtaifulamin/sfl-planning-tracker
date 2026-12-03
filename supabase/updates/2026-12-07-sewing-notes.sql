-- Sewing input notes: a planner's remarks per style + colour, and a mark (ok / not ok) per style + colour + shipment week saying whether
-- the sewing input for that week is fine in real life. Small: a row exists only where the planner typed or marked something. Safe to run twice.
-- week = '' for the remarks of the whole colour, otherwise the Monday of the shipment week (YYYY-MM-DD).
create table if not exists sewing_notes (
  style_id    uuid not null references styles(id) on delete cascade,
  color_code  text not null,
  week        text not null default '',
  remarks     text,
  mark        text check (mark in ('ok', 'not')),
  updated_at  timestamptz not null default now(),
  primary key (style_id, color_code, week)
);

alter table sewing_notes enable row level security;
drop policy if exists read_all on sewing_notes;
drop policy if exists write_all on sewing_notes;
drop policy if exists update_all on sewing_notes;
drop policy if exists delete_all on sewing_notes;
create policy read_all on sewing_notes for select to authenticated using (true);
create policy write_all on sewing_notes for insert to authenticated with check (true);
create policy update_all on sewing_notes for update to authenticated using (true) with check (true);
create policy delete_all on sewing_notes for delete to authenticated using (true);
