-- schema.sql — the whole Planning Tracker database. Paste into Supabase → SQL editor → Run (once).
-- Every table records who changed a row and when (updated_by / updated_at) and every change
-- goes to activity_log. Logged-in planners can read and write everything; only an admin can
-- delete a sales order (which removes all its data). Safe to read top to bottom.

create extension if not exists pgcrypto;

-- ───────────── people ─────────────
create table profiles (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  name       text not null default '',
  is_admin   boolean not null default false,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

-- A profile row is created automatically for every invited user.
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, name) values (new.id, coalesce(new.email, ''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

create function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where user_id = auth.uid() and is_admin);
$$;

-- ───────────── orders ─────────────
create table buyers (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  last_country text,                              -- filled last when IHODs tie (HUGO BOSS: Germany)
  address_map  jsonb not null default '{}',       -- extra "address contains" -> country pairs
  updated_by   uuid default auth.uid(),
  updated_at   timestamptz not null default now()
);

create table sales_orders (
  id         uuid primary key default gen_random_uuid(),
  so_no      text not null unique,
  buyer_id   uuid references buyers(id),
  status     text not null default 'active',
  ready_manual boolean not null default false,       -- admin marked this SO ready to archive
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

create table styles (
  id            uuid primary key default gen_random_uuid(),
  so_id         uuid not null references sales_orders(id) on delete cascade,
  sap_name      text not null,
  boss_style_no text,
  form_name     text,
  season        text,
  cut_pct       numeric not null default 4,
  sew_pct       numeric not null default 3,
  updated_by    uuid default auth.uid(),
  updated_at    timestamptz not null default now(),
  unique (so_id, sap_name)
);

create table sap_lines (
  id            uuid primary key default gen_random_uuid(),
  style_id      uuid not null references styles(id) on delete cascade,
  sap_item      text not null,
  material      text,
  color_label   text,
  color_code    text,
  size          text,
  po_no         text,
  qty           numeric not null default 0,
  delivery_date date,
  net_price     numeric,
  updated_by    uuid default auth.uid(),
  updated_at    timestamptz not null default now(),
  unique (style_id, sap_item)
);

create table fabrics (
  id            uuid primary key default gen_random_uuid(),
  style_id      uuid not null references styles(id) on delete cascade,
  material      text not null,
  grey_material text,
  description   text,
  dia           text,
  unit          text,
  required      numeric not null default 0,
  excess        numeric not null default 0,
  leftover      numeric not null default 0,
  color_code    text,
  updated_by    uuid default auth.uid(),
  updated_at    timestamptz not null default now(),
  unique (style_id, material)
);

create table pos (
  id          uuid primary key default gen_random_uuid(),
  style_id    uuid not null references styles(id) on delete cascade,
  po_no       text not null unique,
  created_on  date,
  season      text,
  total_qty   numeric,
  total_value numeric,
  terms       text,
  style_no    text,                               -- buyer style number from the PDF (e.g. 50566736)
  form_name   text,                               -- buyer form name from the PDF (e.g. Paddy Pro X)
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now()
);

create table po_items (
  id         uuid primary key default gen_random_uuid(),
  po_id      uuid not null references pos(id) on delete cascade,
  item_no    text not null,
  address    text,
  country    text,
  ihod       date,
  priority   int,                                 -- blank = automatic fill order
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (po_id, item_no)
);

create table po_item_qty (
  id          uuid primary key default gen_random_uuid(),
  po_item_id  uuid not null references po_items(id) on delete cascade,
  color_code  text not null,
  color_desc  text,
  size        text not null,
  qty         numeric not null default 0,         -- value in use
  read_qty    numeric,                            -- what the PDF said; differs = corrected by planner
  price       numeric,
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now(),
  unique (po_item_id, color_code, size)
);

create table color_links (
  id             uuid primary key default gen_random_uuid(),
  style_id       uuid not null references styles(id) on delete cascade,
  sap_color_code text not null,
  target_kind    text not null check (target_kind in ('fabric', 'po')),
  target_ref     text not null,                   -- fabrics.id, or "<po_no>|<color_code>"
  auto           boolean not null default false,
  updated_by     uuid default auth.uid(),
  updated_at     timestamptz not null default now(),
  unique (style_id, sap_color_code, target_kind, target_ref)
);

create table flags (
  id         uuid primary key default gen_random_uuid(),
  so_id      uuid not null references sales_orders(id) on delete cascade,
  flag_key   text not null,                       -- stable identity so "checked" survives re-checks
  kind       text not null,
  detail     jsonb not null default '{}',
  checked    boolean not null default false,
  note       text,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (so_id, flag_key)
);

-- ───────────── daily reports (Phase 2 uses these) ─────────────
create table style_aliases (
  id         uuid primary key default gen_random_uuid(),
  so_id      uuid not null references sales_orders(id) on delete cascade,
  source     text not null,                       -- 'cutting' | 'printing' | 'embroidery' | 'fabric'
  alias      text not null,
  style_id   uuid not null references styles(id) on delete cascade,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (so_id, source, alias)
);

create table fabric_receipts (
  id           uuid primary key default gen_random_uuid(),
  fabric_id    uuid not null references fabrics(id) on delete cascade,
  posting_date date not null,
  batch        text,
  movement     text,
  qty          numeric not null,
  updated_by   uuid default auth.uid(),
  updated_at   timestamptz not null default now()
);
create index on fabric_receipts (fabric_id, posting_date);

create table daily_progress (
  id         uuid primary key default gen_random_uuid(),
  style_id   uuid not null references styles(id) on delete cascade,
  color_code text not null,
  day        date not null,
  cut_total  numeric,
  print_in   numeric,
  print_out  numeric,
  emb_in     numeric,
  emb_out    numeric,
  sew_input  numeric,
  sew_input_report numeric,                       -- cutting report's Total Input (helper for 'Use ▸')
  sew_source text,                                -- 'manual' or 'cutting report <date>'
  parts      jsonb not null default '{}',         -- per-part print/emb figures for hover
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (style_id, color_code, day)
);

create table activity_log (
  id         bigint generated always as identity primary key,
  table_name text not null,
  row_id     text,
  action     text not null,
  old        jsonb,
  new        jsonb,
  user_id    uuid,
  at         timestamptz not null default now()
);
create index on activity_log (table_name, row_id);

-- ───────────── who / when on every change ─────────────
create function touch_row() returns trigger language plpgsql as $$
begin
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  new.updated_at := now();
  return new;
end $$;

create function log_change() returns trigger language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb; od jsonb := '{}'::jsonb; nd jsonb := '{}'::jsonb; k text;
begin
  if tg_op = 'INSERT' then return null; end if;
  if tg_op = 'DELETE' then
    o := to_jsonb(old);
    insert into activity_log (table_name, row_id, action, user_id) values (tg_table_name, coalesce(o->>'id', o->>'user_id'), 'delete', auth.uid());
    return null;
  end if;
  o := to_jsonb(old); n := to_jsonb(new);
  for k in select jsonb_object_keys(n) loop
    if k in ('updated_at', 'updated_by') then continue; end if;
    if o->k is distinct from n->k then od := od || jsonb_build_object(k, o->k); nd := nd || jsonb_build_object(k, n->k); end if;
  end loop;
  if nd = '{}'::jsonb then return null; end if;
  insert into activity_log (table_name, row_id, action, old, new, user_id) values (tg_table_name, coalesce(n->>'id', n->>'user_id'), 'update', od, nd, auth.uid());
  return null;
end $$;

-- the app calls this when Settings opens; it only removes log rows older than the days given (at least 30)
create or replace function trim_activity_log(keep_days integer default 90) returns bigint language plpgsql security definer set search_path = public as $$
declare n bigint;
begin
  delete from activity_log where at < now() - make_interval(days => greatest(coalesce(keep_days, 90), 30));
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function trim_activity_log(integer) to authenticated;


do $$
declare t text;
begin
  foreach t in array array['profiles','buyers','sales_orders','styles','sap_lines','fabrics','pos','po_items',
                           'po_item_qty','color_links','flags','style_aliases','fabric_receipts','daily_progress']
  loop
    execute format('create trigger touch before insert or update on %I for each row execute function touch_row()', t);
    execute format('create trigger log after insert or update or delete on %I for each row execute function log_change()', t);
    execute format('alter table %I enable row level security', t);
    execute format('create policy read_all on %I for select to authenticated using (true)', t);
    if t <> 'profiles' then
      execute format('create policy write_all on %I for insert to authenticated with check (true)', t);
      execute format('create policy update_all on %I for update to authenticated using (true) with check (true)', t);
    end if;
    if t not in ('profiles', 'sales_orders') then
      execute format('create policy delete_all on %I for delete to authenticated using (true)', t);
    end if;
  end loop;
end $$;

-- Only an admin may delete a whole sales order (archive). Children go with it (on delete cascade).
create policy delete_admin on sales_orders for delete to authenticated using (is_admin());

-- Planners may change their own display name; nobody can make themselves admin from the app.
create policy update_own on profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on profiles from authenticated;
grant update (name) on profiles to authenticated;

-- The change log is read-only for everyone (written only by the trigger).
alter table activity_log enable row level security;
create policy read_log on activity_log for select to authenticated using (true);
revoke insert, update, delete on activity_log from authenticated, anon;

-- Starting data
insert into buyers (name, last_country) values ('HUGO BOSS', 'Germany');

-- Orders list in one cheap query (respects the caller's permissions).
create view order_summary with (security_invoker = true) as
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

-- ───────────── Phase 3: archive ─────────────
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

-- 4. Database size for the meter in Settings.
create or replace function database_size() returns bigint language sql security definer set search_path = public as $$
  select pg_database_size(current_database())
$$;
grant execute on function database_size() to authenticated;

-- ───────────── Shipments screen (step 1) — same as updates/2026-12-02-shipments.sql ─────────────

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

-- ───────── Forecast: shipped file + shipment forecast (2026-12-04-forecast.sql) ─────────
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

-- Sewing input notes (remarks per style + colour; ok / not ok mark per shipment week). Row only where the planner typed or marked something.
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

-- Removed fabric lines (undo for 15 days): same as supabase/updates/2026-12-08-removed-fabrics.sql
create table if not exists removed_fabrics (
  id          uuid primary key default gen_random_uuid(),
  so_id       uuid not null references sales_orders(id) on delete cascade,
  style_id    uuid,
  style_name  text,
  material    text,
  description text,
  snapshot    jsonb not null,
  removed_by  uuid default auth.uid(),
  removed_at  timestamptz not null default now()
);
create index if not exists removed_fabrics_so on removed_fabrics (so_id, removed_at);

alter table removed_fabrics enable row level security;
drop policy if exists read_all on removed_fabrics;
drop policy if exists write_all on removed_fabrics;
drop policy if exists delete_all on removed_fabrics;
create policy read_all on removed_fabrics for select to authenticated using (true);
create policy write_all on removed_fabrics for insert to authenticated with check (true);
create policy delete_all on removed_fabrics for delete to authenticated using (true);

create or replace function remove_fabric(p_fabric_id uuid) returns uuid language plpgsql as $$
declare f fabrics; s styles; rid uuid;
begin
  select * into f from fabrics where id = p_fabric_id;
  if not found then raise exception 'Fabric line not found'; end if;
  select * into s from styles where id = f.style_id;
  delete from removed_fabrics where removed_at < now() - interval '15 days';
  insert into removed_fabrics (so_id, style_id, style_name, material, description, snapshot)
  values (s.so_id, f.style_id, s.sap_name, f.material, f.description, jsonb_build_object(
    'fabric', to_jsonb(f),
    'receipts', coalesce((select jsonb_agg(to_jsonb(r)) from fabric_receipts r where r.fabric_id = f.id), '[]'::jsonb),
    'notes', coalesce((select jsonb_agg(to_jsonb(n)) from shipment_fabric_notes n where n.fabric_id = f.id), '[]'::jsonb)))
  returning id into rid;
  delete from fabrics where id = p_fabric_id;      -- receipts and notes go with it
  return rid;
end $$;
grant execute on function remove_fabric(uuid) to authenticated;

create or replace function restore_fabric(p_id uuid) returns uuid language plpgsql as $$
declare r removed_fabrics;
begin
  select * into r from removed_fabrics where id = p_id and removed_at >= now() - interval '15 days';
  if not found then raise exception 'Nothing to restore: already restored, or removed more than 15 days ago'; end if;
  if not exists (select 1 from styles where id = r.style_id) then raise exception 'The style of this fabric line no longer exists'; end if;
  if exists (select 1 from fabrics where style_id = r.style_id and material = r.snapshot->'fabric'->>'material') then
    raise exception 'A fabric line with this material is already in the style'; end if;
  insert into fabrics select * from jsonb_populate_record(null::fabrics, r.snapshot->'fabric');
  insert into fabric_receipts select * from jsonb_populate_recordset(null::fabric_receipts, r.snapshot->'receipts');
  insert into shipment_fabric_notes select * from jsonb_populate_recordset(null::shipment_fabric_notes, r.snapshot->'notes');
  delete from removed_fabrics where id = p_id;
  return (r.snapshot->'fabric'->>'id')::uuid;
end $$;
grant execute on function restore_fabric(uuid) to authenticated;

-- Sewing input per shipment line: same as supabase/updates/2026-12-09-sewing-lines.sql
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

-- Fabric delivery date range: same as supabase/updates/2026-12-10-fabric-date-range.sql
alter table fabrics add column if not exists expected_from date;

-- Notes on the Excess and Leftover cells: same as supabase/updates/2026-12-11-fabric-cell-notes.sql
alter table fabrics add column if not exists excess_note text;
alter table fabrics add column if not exists leftover_note text;

-- User roles (Admin / Read & write / Read only): same as supabase/updates/2026-12-12-user-roles.sql
alter table profiles add column if not exists read_only boolean not null default false;

create or replace function can_write() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin or not read_only from public.profiles where user_id = auth.uid()), false);
$$;

-- Inserts and updates must pass can_write() (new rows); updates and deletes also go through the aa_read_only trigger below, which gives read-only users a clear error.
do $$
declare p record;
begin
  for p in select tablename, policyname from pg_policies where schemaname = 'public' and policyname in ('write_all', 'update_all', 'delete_all') loop
    if p.policyname = 'write_all' then
      execute format('alter policy write_all on public.%I with check (public.can_write())', p.tablename);
    elsif p.policyname = 'update_all' then
      execute format('alter policy update_all on public.%I using (true) with check (public.can_write())', p.tablename);
    else
      execute format('alter policy delete_all on public.%I using (true)', p.tablename);   -- the aa_read_only trigger below refuses read-only users with a clear message
    end if;
  end loop;
end $$;

-- A read-only user who tries to save gets a clear message (a blocked update would otherwise just do nothing).
-- Direct database work with no signed-in user (the SQL Editor, the admin-users function) is never blocked.
create or replace function enforce_can_write() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.can_write() then
    raise exception 'Read-only access: ask an admin to give you read/write access.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  for t in select distinct tablename from pg_policies where schemaname = 'public' and policyname = 'write_all' loop
    execute format('drop trigger if exists aa_read_only on public.%I', t);
    execute format('create trigger aa_read_only before insert or update or delete on public.%I for each row execute function public.enforce_can_write()', t);
  end loop;
end $$;

-- ===== 2026-12-13 SAP consumption =====
-- SAP consumption (from the SAP BOM export): how much of each fabric / trim goes into one dozen of a style. Keyed by the style's SAP
-- name and the component's material number (no leading zeros), so it applies to every SO of that style. Uploading a BOM file replaces
-- the rows of the styles in it. When a fabric has SAP consumption, each shipment's fabric need = consumption x shipment qty / 12.
-- Read-only users cannot change it (same rules as every other table). Safe to run twice.
create table if not exists sap_consumption (
  style_name    text not null,
  material      text not null,
  description   text,
  unit          text,
  qty_per_dozen numeric not null check (qty_per_dozen >= 0),
  updated_by    uuid default auth.uid(),
  updated_at    timestamptz not null default now(),
  primary key (style_name, material)
);

alter table sap_consumption enable row level security;
drop policy if exists read_all on sap_consumption;
drop policy if exists write_all on sap_consumption;
drop policy if exists update_all on sap_consumption;
drop policy if exists delete_all on sap_consumption;
create policy read_all on sap_consumption for select to authenticated using (true);
create policy write_all on sap_consumption for insert to authenticated with check (can_write());
create policy update_all on sap_consumption for update to authenticated using (true) with check (can_write());
create policy delete_all on sap_consumption for delete to authenticated using (true);
drop trigger if exists aa_read_only on sap_consumption;
create trigger aa_read_only before insert or update or delete on sap_consumption for each row execute function enforce_can_write();

-- ===== 2026-12-14 balance adjustment =====
-- Balance adjustment on the Shipments file sheet: the qty of a fabric's delivery balance the planner will not need (a minus number adds to
-- the balance). Typed on a cumulative fabric row and shared over the PO items behind it; Deli. Bal = Fabric QTY - Received - adjustment.
-- Safe to run twice.
alter table shipment_fabric_notes add column if not exists balance_adjust numeric;

-- ===== 2026-12-15 indexes =====
-- Speed: indexes on the links the app reads all the time (Supabase's performance check lists them as missing).
-- Reading an SO joins styles -> POs; removing a fabric looks up its sheet notes. Safe to run twice; nothing is changed but speed.
create index if not exists pos_style_id_idx on pos (style_id);
create index if not exists shipment_fabric_notes_fabric_idx on shipment_fabric_notes (fabric_id);
create index if not exists style_aliases_style_idx on style_aliases (style_id);

-- ===== 2026-12-16 style all OK =====
-- Shipments file sheet: the "all OK" toggle of a style for a week. Kept on each of the style's lines in that period (a style is all OK when every
-- one of its lines is). Safe to run twice.
alter table shipment_line_notes add column if not exists style_ok boolean;

-- ───────────── 2026-12-17: shared app settings (shipment week opening day) ─────────────
-- Shared app settings (one value for everyone), for now: the day a shipment week opens on (Shipments file + Today).
-- key 'ship_week_start' → value 0 = Sunday … 6 = Saturday; no row = Monday. Everyone can read; only an admin can change. Safe to run twice.
create table if not exists app_settings (
  key        text primary key,
  value      jsonb not null,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

alter table app_settings enable row level security;
drop policy if exists read_all on app_settings;
drop policy if exists write_admin on app_settings;
drop policy if exists update_admin on app_settings;
drop policy if exists delete_admin on app_settings;
create policy read_all on app_settings for select to authenticated using (true);
create policy write_admin on app_settings for insert to authenticated with check (is_admin());
create policy update_admin on app_settings for update to authenticated using (is_admin()) with check (is_admin());
create policy delete_admin on app_settings for delete to authenticated using (is_admin());
alter table app_settings drop constraint if exists ship_week_start_ok;
alter table app_settings add constraint ship_week_start_ok check (key <> 'ship_week_start' or (jsonb_typeof(value) = 'number' and (value)::int between 0 and 6));

-- ───────────── 2026-12-18: planner weekly routine ─────────────
-- Planner weekly routine: tasks that repeat by weekday (Sat–Thu), each planner's own (owner = the planner) or the team routine
-- (owner null, only an admin changes it). Ticks per planner, task, routine week (its Saturday) and weekday. Safe to run twice.
create table if not exists routine_tasks (
  id         uuid primary key default gen_random_uuid(),
  owner      uuid default auth.uid(),          -- null = team routine
  title      text not null check (length(trim(title)) between 1 and 200),
  days       smallint[] not null check (cardinality(days) between 1 and 7 and days <@ array[0,1,2,3,4,5,6]::smallint[]),
  time       text not null default '' check (time = '' or time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  screen     text not null default '',
  note       text not null default '',
  sort       integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists routine_tasks_owner on routine_tasks (owner);

create table if not exists routine_ticks (
  owner   uuid not null default auth.uid(),
  task_id uuid not null references routine_tasks(id) on delete cascade,
  week    date not null,
  day     smallint not null check (day between 0 and 6),
  primary key (owner, task_id, week, day)
);

alter table routine_tasks enable row level security;
alter table routine_ticks enable row level security;
drop policy if exists read_mine_or_team on routine_tasks;
drop policy if exists write_mine on routine_tasks;
drop policy if exists update_mine on routine_tasks;
drop policy if exists delete_mine on routine_tasks;
create policy read_mine_or_team on routine_tasks for select to authenticated using (owner = auth.uid() or owner is null);
create policy write_mine on routine_tasks for insert to authenticated with check (owner = auth.uid() or (owner is null and is_admin()));
create policy update_mine on routine_tasks for update to authenticated using (owner = auth.uid() or (owner is null and is_admin())) with check (owner = auth.uid() or (owner is null and is_admin()));
create policy delete_mine on routine_tasks for delete to authenticated using (owner = auth.uid() or (owner is null and is_admin()));
drop policy if exists ticks_mine on routine_ticks;
create policy ticks_mine on routine_ticks for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());

-- ───────────── 2026-12-19: pre-production ─────────────
-- Pre-production: one row per style (styles come from the app), filled in by the planner after the PP meeting.
-- pp_style_list is the light list the Pre-production tab reads: every style of every SO with buyer, season, item, qty and ship dates.
-- Everyone signed in can read; planners with write access change it (can_write + aa_read_only, like the other shared tables). Safe to run twice.
create table if not exists preproduction (
  style_id        uuid primary key references styles(id) on delete cascade,
  brand           text not null default '',
  mm              text not null default '',
  sample_approval text not null default '',
  pp_date         date,
  operations      text not null default '',
  remarks         text not null default '',
  pilot           text not null default '',
  pilot_line      text not null default '',
  pilot_start     date,
  pilot_end       date,
  remarks2        text not null default '',
  updated_by      uuid default auth.uid(),
  updated_at      timestamptz not null default now()
);

alter table preproduction enable row level security;
drop policy if exists read_all on preproduction;
drop policy if exists write_all on preproduction;
drop policy if exists update_all on preproduction;
drop policy if exists delete_all on preproduction;
create policy read_all on preproduction for select to authenticated using (true);
create policy write_all on preproduction for insert to authenticated with check (public.can_write());
create policy update_all on preproduction for update to authenticated using (true) with check (public.can_write());
create policy delete_all on preproduction for delete to authenticated using (true);
drop trigger if exists aa_read_only on preproduction;
create trigger aa_read_only before insert or update or delete on preproduction for each row execute function public.enforce_can_write();

create or replace view pp_style_list with (security_invoker = true) as
select s.id as style_id, so.so_no, so.status as so_status, b.name as buyer, s.sap_name, s.boss_style_no, s.season, s.item_type,
       coalesce(sum(l.qty), 0) as order_qty, min(l.delivery_date) as first_ship, max(l.delivery_date) as last_ship
from styles s
join sales_orders so on so.id = s.so_id
left join buyers b on b.id = so.buyer_id
left join sap_lines l on l.style_id = s.id
group by s.id, so.so_no, so.status, b.name, s.sap_name, s.boss_style_no, s.season, s.item_type;
grant select on pp_style_list to authenticated;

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

-- ───────────── 2026-12-22: custom reports (report sub-tabs) ─────────────
-- Custom reports: a planner's own report "recipe" (columns, filters, groups, charts; never the figures) shown as a sub-tab under a screen.
-- Who may build: an admin, or a user an admin ticked "Can build reports" in Settings › Users (and not read-only); can_build() says so.
-- Who sees a report: its owner, the people in shared_with (at most 50) and admins. Only the owner (while allowed to build) or an admin changes it;
-- only an admin moves a report to another owner. Every save bumps version (two editors: the app compares it). Safe to run twice.
alter table profiles add column if not exists can_build_reports boolean not null default false;   -- set by the admin-users function only (not in grant update (name))

create or replace function can_build() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin or (can_build_reports and not read_only) from public.profiles where user_id = auth.uid()), false);
$$;

create table if not exists custom_reports (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid default auth.uid() references auth.users(id) on delete set null,
  tab         text not null check (tab in ('today','orders','preproduction','received','store','shipments','forecast','shipped','daily')),
  title       text not null check (char_length(btrim(title)) between 1 and 40),
  sort        integer not null default 0,
  shared_with uuid[] not null default '{}' check (cardinality(shared_with) <= 50),
  recipe      jsonb not null check (jsonb_typeof(recipe) = 'object' and coalesce((recipe->>'v')::int, 0) >= 1 and pg_column_size(recipe) < 65536),
  version     integer not null default 1,
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  unique (tab, owner, title)
);
create index if not exists custom_reports_owner on custom_reports (owner);

alter table custom_reports enable row level security;
drop policy if exists cr_select on custom_reports;
drop policy if exists cr_insert on custom_reports;
drop policy if exists cr_update on custom_reports;
drop policy if exists cr_delete on custom_reports;
create policy cr_select on custom_reports for select to authenticated using (owner = auth.uid() or auth.uid() = any(shared_with) or is_admin());
create policy cr_insert on custom_reports for insert to authenticated with check (owner = auth.uid() and can_build());
create policy cr_update on custom_reports for update to authenticated using ((owner = auth.uid() and can_build()) or is_admin()) with check ((owner = auth.uid() and can_build()) or is_admin());
create policy cr_delete on custom_reports for delete to authenticated using (owner = auth.uid() or is_admin());

-- Stamps who / when and the version on every save; an owner change is refused unless an admin makes it.
-- A new report always starts at version 1. Direct database work with no signed-in user (SQL Editor) may move owners.
create or replace function cr_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.version := 1;
  else
    if new.owner is distinct from old.owner and auth.uid() is not null and not is_admin() then
      raise exception 'Only an admin can give a report to another owner.' using errcode = '42501';
    end if;
    new.version := old.version + 1;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists cr_guard on custom_reports;
create trigger cr_guard before insert or update on custom_reports for each row execute function cr_guard();

-- Per user an admin sets, for each of five groups, None (tabs hidden) · View (read only) · Edit (read & write):
--   planning (Today, Routine, Orders, Archived, and an SO's screens) · preproduction · uploads (Upload, Daily uploads) · fabric_store (Fabric received, Store stock)
--   · shipping (Shipments file, Forecast, Daily shipped). Settings is not a group: admins only. Admins always have everything.
--   profiles.tab_access = {"planning":"edit","shipping":"view"}; a missing group means none. NULL (everyone today) = no custom access: every group
--   follows the old role (profiles.read_only), so existing users are unchanged. Only an admin changes it (the admin-users function, or the SQL Editor).
--
-- WHAT THE DATABASE ENFORCES, honestly:
--   * WRITES (insert / update / delete) are enforced per table. Each table below belongs to one or more groups (tab_group_tables); a user with custom access may write
--     a table only if at least one of its groups is Edit (a table shared by two groups, such as styles, needs Edit in ANY of them). Tables not listed (buyers and the like)
--     need Edit in at least one group. This is done by can_write_table() inside the existing aa_read_only trigger, so a View / None user gets a clear error.
--   * READS are NOT enforced. Every signed-in user can still read every table (the screens share data: the Orders list, a style's fabric, the shipment plan feed
--     several tabs, and custom reports read across tabs). A hidden tab is hidden in the app only; someone who knows how to call the database directly could still read it.
--   * Nobody but an admin can change their own is_admin / read_only / tab_access (column grants, plus the profiles_guard trigger below as a second lock).
-- Safe to run twice.

alter table profiles add column if not exists tab_access jsonb;   -- set by the admin-users function only (not in grant update (name))

-- the fixed list of groups (the app has the same list in src/lib/tabGroups.js)
create or replace function tab_groups() returns text[] language sql immutable as $$
  select array['planning','preproduction','uploads','fabric_store','shipping']::text[];
$$;

-- valid shape: NULL, or an object whose keys are groups and whose values are 'none' | 'view' | 'edit'
create or replace function tab_access_ok(j jsonb) returns boolean language sql immutable as $$
  select j is null or (jsonb_typeof(j) = 'object' and not exists (
    select 1 from jsonb_each(j) e
    where not (e.key = any (tab_groups())) or jsonb_typeof(e.value) <> 'string' or (e.value #>> '{}') not in ('none', 'view', 'edit')));
$$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_tab_access_ok' and conrelid = 'public.profiles'::regclass) then
    alter table profiles add constraint profiles_tab_access_ok check (tab_access_ok(tab_access));
  end if;
end $$;

-- the caller's level in one group: 'none' | 'view' | 'edit' (admin: edit; no custom access: edit, or view for a read-only user; custom: the stored level, none when missing)
create or replace function group_level(grp text) returns text language sql stable security definer set search_path = public as $$
  select coalesce((select case
      when p.is_admin then 'edit'
      when p.tab_access is null then case when p.read_only then 'view' else 'edit' end
      else coalesce(nullif(p.tab_access ->> grp, ''), 'none')
    end from public.profiles p where p.user_id = auth.uid()), 'none');
$$;

-- which group(s) own each table (the tables a screen WRITES). More than one group = Edit in any of them lets the user write it.
create table if not exists tab_group_tables (
  table_name text primary key,
  groups     text[] not null check (cardinality(groups) > 0 and groups <@ tab_groups())
);
insert into tab_group_tables (table_name, groups) values
  ('sales_orders', '{planning}'), ('sap_lines', '{planning}'), ('pos', '{planning}'), ('po_items', '{planning}'), ('po_item_qty', '{planning}'),
  ('color_links', '{planning}'), ('flags', '{planning}'), ('line_edits', '{planning}'), ('sewing_notes', '{planning}'),
  ('sewing_line_notes', '{planning}'), ('removed_fabrics', '{planning}'), ('sap_consumption', '{planning}'),
  ('styles', '{planning,shipping}'), ('fabrics', '{planning,shipping}'),            -- the Shipments sheet types delivery dates and merchandiser on them
  ('style_aliases', '{planning,uploads}'), ('daily_progress', '{planning,uploads}'),   -- Production screen and Daily uploads
  ('fabric_receipts', '{uploads,fabric_store}'),
  ('preproduction', '{preproduction}'),
  ('store_stock', '{fabric_store}'),
  ('shipment_uploads', '{shipping}'), ('shipment_plan_lines', '{shipping}'), ('shipment_changes', '{shipping}'), ('shipment_line_notes', '{shipping}'),
  ('shipment_fabric_notes', '{shipping}'), ('shipped_uploads', '{shipping}'), ('shipped_qty', '{shipping}'), ('shipped_column_maps', '{shipping}'),
  ('shipped_style_aliases', '{shipping}'), ('forecast_corrections', '{shipping}'), ('forecast_columns', '{shipping}'), ('forecast_cells', '{shipping}')
on conflict (table_name) do update set groups = excluded.groups;
alter table tab_group_tables enable row level security;
drop policy if exists read_all on tab_group_tables;
create policy read_all on tab_group_tables for select to authenticated using (true);
revoke insert, update, delete on tab_group_tables from authenticated, anon;   -- read-only for the app; changed here in the SQL Editor only

-- May the caller write this table? Admin: yes. No custom access: as before (not read-only). Custom: Edit in at least one group that owns the table.
create or replace function can_write_table(tbl text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select case
      when p.is_admin then true
      when p.tab_access is null then not p.read_only
      else exists (select 1 from jsonb_each_text(p.tab_access) a
                   where a.value = 'edit'
                     and (not exists (select 1 from public.tab_group_tables m where m.table_name = tbl)
                          or a.key = any (select unnest(m.groups) from public.tab_group_tables m where m.table_name = tbl)))
    end from public.profiles p where p.user_id = auth.uid()), false);
$$;

-- can_write() (used by every insert / update rule) now also says yes to a user with Edit in some group. The per-table decision is made by the trigger below.
create or replace function can_write() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_admin
                       or (p.tab_access is null and not p.read_only)
                       or (p.tab_access is not null and exists (select 1 from jsonb_each_text(p.tab_access) a where a.value = 'edit'))
                   from public.profiles p where p.user_id = auth.uid()), false);
$$;

-- The save refusal: gives a clear message. Direct database work with no signed-in user (SQL Editor, the admin-users function) is never blocked.
create or replace function enforce_can_write() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.can_write_table(tg_table_name) then
    if exists (select 1 from public.profiles where user_id = auth.uid() and not is_admin and tab_access is not null) then
      raise exception 'View-only access to this section: ask an admin to give you Edit access.' using errcode = '42501';
    end if;
    raise exception 'Read-only access: ask an admin to give you read/write access.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

-- make sure every table with a write rule has the trigger (new tables from later updates add their own; this just repairs gaps)
do $$
declare t text;
begin
  for t in select distinct tablename from pg_policies where schemaname = 'public' and policyname = 'write_all' loop
    execute format('drop trigger if exists aa_read_only on public.%I', t);
    execute format('create trigger aa_read_only before insert or update or delete on public.%I for each row execute function public.enforce_can_write()', t);
  end loop;
end $$;

-- Second lock: a signed-in non-admin cannot change is_admin / read_only / tab_access of any profile (the column grants already stop it; this also holds if a grant is ever widened).
-- The SQL Editor and the admin-users function (no app user) are not affected.
create or replace function profiles_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and current_setting('role', true) = 'authenticated' and not public.is_admin()
     and (new.is_admin is distinct from old.is_admin or new.read_only is distinct from old.read_only or new.tab_access is distinct from old.tab_access) then
    raise exception 'Only an admin can change access rights.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists aa_profiles_guard on profiles;
create trigger aa_profiles_guard before update on profiles for each row execute function profiles_guard();
