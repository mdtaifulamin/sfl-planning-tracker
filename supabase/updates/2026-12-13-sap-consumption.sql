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
