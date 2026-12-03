-- Remove a fabric line from an SO, with undo for 15 days. The removed line (with its received quantities and shipment notes) is kept as one small
-- row in removed_fabrics; restore_fabric puts everything back; rows older than 15 days are deleted whenever someone removes a line. Safe to run twice.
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
