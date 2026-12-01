-- 2026-12-04-forecast.sql — Shipped file tab + Shipment forecast tab. Run ONCE in the Supabase SQL Editor, AFTER the shipment-sheet script (2026-12-03).
-- Safe to run twice. Adds: uploaded shipped-quantity rows (daily, per PO), the remembered column mapping per file layout,
-- style names the planner assigned, corrections of a PO's shipped total (with a reason), and the shared extra columns of the forecast grid.

create table if not exists shipped_uploads (
  id          uuid primary key default gen_random_uuid(),
  file_name   text not null,
  date_from   date,
  date_to     date,
  row_count   integer not null default 0,
  uploaded_by uuid default auth.uid(),
  uploaded_at timestamptz not null default now()
);

-- one row per file row; daily (not cumulative). Uploading a file replaces every row of the dates it contains.
create table if not exists shipped_qty (
  id          uuid primary key default gen_random_uuid(),
  upload_id   uuid references shipped_uploads(id) on delete set null,
  ship_date   date not null,
  po_no       text,
  so_no       text,
  file_style  text,
  shipped_qty numeric not null default 0,
  excess_qty  numeric not null default 0,
  short_qty   numeric not null default 0
);
create index if not exists shipped_qty_date on shipped_qty (ship_date);
create index if not exists shipped_qty_po on shipped_qty (po_no);

create table if not exists shipped_column_maps (
  signature text primary key,                 -- the file's list of headings
  mapping   jsonb not null
);

create table if not exists shipped_style_aliases (
  file_style text primary key,                -- style name as written in the shipped file (letters and digits only, lower case)
  style_name text not null                    -- the app's style name
);

-- the planner's corrected totals for one PO (a null field keeps the file's number)
create table if not exists forecast_corrections (
  po_no       text primary key,
  shipped_qty numeric,
  excess_qty  numeric,
  short_qty   numeric,
  reason      text not null,
  updated_at  timestamptz not null default now()
);

-- shared extra columns of the forecast grid: text columns typed per style, formula columns calculated per style
create table if not exists forecast_columns (
  id       uuid primary key default gen_random_uuid(),
  name     text not null,
  kind     text not null check (kind in ('text', 'formula')),
  formula  text,
  position integer not null default 0
);
create table if not exists forecast_cells (
  column_id  uuid not null references forecast_columns(id) on delete cascade,
  style_name text not null,
  value      text,
  primary key (column_id, style_name)
);

do $$
declare t text;
begin
  foreach t in array array['shipped_uploads','shipped_qty','shipped_column_maps','shipped_style_aliases','forecast_corrections','forecast_columns','forecast_cells']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists read_all on %I', t);
    execute format('drop policy if exists write_all on %I', t);
    execute format('drop policy if exists update_all on %I', t);
    execute format('drop policy if exists delete_all on %I', t);
    execute format('create policy read_all on %I for select to authenticated using (true)', t);
    execute format('create policy write_all on %I for insert to authenticated with check (true)', t);
    execute format('create policy update_all on %I for update to authenticated using (true) with check (true)', t);
    -- planners may delete these (replacing shipped rows of a date, removing a correction or an extra column)
    execute format('create policy delete_all on %I for delete to authenticated using (true)', t);
  end loop;
end $$;
